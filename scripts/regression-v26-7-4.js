import assert from "node:assert/strict";
import {
  normalizeMapIdentity,
  reconstructTournamentMapFromLog,
} from "../src/utils/tournamentLogRecovery.js";

const supportedMapForms = [
  ["Ancient", "mg_de_ancient de_ancient"],
  ["Anubis", "mg_de_anubis de_anubis"],
  ["Cache", "mg_de_cache de_cache"],
  ["Cobblestone", "mg_de_cbble de_cbble"],
  ["Dust II", "mg_de_dust2 de_dust2"],
  ["Inferno", "mg_de_inferno de_inferno"],
  ["Mirage", "mg_de_mirage de_mirage"],
  ["Nuke", "mg_de_nuke de_nuke"],
  ["Overpass", "mg_de_overpass de_overpass"],
  ["Train", "mg_de_train de_train"],
  ["Vertigo", "mg_de_vertigo de_vertigo"],
];

for (const [storedName, parserName] of supportedMapForms) {
  assert.equal(
    normalizeMapIdentity(storedName),
    normalizeMapIdentity(parserName),
    `${storedName} should match its Source map identity`
  );
}

assert.notEqual(
  normalizeMapIdentity("Dust II"),
  normalizeMapIdentity("mg_de_mirage de_mirage"),
  "Different maps must keep different normalized identities"
);

const team1Names = ["alpha1", "alpha2", "alpha3", "alpha4", "alpha5"];
const team2Names = ["bravo1", "bravo2", "bravo3", "bravo4", "bravo5"];
const playerDatabase = [
  ...team1Names.map((name, index) => ({ id: `a-${index}`, name, teamId: "alpha-db" })),
  ...team2Names.map((name, index) => ({ id: `b-${index}`, name, teamId: "bravo-db" })),
];

const selectedSeries = {
  id: "repair-series",
  roundName: "Final",
  team1: { id: "alpha-db", name: "Alpha" },
  team2: { id: "bravo-db", name: "Bravo" },
  games: [{
    gameNumber: 1,
    map: "Dust II",
    team1Score: 0,
    team2Score: 0,
    winner: "Alpha",
    completedMatchId: "repair-dust2-map",
  }],
};

const switches = [
  ...team1Names.map((name, index) =>
    `L 09/24/2026 - 01:00:${String(index).padStart(2, "0")}: "${name}<${100 + index}><BOT>" switched from team <Unassigned> to <CT>`
  ),
  ...team2Names.map((name, index) =>
    `L 09/24/2026 - 01:00:${String(index + 5).padStart(2, "0")}: "${name}<${200 + index}><BOT>" switched from team <Unassigned> to <TERRORIST>`
  ),
];

function makeLog(mapId) {
  return [
    `L 09/24/2026 - 01:00:00: World triggered "Match_Start" on "de_${mapId}"`,
    ...switches,
    'L 09/24/2026 - 01:00:10: World triggered "Round_Start"',
    'L 09/24/2026 - 01:00:20: Team "CT" triggered "SFUI_Notice_CTs_Win" (CT "1") (T "0")',
    `L 09/24/2026 - 01:00:20: MatchStatus: Score: 1:0 on map "de_${mapId}" RoundsPlayed: 1`,
    'L 09/24/2026 - 01:00:20: World triggered "Round_End"',
    `L 09/24/2026 - 01:00:20: Game Over: competitive mg_de_${mapId} de_${mapId} score 1:0 after 1 min`,
  ].join("\n");
}

const repaired = reconstructTournamentMapFromLog({
  logText: makeLog("dust2"),
  fileName: "dust2-full.log",
  selectedSeries,
  game: selectedSeries.games[0],
  tournament: { id: "repair-cup", name: "Repair Cup" },
  matchHistory: [],
  playerDatabase,
  tournamentRef: { stageType: "bracket", stageName: "Final" },
  allowReplace: true,
});

assert.equal(repaired.completedMatch.id, "repair-dust2-map");
assert.equal(repaired.completedMatch.team1Score, 1);
assert.equal(repaired.completedMatch.team2Score, 0);
assert.equal(repaired.snapshot.diagnostics.matchedPlayers, 10);

assert.throws(
  () => reconstructTournamentMapFromLog({
    logText: makeLog("mirage"),
    fileName: "wrong-map.log",
    selectedSeries,
    game: selectedSeries.games[0],
    tournament: { id: "repair-cup", name: "Repair Cup" },
    matchHistory: [],
    playerDatabase,
    tournamentRef: { stageType: "bracket", stageName: "Final" },
    allowReplace: true,
  }),
  /Wrong map log\. Expected Dust II/i,
  "Repair must still reject a genuinely different map log"
);

console.log("✓ v26.7.4 repair accepts normalized map identities and rejects genuinely wrong maps");
