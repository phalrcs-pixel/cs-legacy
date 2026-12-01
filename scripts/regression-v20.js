import assert from "node:assert/strict";
import {
  calculateTeamElo,
  getExpectedWinProbability,
  TEAM_RATING_SETTINGS,
} from "../src/utils/teamElo.js";

function standalone({ id, date, team1 = "Alpha", team2 = "Bravo", score1, score2 }) {
  return {
    id,
    completedAt: date,
    team1Score: score1,
    team2Score: score2,
    winnerName: score1 > score2 ? team1 : team2,
    match: {
      teams: [
        { id: "team-1", name: team1 },
        { id: "team-2", name: team2 },
      ],
      players: [],
      rounds: [],
    },
  };
}

function seriesMaps({ stageName, championship = false, tournamentId = "v20-cup" }) {
  return [
    { score1: 16, score2: 8 },
    { score1: 16, score2: 10 },
  ].map((score, index) => ({
    id: `${tournamentId}-${index + 1}`,
    completedAt: `2026-08-01T1${index}:00:00Z`,
    team1Score: score.score1,
    team2Score: score.score2,
    winnerName: "Alpha",
    tournamentId,
    tournamentRound: stageName,
    seriesBestOf: 3,
    tournamentMatch: {
      matchId: `${tournamentId}-series`,
      seriesBestOf: 3,
      gameNumber: index + 1,
      stageName,
      isChampionship: championship,
      bracket: championship ? "Grand Final" : "Playoffs",
    },
    match: {
      teams: [
        { id: "team-1", name: "Alpha" },
        { id: "team-2", name: "Bravo" },
      ],
      players: [],
      rounds: [],
    },
  }));
}

const favoriteChance = getExpectedWinProbability(60, 50);
assert.ok(
  favoriteChance > 0.8 && favoriteChance < 0.82,
  "A 10-point advantage should be strong, not near-certain"
);

const early = calculateTeamElo(
  seriesMaps({ stageName: "Round of 16", tournamentId: "early" })
);
const final = calculateTeamElo(
  seriesMaps({ stageName: "Grand Final", championship: true, tournamentId: "final" })
);
const earlyWinner = early.find((team) => team.name === "Alpha");
const finalWinner = final.find((team) => team.name === "Alpha");
const finalLoser = final.find((team) => team.name === "Bravo");
const earlyGain = earlyWinner.elo - 50;
const finalGain = finalWinner.elo - 50;

assert.equal(earlyWinner.ratingEvents, 1, "A BO3 must remain one rating event");
assert.equal(finalWinner.ratingEvents, 1, "A championship BO3 must remain one rating event");
assert.ok(finalGain > earlyGain * 1.35, "Winning a tournament final must award materially more rating than an early series");
assert.equal(finalWinner.championshipsWon, 1, "The champion should record one title in the rating model");
assert.equal(finalWinner.elo + finalLoser.elo, 100, "Championship bonuses must remain zero-sum");
assert.equal(finalWinner.ratingHistory[0].stageMultiplier, 1.5, "The final must use the 1.50x championship multiplier");

const alternating = [];
for (let index = 0; index < 17; index += 1) {
  alternating.push(
    standalone({
      id: `k-${index}`,
      date: `2026-07-${String(index + 1).padStart(2, "0")}T12:00:00Z`,
      score1: index % 2 === 0 ? 16 : 14,
      score2: index % 2 === 0 ? 14 : 16,
    })
  );
}
const kRatings = calculateTeamElo(alternating);
const alphaK = kRatings.find((team) => team.name === "Alpha").ratingHistory;
assert.equal(alphaK[0].kFactor, 9, "New teams should start with provisional K=9");
assert.equal(alphaK[5].kFactor, 6.75, "After five rating events teams should move to K=6.75");
assert.equal(alphaK[15].kFactor, 4.5, "Established teams should settle at K=4.5");
assert.equal(kRatings.find((team) => team.name === "Alpha").provisional, false);

// A balanced 16-team synthetic league: 55 standalone BO1 maps with the stronger
// seed always winning. BO1 movement is intentionally reduced, but repeated
// results must still create a useful rating spread.
const teamCount = 16;
let rotation = Array.from({ length: teamCount }, (_, index) => index);
const pairings = [];
for (let round = 0; round < teamCount - 1 && pairings.length < 55; round += 1) {
  for (let index = 0; index < teamCount / 2 && pairings.length < 55; index += 1) {
    const first = rotation[index];
    const second = rotation[teamCount - 1 - index];
    pairings.push([Math.min(first, second), Math.max(first, second)]);
  }
  rotation = [rotation[0], rotation.at(-1), ...rotation.slice(1, -1)];
}

const spreadHistory = pairings.map(([winnerIndex, loserIndex], index) => {
  const seedGap = loserIndex - winnerIndex;
  return standalone({
    id: `spread-${index}`,
    date: new Date(Date.UTC(2026, 5, 1, 0, index)).toISOString(),
    team1: `Team ${winnerIndex + 1}`,
    team2: `Team ${loserIndex + 1}`,
    score1: 16,
    score2: Math.max(4, 14 - Math.min(seedGap, 10)),
  });
});
const spread = calculateTeamElo(spreadHistory);
const highest = spread[0].elo;
const lowest = spread.at(-1).elo;
assert.ok(highest >= 60, `55-map strong team should separate above 60; got ${highest}`);
assert.ok(lowest <= 40, `55-map weak team should separate below 40; got ${lowest}`);
assert.ok(highest - lowest >= 20, "Repeated BO1 results should still create a useful rating spread");

console.log("v20 team rating regressions passed:");
console.log(`- 10-point favorite chance: ${(favoriteChance * 100).toFixed(1)}%`);
console.log(`- Early-series winner gain: +${earlyGain}`);
console.log(`- Championship winner gain: +${finalGain} (${TEAM_RATING_SETTINGS.stageMultipliers.championship.toFixed(2)}x stage)`);
console.log(`- 55-map synthetic range: ${lowest}-${highest} (${highest - lowest} points)`);
console.log("- Provisional K: 9 -> 6.75 -> 4.5");
