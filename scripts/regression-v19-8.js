import { reconstructTournamentMapFromLog } from "../src/utils/tournamentLogRecovery.js";
import { calculatePlayerStats, finalizePlayerStats } from "../src/utils/playerStats.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const team1Names = ["coldzera", "fer", "TACO", "felps", "boltz"];
const team2Names = ["cadiaN", "stavn", "sjuush", "b0RUP", "refrezh"];
const players = [
  ...team1Names.map((name, index) => ({
    id: `team-1-sk-${index}`,
    masterPlayerId: `sk-${index}`,
    name,
    teamId: "team-1",
    adr: 0,
  })),
  ...team2Names.map((name, index) => ({
    id: `team-2-heroic-${index}`,
    masterPlayerId: `heroic-${index}`,
    name,
    teamId: "team-2",
    adr: 0,
  })),
];

const selectedSeries = {
  id: "series-1",
  bestOf: 3,
  roundName: "Winners Round of 16",
  team1: { id: "sk-db", name: "SK Gaming Legacy" },
  team2: { id: "heroic-db", name: "Heroic 2021" },
  games: [
    {
      gameNumber: 1,
      map: "Ancient",
      team1Score: 16,
      team2Score: 11,
      winner: "SK Gaming Legacy",
      completedMatchId: "map-1",
    },
    {
      gameNumber: 3,
      map: "Cache",
      team1Score: 1,
      team2Score: 0,
      winner: "SK Gaming Legacy",
      completedMatchId: "missing-map-3",
    },
  ],
};

const templateMatch = {
  id: "map-1",
  team1Name: "SK Gaming Legacy",
  team2Name: "Heroic 2021",
  team1Score: 16,
  team2Score: 11,
  completedAt: "8/7/2026, 7:00:00 PM",
  tournamentRound: "Winners Round of 16",
  tournamentMatch: { matchId: "series-1", gameNumber: 1 },
  match: {
    matchName: "Template",
    map: "Ancient",
    teams: [
      { id: "team-1", databaseTeamId: "sk-db", name: "SK Gaming Legacy" },
      { id: "team-2", databaseTeamId: "heroic-db", name: "Heroic 2021" },
    ],
    players,
    rounds: [],
  },
};

const switches = [
  ...team1Names.map((name, index) => `L 08/07/2026 - 20:00:${String(index).padStart(2, "0")}: "${name}<${100 + index}><BOT>" switched from team <Unassigned> to <CT>`),
  ...team2Names.map((name, index) => `L 08/07/2026 - 20:00:${String(index + 5).padStart(2, "0")}: "${name}<${200 + index}><BOT>" switched from team <Unassigned> to <TERRORIST>`),
];

const logText = [
  'L 08/07/2026 - 20:00:00: World triggered "Match_Start" on "de_cache"',
  ...switches,
  'L 08/07/2026 - 20:00:10: World triggered "Round_Start"',
  'L 08/07/2026 - 20:00:20: "coldzera<100><BOT><CT>" [0 0 0] attacked "cadiaN<200><BOT><TERRORIST>" [0 0 0] with "ak47" (damage "100") (damage_armor "0") (health "0") (armor "0") (hitgroup "head")',
  'L 08/07/2026 - 20:00:20: "coldzera<100><BOT><CT>" [0 0 0] killed "cadiaN<200><BOT><TERRORIST>" [0 0 0] with "ak47" (headshot)',
  'L 08/07/2026 - 20:00:30: Team "CT" triggered "SFUI_Notice_CTs_Win" (CT "1") (T "0")',
  'L 08/07/2026 - 20:00:30: MatchStatus: Score: 1:0 on map "de_cache" RoundsPlayed: 1',
  'L 08/07/2026 - 20:00:30: World triggered "Round_End"',
  'L 08/07/2026 - 20:00:30: Game Over: competitive mg_de_cache de_cache score 1:0 after 1 min',
].join("\n");

const result = reconstructTournamentMapFromLog({
  logText,
  fileName: "cache-map3.log",
  selectedSeries,
  game: selectedSeries.games[1],
  tournament: { id: "tournament-1", name: "MLT" },
  matchHistory: [templateMatch],
  playerDatabase: [],
  tournamentRef: {
    stageType: "bracket",
    stageName: "Winners Round of 16",
    roundIndex: 0,
    matchIndex: 1,
  },
});

assert(result.completedMatch.id === "missing-map-3", "Recovery must reuse the tournament map ID.");
assert(result.completedMatch.team1Score === 1 && result.completedMatch.team2Score === 0, "Recovered score is wrong.");
assert(result.completedMatch.match.players.length === 10, "Recovered roster should have 10 players.");
assert(result.snapshot.diagnostics.matchedPlayers === 10, "All 10 players should match the log.");
assert(result.snapshot.roundsCompleted === 1, "Completed round should be recovered.");
assert(result.completedMatch.match.logTracking.recoveredFromLog === true, "Recovery metadata missing.");

const coldzera = result.completedMatch.match.players.find((player) => player.name === "coldzera");
const coldzeraStats = finalizePlayerStats(
  calculatePlayerStats(result.completedMatch.match, coldzera),
  Number(coldzera.adr || 0).toFixed(1),
  1
);
assert(coldzeraStats.totalKills === 1, "Recovered player stats are wrong.");
assert(coldzeraStats.averageAdr === "100.0", "Recovered ADR should use actual HP removed.");

let rejectedWrongScore = false;
try {
  reconstructTournamentMapFromLog({
    logText,
    fileName: "wrong.log",
    selectedSeries,
    game: { ...selectedSeries.games[1], team1Score: 16, team2Score: 12 },
    tournament: { id: "tournament-1", name: "MLT" },
    matchHistory: [templateMatch],
    playerDatabase: [],
    tournamentRef: { stageType: "bracket", stageName: "Winners Round of 16" },
  });
} catch (error) {
  rejectedWrongScore = /score mismatch/i.test(error.message);
}
assert(rejectedWrongScore, "Recovery must reject a log whose final score does not match the bracket.");

console.log("v19.8 regression passed: missing tournament map can be rebuilt from a raw log and incorrect logs are rejected.");
