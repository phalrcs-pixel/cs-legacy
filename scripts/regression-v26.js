import assert from "node:assert/strict";
import { aggregateTeams } from "../src/utils/seasonEngine.js";
import { defaultTournamentRewards, normalizeTournamentRewards, tournamentPlacementAwards } from "../src/utils/tournamentRewards.js";

const teams = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel"].map((name, index) => ({ id: `t${index}`, name }));
const complete = (team1, team2, winner, isChampionship = false) => ({ status: "Completed", team1, team2, winner, isChampionship });
const tournament = {
  id: "event-v26",
  name: "V26 Invitational",
  tier: "A",
  status: "Completed",
  teams,
  champion: teams[0],
  rewardDefinition: { ...defaultTournamentRewards("A"), seriesWin: 4, mapWin: 1, frozen: true },
  rounds: [
    { name: "Quarterfinals", matches: [complete(teams[0], teams[7], teams[0]), complete(teams[1], teams[6], teams[1]), complete(teams[2], teams[5], teams[2]), complete(teams[3], teams[4], teams[3])] },
    { name: "Semifinals", matches: [complete(teams[0], teams[3], teams[0]), complete(teams[1], teams[2], teams[1])] },
    { name: "Final", matches: [complete(teams[0], teams[1], teams[0], true)] },
  ],
};

const awards = tournamentPlacementAwards(tournament);
assert.equal(awards.find((award) => award.team.id === "t0")?.points, 100, "A-tier champion receives 100 placement points");
assert.equal(awards.find((award) => award.team.id === "t1")?.points, 70, "runner-up receives 70 placement points");
assert.equal(awards.find((award) => award.team.id === "t2")?.points, 45, "semifinalist receives Top 4 points");
assert.equal(awards.find((award) => award.team.id === "t7")?.points, 25, "quarterfinalist receives Top 8 points");

const rows = aggregateTeams({ pointsConfig: {} }, [tournament], []);
const champion = rows.find((row) => row.id === "t0");
assert.equal(champion.points, 112, "champion total includes placement and three series wins");
assert.deepEqual(champion.pointLedger.map((entry) => entry.type), ["placement", "series", "series", "series"], "standings expose the same transactions used in the total");

const preserved = normalizeTournamentRewards({ placementPoints: { champion: 77 }, frozen: true }, "B");
assert.equal(preserved.placementPoints.champion, 77, "stored event rewards override later presets");
assert.equal(preserved.frozen, true, "completed reward definitions remain frozen");

console.log("v26 tournament rewards and season ledger regression passed.");
