import assert from "node:assert/strict";
import { prepareSeriesVeto, buildAutomaticSetup } from "../src/utils/automaticSeriesSetup.js";
import { buildManualVeto } from "../src/utils/v21MatchIntelligence.js";
import { searchSite } from "../src/utils/siteSearch.js";

const team1 = { id: "a", name: "Spirit 2026" }, team2 = { id: "b", name: "FaZe 2018" };
const sided = (entry) => entry.ctStartTeamId && entry.tStartTeamId && entry.ctStartTeamId !== entry.tStartTeamId;

// Starting any series picks every map and side.
for (const bestOf of [1, 3, 5]) {
  const series = { id: `s${bestOf}`, bestOf, team1, team2, games: [] };
  const veto = prepareSeriesVeto({ series });
  assert.equal(veto.selectedMaps.length, bestOf);
  assert.equal(new Set(veto.selectedMaps).size, bestOf);
  assert.equal(veto.sidePlan.length, bestOf);
  assert.ok(veto.sidePlan.every(sided));
  assert.equal(veto.sidePlan.at(-1).method, "coin-flip");
  // Pressing start again must not veto again or flip the coin again.
  assert.deepEqual(prepareSeriesVeto({ series: { ...series, veto }, random: () => 0.99 }), veto);
}
const one = { id: "flip", bestOf: 1, team1, team2, games: [] };
assert.equal(buildAutomaticSetup({ series: one, random: () => 0.1 }).sidePlan[0].ctStartTeamId, "a");
assert.equal(buildAutomaticSetup({ series: one, random: () => 0.9 }).sidePlan[0].ctStartTeamId, "b");

// Maps chosen by hand stay, and only the sides are filled in.
const manual = buildManualVeto({ team1, team2, bestOf: 3, selectedMaps: ["Nuke", "Train", "Inferno"] });
const kept = prepareSeriesVeto({ series: { id: "m", bestOf: 3, team1, team2, games: [], veto: manual } });
assert.deepEqual([kept.mode, kept.selectedMaps], ["manual", manual.selectedMaps]);
assert.ok(kept.sidePlan.every(sided));
// A side chosen by hand stays as well.
const chosen = structuredClone(kept);
Object.assign(chosen.sidePlan[1], { ctStartTeamId: null, tStartTeamId: null });
const filled = prepareSeriesVeto({ series: { id: "m", bestOf: 3, team1, team2, games: [{ map: "Nuke" }], veto: chosen } });
assert.equal(filled.sidePlan[0].ctStartTeamId, kept.sidePlan[0].ctStartTeamId);
assert.ok(sided(filled.sidePlan[1]));
// A series that began without a veto keeps the map it already played.
const late = prepareSeriesVeto({ series: { id: "late", bestOf: 3, team1, team2, games: [{ map: "Vertigo" }] } });
assert.equal(late.selectedMaps[0], "Vertigo");
assert.equal(new Set(late.selectedMaps).size, 3);
assert.ok(sided(late.sidePlan[1]));

const players = [
  { id: "1", name: "kyousuke", displayName: "kyousuke", canonicalName: "kyousuke", versionLabel: "2026 · Falcons", era: "2026", active: false },
  { id: "2", name: "syph0_2026", displayName: "syph0", canonicalName: "syph0", versionLabel: "2026 · Nemiga", era: "2026", active: false },
  { id: "3", name: "syph0_2026_spirit", displayName: "syph0", canonicalName: "syph0", versionLabel: "2026 · Spirit", era: "2026", active: true },
  { id: "4", name: "s1mple", displayName: "s1mple", versionLabel: "2021 · NAVI", era: "2021", active: true },
];
const names = (query) => searchSite(query, { players, teams: [team1, team2] }).players.map((row) => row.player.name);
assert.deepEqual(names("kyousuke"), ["kyousuke"]);
assert.deepEqual(names("kyosuke"), ["kyousuke"]);
assert.deepEqual(names("simple"), ["s1mple"]);
assert.deepEqual(names("SYPH"), ["syph0_2026_spirit", "syph0_2026"]);
assert.deepEqual(names("  "), []);
assert.deepEqual(names("zzzz"), []);
assert.equal(searchSite("kyou", { players }).players[0].note, "No team now, last 2026 · Falcons");
assert.equal(searchSite("syph", { players }).players[1].note, "Before the move, 2026 · Nemiga");
assert.deepEqual(searchSite("faze", { teams: [team1, team2] }).teams, [team2]);
console.log("Match start and search: passed");
