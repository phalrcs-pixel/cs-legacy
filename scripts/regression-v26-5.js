import assert from "node:assert/strict";
import {
  canFinalizeAutomaticInvites,
  canLockTournamentField,
  createFutureTournament,
  finalizeAutomaticInvites,
  qualificationFieldProgress,
  reserveQualificationSlots,
  updateQualificationSlot,
} from "../src/utils/qualificationEngine.js";

const teams = Array.from({ length: 64 }, (_, index) => ({ id: `team-${index + 1}`, name: `Team ${index + 1}` }));
const ranked = (start = 0) => teams.slice(start).map((team, index) => ({ team, rank: index + 1, score: 100 - index }));

let masters = createFutureTournament({ name: "CS Legacy Masters", tier: "A", fieldSize: 32, fieldMode: "qualification" });
masters = reserveQualificationSlots(masters, "Tournament result", 10, "Tournament results");
masters = reserveQualificationSlots(masters, "Team Rating invite", 8, "");
masters = reserveQualificationSlots(masters, "Power Ranking invite", 8, "");
masters = reserveQualificationSlots(masters, "Season Standings invite", 4, "");
masters = reserveQualificationSlots(masters, "Wildcard", 2, "Automatic bottom-8 least-maps draw");

assert.equal(qualificationFieldProgress(masters).unreserved, 0);
assert.equal(canFinalizeAutomaticInvites(masters), false, "automatic invites must wait for tournament results");
assert.equal(canLockTournamentField(masters), false, "reserved slots are not filled slots");
assert.throws(() => finalizeAutomaticInvites(masters, { ratingRows: ranked(), powerRows: ranked(), seasonRows: ranked(), teamDatabase: teams }), /Wait for all tournament-result qualifications/);

const resultSlots = masters.slots.filter((slot) => slot.method === "Tournament result");
for (let index = 0; index < resultSlots.length; index += 1) {
  masters = updateQualificationSlot(masters, resultSlots[index].id, { team: teams[index], source: "Completed result", frozen: true }, "Regression tournament result");
}
assert.equal(canFinalizeAutomaticInvites(masters), true);

const mapCounts = {};
teams.forEach((team, index) => { mapCounts[team.id] = index < 32 ? 20 + index : index - 32; });
const finalized = finalizeAutomaticInvites(masters, {
  ratingRows: ranked(0),
  powerRows: ranked(0),
  seasonRows: ranked(0),
  teamDatabase: teams,
  mapCounts,
  randomFn: () => 0,
});

assert.equal(finalized.slots.filter((slot) => slot.team).length, 32);
assert.equal(new Set(finalized.slots.map((slot) => slot.team.id)).size, 32, "all qualification methods must skip teams already qualified");
assert.equal(finalized.slots.filter((slot) => slot.method === "Team Rating invite").length, 8);
assert.equal(finalized.slots.filter((slot) => slot.method === "Power Ranking invite").length, 8);
assert.equal(finalized.slots.filter((slot) => slot.method === "Season Standings invite").length, 4);
assert.equal(finalized.slots.filter((slot) => slot.method === "Wildcard").length, 2);
assert.equal(canLockTournamentField(finalized), true);

const draw = finalized.audit.findLast((entry) => entry.action === "Automatic wildcard draw");
assert.ok(draw, "wildcard draw must be persisted in audit history");
assert.equal(draw.pool.length, 8);
assert.equal(draw.winners.length, 2);
assert.equal(new Set(draw.winners.map((row) => row.id)).size, 2);
const qualifiedBeforeWildcards = new Set(finalized.slots.filter((slot) => slot.method !== "Wildcard").map((slot) => slot.team.id));
assert.equal(draw.pool.some((row) => qualifiedBeforeWildcards.has(row.id)), false, "wildcard pool must exclude teams already qualified through higher-priority routes");
const eligibleAfterRankings = teams.filter((team) => !qualifiedBeforeWildcards.has(team.id) && mapCounts[team.id] > 0).sort((a, b) => mapCounts[a.id] - mapCounts[b.id] || a.name.localeCompare(b.name)).slice(0, 8).map((team) => team.id);
assert.deepEqual(draw.pool.map((row) => row.id), eligibleAfterRankings, "wildcard pool must be the eight eligible teams that played this season and have the fewest maps");
assert.equal(draw.pool.some((row) => row.id === "team-33"), false, "a team with no maps this season stays out of the draw");
// At the start of a season nobody has played yet, so the draw still works with everyone.
const seasonOpener = finalizeAutomaticInvites(masters, { ratingRows: ranked(), powerRows: ranked(), seasonRows: ranked(), teamDatabase: teams, mapCounts: {}, randomFn: () => 0 });
assert.equal(seasonOpener.audit.findLast((entry) => entry.action === "Automatic wildcard draw").pool.length, 8);

let nineWildcards = createFutureTournament({ name: "Too Many Wildcards", tier: "A", fieldSize: 16 });
nineWildcards = reserveQualificationSlots(nineWildcards, "Wildcard", 9, "Automatic bottom-8 least-maps draw");
nineWildcards = reserveQualificationSlots(nineWildcards, "Team Rating invite", 7, "");
assert.throws(() => finalizeAutomaticInvites(nineWildcards, { ratingRows: ranked(), teamDatabase: teams, mapCounts }), /maximum of 8 wildcard slots/);

console.log("v26.5 regression passed");
