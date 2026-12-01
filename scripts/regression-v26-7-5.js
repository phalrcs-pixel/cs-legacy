import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TrackerDatabase } from "../backend/database.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2675-"));
const dbPath = path.join(root, "tracker.sqlite");
const db = new TrackerDatabase(dbPath);

const heritage = {
  id: "heritage-cup",
  name: "Legacy Heritage Cup",
  status: "In Progress",
  createdAt: "5/1/2026, 12:00:00 PM",
  rounds: [],
};

const masters = {
  id: "legacy-masters",
  name: "CS Legacy Masters",
  status: "In Progress",
  createdAt: "5/20/2026, 12:00:00 PM",
  groupStage: { groups: [] },
  rounds: [],
};

const mastersMatch = {
  id: "masters-map-2",
  tournamentId: masters.id,
  tournamentName: masters.name,
  matchName: "CS Legacy Masters - Group A - Decider Match - Map 2",
  completedAt: "5/24/2026, 10:55:31 AM",
  match: {
    map: "Mirage",
    teams: [
      { id: "team-1", name: "Immortals 2017" },
      { id: "team-2", name: "M80 2026" },
    ],
    rounds: [],
  },
};

const mastersActiveRef = {
  stageType: "group",
  stageName: "Group A · Decider Match",
  matchId: "masters-group-a-decider",
  gameNumber: 2,
};

const backupSnapshots = [{
  name: "backup-masters.json",
  createdAt: "2026-05-24T18:00:00.000Z",
  payload: {
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [mastersMatch],
      teamDatabase: [],
      playerDatabase: [],
      tournament: masters,
      tournamentHistory: [],
      activeTournamentMatch: mastersActiveRef,
    },
  },
}];

function replaceWithActive(tournament) {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [mastersMatch],
      teamDatabase: [],
      playerDatabase: [],
      tournament,
      tournamentHistory: [],
      activeTournamentMatch: null,
    },
  });
}

try {
  // Reproduce the hosted deployment bug: Match History already contains the
  // newer Masters maps, but the persisted active tournament is still Heritage.
  replaceWithActive(heritage);
  const recovery = db.recoverActiveTournamentFromBackups(backupSnapshots);
  assert.equal(recovery.recovered, 1);
  assert.equal(recovery.fromTournamentName, "Legacy Heritage Cup");
  assert.equal(recovery.toTournamentName, "CS Legacy Masters");

  const restored = db.createBackup();
  assert.equal(restored.data.tournament?.id, masters.id);
  assert.equal(restored.data.tournament?.name, "CS Legacy Masters");
  assert.deepEqual(restored.data.activeTournamentMatch, mastersActiveRef);
  assert.equal(
    db.getTournaments().some((item) => item?.id === heritage.id),
    false,
    "The stale replaced tournament must not be archived as if it were completed."
  );

  const second = db.recoverActiveTournamentFromBackups(backupSnapshots);
  assert.equal(second.recovered, 0);
  assert.equal(second.reason, "already-current");
  console.log("✓ stale Heritage active state recovers to the newer Masters tournament from durable backups");
  console.log("✓ active-tournament recovery is idempotent and removes the replaced stale event");

  // Protection: a genuinely newer tournament may have no matches yet. The
  // previous tournament being the newest Match History entry must not roll it back.
  const newerTournament = {
    id: "newer-event",
    name: "Newly Created Event",
    status: "In Progress",
    createdAt: "5/25/2026, 12:00:00 PM",
    rounds: [],
  };
  replaceWithActive(newerTournament);
  const protectedRecovery = db.recoverActiveTournamentFromBackups(backupSnapshots);
  assert.equal(protectedRecovery.recovered, 0);
  assert.equal(protectedRecovery.reason, "active-tournament-is-newer");
  assert.equal(db.createBackup().data.tournament?.id, newerTournament.id);
  console.log("✓ a legitimate newer active tournament with no maps yet is never replaced by older Match History");

  const here = path.dirname(fileURLToPath(import.meta.url));
  const syncSource = fs.readFileSync(path.join(here, "..", "src", "hooks", "useBackendSync.js"), "utf8");
  assert(syncSource.includes("activeChanged ? 0 : 750"));
  assert(syncSource.includes("putBackendStateDelta"));
  console.log("✓ active tournament changes bypass the normal 750 ms debounce and use the incremental durable write");

  console.log("\nv26.7.5 active tournament persistence regression passed");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
