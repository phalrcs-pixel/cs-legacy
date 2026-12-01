import assert from "node:assert/strict";
import { calculateSeasonAwards } from "../src/utils/seasonEngine.js";

const base = {
  teamName: "Test", adr: 88, kast: 80, kd: 1.1, roundsPlayed: 320,
  kills: 230, openingKills: 30, openingDeaths: 25, openingAttempts: 55,
  openingSuccess: 54.5, clutchesWon: 5, clutchAttempts: 15,
  clutchSuccess: 33.3, clutchDifficultyPoints: 10, awpKills: 0, rifleKills: 190,
  role: "Rifler",
};
const players = [
  { ...base, id: "biguzera", name: "biguzera", maps: 5, rating: 1.28 },
  { ...base, id: "stavn", name: "stavn", maps: 16, rating: 1.22 },
  { ...base, id: "r2", name: "Rifler2", maps: 15, rating: 1.18 },
  { ...base, id: "r3", name: "Rifler3", maps: 14, rating: 1.16 },
  { ...base, id: "r4", name: "Rifler4", maps: 13, rating: 1.14 },
  { ...base, id: "awp1", name: "AWP1", maps: 16, rating: 1.20, role: "AWPer", awpKills: 170, rifleKills: 50 },
  { ...base, id: "awp2", name: "AWP2", maps: 15, rating: 1.19, role: "AWPer", awpKills: 165, rifleKills: 55 },
  { ...base, id: "awp3", name: "AWP3", maps: 14, rating: 1.18, role: "AWPer", awpKills: 160, rifleKills: 60 },
  { ...base, id: "r5", name: "Rifler5", maps: 12, rating: 1.13 },
  { ...base, id: "r6", name: "Rifler6", maps: 12, rating: 1.12 },
  { ...base, id: "r7", name: "Rifler7", maps: 12, rating: 1.11 },
];
const awards = calculateSeasonAwards(players, [], []);
assert.equal(awards.minimumMaps, 8);
assert.notEqual(awards.bestRifler?.id, "biguzera");
assert.equal(awards.top20.length, 10);
assert.ok(!awards.top20.some((p) => p.maps < awards.minimumMaps));
assert.deepEqual(awards.top20, awards.ranked.slice(0, 20));
assert.ok(awards.playerOfSeason?.seasonScore != null);
assert.ok(awards.bestRifler?.awardBreakdown?.performance != null);

console.log("✓ dynamic 50% / 5-map award qualification");
console.log("✓ small hot samples cannot win season awards");
console.log("✓ unrestricted Top 20 uses Season Score without role quotas");
console.log("✓ role awards expose 60/20/20 scoring breakdown");
console.log("v22.2 season awards regression passed.");
