import assert from "node:assert/strict";
import { getSavedMatchTeamOutcome } from "../src/utils/matchOutcome.js";

const savedMatch = {
  team1Score: 16,
  team2Score: 14,
  winnerName: "Old Team Name",
  match: {
    teams: [
      { id: "team-a", name: "Astralis 2018" },
      { id: "team-b", name: "Vitality 2026" },
    ],
  },
};

assert.equal(getSavedMatchTeamOutcome(savedMatch, { teamId: "team-a" }).result, "Win", "team-one player receives the score-based win");
assert.equal(getSavedMatchTeamOutcome(savedMatch, { teamId: "team-b" }).result, "Loss", "team-two player receives the score-based loss");

const secondTeamWin = { ...savedMatch, team1Score: 11, team2Score: 16, winnerName: "" };
assert.equal(getSavedMatchTeamOutcome(secondTeamWin, { teamId: "team-b" }).result, "Win", "team-two wins work without winnerName");

const tie = { ...savedMatch, team1Score: 15, team2Score: 15 };
assert.equal(getSavedMatchTeamOutcome(tie, { teamName: "Astralis 2018" }).result, "Tie", "ties remain separate from losses");

console.log("✓ v22.11.3 player and team profiles share score-based W/L outcomes");
