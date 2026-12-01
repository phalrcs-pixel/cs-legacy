import assert from "node:assert/strict";
import { buildTestLabPlayerStats } from "../src/utils/testLabStats.js";

function player(id, name, teamId, adr, advancedStats) {
  return { id, masterPlayerId: id, name, teamId, adr, advancedStats };
}

const matches = [
  {
    match: {
      teams: [
        { id: "team-1", name: "Spirit" },
        { id: "team-2", name: "NAVI 2021" },
      ],
      players: [
        player("donk", "donk", "team-1", 100, {
          source: "csgo-log",
          roundsPlayed: 20,
          kastRounds: 16,
          openingKills: 4,
          openingDeaths: 2,
          multiKills: { two: 2, three: 0, four: 0, five: 0 },
        }),
      ],
      rounds: [
        { playerStats: { donk: { kills: 20, assists: 5, deaths: 12 } } },
      ],
    },
  },
  {
    match: {
      teams: [
        { id: "team-1", name: "Spirit" },
        { id: "team-2", name: "NAVI 2021" },
      ],
      players: [
        player("donk", "donk", "team-1", 80, {
          source: "csgo-log",
          roundsPlayed: 30,
          kastRounds: 21,
          openingKills: 3,
          openingDeaths: 3,
          multiKills: { two: 1, three: 1, four: 0, five: 0 },
        }),
      ],
      rounds: [
        { playerStats: { donk: { kills: 25, assists: 7, deaths: 20 } } },
      ],
    },
  },
];

const [donk] = buildTestLabPlayerStats(matches);
assert.equal(donk.name, "donk");
assert.equal(donk.teamName, "Spirit");
assert.equal(donk.maps, 2);
assert.equal(donk.kills, 45);
assert.equal(donk.assists, 12);
assert.equal(donk.deaths, 32);
assert.equal(donk.kd.toFixed(2), "1.41");
assert.equal(donk.averageAdr.toFixed(1), "88.0");
assert.equal(donk.kastPercentage.toFixed(1), "74.0");
assert.equal(`${donk.openingKills}-${donk.openingDeaths}`, "7-5");
assert.equal(donk.openingSuccessPercentage.toFixed(1), "58.3");
assert.ok(Number.isFinite(donk.averageRating));

console.log("✓ Testing Lab detailed series stats aggregate totals and rates correctly");
console.log("v21.3.1 Testing Lab stats regression passed.");
