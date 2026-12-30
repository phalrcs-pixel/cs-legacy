import assert from "node:assert/strict";
import fs from "node:fs";

// The 2026 Wrapped is a frozen file: these checks keep it complete and consistent.
const wrapped = JSON.parse(fs.readFileSync(new URL("../src/data/wrapped2026.json", import.meta.url), "utf8"));
const { league, players, teams } = wrapped;
assert.equal(wrapped.year, 2026);
assert.equal(Object.keys(players).length, league.totals.players);
assert.equal(Object.keys(teams).length, league.totals.teams);
assert.equal(league.trophies.length, league.totals.events);
assert.equal(Object.values(teams).reduce((sum, team) => sum + team.maps, 0), league.totals.maps * 2);
assert.equal(Object.values(teams).reduce((sum, team) => sum + team.mapWins, 0), league.totals.maps);
assert.equal(Object.values(teams).reduce((sum, team) => sum + team.trophies.length, 0), league.totals.events);
assert.equal(Object.values(players).reduce((sum, player) => sum + player.maps, 0), league.totals.maps * 10);
for (const player of Object.values(players)) {
  assert.ok(teams[player.team], `${player.key} belongs to a known team`);
  assert.ok(player.title && player.best && player.wins <= player.maps);
  for (const other of [player.victim, player.nemesis]) if (other) assert.ok(players[other.key]);
}
for (const team of Object.values(teams)) {
  assert.ok(team.roster.length === 5 && team.roster.every((player) => players[player.key]));
  for (const other of [team.prey, team.nemesis]) if (other) assert.ok(teams[other.name]);
}
assert.ok(league.teamsOfYear.length === 2 && league.teamsOfYear.every((name) => teams[name]?.trophies.length) && teams[league.streak.team]);
assert.equal(league.playerOfYear.length, 5);
assert.equal(league.lineup.length, 5);
assert.ok(league.upsets.every((item) => item.chance >= 0 && item.chance < 50));
for (const item of [...league.upsets, ...league.rivalry.meetings, league.closest]) {
  const mapWins = item.maps.filter((map) => { const [won, lost] = map.score.split("-").map(Number); return won > lost; }).length;
  assert.equal(mapWins, Number(item.score.split("-")[0]), "map scores are written winner first");
}
assert.equal(Object.values(teams).reduce((sum, team) => sum + team.series, 0), league.totals.series * 2);
assert.equal(Object.values(players).reduce((sum, player) => sum + player.mvps, 0), league.totals.maps);
assert.ok(Math.abs(league.sides.ct + league.sides.t - 100) < 0.11);
assert.ok(!/undefined|NaN/.test(JSON.stringify(wrapped)));
console.log("v26.12.24 Wrapped regression passed");
