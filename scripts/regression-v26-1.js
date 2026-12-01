import assert from "node:assert/strict";
import { normalizeSeasonStore } from "../src/utils/seasonEngine.js";
import { awardTournamentQualification, canLockTournamentField, createFutureTournament, qualificationHistory, replaceQualificationTeam, updateQualificationSlot } from "../src/utils/qualificationEngine.js";

const oldBackupStore = normalizeSeasonStore({ version: 23, activeSeasonId: null, seasons: [] });
assert.deepEqual(oldBackupStore.futureTournaments, [], "older backups normalize future events safely");

assert.throws(() => createFutureTournament({ name: "Invalid A", tier: "A", fieldSize: 4 }), /at least 16 teams/, "future A-tier events enforce the existing minimum field size");
let event = createFutureTournament({ name: "CS Legacy Masters S2", tier: "B", fieldSize: 4, status: "Qualification Open" });
assert.equal(event.slots.length, 4, "field size creates literal slot records");
assert.equal(canLockTournamentField(event), false, "an incomplete field cannot lock");

const alpha = { id: "alpha", name: "Alpha" };
event = updateQualificationSlot(event, event.slots[0].id, { team: alpha, method: "Power Ranking invite", source: "Power Ranking", rankingPosition: 2 }, "Ranking invitation");
assert.throws(() => updateQualificationSlot(event, event.slots[1].id, { team: alpha }), /already occupies/, "duplicate teams are rejected before awards begin");

const qualifier = { id: "qualifier", name: "Rising Stars Cup", champion: { id: "bravo", name: "Bravo" } };
let result = awardTournamentQualification(event, qualifier, qualifier.champion);
assert.equal(result.outcome, "Awarded");
event = result.event;
const earned = event.slots.find((slot) => slot.team?.id === "bravo");
assert.equal(earned.frozen, true, "earned tournament qualifications freeze immediately");
assert.equal(earned.source, "Rising Stars Cup Champion");

const repeated = awardTournamentQualification(event, qualifier, qualifier.champion);
assert.equal(repeated.outcome, "Already awarded", "repeated completion processing is idempotent");

assert.throws(() => replaceQualificationTeam(event, earned.id, { id: "charlie", name: "Charlie" }, ""), /requires a reason/, "admin overrides require an audit reason");
event = replaceQualificationTeam(event, earned.id, { id: "charlie", name: "Charlie" }, "Bravo withdrew");
assert.equal(event.audit.at(-1).reason, "Bravo withdrew", "replacement reason is retained in audit history");
assert.equal(event.slots.find((slot) => slot.team?.id === "charlie").frozen, true, "replacement recipients remain frozen and require another audited override");

event = updateQualificationSlot(event, event.slots[2].id, { team: { id: "delta", name: "Delta" }, method: "Wildcard", source: "Host invitation" });
event = updateQualificationSlot(event, event.slots[3].id, { team: { id: "echo", name: "Echo" }, method: "Season Standings invite", source: "Season standings", rankingPosition: 4 });
assert.equal(canLockTournamentField(event), true, "a complete unique field can lock");
assert.ok(qualificationHistory(event).every((slot) => slot.frozen), "generated tournament receives frozen qualification history");

console.log("v26.1 future tournaments and qualification workflow regression passed.");


let passEvent = createFutureTournament({ name: "Pass Down Masters", tier: "B", fieldSize: 4 });
passEvent = updateQualificationSlot(passEvent, passEvent.slots[0].id, { team: { id: "winner", name: "Winner" }, method: "Power Ranking invite" });
const passTournament = { id: "pass-source", name: "Qualifier", champion: { id: "winner", name: "Winner" }, teams: [{ id: "winner", name: "Winner" }, { id: "runner", name: "Runner" }], rounds: [{ name: "Grand Final", matches: [{ status: "Completed", isChampionship: true, team1: { id: "winner", name: "Winner" }, team2: { id: "runner", name: "Runner" }, winner: { id: "winner", name: "Winner" } }] }] };
const passed = awardTournamentQualification(passEvent, passTournament, passTournament.champion, { allowPassDown: true });
assert.equal(passed.outcome, "Passed down", "duplicate champion qualification passes to an eligible runner-up when enabled");
assert.ok(passed.event.slots.some((slot) => slot.team?.id === "runner" && slot.sourcePlacement === "Runner-Up"), "pass-down recipient and source placement are retained");

let fullEvent = createFutureTournament({ name: "Full", tier: "B", fieldSize: 4 });
for (let i = 0; i < 4; i += 1) fullEvent = updateQualificationSlot(fullEvent, fullEvent.slots[i].id, { team: { id: `full-${i}`, name: `Full ${i}` } });
const fullResult = awardTournamentQualification(fullEvent, { id: "overflow", name: "Overflow Cup" }, { id: "extra", name: "Extra" });
assert.equal(fullResult.outcome, "Field full");
assert.ok(fullResult.event.issues.length > 0, "automatic qualification failures are persisted for admin attention");
