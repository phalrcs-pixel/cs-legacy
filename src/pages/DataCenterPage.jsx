import RawLogArchivePanel from '../components/RawLogArchivePanel.jsx';
import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeDataIntegrity } from "../utils/dataPortability";
import {
  backendConnection,
  getBackendBackup,
  getBackendBackupStreamUrl,
  getBackendHealth,
  replaceBackendBackup,
  restoreBackendBackupStream,
  runBackendStorageCleanup,
} from "../services/backendClient";

function downloadJson(fileName, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function readJsonFile(file) {
  if (!file) return null;
  const text = await file.text();
  return JSON.parse(text);
}


function formatAge(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return "Never";
  const seconds = Math.max(0, Math.floor(Number(ms) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m ago`;
}

function ageFrom(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.max(0, Date.now() - time) : null;
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const amount = bytes / (1024 ** index);
  return `${amount >= 100 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

function storageHealthClass(level) {
  if (level === "healthy") return "good";
  if (level === "warning" || level === "high") return "warn";
  if (level === "critical") return "bad";
  return "";
}

function safeFileName(value) {
  return (
    String(value || "export")
      .trim()
      .replace(/[^a-z0-9-_]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "export"
  );
}

function DataCenterPage({
  setPage,
  matchHistory,
  teamDatabase,
  playerDatabase,
  tournament,
  tournamentHistory,
  onImportMatch,
  onImportTournament,
  onCreateTournamentExport,
  onCreateFullBackup,
  onRestoreFullBackup,
  backendSync,
}) {
  const matchInputRef = useRef(null);
  const tournamentInputRef = useRef(null);
  const backupInputRef = useRef(null);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("info");
  const [selectedTournamentId, setSelectedTournamentId] = useState(
    tournament?.id || tournamentHistory?.[0]?.id || ""
  );
  const [backendStatus, setBackendStatus] = useState({
    state: "checking",
    details: null,
    error: "",
  });
  const [backendBusy, setBackendBusy] = useState(false);
  const [backupProgress, setBackupProgress] = useState(null);
  const [lastCleanup, setLastCleanup] = useState(null);

  async function refreshBackendStatus() {
    setBackendStatus((previous) => ({ ...previous, state: "checking", error: "" }));
    try {
      const details = await getBackendHealth();
      setBackendStatus({ state: "connected", details, error: "" });
      return details;
    } catch (error) {
      setBackendStatus({
        state: "offline",
        details: null,
        error: error.message || "Backend is offline.",
      });
      return null;
    }
  }

  useEffect(() => {
    refreshBackendStatus();
    const intervalId = window.setInterval(refreshBackendStatus, 3000);
    return () => window.clearInterval(intervalId);
  }, []);

  const integrity = useMemo(
    () =>
      analyzeDataIntegrity({
        matchHistory,
        teamDatabase,
        playerDatabase,
        tournament,
        tournamentHistory,
      }),
    [matchHistory, teamDatabase, playerDatabase, tournament, tournamentHistory]
  );

  const tournaments = useMemo(() => {
    const byId = new Map();
    if (tournament?.id) byId.set(tournament.id, tournament);
    (tournamentHistory || []).forEach((item) => {
      if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
    });
    return [...byId.values()];
  }, [tournament, tournamentHistory]);

  function showMessage(text, type = "info") {
    setMessage(text);
    setMessageType(type);
  }

  async function handleMatchImport(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const payload = await readJsonFile(file);
      const result = onImportMatch(payload);
      showMessage(
        result.imported
          ? `Imported ${result.name}.`
          : `Skipped ${result.name}: that match is already in your history.`,
        result.imported ? "success" : "warning"
      );
    } catch (error) {
      showMessage(error.message || "Could not import that match.", "error");
    }
  }

  async function handleTournamentImport(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const payload = await readJsonFile(file);
      const result = onImportTournament(payload);
      showMessage(
        `${result.tournamentImported ? "Imported tournament" : "Tournament already existed"}. ` +
          `${result.matchesImported} match(es) added, ${result.matchesSkipped} duplicate match(es) skipped.`,
        result.tournamentImported || result.matchesImported > 0
          ? "success"
          : "warning"
      );
    } catch (error) {
      showMessage(error.message || "Could not import that tournament.", "error");
    }
  }

  async function handleRestore(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const isStreamBackup = /\.ndjson$/i.test(file.name) || file.type === "application/x-ndjson";

    if (isStreamBackup && backendStatus.state === "connected") {
      const confirmed = window.confirm(
        "Restore this streamed backup directly into the backend database? The restore is atomic: the current database is kept if validation fails."
      );
      if (!confirmed) return;

      setBackendBusy(true);
      setBackupProgress({ uploadedBytes: 0, totalBytes: file.size });
      try {
        const result = await restoreBackendBackupStream(file, {
          onProgress: setBackupProgress,
        });
        showMessage(
          `Streamed backup restored: ${result.stats?.matches ?? result.counts?.matches ?? 0} matches, ${result.stats?.teams ?? result.counts?.teams ?? 0} teams, ${result.stats?.players ?? result.counts?.players ?? 0} players. Reloading Admin…`,
          "success"
        );
        await refreshBackendStatus();
        window.setTimeout(() => window.location.reload(), 700);
      } catch (error) {
        showMessage(error.message || "Could not restore that streamed backup.", "error");
      } finally {
        setBackendBusy(false);
        setBackupProgress(null);
      }
      return;
    }

    try {
      const payload = await readJsonFile(file);
      if(backendStatus.state === 'connected' && Array.isArray(payload.rawLogArchives)){
        if(!window.confirm('Restore this backup, including its saved CS:GO logs?'))return;
        setBackendBusy(true);
        try{await replaceBackendBackup(payload);showMessage('Backup and saved logs restored. Reloading Admin…','success');window.setTimeout(()=>window.location.reload(),700);}
        finally{setBackendBusy(false);}
        return;
      }
      const confirmed = window.confirm(
        "Restore this legacy JSON backup? This replaces the tracker data currently stored in this browser."
      );
      if (!confirmed) return;
      const result = onRestoreFullBackup(payload);
      showMessage(
        `Backup restored: ${result.matches} matches, ${result.teams} teams, ${result.players} players, ${result.tournaments} completed tournaments.`,
        "success"
      );
    } catch (error) {
      showMessage(error.message || "Could not restore that backup.", "error");
    }
  }

  function exportSelectedTournament() {
    if (!selectedTournamentId) {
      showMessage("Choose a tournament first.", "warning");
      return;
    }

    try {
      const result = onCreateTournamentExport(selectedTournamentId);
      downloadJson(
        `${safeFileName(result.tournament.name)}-tournament.json`,
        result.payload
      );
      showMessage(
        `Exported ${result.tournament.name} with ${result.matchCount} linked match(es).`,
        "success"
      );
    } catch (error) {
      showMessage(error.message || "Could not export that tournament.", "error");
    }
  }

  function exportBackup() {
    if (backendStatus.state === "connected" && backendConnection.sameOrigin) {
      const anchor = document.createElement("a");
      anchor.href = getBackendBackupStreamUrl();
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      showMessage("Streaming full database backup started. This format stays memory-safe as Match History grows.", "success");
      return;
    }

    const payload = onCreateFullBackup();
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(`cs-legacy-backup-${stamp}.json`, payload);
    showMessage("Full tracker backup exported.", "success");
  }

  async function pushBrowserToDatabase() {
    const hosted = backendConnection.isRemote;
    const confirmed = window.confirm(
      hosted
        ? "Force-sync the current Admin changes to the backend? Historical match detail already stored in SQLite will be preserved."
        : "Copy all tracker data from this browser into the backend database? The database contents will be replaced."
    );
    if (!confirmed) return;

    setBackendBusy(true);
    try {
      const payload = onCreateFullBackup();
      const result = hosted
        ? await backendSync?.syncBackupNow?.(payload)
        : await replaceBackendBackup(payload);
      if (hosted && !result) throw new Error("Backend did not confirm the sync.");
      await refreshBackendStatus();
      await backendSync?.recheck?.();
      const stats = result?.stats || backendStatus.details?.database || {};
      showMessage(
        `Database updated: ${stats.matches ?? matchHistory.length} matches, ${stats.teams ?? teamDatabase.length} teams, ${stats.players ?? playerDatabase.length} players.`,
        "success"
      );
    } catch (error) {
      showMessage(error.message || "Could not write to the database.", "error");
    } finally {
      setBackendBusy(false);
    }
  }

  async function cleanSafeOldData() {
    const confirmed = window.confirm(
      "Run safe storage cleanup? Match History, teams, players, tournaments, the current live match, and recovery sessions that are not yet safely stored will be preserved."
    );
    if (!confirmed) return;

    setBackendBusy(true);
    try {
      const result = await runBackendStorageCleanup();
      setLastCleanup(result);
      const backupCount = Number(result?.backups?.removedCount || 0);
      const sessionCount = Number(result?.liveSessions?.deletedCount || 0);
      const freed = Number(result?.backups?.freedBytes || 0) + Number(result?.liveSessions?.freedPayloadBytes || 0);
      await refreshBackendStatus();
      showMessage(
        `Safe cleanup finished: removed ${backupCount} old backup/temp file(s) and ${sessionCount} redundant live session(s). Approximately ${formatBytes(freed)} of tracked recovery data was released, and the SQLite WAL was checkpointed.`,
        "success"
      );
    } catch (error) {
      showMessage(error.message || "Could not run storage cleanup.", "error");
    } finally {
      setBackendBusy(false);
    }
  }

  async function pullDatabaseToBrowser() {
    const confirmed = window.confirm(
      "Load the database into this browser? This replaces the tracker data currently stored in the browser."
    );
    if (!confirmed) return;

    setBackendBusy(true);
    try {
      const payload = await getBackendBackup();
      const result = onRestoreFullBackup(payload);
      await refreshBackendStatus();
      await backendSync?.recheck?.();
      showMessage(
        `Database loaded: ${result.matches} matches, ${result.teams} teams, ${result.players} players, ${result.tournaments} completed tournaments.`,
        "success"
      );
    } catch (error) {
      showMessage(error.message || "Could not load from the database.", "error");
    } finally {
      setBackendBusy(false);
    }
  }

  return (
    <section className="data-center-page">
      <div className="data-center-top-bar">
        <button type="button" onClick={() => setPage("home")}>← Home</button>
      </div>

      <header className="data-center-hero">
        <span>DATA & PORTABILITY</span>
        <h1>Data Center</h1>
        <p>Move matches safely, back up the whole tracker, and check saved data for problems.</p>
      </header>

      {message && (
        <div className={`data-center-message ${messageType}`}>{message}</div>
      )}

      <RawLogArchivePanel />

      <section className="backend-database-panel">
        <div className="backend-database-heading">
          <div>
            <span className="data-center-kicker">{backendConnection.isRemote ? "HOSTED BACKEND · API V1" : "LOCAL BACKEND · API V1"}</span>
            <h2>Backend Database</h2>
            <p>
              {backendConnection.isRemote
                ? "This tracker is connected to the hosted database used by the public spectator website. Your browser remains the match-control workspace."
                : "This local backend keeps a durable SQLite copy while the tracker continues to work from browser storage."}
            </p>
          </div>
          <strong className={`backend-status ${backendStatus.state}`}>
            {backendStatus.state === "connected"
              ? "● Connected"
              : backendStatus.state === "checking"
                ? "● Checking"
                : "○ Offline"}
          </strong>
        </div>

        <div className="backend-database-meta">
          <div><span>Backend</span><strong>{backendConnection.origin}</strong></div>
          <div><span>Matches</span><strong>{backendStatus.details?.database?.matches ?? "—"}</strong></div>
          <div><span>Players</span><strong>{backendStatus.details?.database?.players ?? "—"}</strong></div>
          <div><span>Teams</span><strong>{backendStatus.details?.database?.teams ?? "—"}</strong></div>
          <div><span>Tournaments</span><strong>{backendStatus.details?.database?.tournaments ?? "—"}</strong></div>
          <div><span>Last synced</span><strong>{backendStatus.details?.database?.lastSyncedAt ? new Date(backendStatus.details.database.lastSyncedAt).toLocaleString() : "Never"}</strong></div>
          <div><span>Auto sync</span><strong>{backendSync?.enabled ? (backendSync.status.state === "syncing" ? "Syncing…" : "On") : "Off"}</strong></div>
          <div><span>Live relay</span><strong>{backendStatus.details?.database?.hasLiveMatch ? "Active" : "Waiting"}</strong></div>
          <div><span>Live updated</span><strong>{backendStatus.details?.database?.liveMatchUpdatedAt ? new Date(backendStatus.details.database.liveMatchUpdatedAt).toLocaleTimeString() : "Never"}</strong></div>
          <div><span>Desktop companion</span><strong>{backendStatus.details?.database?.hasCompanionRelay ? "Connected recently" : "Waiting"}</strong></div>
          <div><span>Companion check-in</span><strong>{backendStatus.details?.database?.companionUpdatedAt ? new Date(backendStatus.details.database.companionUpdatedAt).toLocaleTimeString() : "Never"}</strong></div>
        </div>

        {backendStatus.state === "offline" && (
          <p className="backend-offline-help">
            {backendConnection.sameOrigin && !["localhost", "127.0.0.1"].includes(window.location.hostname) ? (
              <>The hosted backend is unavailable. Check the Railway deployment/status page, then reload this admin page.</>
            ) : backendConnection.isRemote ? (
              <>Check your hosted backend configuration, then reconnect the producer/companion.</>
            ) : (
              <>Start the full local stack with <code>npm run dev:full</code>. Your existing <code>npm run dev</code> mode still works without the database.</>
            )}
          </p>
        )}

        {backendStatus.state === "connected" && (
          <section className="system-health-v17">
            <div className="system-health-heading-v17">
              <h3>System Status</h3>
              <span>Production health at a glance</span>
            </div>
            <div className="system-health-grid-v17">
              <div className={`system-health-item-v17 ${backendStatus.details?.companion?.online ? "good" : "bad"}`}>
                <span>Desktop Companion</span>
                <strong>{backendStatus.details?.companion?.online ? `Online · ${formatAge(backendStatus.details.companion.ageMs)}` : "Offline"}</strong>
              </div>
              <div className={`system-health-item-v17 ${backendStatus.details?.companion?.hasLog ? (ageFrom(backendStatus.details.companion.modifiedAt) > 300000 ? "warn" : "good") : "warn"}`}>
                <span>CS:GO Log</span>
                <strong>{backendStatus.details?.companion?.hasLog ? `${backendStatus.details.companion.fileName || "Detected"} · ${formatAge(ageFrom(backendStatus.details.companion.modifiedAt))}` : "Waiting for log"}</strong>
              </div>
              <div className={`system-health-item-v17 ${backendStatus.details?.database?.hasLiveMatch ? "good" : ""}`}>
                <span>Live Broadcast</span>
                <strong>{backendStatus.details?.database?.hasLiveMatch ? `Active · ${backendStatus.details?.spectators?.connections || 0} watching · ${formatAge(ageFrom(backendStatus.details.database.liveMatchUpdatedAt))}` : "Waiting"}</strong>
              </div>
              <div className={`system-health-item-v17 ${backendSync?.enabled ? "good" : "warn"}`}>
                <span>Database Sync</span>
                <strong>{backendSync?.enabled ? (backendSync.status.state === "syncing" ? "Syncing…" : "Automatic") : "Paused"}</strong>
              </div>
              <div className={`system-health-item-v17 ${backendStatus.details?.backups?.lastError ? "bad" : backendStatus.details?.backups?.lastBackupAt ? "good" : "warn"}`}>
                <span>Automatic Backup</span>
                <strong>{backendStatus.details?.backups?.lastError ? "Backup error" : backendStatus.details?.backups?.lastBackupAt ? `${formatAge(ageFrom(backendStatus.details.backups.lastBackupAt))} · ${backendStatus.details.backups.count || 0}/${backendStatus.details.backups.retention || 5} saved` : "Starting"}</strong>
              </div>
              <div className={`system-health-item-v17 ${storageHealthClass(backendStatus.details?.storage?.level)}`}>
                <span>Railway Storage</span>
                <strong>{backendStatus.details?.storage?.volumeUsedPercent != null ? `${backendStatus.details.storage.volumeUsedPercent.toFixed(1)}% used · ${formatBytes(backendStatus.details.storage.volumeFreeBytes)} free` : `${formatBytes((backendStatus.details?.storage?.sqliteFilesBytes || 0) + (backendStatus.details?.storage?.backupBytes || 0))} tracked`}</strong>
              </div>
              <div className="system-health-item-v17 good">
                <span>Cloud API</span>
                <strong>Healthy</strong>
              </div>
            </div>
          </section>
        )}

        {backendSync?.status?.needsRestore && (
          <p className="backend-offline-help">
            The database already has saved data while this browser is empty, so automatic sync is paused to protect the database. Use <strong>Database → Browser</strong> once to restore it.
          </p>
        )}

        {backendSync?.enabled && backendStatus.state === "connected" && !backendSync?.status?.needsRestore && (
          <p className="backend-auto-sync-help">
            Automatic sync is on. Saved matches, teams, players, tournaments, and live match updates are sent to the backend automatically. The manual copy buttons remain available for recovery.
          </p>
        )}

        <div className="data-center-card-actions">
          <button
            type="button"
            onClick={() => backendSync?.setEnabled?.(!backendSync?.enabled)}
            disabled={backendBusy}
          >
            Auto Sync: {backendSync?.enabled ? "On" : "Off"}
          </button>
          <button type="button" onClick={refreshBackendStatus} disabled={backendBusy}>
            Recheck Connection
          </button>
          <button
            type="button"
            onClick={pushBrowserToDatabase}
            disabled={backendBusy || backendStatus.state !== "connected"}
          >
            {backendConnection.isRemote ? "Sync Browser Changes" : "Browser → Database"}
          </button>
          <button
            type="button"
            onClick={pullDatabaseToBrowser}
            disabled={backendBusy || backendStatus.state !== "connected"}
          >
            Database → Browser
          </button>
        </div>
      </section>

      <section className="data-center-grid">
        {backendStatus.state === "connected" && (
          <article className="data-center-card data-center-card-wide storage-health-card-v212">
            <span className="data-center-kicker">STORAGE & RELIABILITY · V21.3</span>
            <div className="storage-health-heading-v212">
              <div>
                <h2>Persistent Storage</h2>
                <p>
                  Match History, players, teams, tournaments, and the current live match are never removed by automatic cleanup. Only redundant recovery copies are eligible.
                </p>
              </div>
              <strong className={`storage-health-badge-v212 ${storageHealthClass(backendStatus.details?.storage?.level)}`}>
                {backendStatus.details?.storage?.level === "healthy" ? "Healthy" : backendStatus.details?.storage?.level === "critical" ? "Critical" : backendStatus.details?.storage?.level === "high" ? "High usage" : backendStatus.details?.storage?.level === "warning" ? "Getting high" : "Monitoring"}
              </strong>
            </div>

            <div className="storage-metrics-grid-v212">
              <div><span>Volume used</span><strong>{backendStatus.details?.storage?.volumeUsedPercent != null ? `${backendStatus.details.storage.volumeUsedPercent.toFixed(1)}%` : "—"}</strong></div>
              <div><span>Volume free</span><strong>{formatBytes(backendStatus.details?.storage?.volumeFreeBytes)}</strong></div>
              <div><span>SQLite DB</span><strong>{formatBytes(backendStatus.details?.storage?.databaseBytes)}</strong></div>
              <div><span>SQLite WAL</span><strong>{formatBytes(backendStatus.details?.storage?.walBytes)}</strong></div>
              <div><span>Automatic backups</span><strong>{formatBytes(backendStatus.details?.storage?.backupBytes)} · {backendStatus.details?.backups?.count || 0}/{backendStatus.details?.backups?.retention || 5}</strong></div>
              <div><span>Live sessions</span><strong>{backendStatus.details?.storage?.liveSessionCount || 0} · {formatBytes(backendStatus.details?.storage?.liveSessionBytes)}</strong></div>
            </div>

            <p className="storage-policy-v212">
              Automatic recovery snapshots are gzip-compressed and retained as 5 recent + 7 daily + 8 weekly checkpoints. The newest 12 live-session recovery copies are also kept. Older competitive sessions are deleted only after detailed Match History is verified; completed rating-safe Test Lab sessions can be pruned after they fall outside that protected recovery window.
            </p>
            {lastCleanup && (
              <div className="storage-cleanup-log-v212">
                <strong>Last manual cleanup</strong>
                <span>{new Date(lastCleanup.at).toLocaleString()}</span>
                {(lastCleanup.backups?.removed || []).length > 0 && (
                  <div>
                    <small>Removed backup/temp files</small>
                    <code>{lastCleanup.backups.removed.map((item) => item.name).join(", ")}</code>
                  </div>
                )}
                {(lastCleanup.liveSessions?.deleted || []).length > 0 && (
                  <div>
                    <small>Removed verified live-session copies</small>
                    <code>{lastCleanup.liveSessions.deleted.map((item) => item.sessionId).join(", ")}</code>
                  </div>
                )}
                {(lastCleanup.backups?.removed || []).length === 0 && (lastCleanup.liveSessions?.deleted || []).length === 0 && (
                  <div><small>No redundant files or sessions needed removal. WAL maintenance still ran.</small></div>
                )}
              </div>
            )}
            <div className="data-center-card-actions">
              <button type="button" onClick={cleanSafeOldData} disabled={backendBusy}>
                {backendBusy ? "Working…" : "Clean Safe Old Data"}
              </button>
              <button type="button" onClick={refreshBackendStatus} disabled={backendBusy}>Refresh Storage</button>
            </div>
          </article>
        )}

        <article className="data-center-card">
          <span className="data-center-kicker">MATCH FILES</span>
          <h2>Import Match JSON</h2>
          <p>
            Re-import the JSON produced by Match Results. Duplicate IDs and duplicate match fingerprints are skipped automatically.
          </p>
          <button type="button" onClick={() => matchInputRef.current?.click()}>
            Import Match
          </button>
          <input
            ref={matchInputRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={handleMatchImport}
          />
        </article>

        <article className="data-center-card">
          <span className="data-center-kicker">TOURNAMENT FILES</span>
          <h2>Export / Import Tournament</h2>
          <p>
            Tournament exports include the bracket plus every saved match linked to that tournament.
          </p>
          <select
            value={selectedTournamentId}
            onChange={(event) => setSelectedTournamentId(event.target.value)}
          >
            <option value="">Choose tournament...</option>
            {tournaments.map((item) => (
              <option value={item.id} key={item.id}>{item.name}</option>
            ))}
          </select>
          <div className="data-center-card-actions">
            <button type="button" onClick={exportSelectedTournament}>Export Tournament</button>
            <button type="button" onClick={() => tournamentInputRef.current?.click()}>
              Import Tournament
            </button>
          </div>
          <input
            ref={tournamentInputRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={handleTournamentImport}
          />
        </article>

        <article className="data-center-card data-center-card-wide">
          <span className="data-center-kicker">FULL APP</span>
          <h2>Backup & Restore</h2>
          <p>
            A full backup includes the current match save, match history, teams, players, tournaments, Testing Lab results, season settings, frozen season archives, favorites, and match notes.
          </p>
          <div className="data-center-card-actions">
            <button type="button" onClick={exportBackup}>Export Full Backup</button>
            <button type="button" className="danger-outline" onClick={() => backupInputRef.current?.click()} disabled={backendBusy}>
              {backendBusy && backupProgress ? "Restoring…" : "Restore Backup"}
            </button>
          </div>
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,application/x-ndjson,.json,.ndjson"
            hidden
            onChange={handleRestore}
          />
          {backupProgress && (
            <p className="backend-auto-sync-help">
              Uploading streamed backup: {formatBytes(backupProgress.uploadedBytes)} / {formatBytes(backupProgress.totalBytes)}
            </p>
          )}
        </article>
      </section>

      <section className="integrity-panel">
        <div className="integrity-heading">
          <div>
            <span>SAVED DATA CHECK</span>
            <h2>Data Integrity</h2>
          </div>
          <strong className={integrity.warnings.length ? "warning" : "healthy"}>
            {integrity.warnings.length ? `${integrity.warnings.length} warning(s)` : "Healthy"}
          </strong>
        </div>

        <div className="integrity-grid">
          <div><strong>{integrity.matches}</strong><span>Matches</span></div>
          <div><strong>{integrity.validMatches}</strong><span>Valid matches</span></div>
          <div><strong>{integrity.legacyMatches}</strong><span>Legacy / manual matches</span></div>
          <div><strong>{integrity.scoreMismatches}</strong><span>Score mismatches</span></div>
          <div><strong>{integrity.players}</strong><span>Players</span></div>
          <div><strong>{integrity.teams}</strong><span>Teams</span></div>
          <div><strong>{integrity.tournaments}</strong><span>Tournaments</span></div>
          <div><strong>{integrity.orphanTournamentMatches}</strong><span>Orphan tournament matches</span></div>
        </div>

        {integrity.warnings.length > 0 ? (
          <div className="integrity-warnings">
            {integrity.warnings.map((warning) => (
              <div key={warning}>⚠ {warning}</div>
            ))}
          </div>
        ) : (
          <p className="integrity-clean">No duplicate IDs, broken match structures, score mismatches, or orphan tournament references were found.</p>
        )}
      </section>
    </section>
  );
}

export default DataCenterPage;
