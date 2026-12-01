import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { TrackerDatabase } from "../backend/database.js";
import { BackupManager } from "../backend/backupManager.js";
import { createBackendServer } from "../backend/httpApi.js";

const roots = [];

function makeBackup() {
  return {
    kind: "cs-legacy-backup",
    version: 1,
    exportedAt: "2026-09-24T12:00:00.000Z",
    data: {
      currentMatch: null,
      matchHistory: [
        { id: "match-1", matchName: "Keep Me", team1Name: "A", team2Name: "B" },
        { id: "match-delete", matchName: "Delete Me", team1Name: "C", team2Name: "D" },
      ],
      teamDatabase: [
        { id: "team-a", name: "Team A", rating: 50 },
        { id: "team-b", name: "Team B", rating: 45 },
      ],
      playerDatabase: [{ id: "player-a", name: "Player A", teamId: "team-a" }],
      tournament: { id: "event-1", name: "Active Event", status: "In Progress", marker: 1 },
      tournamentHistory: [{ id: "old-event", name: "Old Event", status: "Completed" }],
      activeTournamentMatch: { matchId: "series-1", gameNumber: 1 },
      seasonStore: { version: 26, activeSeasonId: "season-1", seasons: [{ id: "season-1" }] },
      testLab: { version: 1, activeSeries: null, seriesHistory: [] },
      botProfileStore: null,
      powerRankingSnapshots: [],
    },
  };
}

try {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v268-delta-"));
  roots.push(root);
  const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
  const backupManager = new BackupManager({
    database: db,
    directory: path.join(root, "backups"),
    retention: 3,
  });

  try {
    db.replaceBackup(makeBackup());
    const initialRevision = db.getStateRevision();
    assert.equal(initialRevision, 1);

    const api = createBackendServer({
      database: db,
      backupManager,
      host: "127.0.0.1",
      port: 0,
      syncToken: "regression-token",
      staticDir: "",
      publicSiteUrl: "",
      adminPassword: "",
      adminSessionSecret: "",
      secureCookies: false,
    });
    await api.listen();
    const port = api.server.address().port;

    async function putDelta(baseRevision, data) {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/state-delta`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-CSMT-Sync-Token": "regression-token",
        },
        body: JSON.stringify({
          kind: "cs-match-tracker-state-delta",
          version: 1,
          baseRevision,
          data,
        }),
      });
      return { response, payload: await response.json() };
    }

    const activeTournament = { id: "event-1", name: "Active Event", status: "In Progress", marker: 2 };
    const first = await putDelta(initialRevision, {
      collections: {
        matches: {
          upsert: [{ id: "match-2", matchName: "New Match", team1Name: "E", team2Name: "F" }],
          delete: ["match-delete"],
        },
        teams: {
          upsert: [{ id: "team-a", name: "Team A", rating: 61 }],
          delete: [],
        },
        tournaments: {
          upsert: [activeTournament],
          delete: [],
        },
      },
      activeTournamentId: "event-1",
      activeTournamentMatch: { matchId: "series-1", gameNumber: 2 },
      extras: {
        seasonStore: { version: 26, activeSeasonId: "season-2", seasons: [{ id: "season-2" }] },
      },
    });

    assert.equal(first.response.status, 200);
    assert.equal(first.payload.revision, initialRevision + 1);
    assert.equal(db.getItem("matches", "match-1")?.matchName, "Keep Me");
    assert.equal(db.getItem("matches", "match-delete"), null);
    assert.equal(db.getItem("matches", "match-2")?.matchName, "New Match");
    assert.equal(db.getItem("teams", "team-a")?.rating, 61);
    assert.equal(db.getItem("teams", "team-b")?.rating, 45);
    assert.equal(db.getTournaments({ activeOnly: true })[0]?.marker, 2);
    assert.equal(db.getSingleton("activeTournamentMatch")?.gameNumber, 2);
    assert.equal(db.createBackup().data.seasonStore?.activeSeasonId, "season-2");
    console.log("✓ routine state delta changes only the touched records and preserves unrelated database rows");

    const stale = await putDelta(initialRevision, {
      collections: { teams: { upsert: [{ id: "team-a", name: "STALE" }], delete: [] } },
      activeTournamentId: "event-1",
    });
    assert.equal(stale.response.status, 409);
    assert.equal(stale.payload.currentRevision, initialRevision + 1);
    assert.equal(db.getItem("teams", "team-a")?.name, "Team A");
    console.log("✓ stale admin writes are rejected by the monotonic database revision guard");

    const replacement = await putDelta(initialRevision + 1, {
      collections: {
        teams: { upsert: [{ id: "team-new", name: "New Catalog Team" }], delete: [] },
      },
      replaceCollections: ["teams"],
      activeTournamentId: "event-1",
    });
    assert.equal(replacement.response.status, 200);
    assert.deepEqual(db.getCollection("teams").map((team) => team.id), ["team-new"]);
    assert.equal(db.getItem("matches", "match-1")?.matchName, "Keep Me");
    assert.equal(db.getItem("matches", "match-2")?.matchName, "New Match");
    console.log("✓ catalog migrations can replace only teams/players without resending Match History");

    await api.close();
  } finally {
    backupManager.stop();
    db.close();
  }

  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v268-backups-"));
    roots.push(root);
    const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
    const backupDir = path.join(root, "backups");
    const manager = new BackupManager({ database: db, directory: backupDir });
    try {
      const large = makeBackup();
      large.data.matchHistory = [{
        id: "compressible-match",
        matchName: "Compression",
        repeatedPayload: "round-stat-payload-".repeat(20000),
      }];
      db.replaceBackup(large);
      const legacyPath = path.join(backupDir, "backup-legacy.json");
      fs.mkdirSync(backupDir, { recursive: true });
      fs.writeFileSync(legacyPath, JSON.stringify(makeBackup()));
      manager.pointLatest(legacyPath);
      assert.equal(fs.existsSync(path.join(backupDir, "latest.json")), true);
      assert.equal(fs.existsSync(path.join(backupDir, "latest.json.gz")), false);

      const created = manager.createBackup("regression");
      assert.equal(created.ok, true);
      assert(created.filePath.endsWith(".json.gz"));
      assert(created.compressedBytes < created.uncompressedBytes / 5);
      assert.equal(manager.readBackupPayloads()[0]?.payload?.data?.matchHistory?.[0]?.id, "compressible-match");
      assert.equal(fs.existsSync(path.join(backupDir, "latest.json.gz")), true);
      assert.equal(fs.existsSync(path.join(backupDir, "latest.json")), false);
      console.log("✓ automatic recovery snapshots are gzip-compressed, readable, and migrate the latest pointer safely");
    } finally {
      manager.stop();
      db.close();
    }
  }

  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v268-tiered-"));
    roots.push(root);
    const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
    const backupDir = path.join(root, "backups");
    const manager = new BackupManager({ database: db, directory: backupDir });
    try {
      fs.mkdirSync(backupDir, { recursive: true });
      const now = Date.now();
      for (let daysAgo = 0; daysAgo < 70; daysAgo += 1) {
        const at = new Date(now - daysAgo * 86400000);
        const stamp = at.toISOString().replace(/[:.]/g, "-");
        const payload = {
          kind: "cs-legacy-backup",
          version: 1,
          data: { matchHistory: [], teamDatabase: [], playerDatabase: [] },
          backupMeta: { createdAt: at.toISOString(), reason: "tier-regression" },
        };
        const filePath = path.join(backupDir, `backup-${stamp}.json.gz`);
        fs.writeFileSync(filePath, gzipSync(Buffer.from(JSON.stringify(payload))));
        fs.utimesSync(filePath, at, at);
      }
      manager.prune();
      const kept = manager.listBackups();
      const policy = manager.getStatus().retentionPolicy;
      assert.deepEqual(policy, { recent: 5, daily: 7, weekly: 8 });
      assert(kept.length > 5);
      assert(kept.length <= 20);
      const oldestAgeDays = (now - kept.at(-1).modifiedAt) / 86400000;
      assert(oldestAgeDays >= 28);
      console.log("✓ backup retention now keeps recent + daily + weekly recovery points instead of only five rolling files");
    } finally {
      manager.stop();
      db.close();
    }
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const hookSource = fs.readFileSync(path.join(here, "..", "src", "hooks", "useBackendSync.js"), "utf8");
  const appSource = fs.readFileSync(path.join(here, "..", "src", "App.jsx"), "utf8");
  const adminSource = fs.readFileSync(path.join(here, "..", "src", "pages", "AdminPortal.jsx"), "utf8");
  assert(hookSource.includes("putBackendStateDelta"));
  assert(hookSource.includes("initialServerRevision"));
  assert(adminSource.includes("serverRevision: Number(backup?.serverRevision"));
  assert(!hookSource.includes("makePersistentSignature"));
  assert(hookSource.includes("explicit Data Center \"Push Browser → Database\" action"));
  assert(appSource.includes("Avoid\n  // deep-cloning the entire historical database on every render"));
  assert(adminSource.includes("Do not duplicate durable history/rosters into"));
  assert(!adminSource.includes("localStorage.setItem"));
  console.log("✓ hosted autosync no longer serializes/replaces the entire database or mirrors huge histories into localStorage");

  console.log("\nv26.8 persistence hardening regression passed");
} finally {
  roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
}
