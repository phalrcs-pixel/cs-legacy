import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { gunzipSync, gzipSync } from "node:zlib";

function safeStamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

function writeAtomic(filePath, contents) {
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, contents);
  fs.renameSync(tempPath, filePath);
}

function fileSize(filePath) {
  try { return fs.statSync(filePath).size; } catch { return 0; }
}

function dayKey(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function isoWeekKey(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function parseBackupFile(filePath) {
  const raw = fs.readFileSync(filePath);
  const decoded = filePath.endsWith(".gz") ? gunzipSync(raw) : raw;
  return JSON.parse(decoded.toString("utf8"));
}

// Consecutive backups repeat almost every record. Keeping one copy of each
// distinct record lets recovery inspect all of them without holding the whole
// history once per backup, which exhausts the server's memory.
function createRecordSharer() {
  const shared = new Map();
  const share = (value) => {
    if (!value || typeof value !== "object") return value;
    const key = createHash("sha256").update(JSON.stringify(value)).digest("base64");
    if (!shared.has(key)) shared.set(key, value);
    return shared.get(key);
  };
  return (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => {
    if (Array.isArray(value)) return [key, value.map(share)];
    if (key === "seasonStore" && value) {
      return [key, Object.fromEntries(Object.entries(value).map(([name, item]) =>
        [name, Array.isArray(item) ? item.map(share) : share(item)]))];
    }
    return [key, share(value)];
  }));
}

export class BackupManager {
  constructor({
    database,
    directory,
    retention = null,
    recentRetention = 5,
    dailyRetention = 7,
    weeklyRetention = 8,
    periodicMs = 6 * 60 * 60 * 1000,
    minimumChangeBackupMs = 15 * 60 * 1000,
  }) {
    this.database = database;
    this.directory = directory;
    const legacyRetention = Number.isInteger(Number(retention)) && Number(retention) > 0
      ? Number(retention)
      : null;
    this.recentRetention = legacyRetention ?? recentRetention;
    this.dailyRetention = legacyRetention == null ? dailyRetention : 0;
    this.weeklyRetention = legacyRetention == null ? weeklyRetention : 0;
    this.retention = this.recentRetention + this.dailyRetention + this.weeklyRetention;
    this.periodicMs = periodicMs;
    this.minimumChangeBackupMs = minimumChangeBackupMs;
    this.timer = null;
    this.pendingTimer = null;
    this.writing = null;
    this.queuedReason = null;
    this.lastBackupAt = "";
    this.lastBackupPath = "";
    this.lastError = "";
    this.backupCount = 0;
    this.lastPrune = null;
  }

  ensureDirectory() {
    fs.mkdirSync(this.directory, { recursive: true });
  }

  listBackups() {
    this.ensureDirectory();
    return fs.readdirSync(this.directory)
      .filter((name) => /^backup-.*\.json(?:\.gz)?$/i.test(name))
      .map((name) => {
        const filePath = path.join(this.directory, name);
        const stat = fs.statSync(filePath);
        return { name, filePath, modifiedAt: stat.mtimeMs, size: stat.size };
      })
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
  }

  // For recovery only: raw logs are left out because no recovery reads them, and
  // records are shared between payloads, so callers must not modify them.
  readBackupPayloads({ limit = this.retention } = {}) {
    const shareRecords = createRecordSharer();
    return this.listBackups()
      .slice(0, Math.max(0, Number(limit) || this.retention))
      .map((item) => {
        try {
          const parsed = parseBackupFile(item.filePath);
          if (parsed?.kind !== "cs-legacy-backup" || !parsed?.data) return null;
          const { rawLogArchives: _rawLogs, ...rest } = parsed;
          const payload = { ...rest, data: shareRecords(parsed.data) };
          return {
            ...item,
            payload,
            createdAt: payload?.backupMeta?.createdAt || new Date(item.modifiedAt).toISOString(),
            reason: payload?.backupMeta?.reason || "unknown",
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  removeStaleTemps() {
    this.ensureDirectory();
    const removed = [];
    for (const name of fs.readdirSync(this.directory)) {
      if (!name.endsWith(".tmp")) continue;
      const filePath = path.join(this.directory, name);
      const size = fileSize(filePath);
      try {
        fs.unlinkSync(filePath);
        removed.push({ name, size, kind: "temporary" });
      } catch {
        // best effort
      }
    }
    return removed;
  }

  prune() {
    const removed = this.removeStaleTemps();
    const backups = this.listBackups();
    const keep = new Set();

    const recent = backups.slice(0, this.recentRetention);
    recent.forEach((item) => keep.add(item.filePath));

    const dailyKeys = new Set(recent.map((item) => dayKey(item.modifiedAt)).filter(Boolean));
    const weeklyKeys = new Set(recent.map((item) => isoWeekKey(item.modifiedAt)).filter(Boolean));
    let dailyKept = 0;
    let weeklyKept = 0;

    for (const item of backups.slice(this.recentRetention)) {
      const day = dayKey(item.modifiedAt);
      const week = isoWeekKey(item.modifiedAt);
      let shouldKeep = false;

      if (dailyKept < this.dailyRetention && day && !dailyKeys.has(day)) {
        dailyKeys.add(day);
        dailyKept += 1;
        shouldKeep = true;
      }
      if (weeklyKept < this.weeklyRetention && week && !weeklyKeys.has(week)) {
        weeklyKeys.add(week);
        weeklyKept += 1;
        shouldKeep = true;
      }
      if (shouldKeep) keep.add(item.filePath);
    }

    backups.forEach((item) => {
      if (keep.has(item.filePath)) return;
      try {
        fs.unlinkSync(item.filePath);
        removed.push({ name: item.name, size: item.size, kind: "backup" });
      } catch {
        // best effort
      }
    });

    const remaining = this.listBackups();
    this.backupCount = remaining.length;
    this.lastPrune = {
      at: new Date().toISOString(),
      removed,
      removedCount: removed.length,
      freedBytes: removed.reduce((sum, item) => sum + Number(item.size || 0), 0),
      policy: {
        recent: this.recentRetention,
        daily: this.dailyRetention,
        weekly: this.weeklyRetention,
      },
    };
    return this.lastPrune;
  }

  pointLatest(filePath) {
    const latestPath = path.join(
      this.directory,
      filePath.endsWith(".gz") ? "latest.json.gz" : "latest.json"
    );
    for (const stalePath of [
      path.join(this.directory, "latest.json.gz"),
      path.join(this.directory, "latest.json"),
    ]) {
      try { fs.unlinkSync(stalePath); } catch { /* missing is fine */ }
    }

    try {
      fs.linkSync(filePath, latestPath);
      return { mode: "hard-link", latestPath };
    } catch {
      fs.copyFileSync(filePath, latestPath);
      return { mode: "copy", latestPath };
    }
  }

  createBackup(reason = "periodic") {
    try {
      this.ensureDirectory();
      const now = new Date();
      const payload = this.database.createBackup();
      payload.backupMeta = {
        reason,
        createdAt: now.toISOString(),
        stateRevision: this.database.getStateRevision?.() ?? null,
      };

      // Historical match payloads compress extremely well. Keeping recovery
      // snapshots gzip-compressed makes daily/weekly retention practical even
      // when the exported JSON grows beyond 100 MB.
      const contents = Buffer.from(`${JSON.stringify(payload)}\n`, "utf8");
      const compressed = gzipSync(contents, { level: 6 });
      const filePath = path.join(this.directory, `backup-${safeStamp(now)}.json.gz`);
      writeAtomic(filePath, compressed);
      this.finishBackup(filePath, now);
      return {
        ok: true,
        filePath,
        createdAt: this.lastBackupAt,
        compressedBytes: compressed.length,
        uncompressedBytes: contents.length,
      };
    } catch (error) {
      this.lastError = String(error?.message || error);
      return { ok: false, error: this.lastError };
    }
  }

  finishBackup(filePath, now) {
    // One written in the background holds the data from when it started, and a newer one may exist by now.
    fs.utimesSync(filePath, now, now);
    if (!this.lastBackupAt || now >= new Date(this.lastBackupAt)) {
      this.pointLatest(filePath);
      this.lastBackupAt = now.toISOString();
      this.lastBackupPath = filePath;
    }
    this.lastError = "";
    this.prune();
    this.database?.pruneLiveSessions?.({ keepRecent: 12 });
    // Not "truncate": that waits for everyone who is reading.
    this.database?.checkpointWal?.();
  }

  // The same backup, written by its own thread. Used after saves, where nothing has to wait for it.
  createBackupInBackground(reason) {
    if (this.writing) { this.queuedReason = reason; return this.writing; }
    const databasePath = this.database?.databasePath;
    if (!databasePath || databasePath === ":memory:") return Promise.resolve(this.createBackup(reason));
    const now = new Date();
    const filePath = path.join(this.directory, `backup-${safeStamp(now)}.json.gz`);
    const tempPath = `${filePath}.part`;
    this.writingSince = now.getTime();
    this.writing = new Promise((resolve) => {
      this.ensureDirectory();
      const worker = new Worker(new URL("./backupWorker.js", import.meta.url), {
        workerData: { databasePath, tempPath, backupMeta: { reason, createdAt: now.toISOString() } },
      });
      worker.unref();
      worker.once("message", resolve);
      worker.once("error", (error) => resolve({ ok: false, error: String(error?.message || error) }));
      worker.once("exit", () => resolve({ ok: false, error: "The backup stopped before it was written." }));
    }).then((result) => {
      if (this.stopped) { fs.rmSync(tempPath, { force: true }); return result; }
      if (!result.ok) throw new Error(result.error);
      const compressedBytes = fileSize(tempPath);
      fs.renameSync(tempPath, filePath);
      this.finishBackup(filePath, now);
      return { ...result, filePath, createdAt: this.lastBackupAt, compressedBytes };
    }).catch((error) => {
      console.error("Background backup failed, writing it directly:", error?.message || error);
      const direct = this.createBackup(reason);
      try { fs.rmSync(tempPath, { force: true }); } catch { /* removed at the next start */ }
      return direct;
    }).catch((error) => {
      this.lastError = String(error?.message || error);
      return { ok: false, error: this.lastError };
    }).finally(() => {
      this.writing = null;
      const next = this.queuedReason;
      this.queuedReason = null;
      if (next && !this.stopped) this.createBackupInBackground(next);
    });
    return this.writing;
  }

  requestBackup(reason = "database-change") {
    if (reason === "match-completed") {
      if (this.pendingTimer) clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
      this.createBackupInBackground(reason);
      return;
    }
    if (this.pendingTimer) return;
    const last = Math.max(this.lastBackupAt ? new Date(this.lastBackupAt).getTime() : 0, this.writing ? this.writingSince : 0);
    const waitMs = Math.max(1000, this.minimumChangeBackupMs - Math.max(0, Date.now() - last));
    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = null;
      this.createBackupInBackground(reason);
    }, waitMs);
    this.pendingTimer.unref?.();
  }

  start() {
    this.ensureDirectory();
    this.stopped = false;
    // A backup the last run did not finish.
    for (const name of fs.readdirSync(this.directory)) if (name.endsWith(".json.gz.part")) fs.rmSync(path.join(this.directory, name), { force: true });
    this.prune();
    const existing = this.listBackups();
    this.backupCount = existing.length;
    if (existing[0]) {
      this.lastBackupAt = new Date(existing[0].modifiedAt).toISOString();
      this.lastBackupPath = existing[0].filePath;
      try { this.pointLatest(existing[0].filePath); } catch { /* non-critical */ }
    }
    const lastAge = this.lastBackupAt ? Date.now() - new Date(this.lastBackupAt).getTime() : Infinity;
    if (!Number.isFinite(lastAge) || lastAge > this.periodicMs) {
      this.createBackup("startup");
    }
    this.timer = setInterval(() => this.createBackupInBackground("periodic"), this.periodicMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.timer = null;
    this.pendingTimer = null;
    this.queuedReason = null;
    this.stopped = true;
  }

  cleanup() {
    const prune = this.prune();
    const existing = this.listBackups();
    if (existing[0]) {
      try { this.pointLatest(existing[0].filePath); } catch { /* non-critical */ }
    }
    this.database?.checkpointWal?.({ truncate: true });
    return prune;
  }

  getStatus() {
    const backups = this.listBackups();
    return {
      enabled: true,
      directory: this.directory,
      retention: this.retention,
      retentionPolicy: {
        recent: this.recentRetention,
        daily: this.dailyRetention,
        weekly: this.weeklyRetention,
      },
      count: this.backupCount,
      bytes: backups.reduce((sum, item) => sum + item.size, 0),
      latestBytes: fileSize(path.join(this.directory, "latest.json.gz")) || fileSize(path.join(this.directory, "latest.json")),
      lastBackupAt: this.lastBackupAt || null,
      lastBackupPath: this.lastBackupPath || null,
      lastError: this.lastError || null,
      lastPrune: this.lastPrune,
    };
  }
}
