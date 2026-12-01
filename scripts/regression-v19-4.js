import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";
import { BackupManager } from "../backend/backupManager.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function makeMatch() {
  const players = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `team-1-p${i}`, name: `VP${i}`, teamId: "team-1", adr: 70 + i })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `team-2-p${i}`, name: `G2${i}`, teamId: "team-2", adr: 80 + i })),
  ];
  const rounds = [];
  for (let i = 0; i < 26; i += 1) {
    rounds.push({
      number: i + 1,
      winnerTeamId: i < 10 ? "team-1" : "team-2",
      playerStats: Object.fromEntries(players.map((p) => [p.id, { kills: p.teamId === (i < 10 ? "team-1" : "team-2") ? 1 : 0, assists: 0, deaths: 0 }])),
    });
  }
  return {
    matchName: "MLT - Winners Round of 16 - Virtus.pro 2014 vs G2 - Map 1",
    map: "Cache",
    liveSessionToken: "live-old",
    teams: [{ id: "team-1", name: "Virtus.pro 2014" }, { id: "team-2", name: "G2" }],
    players,
    rounds,
  };
}

const game = { gameNumber: 1, map: "Cache", team1Score: 10, team2Score: 16, winner: "G2", completedMatchId: "old-v18-match-id" };
const series = {
  id: "series-g2-vp",
  team1: { id: "vp", name: "Virtus.pro 2014" },
  team2: { id: "g2", name: "G2" },
  bestOf: 3,
  games: [game],
  team1SeriesWins: 0,
  team2SeriesWins: 1,
  status: "In Progress",
};
const tournament = {
  id: "mlt",
  name: "MLT",
  version: 18,
  status: "In Progress",
  rounds: [{ id: "r16", name: "Winners Round of 16", matches: [series] }],
};
const savedMatch = {
  id: "old-v18-match-id",
  tournamentName: "MLT",
  tournamentId: "mlt",
  matchName: "MLT - Winners Round of 16 - Virtus.pro 2014 vs G2 - Map 1",
  map: "Cache",
  team1Name: "Virtus.pro 2014",
  team2Name: "G2",
  team1Score: 10,
  team2Score: 16,
  winnerName: "G2",
  completedAt: "8/8/2026, 3:00:00 PM",
  tournamentRound: "Winners Round of 16",
  tournamentMatch: { matchId: "series-g2-vp", gameNumber: 1, stageName: "Winners Round of 16" },
  match: makeMatch(),
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v194-"));
const dbPath = path.join(root, "tracker.sqlite");
const backupDir = path.join(root, "backups");
const db = new TrackerDatabase(dbPath);
const manager = new BackupManager({ database: db, directory: backupDir, retention: 14 });

try {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: { currentMatch: null, matchHistory: [savedMatch], teamDatabase: [], playerDatabase: [], tournament, tournamentHistory: [], activeTournamentMatch: null },
  });
  const backupResult = manager.createBackup("match-completed");
  assert(backupResult.ok, "Expected a durable backup file to be created.");

  // Simulate the exact regression: bracket score survives, match-history row is later lost.
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: { currentMatch: null, matchHistory: [], teamDatabase: [], playerDatabase: [], tournament, tournamentHistory: [], activeTournamentMatch: null },
  });
  assert(db.getCollection("matches").length === 0, "Setup should have an empty Match History.");

  const snapshots = manager.readBackupPayloads();
  assert(snapshots.length >= 1, "Expected automatic backup files to be readable.");
  const recovery = db.recoverMissingTournamentMatchesFromBackups(snapshots);
  assert(recovery.recovered === 1, "Expected the missing tournament map to be restored from an older backup.");

  const restored = db.getItem("matches", game.completedMatchId);
  assert(restored, "Recovered match should be back in Match History.");
  assert(restored.match?.players?.length === 10, "Recovered match should keep all player statistics.");
  assert(restored.team1Score === 10 && restored.team2Score === 16, "Recovered match should preserve final score.");
  assert(restored.recoveredFromBackup === true, "Recovered row should record backup provenance.");

  const second = db.recoverMissingTournamentMatchesFromBackups(snapshots);
  assert(second.recovered === 0, "Backup recovery should be idempotent.");

  console.log("v19.4 regression checks passed");
  console.log("✓ missing Match History row is restored from automatic Railway-style backup files");
  console.log("✓ full player stats and final score are preserved");
  console.log("✓ tournament completedMatchId is restored exactly");
  console.log("✓ recovery is idempotent");
} finally {
  db.close();
  manager.stop();
  fs.rmSync(root, { recursive: true, force: true });
}
