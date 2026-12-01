import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { TrackerDatabase } from "../backend/database.js";

function buildMatch() {
  const players = [
    ...["b1t", "felps", "coldzera", "TACO", "fer"].map((name, index) => ({
      id: `team-1-${index}`,
      name,
      teamId: "team-1",
      adr: 70 + index,
    })),
    ...["stavn", "cadiaN", "TeSeS", "sjuush", "refrezh"].map((name, index) => ({
      id: `team-2-${index}`,
      name,
      teamId: "team-2",
      adr: 75 + index,
    })),
  ];
  const rounds = Array.from({ length: 28 }, (_, index) => ({
    number: index + 1,
    winnerTeamId: index < 16 ? "team-1" : "team-2",
    playerStats: Object.fromEntries(players.map((player) => [player.id, {
      kills: index % 3 === 0 ? 1 : 0,
      assists: 0,
      deaths: 0,
    }])),
  }));
  return {
    matchName: "SCC - Semifinals - SK Gaming Legacy vs Heroic 2021 - Map 3",
    map: "Cache",
    liveSessionToken: "map3-live-session",
    teams: [
      { id: "team-1", name: "SK Gaming Legacy" },
      { id: "team-2", name: "Heroic 2021" },
    ],
    players,
    rounds,
  };
}

const game3 = {
  gameNumber: 3,
  map: "Cache",
  team1Score: 16,
  team2Score: 12,
  winner: "SK Gaming Legacy",
  completedMatchId: "map3-live-session",
};

const tournament = {
  id: "scc",
  version: 18,
  name: "SCC",
  status: "In Progress",
  rounds: [{
    id: "sf",
    name: "Winners Semifinals", // intentionally differs from live display label
    matches: [{
      id: "sf-match-2",
      team1: { id: "sk", name: "SK Gaming Legacy" },
      team2: { id: "heroic", name: "Heroic 2021" },
      bestOf: 3,
      games: [
        { gameNumber: 1, map: "Ancient", team1Score: 16, team2Score: 11, winner: "SK Gaming Legacy", completedMatchId: "map1" },
        { gameNumber: 2, map: "Inferno", team1Score: 10, team2Score: 16, winner: "Heroic 2021", completedMatchId: "map2" },
        game3,
      ],
      team1SeriesWins: 2,
      team2SeriesWins: 1,
      winner: { id: "sk", name: "SK Gaming Legacy" },
      status: "Completed",
    }],
  }],
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v197-"));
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
      activeTournamentMatch: null,
    },
  });

  // Simulate a connectivity interruption: the parsed final snapshot reached the
  // durable live-session table, but its status row never transitioned from live.
  db.setLiveMatch({
    kind: "cs-match-tracker-live-match",
    version: 1,
    sessionId: "map3-live-session",
    status: "live",
    updatedAt: "2026-08-09T21:20:00.000Z",
    currentRoundIndex: 27,
    score: { team1: 16, team2: 12 },
    match: buildMatch(),
  });

  const result = db.recoverMissingTournamentMatchesFromLiveSessions();
  assert.equal(result.recovered, 1, "missing Map 3 should recover from retained live session");

  const restored = db.getItem("matches", "map3-live-session");
  assert.ok(restored, "Map 3 must be restored to Match History");
  assert.equal(restored.map, "Cache");
  assert.equal(restored.team1Score, 16);
  assert.equal(restored.team2Score, 12);
  assert.equal(restored.match?.players?.length, 10, "full player stats should survive recovery");
  assert.equal(restored.tournamentMatch?.gameNumber, 3, "restored history row must remain Map 3");

  const again = db.recoverMissingTournamentMatchesFromLiveSessions();
  assert.equal(again.totalRepaired, 0, "recovery should be idempotent");

  console.log("v19.7 regression passed");
  console.log("✓ missing final tournament map recovers even if live-session status is stuck live");
  console.log("✓ recovery tolerates historical tournament stage-label changes");
  console.log("✓ restored map keeps full player statistics and Map 3 linkage");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
