import assert from "node:assert/strict";
import { buildManualVeto } from "../src/utils/v21MatchIntelligence.js";
import {
  buildVetoSidePlan,
  flipDeciderSide,
  getStartingSideWinStats,
  getVetoSideAssignment,
  setOpponentSideChoice,
} from "../src/utils/vetoSideSelection.js";

const alpha = { id: "alpha", name: "Alpha" };
const bravo = { id: "bravo", name: "Bravo" };

function savedMatch({ map, ctTeam = "team-1", winner = "team-1" }) {
  const ctName = ctTeam === "team-1" ? "Alpha" : "Bravo";
  const tName = ctTeam === "team-1" ? "Bravo" : "Alpha";
  return {
    team1Score: winner === "team-1" ? 16 : 10,
    team2Score: winner === "team-2" ? 16 : 10,
    match: {
      map,
      teams: [
        { id: "team-1", name: ctTeam === "team-1" ? ctName : tName },
        { id: "team-2", name: ctTeam === "team-2" ? ctName : tName },
      ],
      players: [],
      rounds: [
        {
          number: 1,
          winnerTeamId: winner,
          teamSides: ctTeam === "team-1"
            ? { "team-1": "CT", "team-2": "TERRORIST" }
            : { "team-1": "TERRORIST", "team-2": "CT" },
          playerRoundStats: {},
        },
      ],
    },
  };
}

const history = [
  savedMatch({ map: "Anubis", ctTeam: "team-1", winner: "team-1" }),
  savedMatch({ map: "Anubis", ctTeam: "team-2", winner: "team-2" }),
  savedMatch({ map: "Anubis", ctTeam: "team-1", winner: "team-1" }),
  savedMatch({ map: "Anubis", ctTeam: "team-2", winner: "team-2" }),
  savedMatch({ map: "Anubis", ctTeam: "team-1", winner: "team-2" }),
  savedMatch({ map: "Mirage", ctTeam: "team-1", winner: "team-2" }),
];

const anubisStats = getStartingSideWinStats(history, "Anubis");
assert.equal(anubisStats.matches, 5);
assert.equal(anubisStats.ctWins, 4);
assert.equal(anubisStats.ctWinRate, 0.8);
assert.equal(anubisStats.recommendedSide, "CT");

const veto = buildManualVeto({
  team1: alpha,
  team2: bravo,
  bestOf: 3,
  selectedMaps: ["Anubis", "Mirage", "Nuke"],
});

let withPlan = {
  ...veto,
  sidePlan: buildVetoSidePlan({
    veto,
    team1: alpha,
    team2: bravo,
    matchHistory: history,
  }),
};

assert.equal(withPlan.sidePlan[0].pickedByTeamId, "alpha");
assert.equal(withPlan.sidePlan[0].chooserTeamId, "bravo", "opponent chooses side on Alpha's pick");
assert.equal(withPlan.sidePlan[1].pickedByTeamId, "bravo");
assert.equal(withPlan.sidePlan[1].chooserTeamId, "alpha", "opponent chooses side on Bravo's pick");
assert.equal(withPlan.sidePlan[2].method, "coin-flip");
assert.equal(withPlan.sidePlan[0].history.mapCtWinRate, 0.8);

withPlan = setOpponentSideChoice(withPlan, 1, "CT", alpha, bravo);
let map1 = getVetoSideAssignment(withPlan, 1);
assert.equal(map1.ctStartTeamId, "bravo");
assert.equal(map1.tStartTeamId, "alpha");
assert.equal(map1.chosenSide, "CT");

withPlan = setOpponentSideChoice(withPlan, 2, "TERRORIST", alpha, bravo);
let map2 = getVetoSideAssignment(withPlan, 2);
assert.equal(map2.chooserTeamId, "alpha");
assert.equal(map2.tStartTeamId, "alpha");
assert.equal(map2.ctStartTeamId, "bravo");

withPlan = flipDeciderSide(withPlan, 3, alpha, bravo, () => 0.25);
const map3 = getVetoSideAssignment(withPlan, 3);
assert.equal(map3.ctStartTeamId, "alpha");
assert.equal(map3.tStartTeamId, "bravo");
assert.equal(map3.locked, true);

// A second flip attempt must not reroll a locked decider.
withPlan = flipDeciderSide(withPlan, 3, alpha, bravo, () => 0.99);
assert.equal(getVetoSideAssignment(withPlan, 3).ctStartTeamId, "alpha");

console.log("✓ map picker gives starting-side choice to the opponent");
console.log("✓ veto preview calculates map-specific CT-start history and recommendation");
console.log("✓ decider uses a single locked 50/50 coin flip");
console.log("v21.5 veto side-selection regression passed.");

// Pre-match prediction history must stay stable after Map 1 is saved. Match
// timestamps are stored as locale strings, so this catches lexicographic date
// comparison regressions such as 8/9 sorting after 8/15 as text.
const { buildSeriesPrediction, getPredictionHistoryForSeries } = await import("../src/utils/v21MatchIntelligence.js");

const seriesHistory = [
  { id: "old-1", completedAt: "8/9/2026, 1:00:00 PM" },
  { id: "old-2", completedAt: "8/14/2026, 1:00:00 PM" },
  { id: "series-map-1", completedAt: "8/15/2026, 2:00:00 PM" },
  { id: "later-match", completedAt: "8/16/2026, 1:00:00 PM" },
];
const selectedSeries = {
  games: [{ gameNumber: 1, completedMatchId: "series-map-1" }],
};
const frozenHistory = getPredictionHistoryForSeries(selectedSeries, seriesHistory);
assert.deepEqual(
  frozenHistory.map((match) => match.id),
  ["old-1", "old-2"],
  "pre-match history should include every match before series start and exclude current/later matches"
);

// Live BO5 probabilities must condition on the current series score instead of
// restarting from 0-0. With four 50/50 remaining maps and a 1-0 lead, team 1
// wins the series 68.75% of the time.
const livePrediction = buildSeriesPrediction({
  matchHistory: [],
  team1Name: "Alpha",
  team2Name: "Bravo",
  bestOf: 5,
  maps: ["Map 1", "Map 2", "Map 3", "Map 4", "Map 5"],
  currentTeam1Wins: 1,
  currentTeam2Wins: 0,
  startMapIndex: 1,
});
assert.equal(Number(livePrediction.team1SeriesProbability.toFixed(4)), 0.6875);
assert.match(livePrediction.mostLikelyScore, /^3-/);

console.log("✓ pre-match history remains frozen after Map 1");
console.log("✓ live series prediction conditions on the current score");
