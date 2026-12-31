import assert from "node:assert/strict";
import { ROSTER_SIZE, emptySpotReason, emptySpots, isTeamPlayable, lastFullLineup, shortLineups, teamRoster, tournamentLineup } from "../src/utils/rosterCompleteness.js";
import { createFutureTournament, finalizeAutomaticInvites, reserveQualificationSlots } from "../src/utils/qualificationEngine.js";
import { calculateTeamElo } from "../src/utils/teamElo.js";
import { calculatePowerRankings } from "../src/utils/competitiveBalance.js";
import { calculateLineupEdge } from "../src/utils/lineupStrength.js";

const teams = Array.from({ length: 8 }, (_, index) => ({ id: `t${index}`, name: `Team ${index}` }));
const full = teams.flatMap((team) => Array.from({ length: ROSTER_SIZE }, (_, index) => ({ id: `${team.id}-p${index}`, name: `${team.id}p${index}`, teamId: team.id })));
// Team 0 released a player: the record stays, without a team.
const players = full.map((player) => player.id === "t0-p4" ? { ...player, teamId: "", active: false } : player);
const [short, other] = teams;

assert.equal(emptySpots(short, players), 1);
assert.equal(teamRoster(short, players).length, 4);
assert.equal(isTeamPlayable(short, players), false);
assert.equal(isTeamPlayable(other, players), true);
assert.match(emptySpotReason(short, players), /Team 0 has an empty spot/);
assert.equal(emptySpotReason(other, players), "");
assert.equal(emptySpots(short, []), 0, "no saved players means nothing to judge");
assert.equal(emptySpots(short, full.map((player) => player.id === "t0-p1" ? { ...player, active: false } : player)), 1, "inactive players do not fill a spot");

// Every automatic way into a tournament skips the short team, even as the top ranked one.
const isPlayable = (team) => isTeamPlayable(team, players);
const rows = teams.map((team, index) => ({ team, rank: index + 1, score: 100 - index }));
const fields = { ratingRows: rows, powerRows: rows, seasonRows: rows, teamDatabase: teams };
for (const method of ["Team Rating invite", "Power Ranking invite", "Season Standings invite", "Wildcard"]) {
  const event = reserveQualificationSlots(createFutureTournament({ name: method, tier: "C", fieldSize: 4 }), method, 4, "Test spots");
  const names = (extra) => finalizeAutomaticInvites(event, { ...fields, randomFn: () => 0.999, ...extra }).slots.map((slot) => slot.team.name);
  assert.ok(names({}).includes(short.name), `${method} would take the team when it is full`);
  assert.ok(!names({ isPlayable }).includes(short.name), `${method} skips a team with an empty spot`);
}

// Saved matches keep their five, and a running tournament can finish with it.
const saved = (id, day, tournamentId, roster, extra = {}) => ({
  id, completedAt: `2026-12-${day}T12:00:00.000Z`, tournamentId, winner: short.name, team1Score: 13, team2Score: 5, ...extra,
  match: {
    map: "Mirage", teams: [{ id: "team-1", databaseTeamId: "t0", name: "Team 0" }, { id: "team-2", databaseTeamId: "t1", name: "Team 1" }], rounds: [],
    players: [...roster.map((name) => ({ id: `team-1-${name}`, masterPlayerId: name, name, teamId: "team-1" })), ...full.filter((player) => player.teamId === "t1").map((player) => ({ id: `team-2-${player.id}`, masterPlayerId: player.id, name: player.name, teamId: "team-2" }))],
  },
});
const event = ["a", "b", "c", "d", "e"], later = ["a", "b", "c", "d", "f"];
const history = [saved("m3", "22", "x", ["a", "b"]), saved("m2", "20", "x", later), saved("m1", "10", "cup", event), saved("m4", "25", "x", ["1", "2", "3", "4", "5"], { testMode: true })];
const before = structuredClone(history);
assert.deepEqual(tournamentLineup(short, players, history, "cup").players.map((player) => player.name), event, "this tournament's own five comes first");
assert.deepEqual(lastFullLineup(short, history, "new").map((player) => player.name), later, "otherwise the latest full five, never a test match");
assert.equal(tournamentLineup(short, players, history, "cup").players[4].id, "e");
assert.equal(tournamentLineup(other, players, history, "cup").saved, false, "a full team uses its current roster");
assert.equal(tournamentLineup(short, players, [], "cup").players.length, 4, "nothing saved: still short, so the start is blocked");
assert.deepEqual(history, before, "saved matches are never changed");

// Match setup counts places, not names.
const setup = saved("s", "28", "", event).match;
assert.deepEqual(shortLineups(setup), []);
assert.deepEqual(shortLineups({ ...setup, players: setup.players.slice(1) }).map((team) => team.name), ["Team 0"]);

// Rankings keep the team and its history.
const ranked = [saved("m1", "10", "cup", event)];
assert.ok(calculateTeamElo(ranked).some((row) => row.name === short.name));
assert.ok(calculatePowerRankings(ranked, teams).some((row) => row.name === short.name));
assert.doesNotThrow(() => calculateLineupEdge({ team1Name: short.name, team2Name: other.name, teamDatabase: teams, playerDatabase: players, profiles: players.map((player) => ({ name: player.name, tier: "Hard" })) }));
console.log("Empty roster spots: passed");
