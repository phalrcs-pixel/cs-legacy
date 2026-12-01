import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function makeMatch({ name, team1 = "G2", team2 = "VP", team1Score = 13, team2Score = 8, token }) {
  const players = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `team-1-p${i + 1}`, name: `G2P${i + 1}`, teamId: "team-1", adr: 80 })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `team-2-p${i + 1}`, name: `VPP${i + 1}`, teamId: "team-2", adr: 70 })),
  ];
  const rounds = [];
  for (let i = 0; i < team1Score + team2Score; i += 1) {
    const winnerTeamId = i < team1Score ? "team-1" : "team-2";
    rounds.push({
      number: i + 1,
      winnerTeamId,
      playerStats: Object.fromEntries(players.map((player) => [player.id, {
        kills: player.teamId === winnerTeamId ? 1 : 0,
        assists: 0,
        deaths: player.teamId === winnerTeamId ? 0 : 1,
      }])),
    });
  }
  return {
    matchName: name,
    map: "Mirage",
    liveSessionToken: token,
    teams: [
      { id: "team-1", name: team1 },
      { id: "team-2", name: team2 },
    ],
    players,
    rounds,
  };
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v192-"));
const dbPath = path.join(tempDir, "tracker.sqlite");
const database = new TrackerDatabase(dbPath);

try {
  const tournament = {
    id: "cup-1",
    name: "Test Cup",
    version: 18,
    status: "In Progress",
    rounds: [{
      id: "round-1",
      name: "Semifinals",
      matches: [{
        id: "series-1",
        team1: { id: "g2", name: "G2" },
        team2: { id: "vp", name: "VP" },
        bestOf: 3,
        games: [{
          gameNumber: 1,
          map: "Mirage",
          team1Score: 13,
          team2Score: 8,
          winner: "G2",
          completedMatchId: "lost-map-1",
        }],
        team1SeriesWins: 1,
        team2SeriesWins: 0,
        status: "In Progress",
      }],
    }],
  };

  const livePayload = {
    kind: "cs-match-tracker-live-match",
    version: 1,
    sessionId: "session-map-1",
    status: "completed",
    updatedAt: "2026-08-08T20:00:00.000Z",
    currentRoundIndex: 20,
    match: makeMatch({
      name: "Test Cup - Semifinals - G2 vs VP - Map 1",
      token: "session-map-1",
    }),
  };

  // Simulate the failure: the completed live session survives, but a later
  // destructive browser backup replaces match history with an empty array.
  database.setLiveMatch(livePayload);
  database.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [],
      teamDatabase: [],
      playerDatabase: [],
      tournament,
      tournamentHistory: [],
      activeTournamentMatch: null,
    },
  });

  assert(database.getCollection("matches").length === 0, "Failure setup should have no saved match rows.");

  const recovered = database.recoverMissingTournamentMatchesFromLiveSessions();
  assert(recovered.recovered === 1, "Expected exactly one missing tournament map to be recovered.");

  const restored = database.getItem("matches", "lost-map-1");
  assert(restored?.match?.players?.length === 10, "Recovered map should retain all player data.");
  assert(restored?.team1Score === 13 && restored?.team2Score === 8, "Recovered map should retain the final score.");
  assert(restored?.tournamentMatch?.matchId === "series-1", "Recovered map should reconnect to its tournament series.");

  const secondPass = database.recoverMissingTournamentMatchesFromLiveSessions();
  assert(secondPass.recovered === 0, "Recovery must be idempotent.");

  const standalone = {
    ...livePayload,
    sessionId: "session-standalone",
    match: makeMatch({
      name: "Standalone Test",
      team1: "NAVI",
      team2: "Spirit",
      token: "session-standalone",
    }),
  };
  const archived = database.archiveCompletedLiveMatch(standalone);
  assert(archived.archived === true, "Completed live sessions should be archived directly by the backend.");
  assert(database.getItem("matches", "session-standalone")?.matchName === "Standalone Test", "Backend archive should use the live session token as a stable match id.");
  assert(database.archiveCompletedLiveMatch(standalone).archived === false, "Backend archive should not duplicate the same live session.");

  console.log("v19.2 regression checks passed");
  console.log("✓ missing tournament stats recovered from durable live session");
  console.log("✓ recovered map reconnects to original completedMatchId");
  console.log("✓ recovery is idempotent");
  console.log("✓ completed live sessions are archived with stable IDs");
} finally {
  database.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
