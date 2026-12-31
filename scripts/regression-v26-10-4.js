import assert from "node:assert/strict";
import fs from "node:fs";
import { buildAutomaticVeto, getPredictionHistoryForSeries } from "../src/utils/v21MatchIntelligence.js";
import { recoverSeriesVeto } from "../src/utils/seriesVetoRecovery.js";
import { prepareSeriesVeto } from "../src/utils/automaticSeriesSetup.js";

const team1 = { id: "lg", name: "Luminosity 2016" };
const team2 = { id: "falcons", name: "Falcons 2026" };
const series = {
  id: "series-legacy",
  tournamentId: "t-legacy",
  team1,
  team2,
  bestOf: 3,
  games: [],
  veto: null,
};
const historyBefore = [
  { id: "old-1", team1Name: "Luminosity 2016", team2Name: "Other", map: "Mirage", team1Score: 16, team2Score: 10, completedAt: "2026-10-20T10:00:00Z", match: { teams: [{ name: "Luminosity 2016" }, { name: "Other" }] } },
  { id: "old-2", team1Name: "Falcons 2026", team2Name: "Other", map: "Nuke", team1Score: 16, team2Score: 12, completedAt: "2026-10-20T11:00:00Z", match: { teams: [{ name: "Falcons 2026" }, { name: "Other" }] } },
];
const original = buildAutomaticVeto({ matchHistory: historyBefore, team1, team2, bestOf: 3, seedKey: series.id });
const map1 = {
  id: "played-map-1",
  tournamentName: "Legacy Recovery Cup",
  tournamentId: "t-legacy",
  seriesBestOf: 3,
  tournamentRound: "Semifinals",
  team1Name: team1.name,
  team2Name: team2.name,
  map: original.selectedMaps[0],
  team1Score: 16,
  team2Score: 10,
  winnerName: team1.name,
  completedAt: "2026-10-23T20:00:00Z",
  tournamentMatch: { matchId: series.id, gameNumber: 1, seriesBestOf: 3 },
  match: { teams: [{ databaseTeamId: team1.id, name: team1.name }, { databaseTeamId: team2.id, name: team2.name }] },
};
const startedSeries = { ...series, games: [{ gameNumber: 1, map: original.selectedMaps[0], completedMatchId: map1.id }] };
const recovered = recoverSeriesVeto({ series: startedSeries, matchHistory: [...historyBefore, map1] });
assert.equal(recovered.source, "automatic-recovery", "legacy in-progress automatic veto is reconstructed");
assert.deepEqual(recovered.veto.selectedMaps, original.selectedMaps, "recovery restores exact automatic map order");

const mismatched = recoverSeriesVeto({
  series: { ...startedSeries, games: [{ gameNumber: 1, map: "Cobblestone", completedMatchId: map1.id }] },
  matchHistory: [...historyBefore, { ...map1, map: "Cobblestone" }],
});
assert.equal(mismatched.veto, null, "recovery refuses a veto when played-map prefix does not match");

const pageSource = fs.readFileSync(new URL("../src/pages/SeriesDetailsPage.jsx", import.meta.url), "utf8");
assert.match(pageSource, /recoverSeriesVeto\(\{ series: selectedSeries, matchHistory \}\)/, "Match Center uses veto recovery");
assert.match(pageSource, /Recovered the original automatic veto/, "Match Center explains legacy recovery");

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.match(appSource, /prepareSeriesVeto\(\{[\s\S]*series:[\s\S]*bracketMatch/, "start-map path prepares the veto");
assert.deepEqual(prepareSeriesVeto({ series: startedSeries, matchHistory: [...historyBefore, map1] }).selectedMaps, recovered.veto.selectedMaps, "start-map path recovers the original veto");

console.log("✓ v26.10.4 legacy in-progress veto recovery regression verified");
