import fs from "node:fs";
import assert from "node:assert/strict";
import {
  V21_MAP_POOL,
  buildAutomaticVeto,
  buildManualVeto,
  buildSeriesPrediction,
  calculateMapTeamRatings,
  getActiveMapPool,
  getBiggestUpsets,
  getMapRatingGrade,
} from "../src/utils/v21MatchIntelligence.js";

function saved({ id, date, team1, team2, score1, score2, map = "Mirage" }) {
  return {
    id,
    completedAt: date,
    team1Score: score1,
    team2Score: score2,
    winnerName: score1 > score2 ? team1 : score2 > score1 ? team2 : "Tie",
    match: {
      map,
      teams: [{ id: "team-1", name: team1 }, { id: "team-2", name: team2 }],
      players: [],
      rounds: [],
      team1Score: score1,
      team2Score: score2,
    },
  };
}

const history = [];
for (let index = 0; index < 8; index += 1) {
  history.push(saved({
    id: `alpha-${index}`,
    date: `2026-01-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`,
    team1: "Alpha",
    team2: "Bravo",
    score1: 16,
    score2: index % 3 === 0 ? 12 : 8,
    map: index % 2 === 0 ? "Mirage" : "Nuke",
  }));
}

const mapRatings = calculateMapTeamRatings(history);
assert.ok(mapRatings.alpha.maps.Mirage.rating > 50, "Alpha Mirage rating should rise after repeated wins");
assert.ok(mapRatings.bravo.maps.Mirage.rating < 50, "Bravo Mirage rating should fall after repeated losses");
assert.ok(["S", "A", "B", "C", "D", "F"].includes(getMapRatingGrade(mapRatings.alpha.maps.Mirage.rating)));

const activePool = getActiveMapPool(history);
assert.equal(activePool.length, 7, "Automatic veto should use a seven-map active pool");

const autoVeto = buildAutomaticVeto({
  matchHistory: history,
  team1: { id: "alpha", name: "Alpha" },
  team2: { id: "bravo", name: "Bravo" },
  bestOf: 3,
});
assert.equal(autoVeto.selectedMaps.length, 3);
assert.equal(new Set(autoVeto.selectedMaps).size, 3);
assert.equal(autoVeto.steps.filter((step) => step.type === "ban").length, 4, "BO3 from seven maps should contain four bans");
assert.ok(autoVeto.steps.some((step) => step.type === "ban"));
assert.ok(autoVeto.steps.some((step) => step.type === "pick"));
assert.equal(autoVeto.steps.at(-1).type, "decider");

const manual = buildManualVeto({
  team1: { id: "alpha", name: "Alpha" },
  team2: { id: "bravo", name: "Bravo" },
  bestOf: 3,
  selectedMaps: ["Mirage", "Nuke", "Inferno"],
});
assert.deepEqual(manual.selectedMaps, ["Mirage", "Nuke", "Inferno"]);
assert.throws(() => buildManualVeto({
  team1: { id: "alpha", name: "Alpha" },
  team2: { id: "bravo", name: "Bravo" },
  bestOf: 3,
  selectedMaps: ["Mirage", "Mirage", "Inferno"],
}), /only appear once/i);

const prediction = buildSeriesPrediction({
  matchHistory: history,
  team1Name: "Alpha",
  team2Name: "Bravo",
  bestOf: 3,
  maps: manual.selectedMaps,
});
assert.equal(prediction.mapPredictions.length, 3);
assert.ok(prediction.team1SeriesProbability > 0.5, "Alpha should be favored after repeated wins");
assert.ok(Math.abs(prediction.team1SeriesProbability + prediction.team2SeriesProbability - 1) < 1e-9);
assert.match(prediction.mostLikelyScore, /^[0-2]-[0-2]$/);
assert.ok(prediction.explanations.length >= 1);

// Build a rating gap and then have the underdog win to populate upset records.
const upsetHistory = [...history];
upsetHistory.push(saved({
  id: "upset",
  date: "2026-02-01T12:00:00.000Z",
  team1: "Bravo",
  team2: "Alpha",
  score1: 16,
  score2: 6,
  map: "Inferno",
}));
const upsets = getBiggestUpsets(upsetHistory);
assert.ok(upsets.some((entry) => entry.winner === "Bravo" && entry.opponent === "Alpha"));
assert.ok(upsets[0].score >= 3 && upsets[0].score <= 10);

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.match(appSource, /bracketMatch\.veto\?\.selectedMaps\?\.\[gameNumber - 1\]/);

console.log("v21 map & match intelligence regressions passed:");
console.log(`- Alpha Mirage map rating: ${mapRatings.alpha.maps.Mirage.rating} (${mapRatings.alpha.maps.Mirage.grade})`);
console.log(`- Auto veto: ${autoVeto.selectedMaps.join(" / ")}`);
console.log(`- Predicted Alpha series chance: ${(prediction.team1SeriesProbability * 100).toFixed(1)}%`);
console.log(`- Biggest synthetic upset score: ${upsets[0].score}/10`);
console.log(`- Map pool supports ${V21_MAP_POOL.length} CS Legacy maps`);
