import { useCallback, useEffect, useRef, useState } from "react";
import { parseCsgoLog } from "../utils/csgoLogParser";
import { savedMatchLog } from "../utils/matchDataQuality.js";
import { sameLiveMatchIdentity } from "../../shared/statEngine/liveMatchIdentity.js";
import {
  getCsgoLogSnapshot,
  getCsgoReaderStatus,
  resetCsgoLogDirectory,
  saveCsgoLogDirectory,
  subscribeToCsgoLogChanges,
  csgoClientConnection,
} from "../services/csgoLogClient";

export default function useCsgoLogTracker({
  match,
  applySnapshot,
  matchHistory = [],
}) {
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [logDir, setLogDir] = useState("");
  const [pathSource, setPathSource] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState("");
  const [localReaderAvailable, setLocalReaderAvailable] = useState(false);
  const [gameControl, setGameControl] = useState(null);
  const [paused, setPaused] = useState(false);
  const [gameOverDetected, setGameOverDetected] = useState(false);
  const [updateVersion, setUpdateVersion] = useState(0);
  const [companionInfo, setCompanionInfo] = useState({
    protocolVersion: null,
    serviceMode: csgoClientConnection.mode,
  });
  const [diagnostics, setDiagnostics] = useState({
    matchedPlayers: 0,
    totalPlayers: match.players?.length || 0,
    matchedPlayerNames: [],
    unknownLogPlayers: [],
  });

  const rosterSignature = (match.players || [])
    .map((player) => `${player.id}:${player.teamId}:${player.name}`)
    .join("|");

  const matchRef = useRef(match);
  const applySnapshotRef = useRef(applySnapshot);
  const matchHistoryRef = useRef(matchHistory);
  const pausedRef = useRef(paused);
  const applyingRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const fileFingerprintRef = useRef("");
  const trackedGameOverFileRef = useRef("");
  const gameOverArmedRef = useRef(false);
  const gameOverSeenRef = useRef(false);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    gameOverSeenRef.current = false;
  }, [match.liveSessionToken]);

  useEffect(() => {
    applySnapshotRef.current = applySnapshot;
  }, [applySnapshot]);

  useEffect(() => {
    matchHistoryRef.current = matchHistory;
  }, [matchHistory]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const updateServerStatus = useCallback((serverStatus) => {
    setLocalReaderAvailable(Boolean(serverStatus?.serviceAvailable));
    setLogDir(serverStatus?.logDir || "");
    setPathSource(serverStatus?.pathSource || "");
    setFileName(serverStatus?.fileName || "");
    setGameControl((serverStatus?.serviceAvailable && serverStatus.gameControl) || null);
    if (serverStatus?.companion) {
      setCompanionInfo(serverStatus.companion);
    }
  }, []);

  const processLocalLog = useCallback(async (force = false) => {
    if (pausedRef.current) {
      return;
    }

    if (applyingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    try {
      applyingRef.current = true;
      const payload = await getCsgoLogSnapshot();
      updateServerStatus(payload);

      // A new map that loads before the finished match is saved must not replace it.
      if (!force && gameOverSeenRef.current && payload.fileName !== trackedGameOverFileRef.current) {
        return;
      }

      const fingerprint = [
        payload.fileName,
        payload.size,
        payload.modifiedAt,
      ].join("|");

      if (!force && fingerprint === fileFingerprintRef.current) {
        return;
      }

      // Hosted mode prefers the desktop parser only when that parsed payload
      // belongs to this exact live session AND roster. Tournament handoffs can
      // briefly leave the companion with a cached previous roster; in that case
      // reparse the raw log in the Admin browser with the current roster rather
      // than accepting a misleading 0/10 snapshot.
      const companionParsedMatch = payload?.parsedLiveMatch?.match || null;
      const companionSnapshotIsCurrent = Boolean(
        payload.parsedSnapshot &&
        companionParsedMatch &&
        sameLiveMatchIdentity(companionParsedMatch, matchRef.current)
      );

      let snapshot = companionSnapshotIsCurrent
        ? payload.parsedSnapshot
        : parseCsgoLog(payload.text, matchRef.current);

      // Defense in depth: if the companion claims the same identity but still
      // reports 0 matched players, test the raw log against the browser's
      // current roster. Prefer the reparsed snapshot whenever it recognizes
      // players. This makes a stale parser payload self-healing without a page
      // restart or companion reinstall.
      if (
        companionSnapshotIsCurrent &&
        snapshot?.diagnostics?.totalPlayers > 0 &&
        snapshot?.diagnostics?.matchedPlayers === 0
      ) {
        const reparsed = parseCsgoLog(payload.text, matchRef.current);
        if ((reparsed?.diagnostics?.matchedPlayers || 0) > 0) {
          snapshot = {
            ...reparsed,
            diagnostics: {
              ...reparsed.diagnostics,
              warnings: [
                ...(reparsed.diagnostics?.warnings || []),
                "Ignored a stale desktop parser roster and reparsed the current raw log safely.",
              ],
              recoveredFromRosterMismatch: true,
            },
          };
        }
      }

      if (savedMatchLog(snapshot, payload.fileName, matchHistoryRef.current, matchRef.current.liveSessionToken)) {
        setStatus("waiting");
        setError("The newest log is from a match that is already saved. Waiting for this map to load.");
        fileFingerprintRef.current = fingerprint;
        return;
      }

      if (payload.fileName !== trackedGameOverFileRef.current) {
        trackedGameOverFileRef.current = payload.fileName || "";
        gameOverArmedRef.current = false;
        gameOverSeenRef.current = false;
        setGameOverDetected(false);
      }

      // Only auto-finish when we actually observe the current live match
      // transition from in-progress to Game Over. A completed old log that is
      // already on disk when the page opens should not instantly finish a new
      // tracker match that happens to use the same roster.
      if (!snapshot.gameOver) {
        gameOverArmedRef.current = true;
        gameOverSeenRef.current = false;
        setGameOverDetected(false);
      } else if (gameOverArmedRef.current) {
        gameOverSeenRef.current = true;
        setGameOverDetected(true);
      }

      setDiagnostics(snapshot.diagnostics || {
        matchedPlayers: 0,
        totalPlayers: matchRef.current.players?.length || 0,
        matchedPlayerNames: [],
        unknownLogPlayers: [],
      });

      if (
        snapshot.diagnostics?.totalPlayers > 0 &&
        snapshot.diagnostics?.matchedPlayers === 0
      ) {
        setStatus("waiting");
        setError(
          "The newest log is readable, but none of its player names match this match yet."
        );
        fileFingerprintRef.current = fingerprint;
        return;
      }

      applySnapshotRef.current(snapshot, payload.fileName);
      setUpdateVersion((previousVersion) => previousVersion + 1);
      fileFingerprintRef.current = fingerprint;
      setLastUpdatedAt(new Date().toLocaleTimeString());
      setStatus("connected");
      setError("");
    } catch (currentError) {
      const message =
        currentError?.message || "Could not read the CS:GO log.";

      if (
        message.includes("No CS:GO server log") ||
        message.includes("log folder was not found")
      ) {
        setStatus("waiting");
        setError(message);
      } else {
        setStatus("error");
        setError(message);
      }
    } finally {
      applyingRef.current = false;

      if (pendingRefreshRef.current && !pausedRef.current) {
        pendingRefreshRef.current = false;
        window.setTimeout(() => processLocalLog(true), 0);
      }
    }
  }, [updateServerStatus]);

  const connectLocalReader = useCallback(async () => {
    setStatus("connecting");
    setError("");

    try {
      const serverStatus = await getCsgoReaderStatus();
      updateServerStatus(serverStatus);
      setLocalReaderAvailable(true);

      if (serverStatus.hasLog) {
        await processLocalLog(true);
      } else {
        setStatus("waiting");
        setError(serverStatus.message || "Waiting for a CS:GO log.");
      }
    } catch (currentError) {
      setLocalReaderAvailable(false);
      setStatus("unavailable");
      setError(
        "Automatic CS:GO tracking is unavailable. Make sure the desktop companion is running and connected."
      );
    }
  }, [processLocalLog, updateServerStatus]);

  useEffect(() => {
    let disposed = false;
    let eventSource = null;

    async function start() {
      try {
        const serverStatus = await getCsgoReaderStatus();

        if (disposed) {
          return;
        }

        updateServerStatus(serverStatus);
        setLocalReaderAvailable(true);

        if (serverStatus.hasLog) {
          await processLocalLog(true);
        } else {
          setStatus("waiting");
          setError(serverStatus.message || "Waiting for a CS:GO log.");
        }

        eventSource = subscribeToCsgoLogChanges({
          onChange: (nextStatus) => {
            if (disposed) {
              return;
            }

            updateServerStatus(nextStatus);

            if (!pausedRef.current && nextStatus.hasLog) {
              processLocalLog();
            } else if (!pausedRef.current && !nextStatus.hasLog) {
              setStatus("waiting");
            }
          },
          onError: () => {
            if (!disposed && !pausedRef.current) {
              setStatus((currentStatus) =>
                currentStatus === "connected" ? "connected" : "waiting"
              );
            }
          },
        });
      } catch {
        if (!disposed) {
          setLocalReaderAvailable(false);
          setStatus("unavailable");
          setError(
            "Automatic CS:GO tracking is unavailable. Make sure the desktop companion is running and connected."
          );
        }
      }
    }

    start();

    return () => {
      disposed = true;
      eventSource?.close();
    };
  }, [processLocalLog, updateServerStatus]);

  useEffect(() => {
    if (
      !localReaderAvailable ||
      paused ||
      status === "snapshot" ||
      status === "unavailable"
    ) {
      return;
    }

    processLocalLog(true);
  }, [
    rosterSignature,
    localReaderAvailable,
    paused,
    status,
    processLocalLog,
  ]);

  const importSnapshot = useCallback(async (file) => {
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const snapshot = parseCsgoLog(text, matchRef.current);

      setDiagnostics(snapshot.diagnostics || {
        matchedPlayers: 0,
        totalPlayers: matchRef.current.players?.length || 0,
        matchedPlayerNames: [],
        unknownLogPlayers: [],
      });

      applySnapshotRef.current(snapshot, file.name);
      setGameOverDetected(false);
      gameOverArmedRef.current = false;
      setUpdateVersion((previousVersion) => previousVersion + 1);
      pausedRef.current = true;
      setPaused(true);
      setFileName(file.name);
      setLastUpdatedAt(new Date().toLocaleTimeString());
      setStatus("snapshot");
      setError("");
    } catch (currentError) {
      setStatus("error");
      setError(
        currentError?.message || "Could not import the log snapshot."
      );
    }
  }, []);

  const pause = useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
    setStatus("paused");
    setError("");
  }, []);

  const resume = useCallback(async () => {
    pausedRef.current = false;
    setPaused(false);
    await connectLocalReader();
  }, [connectLocalReader]);

  const setCustomLogDir = useCallback(async (directory) => {
    try {
      const serverStatus = await saveCsgoLogDirectory(directory);
      updateServerStatus(serverStatus);
      setLocalReaderAvailable(true);
      fileFingerprintRef.current = "";
      setPaused(false);
      pausedRef.current = false;

      if (serverStatus.hasLog) {
        await processLocalLog(true);
      } else {
        setStatus("waiting");
        setError(serverStatus.message || "Waiting for a CS:GO log.");
      }

      return true;
    } catch (currentError) {
      setStatus("error");
      setError(currentError?.message || "Could not save that log folder.");
      return false;
    }
  }, [processLocalLog, updateServerStatus]);

  const resetCustomLogDir = useCallback(async () => {
    try {
      const serverStatus = await resetCsgoLogDirectory();
      updateServerStatus(serverStatus);
      fileFingerprintRef.current = "";
      setPaused(false);
      pausedRef.current = false;

      if (serverStatus.hasLog) {
        await processLocalLog(true);
      } else {
        setStatus("waiting");
        setError(serverStatus.message || "Waiting for a CS:GO log.");
      }

      return true;
    } catch (currentError) {
      setStatus("error");
      setError(currentError?.message || "Could not reset log folder detection.");
      return false;
    }
  }, [processLocalLog, updateServerStatus]);

  return {
    connect: connectLocalReader,
    pause,
    resume,
    importSnapshot,
    refresh: () => processLocalLog(true),
    setCustomLogDir,
    resetCustomLogDir,
    fileName,
    logDir,
    pathSource,
    status,
    error,
    lastUpdatedAt,
    diagnostics,
    gameOverDetected,
    updateVersion,
    localReaderAvailable,
    gameControl,
    paused,
    companionInfo,
    connectionMode: csgoClientConnection.mode,
    isConnected: status === "connected",
    automaticTrackingEnabled:
      localReaderAvailable &&
      !paused &&
      ["connected", "waiting", "connecting"].includes(status),
  };
}
