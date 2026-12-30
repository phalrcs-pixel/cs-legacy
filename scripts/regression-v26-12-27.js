import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateSeasonAwards } from "../src/utils/seasonEngine.js";

// The frozen list is complete and consistent.
const { players, qualified, minimumMaps, mvpMinimumMaps } = JSON.parse(fs.readFileSync(new URL("../src/data/top20of2026.json", import.meta.url), "utf8"));
assert.deepEqual(players.map((player) => player.place), Array.from({ length: 20 }, (_, index) => index + 1));
assert.equal(new Set(players.map((player) => player.key)).size, 20);
players.forEach((player, index) => {
  if (index) assert.ok(player.score <= players[index - 1].score, `${player.name} is in score order`);
  assert.ok(player.maps >= minimumMaps || (player.mvps.length && player.maps >= mvpMinimumMaps), `${player.name} qualified`);
  assert.ok(player.reason && player.notable.length >= 6 && player.bars.length === 7);
  assert.ok(player.bars.every((bar) => bar.fill >= 0 && bar.fill <= 100));
  assert.ok(player.notable.every((item) => item.rank >= 1 && item.rank <= qualified));
  assert.ok(!player.mvps.some((event) => player.evps.includes(event)), "an MVP is not also an EVP");
});
assert.ok(!/undefined|NaN/.test(JSON.stringify(players)));

// Season awards only admit players below the minimum when a list asks for them.
const row = (id, maps) => ({ id, name: id, maps, rating: 1.1, adr: 80, kd: 1.1, kast: 72, kills: maps * 18, deaths: maps * 16, roundsPlayed: maps * 24, weaponKills: {}, role: "Rifler", openingAttempts: 0, clutchAttempts: 0 });
const rows = [row("regular", 40), row("visitor", 15)];
assert.deepEqual(calculateSeasonAwards(rows).ranked.map((item) => item.id), ["regular"]);
assert.equal(calculateSeasonAwards(rows, [], [], { alsoEligible: new Set(["visitor"]) }).ranked.length, 2);
console.log("v26.12.27 Top 20 regression passed");
