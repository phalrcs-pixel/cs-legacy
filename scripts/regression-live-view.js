// The live page: the series around the live map, the live odds and who may see them.
import assert from "node:assert/strict";
import { createBackendServer } from "../backend/httpApi.js";
import { TrackerDatabase } from "../backend/database.js";
import { buildLiveSeries, ctRoundRate, halfScores, liveChances, liveMapChance, liveTournament, mapWinner, seriesChance, seriesPlayerKey } from "../src/utils/liveSeries.js";

// --- When a map is over ----------------------------------------------------
for (const [a, b, winner] of [[16, 14, 1], [15, 15, 0], [16, 15, 0], [18, 15, 0], [19, 15, 1], [19, 17, 1], [17, 19, 2], [18, 18, 0], [19, 18, 0], [21, 18, 0], [22, 18, 1], [22, 20, 1], [15, 3, 0], [3, 16, 2]]) {
  assert.equal(mapWinner(a, b), winner, `${a}-${b}`);
}

// --- Odds ------------------------------------------------------------------
const sideOf = (number) => ((number <= 15) ? "CT" : "TERRORIST");
const chance = (score1, score2, mapChance = 0.5) => liveMapChance({ score1, score2, mapChance, ctRate: 0.35, sideOf });
for (const before of [0.2, 0.5, 0.8]) assert.ok(Math.abs(chance(0, 0, before) - before) < 0.001, "a map starts at its forecast");
assert.equal(chance(16, 10), 1); assert.equal(chance(10, 16), 0);
assert.ok(chance(8, 7) > chance(0, 0) + 0.15, "a lead after the harder CT half is worth more than one round");
assert.ok(chance(5, 10) > 0.35, "the easier half is still to come");
assert.ok(chance(15, 14) > chance(14, 15));
assert.equal(seriesChance(3, 1, 3, []), 1); assert.equal(seriesChance(1, 2, 2, []), 0);
assert.equal(seriesChance(0, 0, 2, [0.5, 0.5, 0.5]), 0.5);
assert.ok(Math.abs(seriesChance(1, 0, 3, [0.5, 0.5, 0.5, 0.5]) - 0.6875) < 1e-9);

// --- The series ------------------------------------------------------------
const teams = [{ id: "team-1", name: "A" }, { id: "team-2", name: "B" }];
const player = (id, name, teamId) => ({ id, name, teamId, adr: 80 });
const roundsOf = (score) => score.map((winnerTeamId, index) => ({ number: index + 1, winnerTeamId, winnerSide: winnerTeamId === "team-1" ? "CT" : "TERRORIST", winReason: "elimination", teamSides: { "team-1": "CT", "team-2": "TERRORIST" }, playerStats: {}, playerRoundStats: {}, killFeed: [] }));
// Map 1 was saved with the teams the other way round.
const mapOne = { map: "Cache", teams: [{ id: "team-1", name: "B" }, { id: "team-2", name: "A" }], players: [player("b", "bob", "team-1"), player("a", "ann", "team-2")], rounds: roundsOf([...Array(10).fill("team-2"), ...Array(9).fill("team-1"), ...Array(6).fill("team-2")]) };
const history = [{ id: "m1", team1Name: "B", team2Name: "A", team1Score: 9, team2Score: 16, winnerName: "A", map: "Cache", completedAt: "2027-01-01T08:00:00.000Z", match: mapOne }];
const context = { matchId: "final", gameNumber: 2, seriesBestOf: 3, stageName: "Final" };
const live = { liveSessionToken: "m2", matchName: "Final - Map 2", map: "Nuke", teams, players: [player("a", "ann", "team-1"), player("b", "bob", "team-2")], rounds: roundsOf(["team-1", "team-1"]), tournamentContext: context };
const tournament = { id: "t1", name: "Cup", status: "In Progress", rounds: [{ name: "Final", matches: [{ id: "final", team1: { name: "A" }, team2: { name: "B" }, bestOf: 3, games: [{ gameNumber: 1, map: "Cache", completedMatchId: "m1" }], veto: { selectedMaps: ["Cache", "Nuke", "Mirage"], sidePlan: [{ gameNumber: 2, map: "Nuke", method: "opponent-choice", pickedByTeamName: "B" }, { gameNumber: 3, map: "Mirage", method: "coin-flip" }] } }] }] };
const series = buildLiveSeries({ match: live, tournament, matchHistory: history });
assert.deepEqual(series.wins, [1, 0], "map 1 counts for A although it was saved as team 2");
assert.deepEqual(series.maps.map((map) => [map.map, map.status]), [["Cache", "played"], ["Nuke", "live"], ["Mirage", "next"]]);
assert.deepEqual(series.maps[0].scores, [16, 9]);
assert.deepEqual(series.maps[0].halves, [[10, 5], [6, 4]]);
assert.deepEqual(halfScores(live), [[2, 0]]);
assert.equal(series.maps[1].pickedBy, "B"); assert.equal(series.maps[2].pickedBy, "", "a left-over map has no picker");
assert.equal(series.players[seriesPlayerKey("A", "ann")].rounds, 25);
const odds = liveChances(live, series, [2, 0]);
assert.ok(odds.series > odds.map, "one map up, winning the series is likelier than winning this map");

// Saving the live map must not count it twice or let it predict itself.
const saved = { id: "m2", team1Name: "A", team2Name: "B", team1Score: 16, team2Score: 2, winnerName: "A", map: "Nuke", completedAt: "2027-01-01T09:00:00.000Z", match: live };
const after = structuredClone(tournament); after.status = "Completed"; after.rounds[0].matches[0].games.push({ gameNumber: 2, map: "Nuke", completedMatchId: "m2" });
const afterSeries = buildLiveSeries({ match: live, tournament: after, matchHistory: [saved, ...history] });
assert.deepEqual(afterSeries.wins, [1, 0]); assert.equal(afterSeries.maps[1].chance, series.maps[1].chance);
assert.equal(liveTournament([after], null, live), after, "the final is still found once the tournament has ended");
assert.equal(liveTournament([{ ...after, rounds: tournament.rounds }], null, live), null, "another event with the same bracket place is not used");
assert.equal(buildLiveSeries({ match: { ...live, teams: [teams[0], { id: "team-2", name: "C" }] }, tournament, matchHistory: history }).stage, "", "a series between other teams is not used");

// T wins about two rounds in three here; the rate follows the saved rounds.
const many = Array.from({ length: 40 }, () => ({ map: "Nuke", match: { map: "Nuke", teams, rounds: roundsOf(Array.from({ length: 30 }, (_, index) => ((index < 15) === (index % 3 === 0) ? "team-1" : "team-2"))) } }));
assert.ok(ctRoundRate(many, "de_nuke") < 0.4);
assert.ok(Math.abs(ctRoundRate([], "Nuke") - 0.5) < 0.01);

// --- The server ------------------------------------------------------------
const db = new TrackerDatabase(":memory:");
const server = createBackendServer({ database: db, host: "127.0.0.1", port: 0, syncToken: "live-view-test-token", backupManager: { createBackup: () => ({ ok: true }), requestBackup: () => {} } });
await server.listen();
const ask = async () => (await (await fetch(`http://127.0.0.1:${server.server.address().port}/api/v1/live-series`)).json()).series;
assert.equal(await ask(), null, "nothing is live");
db.applyStateDelta({ collections: { matches: { upsert: history } } });
db.setLiveMatch({ kind: "cs-match-tracker-live-match", sessionId: "m2", status: "live", match: live });
const first = await ask();
assert.deepEqual(first.teams, ["A", "B"]);
assert.equal(JSON.stringify(first).includes("killFeed"), false, "only totals are sent");
db.setLiveMatch({ kind: "cs-match-tracker-live-match", sessionId: "test", status: "live", match: { ...live, liveSessionToken: "test", testMode: true } });
assert.equal(await ask(), null, "a test match stays private");
await server.close(); await new Promise((resolve) => setTimeout(resolve, 200));
db.close();

console.log("✓ live view: series, half scores, odds and privacy verified");
process.exit(0);
