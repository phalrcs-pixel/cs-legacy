import assert from "node:assert/strict";
import {
  awardTournamentQualifications,
  createFutureTournament,
  fillRankingInvites,
  getQualificationRecipients,
  reserveQualificationSlots,
  updateFutureTournament,
} from "../src/utils/qualificationEngine.js";

let event = createFutureTournament({ name: "Masters", tier: "A", fieldSize: 16, eventType: "Main Event" });
assert.equal(event.eventType, "Main Event");
event = reserveQualificationSlots(event, "Power Ranking invite", 4, "Latest power ranking");
assert.equal(event.slots.filter((slot) => slot.method === "Power Ranking invite").length, 4, "slot-plan reservation applies to open slots");

event = fillRankingInvites(event, "Power Ranking invite", [
  { team: { id: "a", name: "Alpha" }, rank: 1 },
  { team: { id: "b", name: "Bravo" }, rank: 2 },
  { team: { id: "c", name: "Charlie" }, rank: 3 },
  { team: { id: "d", name: "Delta" }, rank: 4 },
]);
assert.equal(event.slots.filter((slot) => slot.team).length, 4, "reserved ranking slots can auto-fill");
assert.ok(event.slots.some((slot) => slot.team?.id === "c" && slot.rankingPosition === 3 && slot.frozen), "ranking position and invitation lock are retained");

event = updateFutureTournament(event, { name: "Masters Updated", status: "Announced" });
assert.equal(event.name, "Masters Updated");
assert.equal(event.status, "Announced");
assert.throws(() => updateFutureTournament(event, { tier: "A", fieldSize: 8 }), /at least 16 teams/);

const teams = ["Winner", "Runner", "Semi A", "Semi B"].map((name, index) => ({ id: `t${index}`, name }));
const tournament = {
  id: "source-top4",
  name: "Closed Qualifier",
  tier: "B",
  champion: teams[0],
  teams,
  rounds: [
    { name: "Semifinals", matches: [
      { status: "Completed", team1: teams[0], team2: teams[2], winner: teams[0] },
      { status: "Completed", team1: teams[1], team2: teams[3], winner: teams[1] },
    ]},
    { name: "Final", matches: [
      { status: "Completed", isChampionship: true, team1: teams[0], team2: teams[1], winner: teams[0] },
    ]},
  ],
};
const recipients = getQualificationRecipients(tournament, "top4");
assert.equal(recipients.length, 4, "Top 4 scope resolves four tournament recipients");

let target = createFutureTournament({ name: "Next Event", tier: "B", fieldSize: 4 });
target = reserveQualificationSlots(target, "Tournament result", 4, "Closed Qualifier");
const awarded = awardTournamentQualifications(target, tournament, { scope: "top4", slotsAwarded: 4, allowPassDown: true });
assert.equal(awarded.event.slots.filter((slot) => slot.team).length, 4, "multi-slot qualification awards all eligible finishers");
assert.ok(awarded.event.slots.every((slot) => slot.sourceTournamentId === tournament.id && slot.sourceTournamentName === tournament.name), "qualification source snapshot is preserved");

console.log("v26.2 qualification circuit regression passed.");
