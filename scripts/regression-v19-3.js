import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";
import { resolveSeriesGameMatch } from "../src/utils/seriesMatchResolver.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function makeMatch({ name, token, team1Score = 10, team2Score = 16 }) {
  const players = [
    ...Array.from({ length: 5 }, (_, index) => ({
      id: `team-1-p${index + 1}`,
      name: `VP${index + 1}`,
      teamId: "team-1",
      adr: 70 + index,
    })),
    ...Array.from({ length: 5 }, (_, index) => ({
      id: `team-2-p${index + 1}`,
      name: `G2P${index + 1}`,
      teamId: "team-2",
      adr: 80 + index,
    })),
  ];

  const rounds = [];
  for (let index = 0; index < team1Score + team2Score; index += 1) {
    const winnerTeamId = index < team1Score ? "team-1" : "team-2";
    rounds.push({
      number: index + 1,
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
    map: "Cache",
    liveSessionToken: token,
    teams: [
      { id: "team-1", name: "Virtus.pro 2014" },
      { id: "team-2", name: "G2" },
    ],
    players,
    rounds,
  };
}

const game = {
  gameNumber: 1,
  map: "Cache",
  team1Score: 10,
  team2Score: 16,
  winner: "G2",
  completedMatchId: "v18-random-completed-id",
};

const series = {
  id: "series-g2-vp",
  roundName: "Winners Round of 16",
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
  rounds: [{
    id: "round-16",
    name: "Winners Round of 16",
    matches: [series],
  }],
};

const activeTournamentMatch = {
  stageType: "bracket",
  stageName: "Winners Round of 16",
  roundIndex: 0,
  matchIndex: 0,
  matchId: "series-g2-vp",
  seriesBestOf: 3,
  gameNumber: 1,
};

const livePayload = {
  kind: "cs-match-tracker-live-match",
  version: 1,
  sessionId: "live-session-g2-vp-map1",
  status: "completed",
  updatedAt: "2026-08-08T20:00:00.000Z",
  currentRoundIndex: 25,
  match: makeMatch({
    name: "MLT - Winners Round of 16 - Virtus.pro 2014 vs G2 - Map 1",
    token: "live-session-g2-vp-map1",
  }),
};

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v193-"));
const database = new TrackerDatabase(path.join(tempDir, "tracker.sqlite"));

try {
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
      activeTournamentMatch,
    },
  });

  database.setLiveMatch(livePayload);
  const archiveResult = database.archiveCompletedLiveMatch(livePayload);
  assert(archiveResult.archived, "Setup should archive the full-stat match under the live session id.");

  const wrongIdMatch = database.getItem("matches", "live-session-g2-vp-map1");
  assert(wrongIdMatch?.match?.players?.length === 10, "Wrong-id backend archive should still contain the full player stats.");
  assert(!database.getItem("matches", game.completedMatchId), "Tournament's v18 random completedMatchId should initially be missing.");

  // Frontend must be able to display the series even before the backend repair
  // finishes, by resolving the durable match through tournament metadata.
  const frontendResolved = resolveSeriesGameMatch([wrongIdMatch], series, game);
  assert(frontendResolved?.id === "live-session-g2-vp-map1", "Series Details fallback should resolve a wrong-id saved match.");

  const recovery = database.recoverMissingTournamentMatchesFromLiveSessions();
  assert(recovery.relinked === 1, "Expected the existing backend archive to be relinked to the v18 completedMatchId.");
  assert(recovery.recovered === 0, "Relinking an existing full-stat row should not create a second recovered copy.");

  const repaired = database.getItem("matches", game.completedMatchId);
  assert(repaired?.match?.players?.length === 10, "Relinked match must keep all player statistics.");
  assert(repaired?.tournamentMatch?.matchId === series.id, "Relinked match must reconnect to the correct tournament series.");
  assert(repaired?.tournamentMatch?.gameNumber === 1, "Relinked match must preserve the map number.");
  assert(!database.getItem("matches", "live-session-g2-vp-map1"), "Old live-session alias should be removed to avoid duplicate Match History cards.");

  const repairedResolved = resolveSeriesGameMatch([repaired], series, game);
  assert(repairedResolved?.id === game.completedMatchId, "Series Details should use the repaired canonical tournament id.");

  const secondPass = database.recoverMissingTournamentMatchesFromLiveSessions();
  assert(secondPass.totalRepaired === 0, "Tournament link repair must be idempotent.");

  console.log("v19.3 regression checks passed");
  console.log("✓ v18 random completedMatchId can relink to durable live-session archive");
  console.log("✓ full player stats survive relinking");
  console.log("✓ duplicate live-session alias is removed");
  console.log("✓ Series Details has metadata fallback before/after repair");
  console.log("✓ repair is idempotent");
} finally {
  database.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
