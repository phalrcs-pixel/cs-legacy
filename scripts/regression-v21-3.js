import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";
import { normalizeImportedMatch, normalizeFullBackup } from "../src/utils/dataPortability.js";
import { applyCompletedMapToTournament } from "../src/utils/tournamentEngine.js";

const tournament = {
  id: "tournament-1",
  name: "MLT",
  rounds: [
    {
      name: "Losers Round 3",
      matches: [
        {
          id: "losers-round-3-match-1",
          team1: { id: "heroic-id", name: "Heroic 2021" },
          team2: { id: "fnatic-id", name: "Fnatic 2015" },
          team1SeriesWins: 1,
          team2SeriesWins: 0,
          games: [
            {
              gameNumber: 1,
              map: "Anubis",
              team1Score: 16,
              team2Score: 11,
              winner: "Heroic 2021",
              completedMatchId: "good-map-1",
            },
          ],
          bestOf: 3,
          bracket: "Losers",
          status: "In Progress",
          veto: {
            completed: true,
            selectedMaps: ["Anubis", "Inferno", "Ancient"],
          },
        },
      ],
    },
  ],
};

const activeRef = {
  stageType: "bracket",
  stageName: "Losers Round 3",
  roundIndex: 0,
  matchIndex: 0,
  matchId: "losers-round-3-match-1",
  gameNumber: 2,
  seriesBestOf: 3,
  bracket: "Losers",
};

const mismatchedTournament = applyCompletedMapToTournament(
  tournament,
  activeRef,
  {
    winnerName: "NAVI 2021",
    team1Score: 7,
    team2Score: 16,
    completedMatchId: "bad-test-map",
    mapName: "Inferno",
    gameNumber: 2,
    team1Id: "spirit-id",
    team2Id: "navi-id",
    team1Name: "Spirit",
    team2Name: "NAVI 2021",
  }
);
assert.deepEqual(mismatchedTournament, tournament);
console.log("✓ tournament engine rejects a stale link when the teams do not match");

const validTournament = applyCompletedMapToTournament(
  tournament,
  activeRef,
  {
    winnerName: "Fnatic 2015",
    team1Score: 12,
    team2Score: 16,
    completedMatchId: "good-map-2",
    mapName: "Inferno",
    gameNumber: 2,
    team1Id: "heroic-id",
    team2Id: "fnatic-id",
    team1Name: "Heroic 2021",
    team2Name: "Fnatic 2015",
  }
);
const validSeries = validTournament.rounds[0].matches[0];
assert.equal(validSeries.team1SeriesWins, 1);
assert.equal(validSeries.team2SeriesWins, 1);
assert.equal(validSeries.games.length, 2);
console.log("✓ a correctly linked tournament map still saves normally");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v21-3-"));
const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));

try {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [],
      teamDatabase: [],
      playerDatabase: [],
      tournament,
      tournamentHistory: [],
      activeTournamentMatch: activeRef,
      testLab: {
        version: 1,
        activeSeries: {
          id: "lab-1",
          team1Name: "Spirit",
          team2Name: "NAVI 2021",
          totalGames: 5,
          matches: [],
        },
        seriesHistory: [],
      },
    },
  });

  const unrelatedMatch = {
    liveSessionToken: "unrelated-session",
    matchName: "TEST",
    map: "Inferno",
    teams: [
      { id: "team-1", databaseTeamId: "spirit-id", name: "Spirit" },
      { id: "team-2", databaseTeamId: "navi-id", name: "NAVI 2021" },
    ],
    players: [],
    rounds: [
      { number: 1, winnerTeamId: "team-2" },
      { number: 2, winnerTeamId: "team-2" },
    ],
  };

  const archived = db.archiveCompletedLiveMatch({
    sessionId: "unrelated-session",
    status: "completed",
    updatedAt: new Date().toISOString(),
    match: unrelatedMatch,
  });
  assert.equal(archived.archived, true);
  const saved = db.getCollection("matches")[0];
  assert.equal(saved.tournamentId, null);
  assert.equal(saved.tournamentMatch, null);
  assert.equal(db.getSingleton("activeTournamentMatch"), null);
  console.log("✓ backend strips a stale tournament link before auto-archiving a completed live match");

  const beforeTestCount = db.getCollection("matches").length;
  const testArchive = db.archiveCompletedLiveMatch({
    sessionId: "rating-safe-test",
    status: "completed",
    updatedAt: new Date().toISOString(),
    match: {
      ...unrelatedMatch,
      liveSessionToken: "rating-safe-test",
      testMode: true,
      ratingProtected: true,
    },
  });
  assert.equal(testArchive.archived, false);
  assert.equal(testArchive.reason, "test-mode");
  assert.equal(db.getCollection("matches").length, beforeTestCount);
  console.log("✓ rating-safe Testing Lab sessions never enter competitive Match History");

  const insertSession = db.db.prepare(`
    INSERT INTO live_sessions(session_id, payload, status, updated_at)
    VALUES (?, ?, ?, ?)
  `);
  for (let index = 0; index < 14; index += 1) {
    const sessionId = `test-session-${String(index + 1).padStart(2, "0")}`;
    insertSession.run(
      sessionId,
      JSON.stringify({
        kind: "cs-match-tracker-live-match",
        sessionId,
        status: "completed",
        match: {
          ...unrelatedMatch,
          liveSessionToken: sessionId,
          testMode: true,
          ratingProtected: true,
        },
      }),
      "completed",
      new Date(Date.UTC(2026, 7, 15, 0, index, 0)).toISOString()
    );
  }
  const testPrune = db.pruneLiveSessions({ keepRecent: 12 });
  assert.equal(testPrune.deletedCount, 2);
  assert.equal(
    db.db.prepare("SELECT COUNT(*) AS count FROM live_sessions").get().count,
    12
  );
  console.log("✓ old completed Test Lab recovery copies prune after the protected 12-session window");

  const backup = db.createBackup();
  assert.equal(backup.data.testLab.activeSeries.totalGames, 5);
  console.log("✓ Testing Lab series/results round-trip through full Railway backups");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}

const normalized = normalizeFullBackup({
  kind: "cs-legacy-backup",
  version: 1,
  data: {
    matchHistory: [],
    teamDatabase: [],
    playerDatabase: [],
    tournament: null,
    tournamentHistory: [],
    activeTournamentMatch: null,
    testLab: { version: 1, activeSeries: null, seriesHistory: [{ id: "archive-1" }] },
  },
});
assert.equal(normalized.testLab.seriesHistory[0].id, "archive-1");
console.log("✓ full backup restore keeps Testing Lab history");

assert.throws(
  () =>
    normalizeImportedMatch({
      match: {
        testMode: true,
        ratingProtected: true,
        teams: [{ name: "A" }, { name: "B" }],
        players: [],
        rounds: [],
      },
    }),
  /cannot be imported into competitive Match History/
);
console.log("✓ a Testing Lab export cannot be accidentally imported as a competitive match");

console.log("\nv21.3 tournament safety + Testing Lab regression passed.");
