import assert from "node:assert/strict";
import { getGroupStandings } from "../src/utils/tournamentEngine.js";

const team = (id, name, elo = 50) => ({ id, name, elo });
const ren = team("ren", "Renegades 2019", 60);
const ava = team("ava", "AVANGAR 2019", 55);
const env = team("env", "EnVyUs 2015", 50);
const bne = team("bne", "Bad News Eagles 2022", 45);

const match = (id, team1, team2, score1, score2) => ({
  id,
  team1,
  team2,
  status: "Completed",
  team1SeriesWins: score1 > score2 ? 1 : 0,
  team2SeriesWins: score2 > score1 ? 1 : 0,
  winner: score1 > score2 ? team1 : team2,
  games: [{ team1Score: score1, team2Score: score2 }],
});

// Circular H2H: Renegades > AVANGAR > EnVyUs > Renegades.
// All finish 2-1 and +1 maps. Overall round differential must decide the tie.
const circularGroup = {
  format: "Round Robin",
  teams: [ren, ava, env, bne],
  matches: [
    match("ren-ava", ren, ava, 16, 14),
    match("ava-env", ava, env, 16, 14),
    match("env-ren", env, ren, 16, 4),
    match("ren-bne", ren, bne, 16, 8),
    match("ava-bne", ava, bne, 16, 10),
    match("env-bne", env, bne, 16, 6),
  ],
};

const standings = getGroupStandings(circularGroup);
assert.deepEqual(standings.map((row) => row.team.id), ["env", "ava", "ren", "bne"]);
assert.equal(standings[0].wins, 2);
assert.equal(standings[1].wins, 2);
assert.equal(standings[2].wins, 2);

// Two-team ties still honor the direct result before differential.
const a = team("a", "A");
const b = team("b", "B");
const c = team("c", "C");
const d = team("d", "D");
const twoWay = {
  format: "Round Robin",
  teams: [a, b, c, d],
  matches: [
    match("a-b", a, b, 16, 14),
    match("a-c", a, c, 16, 14),
    match("d-a", d, a, 16, 0),
    match("b-c", b, c, 16, 0),
    match("b-d", b, d, 16, 0),
    match("c-d", c, d, 16, 14),
  ],
};
const twoWayStandings = getGroupStandings(twoWay);
assert.equal(twoWayStandings[0].team.id, "a");
assert.equal(twoWayStandings[1].team.id, "b");

console.log("✓ v26.7.2 multi-team round-robin tiebreak regression passed");
