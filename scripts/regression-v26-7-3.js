import assert from "node:assert/strict";
import { resolveTournamentParticipants } from "../src/utils/tournamentEngine.js";

const team = (id, name, elo = 50) => ({ id, name, elo });
const ren = team("ren", "Renegades 2019", 60);
const ava = team("ava", "AVANGAR 2019", 55);
const env = team("env", "EnVyUs 2015", 50);
const bne = team("bne", "Bad News Eagles 2022", 45);
const match = (id, team1, team2, score1, score2) => ({
  id, team1, team2, status: "Completed",
  team1SeriesWins: score1 > score2 ? 1 : 0,
  team2SeriesWins: score2 > score1 ? 1 : 0,
  winner: score1 > score2 ? team1 : team2,
  games: [{ team1Score: score1, team2Score: score2 }],
});
const group = {
  id: "group-d", name: "Group D", format: "Round Robin", teams: [ren, ava, env, bne],
  matches: [
    match("ren-ava", ren, ava, 16, 14),
    match("ava-env", ava, env, 16, 14),
    match("env-ren", env, ren, 16, 4),
    match("ren-bne", ren, bne, 16, 8),
    match("ava-bne", ava, bne, 16, 10),
    match("env-bne", env, bne, 16, 6),
  ],
};
const tournament = {
  groupStage: { groups: [group], advancePerGroup: 2 },
  rounds: [{ name: "Semifinal", matches: [{
    id: "playoff-1", team1: ren, team2: ava,
    team1Source: { type: "groupQualifier", seed: 1 },
    team2Source: { type: "groupQualifier", seed: 2 },
    status: "Pending", games: [], winner: null,
  }] }],
};
const fixed = resolveTournamentParticipants(tournament);
assert.equal(fixed.rounds[0].matches[0].team1.id, "env");
assert.equal(fixed.rounds[0].matches[0].team2.id, "ava");

// Never rewrite a playoff series after play has begun.
const started = structuredClone(tournament);
started.rounds[0].matches[0].games = [{ gameNumber: 1, team1Score: 16, team2Score: 10 }];
started.rounds[0].matches[0].status = "In Progress";
const protectedTournament = resolveTournamentParticipants(started);
assert.equal(protectedTournament.rounds[0].matches[0].team1.id, "ren");

console.log("✓ v26.7.3 corrected qualifiers reconcile into unplayed playoff slots");
