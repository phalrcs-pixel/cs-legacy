import assert from "node:assert/strict";
import { createFutureTournament, updateFutureTournament } from "../src/utils/qualificationEngine.js";

let event = createFutureTournament({
  name: "Planned Masters",
  tier: "A",
  fieldSize: 16,
  plannedFormat: "groups-playoffs",
});
assert.equal(event.plannedFormat, "groups-playoffs", "planned format is saved when the future event is announced");

event = updateFutureTournament(event, { plannedFormat: "double-elimination" });
assert.equal(event.plannedFormat, "double-elimination", "planned format can be changed after announcement");

event = updateFutureTournament(event, { status: "Field Locked", plannedFormat: "single-elimination" });
assert.equal(event.plannedFormat, "single-elimination", "planned format can still change after field lock before tournament generation");

const undecided = createFutureTournament({ name: "Decide Later", tier: "B", fieldSize: 4 });
assert.equal(undecided.plannedFormat, "", "future events can leave the format undecided");
assert.throws(() => createFutureTournament({ name: "Tiny Groups", tier: "B", fieldSize: 4, plannedFormat: "groups-playoffs" }), /at least 8 teams/, "groups plus playoffs cannot be planned for a four-team field");

console.log("v26.2.1 planned future tournament format regression passed.");
