import assert from "node:assert/strict";
import { createFutureTournament, reserveFutureTournamentQualification, reserveQualificationSlots, importCompletedTournamentQualification } from "../src/utils/qualificationEngine.js";

const masters = createFutureTournament({ name: "Masters", tier: "A", fieldSize: 32 });
const open = createFutureTournament({ name: "Open", tier: "B", fieldSize: 32 });
let planned = reserveFutureTournamentQualification(masters, open, "top4");
planned = reserveQualificationSlots(planned, "Team Rating invite", 8);
assert.equal(planned.slots.filter((slot) => slot.sourceFutureEventId === open.id).length, 4, "adding ranking slots must not overwrite tournament-result routes");
assert.equal(planned.slots.filter((slot) => slot.method === "Team Rating invite").length, 8);

const completed = {
  id: "completed-1", name: "Completed Cup", tier: "B", status: "Completed",
  teams: ["Alpha", "Bravo", "Charlie", "Delta"].map((name) => ({ id: name.toLowerCase(), name })),
  champion: { id: "alpha", name: "Alpha" },
  rounds: [
    { name: "Semifinals", matches: [
      { team1: { id: "alpha", name: "Alpha" }, team2: { id: "charlie", name: "Charlie" }, winner: { id: "alpha", name: "Alpha" }, status: "Completed" },
      { team1: { id: "bravo", name: "Bravo" }, team2: { id: "delta", name: "Delta" }, winner: { id: "bravo", name: "Bravo" }, status: "Completed" },
    ]},
    { name: "Final", matches: [{ team1: { id: "alpha", name: "Alpha" }, team2: { id: "bravo", name: "Bravo" }, winner: { id: "alpha", name: "Alpha" }, status: "Completed" }]},
  ],
};
let retro = createFutureTournament({ name: "Retro Masters", tier: "A", fieldSize: 16 });
retro = importCompletedTournamentQualification(retro, completed, "top2", true);
assert.equal(retro.slots.filter((slot) => slot.sourceTournamentId === completed.id && slot.team).length, 2, "completed result import should fill earned slots immediately");
console.log("v26.3 qualification route builder regression passed.");
