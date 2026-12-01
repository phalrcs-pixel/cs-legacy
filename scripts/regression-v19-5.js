import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function buildMatch() {
  const players = [
    ...Array.from({ length: 5 }, (_, index) => ({ id: `team-1-v${index}`, name: `Vitality${index}`, teamId: "team-1", adr: 80 + index })),
    ...Array.from({ length: 5 }, (_, index) => ({ id: `team-2-e${index}`, name: `ENCE${index}`, teamId: "team-2", adr: 70 + index })),
  ];
  const rounds = Array.from({ length: 27 }, (_, index) => ({
    number: index + 1,
    winnerTeamId: index < 16 ? "team-1" : "team-2",
    playerStats: Object.fromEntries(players.map((player) => [player.id, { kills: 1, assists: 0, deaths: 0 }])),
  }));
  return {
    matchName: "MLT - Winners Round of 16 - Vitality vs ENCE 2019 - Map 1",
    map: "Mirage",
    liveSessionToken: "resume-map1-session",
    teams: [
      { id: "team-1", name: "Vitality" },
      { id: "team-2", name: "ENCE 2019" },
    ],
    players,
    rounds,
  };
}

const originalGame = {
  gameNumber: 1,
  map: "Mirage",
  team1Score: 16,
  team2Score: 11,
  winner: "Vitality",
  completedMatchId: "missing-original-map1",
};
const duplicateGame = {
  gameNumber: 2,
  map: "Mirage",
  team1Score: 16,
  team2Score: 11,
  winner: "Vitality",
  completedMatchId: "resume-map1-session",
};
const vitality = { id: "vitality", name: "Vitality" };
const ence = { id: "ence", name: "ENCE 2019" };
const series = {
  id: "r16-match-7",
  team1: vitality,
  team2: ence,
  bestOf: 3,
  games: [originalGame, duplicateGame],
  team1SeriesWins: 2,
  team2SeriesWins: 0,
  winner: vitality,
  status: "Completed",
};
const nextSeries = {
  id: "qf-match-3",
  team1Source: { type: "match", matchId: "r16-match-7", outcome: "winner" },
  team2Source: { type: "match", matchId: "r16-match-8", outcome: "winner" },
  team1: vitality,
  team2: null,
  bestOf: 3,
  games: [],
  team1SeriesWins: 0,
  team2SeriesWins: 0,
  winner: null,
  status: "Waiting",
};
const tournament = {
  id: "mlt",
  version: 18,
  name: "MLT",
  format: "single-elimination",
  status: "In Progress",
  rounds: [
    { id: "r16", name: "Winners Round of 16", matches: [series] },
    { id: "qf", name: "Quarterfinals", matches: [nextSeries] },
  ],
};
const resumedMatch = {
  id: "resume-map1-session",
  tournamentId: "mlt",
  tournamentName: "MLT",
  tournamentRound: "Winners Round of 16",
  matchName: "MLT - Winners Round of 16 - Vitality vs ENCE 2019 - Map 1",
  map: "Mirage",
  team1Name: "Vitality",
  team2Name: "ENCE 2019",
  team1Score: 16,
  team2Score: 11,
  winnerName: "Vitality",
  completedAt: "8/8/2026, 4:15:00 PM",
  seriesBestOf: 3,
  tournamentMatch: {
    matchId: "r16-match-7",
    stageName: "Winners Round of 16",
    roundIndex: 0,
    matchIndex: 0,
    seriesBestOf: 3,
    gameNumber: 2,
  },
  match: buildMatch(),
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v195-"));
const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
try {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: { match: buildMatch(), currentRoundIndex: 26, savedAt: "4:15 PM" },
      matchHistory: [resumedMatch],
      teamDatabase: [],
      playerDatabase: [],
      tournament,
      tournamentHistory: [],
      activeTournamentMatch: { matchId: "r16-match-7", gameNumber: 2, stageName: "Winners Round of 16" },
    },
  });

  const result = db.repairDuplicateResumedTournamentMaps();
  assert(result.repaired === 1, "Expected the duplicate resumed map to be repaired.");

  const repairedTournament = db.getTournaments({ activeOnly: true })[0];
  const repairedSeries = repairedTournament.rounds[0].matches[0];
  assert(repairedSeries.games.length === 1, "Series should contain only the original Map 1 after repair.");
  assert(repairedSeries.team1SeriesWins === 1 && repairedSeries.team2SeriesWins === 0, "Series score should return to Vitality 1-0 ENCE.");
  assert(repairedSeries.status === "In Progress" && !repairedSeries.winner, "Series should be reopened instead of remaining completed.");
  assert(repairedSeries.games[0].completedMatchId === "missing-original-map1", "Original Map 1 ID should become the canonical stats link.");

  const restoredStats = db.getItem("matches", "missing-original-map1");
  assert(restoredStats?.match?.players?.length === 10, "Map 1 should keep the resumed log's full player statistics.");
  assert(restoredStats?.tournamentMatch?.gameNumber === 1, "Recovered stats should be relabeled as Map 1.");
  assert(db.getItem("matches", "resume-map1-session") === null, "Duplicate Map 2 history alias should be removed.");

  const repairedNext = repairedTournament.rounds[1].matches[0];
  assert(repairedNext.team1 === null, "Erroneous downstream advancement should be rolled back.");
  assert(db.getSingleton("currentMatch") === null, "Completed map should no longer remain resumable.");
  assert(db.getSingleton("activeTournamentMatch") === null, "Stale active tournament map should be cleared.");

  const second = db.repairDuplicateResumedTournamentMaps();
  assert(second.repaired === 0, "Repair should be idempotent.");

  console.log("v19.5 regression checks passed");
  console.log("✓ duplicate resumed Map 1 is collapsed back into the original tournament map");
  console.log("✓ Vitality 2-0 ENCE is restored to Vitality 1-0 ENCE");
  console.log("✓ resumed log statistics are attached to Map 1");
  console.log("✓ erroneous bracket advancement is removed");
  console.log("✓ completed maps are cleared from resumable state");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
