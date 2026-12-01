import assert from "node:assert/strict";
import fs from "node:fs";
import { buildMatchHistoryEntries } from "../src/utils/seriesHistory.js";

const veto = {
  mode: "manual",
  completed: true,
  selectedMaps: ["Dust II", "Mirage", "Nuke"],
  steps: [],
  sidePlan: [],
};

const base = {
  tournamentName: "Test Cup",
  tournamentId: "t-1",
  seriesBestOf: 3,
  tournamentRound: "Semifinals",
  team1Name: "Luminosity 2016",
  team2Name: "Falcons 2026",
};
const saved = {
  ...base,
  id: "map-1",
  matchName: "Test Cup - Semifinals - Luminosity 2016 vs Falcons 2026 - Map 1",
  map: "Dust II",
  team1Score: 16,
  team2Score: 10,
  winnerName: "Luminosity 2016",
  completedAt: "2026-10-23T20:00:00.000Z",
  tournamentMatch: {
    stageType: "bracket",
    stageName: "Semifinals",
    matchId: "series-1",
    seriesBestOf: 3,
    gameNumber: 1,
    seriesVeto: veto,
  },
  match: {
    teams: [
      { databaseTeamId: "lg", name: "Luminosity 2016" },
      { databaseTeamId: "falcons", name: "Falcons 2026" },
    ],
    rounds: [],
  },
};

const entries = buildMatchHistoryEntries([saved]);
assert.equal(entries.length, 1, "one series is reconstructed");
assert.equal(entries[0].kind, "series", "saved tournament map reconstructs a series");
assert.deepEqual(entries[0].series.veto?.selectedMaps, veto.selectedMaps, "reconstructed series keeps the full veto map order");
assert.equal(entries[0].series.games.length, 1, "only the played map is recorded as completed");
assert.equal(entries[0].series.bestOf, 3, "BO3 identity is retained");

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.match(appSource, /seriesVeto:\s*structuredClone\(activeSeriesForCompletedMatch\.veto\)/, "completed match snapshots the series veto");
assert.match(appSource, /setSelectedSeries\(hydrateSeriesFromTournamentSources\(series\)\)/, "history-opened series hydrates from tournament state");
assert.match(appSource, /locateActiveTournamentSeries\(tournamentAfterCompletion, previousSeries\.id\)/, "post-map selected series refreshes from the updated tournament");

const seriesPage = fs.readFileSync(new URL("../src/pages/SeriesDetailsPage.jsx", import.meta.url), "utf8");
assert.match(seriesPage, /Array\.from\(\{ length: Number\(selectedSeries\.bestOf \|\| 3\) \}/, "prediction fallback keeps the full BO length instead of collapsing to played maps");

console.log("✓ v26.10.3 series veto persistence and Match Center reopen regression verified");
