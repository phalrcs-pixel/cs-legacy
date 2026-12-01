import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";
import { analyzeDataIntegrity } from "../src/utils/dataPortability.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function buildMatch(name = "Open - Group A - Team A vs Team B - Map 1") {
  return {
    matchName: name,
    map: "Mirage",
    teams: [
      { id: "team-1", name: "Team A" },
      { id: "team-2", name: "Team B" },
    ],
    players: [],
    rounds: [
      {
        number: 1,
        winnerTeamId: "team-1",
        killFeed: [
          { killerName: "A1", victimName: "B1", weapon: "ak47" },
        ],
      },
    ],
  };
}

const activeTournament = {
  id: "open-active",
  name: "CS Legacy Open",
  status: "In Progress",
  groupStage: {
    groups: [
      {
        id: "group-a",
        name: "Group A",
        matches: [
          {
            id: "group-a-match-1",
            team1: { id: "a", name: "Team A" },
            team2: { id: "b", name: "Team B" },
            games: [
              {
                gameNumber: 1,
                map: "Mirage",
                team1Score: 1,
                team2Score: 0,
                completedMatchId: "browser-save",
              },
            ],
          },
        ],
      },
    ],
  },
};

const browserSave = {
  id: "browser-save",
  tournamentId: "open-active",
  tournamentName: "CS Legacy Open",
  matchName: "Open - Group A - Team A vs Team B - Map 1",
  map: "Mirage",
  team1Name: "Team A",
  team2Name: "Team B",
  team1Score: 1,
  team2Score: 0,
  winnerName: "Team A",
  mvpName: "A1",
  tournamentMatch: { matchId: "group-a-match-1", gameNumber: 1 },
  match: buildMatch(),
};

const backendArchive = {
  ...browserSave,
  id: "backend-archive",
  mvpName: "",
  archivedByBackend: true,
  tournamentMatch: { matchId: "group-a-match-1", gameNumber: 3 },
  match: {
    ...buildMatch(),
    liveSessionToken: "backend-archive",
  },
};

const integrity = analyzeDataIntegrity({
  matchHistory: [browserSave],
  tournament: activeTournament,
  tournamentHistory: [],
});
assert(integrity.orphanTournamentMatches === 0, "Active tournament matches must not be reported as orphaned.");
assert(integrity.warnings.length === 0, "Active tournament reference should be healthy.");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2651-"));
const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
try {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [backendArchive, browserSave],
      teamDatabase: [],
      playerDatabase: [],
      tournament: activeTournament,
      tournamentHistory: [],
      activeTournamentMatch: null,
    },
  });

  const result = db.repairDuplicateArchivedMatchFingerprints();
  assert(result.repaired === 1, "Expected one stale backend archive to be removed.");
  assert(db.getItem("matches", "backend-archive") === null, "Stale backend archive should be deleted.");
  assert(db.getItem("matches", "browser-save") !== null, "Bracket-linked browser result must be preserved.");
  assert(db.getCollection("matches").length === 1, "Only the canonical match should remain.");

  const second = db.repairDuplicateArchivedMatchFingerprints();
  assert(second.repaired === 0, "Duplicate archive cleanup must be idempotent.");

  console.log("v26.5.1 regression checks passed");
  console.log("✓ active tournament maps are not flagged as orphaned");
  console.log("✓ exact duplicate backend archive is removed safely");
  console.log("✓ bracket-linked canonical match is preserved");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
