import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { TrackerDatabase } from "../backend/database.js";
import { BackupManager } from "../backend/backupManager.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v21-2-"));
const dbPath = path.join(root, "tracker.sqlite");
const backupDir = path.join(root, "backups");
const db = new TrackerDatabase(dbPath);
const manager = new BackupManager({
  database: db,
  directory: backupDir,
  retention: 5,
  periodicMs: 60 * 60 * 1000,
});

function detailedSavedMatch(sessionId, index) {
  return {
    id: sessionId,
    matchName: `Storage Test ${index + 1}`,
    team1Name: "Alpha",
    team2Name: "Bravo",
    team1Score: 1,
    team2Score: 0,
    match: {
      liveSessionToken: sessionId,
      matchName: `Storage Test ${index + 1}`,
      map: "Mirage",
      teams: [
        { id: "team-1", name: "Alpha" },
        { id: "team-2", name: "Bravo" },
      ],
      players: [
        { id: `a-${index}`, name: "alpha", teamId: "team-1" },
        { id: `b-${index}`, name: "bravo", teamId: "team-2" },
      ],
      rounds: [{ number: 1, winnerTeamId: "team-1" }],
    },
  };
}

try {
  // Seven full snapshots should be cut back to the v21.2 retention target.
  for (let index = 0; index < 7; index += 1) {
    db.setMeta("backup-test-index", index);
    const result = manager.createBackup("regression");
    assert.equal(result.ok, true);
    await delay(3);
  }

  const backups = manager.listBackups();
  assert.equal(backups.length, 5);
  assert.equal(manager.getStatus().retention, 5);
  assert.equal(fs.existsSync(path.join(backupDir, "latest.json.gz")), true);
  console.log("✓ automatic full-backup retention is capped at 5 and latest snapshot is compressed");

  // Build a durable Match History record for each completed session. These are
  // safe to prune after the newest recovery window is preserved.
  const history = Array.from({ length: 18 }, (_, index) =>
    detailedSavedMatch(`session-${String(index + 1).padStart(2, "0")}`, index)
  );
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      matchHistory: history,
      teamDatabase: [],
      playerDatabase: [],
      tournament: null,
      tournamentHistory: [],
      currentMatch: null,
      activeTournamentMatch: null,
    },
  });

  const insertSession = db.db.prepare(`
    INSERT INTO live_sessions(session_id, payload, status, updated_at)
    VALUES (?, ?, ?, ?)
  `);
  history.forEach((saved, index) => {
    insertSession.run(
      saved.id,
      JSON.stringify({
        kind: "cs-match-tracker-live-match",
        sessionId: saved.id,
        status: "completed",
        match: saved.match,
      }),
      "completed",
      new Date(Date.UTC(2026, 7, 1, 0, index, 0)).toISOString()
    );
  });

  // An unmatched recovery session must never be deleted merely because it is old.
  insertSession.run(
    "orphan-recovery-session",
    JSON.stringify({
      kind: "cs-match-tracker-live-match",
      sessionId: "orphan-recovery-session",
      status: "completed",
      match: detailedSavedMatch("orphan-recovery-session", 99).match,
    }),
    "completed",
    new Date(Date.UTC(2026, 6, 1)).toISOString()
  );

  const maintenance = db.runStorageMaintenance({ keepRecentSessions: 12 });
  assert.equal(maintenance.checkpoint.ok, true);
  assert.equal(db.getCollection("matches").length, 18);

  const remainingIds = new Set(
    db.db.prepare("SELECT session_id FROM live_sessions").all().map((row) => row.session_id)
  );
  assert.equal(remainingIds.has("orphan-recovery-session"), true);
  assert.equal(remainingIds.size, 13);
  assert.equal(maintenance.liveSessions.deletedCount, 6);
  console.log("✓ old live sessions prune only after detailed Match History is verified");
  console.log("✓ unmatched recovery sessions are preserved");

  // Large repeated singleton writes create WAL churn; a v21.2 maintenance pass
  // should be able to checkpoint/truncate it without changing permanent data.
  for (let index = 0; index < 20; index += 1) {
    db.setCompanionSnapshot({
      status: { hasLog: true },
      text: "x".repeat(100_000) + String(index),
    });
  }
  const before = db.getStorageStats();
  const checkpoint = db.checkpointWal({ truncate: true });
  const after = db.getStorageStats();
  assert.equal(checkpoint.ok, true);
  assert.equal(after.walBytes <= before.walBytes, true);
  assert.equal(db.getCollection("matches").length, 18);
  console.log("✓ SQLite WAL checkpoint reduces transient storage without deleting matches");

  const status = manager.getStatus();
  assert.equal(Number.isFinite(status.bytes), true);
  assert.equal(Number.isFinite(db.getStorageStats().sqliteFilesBytes), true);
  console.log("✓ storage metrics report backup, SQLite, WAL, and session usage");

  console.log("\nv21.2 storage & reliability regression passed.");
} finally {
  manager.stop();
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
