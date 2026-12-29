import { useCallback, useEffect, useRef, useState } from "react";
import {
  getBackendHealth,
  putBackendLiveMatch,
  putBackendStateDelta,
  replaceBackendBackup,
} from "../services/backendClient";

const AUTO_SYNC_KEY = "csmtBackendAutoSyncEnabled";
const LIVE_SESSION_KEY = "csmtCurrentLiveSession";

function countBrowserData(backup) {
  const data = backup?.data || {};
  return (
    (data.matchHistory?.length || 0) +
    (data.teamDatabase?.length || 0) +
    (data.playerDatabase?.length || 0) +
    (data.tournamentHistory?.length || 0) +
    (data.tournament ? 1 : 0) +
    (data.testLab?.activeSeries?.matches?.length || 0) +
    (data.testLab?.seriesHistory || []).reduce(
      (sum, series) => sum + (series?.matches?.length || 0),
      0
    )
  );
}

function countDatabaseData(health) {
  const database = health?.database || {};
  return (
    Number(database.matches || 0) +
    Number(database.teams || 0) +
    Number(database.players || 0) +
    Number(database.tournaments || 0)
  );
}

function itemId(item, prefix, index) {
  const id = String(item?.id || "").trim();
  return id || `${prefix}-${index + 1}`;
}

function makeCollection(items, prefix) {
  const list = Array.isArray(items) ? items : [];
  const byId = new Map();
  list.forEach((item, index) => byId.set(itemId(item, prefix, index), item));
  return { list, byId };
}

function combinedTournaments(data) {
  const items = [];
  const indexById = new Map();
  (Array.isArray(data?.tournamentHistory) ? data.tournamentHistory : []).forEach((item, index) => {
    const id = itemId(item, "tournament", index);
    indexById.set(id, items.length);
    items.push(item);
  });
  if (data?.tournament) {
    const id = itemId(data.tournament, "tournament-active", 0);
    if (indexById.has(id)) {
      // A finished event's history entry also holds its awards and finish time.
      if (data.tournament.status !== "Completed") items[indexById.get(id)] = data.tournament;
    } else {
      items.push(data.tournament);
    }
  }
  return items;
}

function capturePersistentSnapshot(backup) {
  const data = backup?.data || {};
  return {
    collections: {
      matches: makeCollection(data.matchHistory, "match"),
      teams: makeCollection(data.teamDatabase, "team"),
      players: makeCollection(data.playerDatabase, "player"),
      tournaments: makeCollection(combinedTournaments(data), "tournament"),
    },
    activeTournamentId: String(data.tournament?.id || "").trim(),
    activeTournament: data.tournament || null,
    activeTournamentMatch: data.activeTournamentMatch || null,
    extras: {
      testLab: data.testLab || null,
      seasonStore: data.seasonStore || null,
      botProfileStore: data.botProfileStore || null,
      powerRankingSnapshots: data.powerRankingSnapshots || [],
    },
  };
}

function diffCollection(previous, current, { forceUpsert = false, replace = false } = {}) {
  const upsert = [];
  const remove = [];
  const previousById = previous?.byId || new Map();

  current.byId.forEach((item, id) => {
    if (forceUpsert || replace || !previousById.has(id) || previousById.get(id) !== item) {
      upsert.push(item);
    }
  });

  if (!replace) {
    previousById.forEach((_item, id) => {
      if (!current.byId.has(id)) remove.push(id);
    });
  }

  return { upsert, delete: remove };
}

function buildPersistentDelta(previousSnapshot, backup, {
  forceCollections = [],
  replaceCollections = [],
  forceExtras = false,
} = {}) {
  const previous = previousSnapshot || capturePersistentSnapshot({ data: {} });
  const current = capturePersistentSnapshot(backup);
  const forceSet = new Set(forceCollections);
  const replaceSet = new Set(replaceCollections);
  const collections = {};
  let hasChanges = false;

  for (const name of ["matches", "teams", "players", "tournaments"]) {
    const change = diffCollection(previous.collections[name], current.collections[name], {
      forceUpsert: forceSet.has(name),
      replace: replaceSet.has(name),
    });
    if (change.upsert.length || change.delete.length || replaceSet.has(name)) {
      collections[name] = change;
      hasChanges = true;
    }
  }

  const extras = {};
  for (const key of ["testLab", "seasonStore", "botProfileStore", "powerRankingSnapshots"]) {
    if (forceExtras || previous.extras[key] !== current.extras[key]) {
      extras[key] = current.extras[key];
      hasChanges = true;
    }
  }

  const activeTournamentChanged =
    previous.activeTournamentId !== current.activeTournamentId ||
    previous.activeTournament !== current.activeTournament;
  const activeTournamentMatchChanged =
    previous.activeTournamentMatch !== current.activeTournamentMatch;

  if (activeTournamentChanged || activeTournamentMatchChanged) hasChanges = true;

  return {
    currentSnapshot: current,
    hasChanges,
    activeTournamentChanged,
    data: {
      collections,
      replaceCollections: [...replaceSet],
      activeTournamentId: current.activeTournamentId || null,
      ...(activeTournamentMatchChanged || forceExtras
        ? { activeTournamentMatch: current.activeTournamentMatch }
        : {}),
      ...(Object.keys(extras).length ? { extras } : {}),
    },
  };
}

function makeConflictError() {
  const error = new Error("Database changed in another session. Reload Admin before continuing.");
  error.status = 409;
  return error;
}

function makeLiveSignature(match, currentRoundIndex, isLivePage) {
  if (!isLivePage || !match) return "";
  return JSON.stringify({ match, currentRoundIndex });
}

function getStoredLiveSession(sessionKey) {
  try {
    const stored = JSON.parse(localStorage.getItem(LIVE_SESSION_KEY) || "null");
    if (stored?.key === sessionKey && stored?.id) return stored;
  } catch {
    localStorage.removeItem(LIVE_SESSION_KEY);
  }
  return null;
}

function saveLiveSession(session) {
  try {
    localStorage.setItem(LIVE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Hosted live state is durable on the backend; this key is only a resume hint.
  }
}

export function useBackendSync({
  backup,
  match,
  currentRoundIndex,
  isLivePage,
  authoritativeBackend = false,
  initialServerRevision = null,
  forceInitialPersistentSync = false,
}) {
  const [enabled, setEnabledState] = useState(() => {
    const stored = localStorage.getItem(AUTO_SYNC_KEY);
    return stored !== "false";
  });
  const [status, setStatus] = useState({
    state: "checking",
    lastSyncedAt: null,
    lastLiveAt: null,
    error: "",
    needsRestore: false,
    liveSessionId: null,
  });

  const backupRef = useRef(backup);
  const matchRef = useRef(match);
  const roundIndexRef = useRef(currentRoundIndex);
  const livePageRef = useRef(isLivePage);
  const initializedRef = useRef(false);
  const writeQueueRef = useRef(Promise.resolve());
  // What the server is known to hold. It starts as the data this page loaded and
  // only moves forward when the server confirms a save, so repairs made while
  // loading and edits made while offline are always still sent.
  const [loadedSnapshot] = useState(() => authoritativeBackend ? capturePersistentSnapshot(backup) : null);
  const lastSnapshotRef = useRef(loadedSnapshot);
  const revisionRef = useRef(null);
  const syncBlockedRef = useRef(false);
  const initialReplaceDoneRef = useRef(false);
  const lastLiveSignatureRef = useRef("");
  const sessionRef = useRef({ key: "", id: "" });

  backupRef.current = backup;
  matchRef.current = match;
  roundIndexRef.current = currentRoundIndex;
  livePageRef.current = isLivePage;

  const data = backup?.data || {};
  const matchHistoryRef = data.matchHistory;
  const teamDatabaseRef = data.teamDatabase;
  const playerDatabaseRef = data.playerDatabase;
  const tournamentRef = data.tournament;
  const tournamentHistoryRef = data.tournamentHistory;
  const activeTournamentMatchRef = data.activeTournamentMatch;
  const testLabRef = data.testLab;
  const seasonStoreRef = data.seasonStore;
  const botProfileStoreRef = data.botProfileStore;
  const powerRankingSnapshotsRef = data.powerRankingSnapshots;
  const liveSignature = makeLiveSignature(match, currentRoundIndex, isLivePage);

  const enqueueStateDelta = useCallback((options = {}, backupOverride = null) => {
    const run = async () => {
      if (syncBlockedRef.current) throw makeConflictError();
      const targetBackup = backupOverride || backupRef.current;
      const pending = buildPersistentDelta(lastSnapshotRef.current, targetBackup, options);
      if (!pending.hasChanges) return null;

      const result = await putBackendStateDelta(pending.data, revisionRef.current);
      revisionRef.current = Number(result?.revision ?? result?.stats?.stateRevision ?? revisionRef.current) || 0;
      lastSnapshotRef.current = pending.currentSnapshot;
      return result;
    };

    const queued = writeQueueRef.current.catch(() => null).then(run);
    writeQueueRef.current = queued.catch(() => null);
    return queued;
  }, []);

  const enqueueBackupReplace = useCallback((backupToSync) => {
    const run = () => replaceBackendBackup(backupToSync);
    const queued = writeQueueRef.current.catch(() => null).then(run);
    writeQueueRef.current = queued.catch(() => null);
    return queued;
  }, []);

  const setEnabled = useCallback((nextValue) => {
    const next = Boolean(nextValue);
    localStorage.setItem(AUTO_SYNC_KEY, String(next));
    setEnabledState(next);
    if (!next) {
      setStatus((previous) => ({
        ...previous,
        state: "paused",
        error: "",
        needsRestore: false,
      }));
    }
  }, []);

  const handleSyncError = useCallback((error, fallbackMessage) => {
    if (error?.status === 409) {
      syncBlockedRef.current = true;
      setStatus((previous) => ({
        ...previous,
        state: "conflict",
        error: error?.message || "Database changed in another session. Reload Admin before continuing.",
      }));
      return;
    }
    setStatus((previous) => ({
      ...previous,
      state: "offline",
      error: error?.message || fallbackMessage,
    }));
  }, []);

  const initialize = useCallback(async () => {
    if (!enabled) return null;
    try {
      const health = await getBackendHealth();
      const browserCount = countBrowserData(backupRef.current);
      const databaseCount = countDatabaseData(health);
      const bootstrapRevision = Number(initialServerRevision);
      if (!authoritativeBackend || revisionRef.current === null) {
        revisionRef.current = authoritativeBackend && Number.isInteger(bootstrapRevision) && bootstrapRevision >= 0
          ? bootstrapRevision
          : Number(health?.database?.stateRevision || 0) || 0;
      }

      if (authoritativeBackend) {
        const firstSync = forceInitialPersistentSync && !initialReplaceDoneRef.current;
        const result = await enqueueStateDelta(firstSync ? {
          forceCollections: ["teams", "players"],
          replaceCollections: ["teams", "players"],
        } : {});
        initialReplaceDoneRef.current = true;
        initializedRef.current = true;

        setStatus({
          state: "synced",
          lastSyncedAt: result?.updatedAt || health?.database?.lastSyncedAt || null,
          lastLiveAt: health?.database?.liveMatchUpdatedAt || null,
          error: "",
          needsRestore: false,
        });
        return health;
      }

      if (browserCount === 0 && databaseCount > 0) {
        initializedRef.current = true;
        setStatus({
          state: "needs-restore",
          lastSyncedAt: health?.database?.lastSyncedAt || null,
          lastLiveAt: health?.database?.liveMatchUpdatedAt || null,
          error: "Database has data but this browser is empty.",
          needsRestore: true,
        });
        return health;
      }

      const result = await enqueueBackupReplace(backupRef.current);
      revisionRef.current = Number(result?.revision ?? result?.stats?.stateRevision ?? revisionRef.current) || 0;
      lastSnapshotRef.current = capturePersistentSnapshot(backupRef.current);
      initializedRef.current = true;
      setStatus({
        state: "synced",
        lastSyncedAt: result?.stats?.lastSyncedAt || new Date().toISOString(),
        lastLiveAt: result?.stats?.liveMatchUpdatedAt || null,
        error: "",
        needsRestore: false,
      });
      return health;
    } catch (error) {
      handleSyncError(error, "Backend is offline.");
      return null;
    }
  }, [authoritativeBackend, enabled, enqueueBackupReplace, enqueueStateDelta, forceInitialPersistentSync, handleSyncError, initialServerRevision]);

  useEffect(() => {
    initializedRef.current = false;
    if (!authoritativeBackend) lastSnapshotRef.current = null;
    if (enabled) initialize();
  }, [authoritativeBackend, enabled, initialize]);

  useEffect(() => {
    if (!enabled) return undefined;
    const intervalId = window.setInterval(async () => {
      if (status.state !== "offline") return;
      await initialize();
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [enabled, initialize, status.state]);

  useEffect(() => {
    if (!enabled || !status.needsRestore) return;
    if (countBrowserData(backup) > 0) initialize();
  }, [backup, enabled, initialize, status.needsRestore]);

  useEffect(() => {
    if (!enabled || !initializedRef.current || status.needsRestore || syncBlockedRef.current) {
      return undefined;
    }

    const previous = lastSnapshotRef.current;
    const activeChanged =
      previous?.activeTournamentId !== String(backupRef.current?.data?.tournament?.id || "").trim() ||
      previous?.activeTournament !== backupRef.current?.data?.tournament ||
      previous?.activeTournamentMatch !== backupRef.current?.data?.activeTournamentMatch;

    const timeoutId = window.setTimeout(async () => {
      setStatus((previousStatus) => ({ ...previousStatus, state: "syncing", error: "" }));
      try {
        const result = await enqueueStateDelta();
        setStatus((previousStatus) => ({
          ...previousStatus,
          state: "synced",
          lastSyncedAt: result?.updatedAt || previousStatus.lastSyncedAt || new Date().toISOString(),
          error: "",
          needsRestore: false,
        }));
      } catch (error) {
        handleSyncError(error, "Automatic database sync failed.");
      }
    }, activeChanged ? 0 : 750);

    return () => window.clearTimeout(timeoutId);
  }, [
    enabled,
    enqueueStateDelta,
    handleSyncError,
    matchHistoryRef,
    teamDatabaseRef,
    playerDatabaseRef,
    tournamentRef,
    tournamentHistoryRef,
    activeTournamentMatchRef,
    testLabRef,
    seasonStoreRef,
    botProfileStoreRef,
    powerRankingSnapshotsRef,
    status.needsRestore,
  ]);

  useEffect(() => {
    if (!enabled || !initializedRef.current || status.needsRestore) return undefined;
    if (!isLivePage || !match || !liveSignature) return undefined;
    if (liveSignature === lastLiveSignatureRef.current) return undefined;

    const timeoutId = window.setTimeout(async () => {
      const teams = matchRef.current?.teams || [];
      const sessionKey = matchRef.current?.liveSessionToken || JSON.stringify({
        matchName: matchRef.current?.matchName || "",
        map: matchRef.current?.map || "",
        team1: teams[0]?.name || "",
        team2: teams[1]?.name || "",
      });

      if (sessionRef.current.key !== sessionKey) {
        const preferredId = String(matchRef.current?.liveSessionToken || "").trim();
        const storedSession = getStoredLiveSession(sessionKey);
        sessionRef.current = preferredId
          ? { key: sessionKey, id: preferredId }
          : storedSession || { key: sessionKey, id: crypto.randomUUID() };
        saveLiveSession(sessionRef.current);
      }

      const team1Score = (matchRef.current?.rounds || []).filter(
        (round) => round.winnerTeamId === "team-1"
      ).length;
      const team2Score = (matchRef.current?.rounds || []).filter(
        (round) => round.winnerTeamId === "team-2"
      ).length;

      const payload = {
        kind: "cs-match-tracker-live-match",
        version: 1,
        sessionId: sessionRef.current.id,
        status: matchRef.current?.logTracking?.gameOver ? "completed" : "live",
        updatedAt: new Date().toISOString(),
        currentRoundIndex: roundIndexRef.current,
        score: { team1: team1Score, team2: team2Score },
        match: structuredClone(matchRef.current),
      };

      try {
        const result = await putBackendLiveMatch(payload);
        lastLiveSignatureRef.current = makeLiveSignature(
          matchRef.current,
          roundIndexRef.current,
          livePageRef.current
        );
        setStatus((previous) => ({
          ...previous,
          // A working live relay does not prove earlier saves were stored;
          // the offline retry confirms that itself.
          lastLiveAt: result?.updatedAt || payload.updatedAt,
          liveSessionId: payload.sessionId,
        }));
      } catch (error) {
        setStatus((previous) => previous.state === "conflict" ? previous : ({
          ...previous,
          state: "offline",
          error: error?.message || "Live match relay failed.",
        }));
      }
    }, 200);

    return () => window.clearTimeout(timeoutId);
  }, [enabled, isLivePage, liveSignature, match, status.needsRestore]);

  const syncBackupNow = useCallback(async (backupOverride = null) => {
    if (!enabled || status.needsRestore) return null;
    const backupToSync = backupOverride || backupRef.current;
    if (!backupToSync) return null;

    setStatus((previous) => ({ ...previous, state: "syncing", error: "" }));
    try {
      // The legacy explicit Data Center "Push Browser → Database" action used
      // to be the whole-database replacement path. Hosted Admin now avoids that
      // replacement because it may be working from compact historical match objects.
      // Never use those to replace the whole SQLite database. Explicit
      // in-app repairs are persisted as revision-guarded deltas; the streamed
      // Data Center restore endpoint is the only scalable full replacement.
      const writeResult = authoritativeBackend
        ? await enqueueStateDelta({}, backupToSync)
        : await enqueueBackupReplace(backupToSync);
      const result = authoritativeBackend && !writeResult
        ? { ok: true, noChanges: true, revision: revisionRef.current }
        : writeResult;
      revisionRef.current = Number(result?.revision ?? result?.stats?.stateRevision ?? revisionRef.current) || 0;
      if (!authoritativeBackend) lastSnapshotRef.current = capturePersistentSnapshot(backupToSync);
      setStatus((previous) => ({
        ...previous,
        state: "synced",
        lastSyncedAt: result?.stats?.lastSyncedAt || new Date().toISOString(),
        error: "",
        needsRestore: false,
      }));
      return result;
    } catch (error) {
      handleSyncError(error, "Immediate database sync failed.");
      return null;
    }
  }, [authoritativeBackend, enabled, enqueueBackupReplace, enqueueStateDelta, handleSyncError, status.needsRestore]);

  const completeLiveSession = useCallback(async () => {
    if (!enabled || !sessionRef.current.id || !matchRef.current) return null;

    const team1Score = (matchRef.current.rounds || []).filter(
      (round) => round.winnerTeamId === "team-1"
    ).length;
    const team2Score = (matchRef.current.rounds || []).filter(
      (round) => round.winnerTeamId === "team-2"
    ).length;

    const payload = {
      kind: "cs-match-tracker-live-match",
      version: 1,
      sessionId: sessionRef.current.id,
      status: "completed",
      updatedAt: new Date().toISOString(),
      currentRoundIndex: roundIndexRef.current,
      score: { team1: team1Score, team2: team2Score },
      match: structuredClone(matchRef.current),
    };

    try {
      const result = await putBackendLiveMatch(payload);
      setStatus((previous) => ({
        ...previous,
        lastLiveAt: result?.updatedAt || payload.updatedAt,
        liveSessionId: payload.sessionId,
      }));
      return result;
    } catch (error) {
      setStatus((previous) => previous.state === "conflict" ? previous : ({
        ...previous,
        state: "offline",
        error: error?.message || "Could not finalize the spectator session.",
      }));
      return null;
    }
  }, [enabled]);

  return {
    enabled,
    setEnabled,
    status,
    recheck: initialize,
    syncBackupNow,
    completeLiveSession,
  };
}
