// Round Swing starts from how often CT really wins here (about one round in three), not from an even split.
import assert from "node:assert/strict";
import { calculateMatchSwing, calculatePlayerRoundSwing, historicalCtRoundRate, summarizePlayerRoundSwingBySide } from "../src/utils/matchSwing.js";
import { archiveCtRoundRate, buildArchiveSwing } from "../src/utils/archiveSummary.js";
import { ctRoundRate } from "../src/utils/liveSeries.js";
import { aggregatePlayers, calculateTournamentSummary, getSeasonAwardsArchive } from "../src/utils/seasonEngine.js";

const ids = ["team-1", "team-2"];
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} is not ${expected}`);
const players = ids.flatMap((teamId) => [1, 2, 3, 4, 5].map((n) => ({ id: `${teamId}-${n}`, name: `${teamId}-${n}`, teamId, adr: 75 })));
// team-1 starts CT. `ctWins(round)` says who wins; the winners trade nobody and kill everyone.
function makeMatch(map, count, ctWins) {
  const rounds = Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const ct = number <= 15 ? "team-1" : "team-2";
    const t = number <= 15 ? "team-2" : "team-1";
    const winnerTeamId = ctWins(number) ? ct : t;
    const loser = winnerTeamId === "team-1" ? "team-2" : "team-1";
    return { number, winnerTeamId, teamSides: { [ct]: "CT", [t]: "TERRORIST" }, playerStats: {}, playerRoundStats: {}, bomb: { planted: false },
      killFeed: [1, 2, 3, 4, 5].map((n) => ({ killerId: `${winnerTeamId}-${n}`, victimId: `${loser}-${n}` })) };
  });
  return { map, teams: ids.map((id) => ({ id, name: id })), players, rounds };
}
const save = (match, index) => ({ id: `m${index}`, map: match.map, team1Name: "team-1", team2Name: "team-2", match });
const thirty = (map, every) => makeMatch(map, 30, (number) => number % every === 0);

// The measured rate is used, far below the old 47% floor, and this map's own rounds count most.
const history = [...Array.from({ length: 30 }, () => thirty("Cache", 3)), ...Array.from({ length: 30 }, () => thirty("Nuke", 2))].map(save);
const cache = historicalCtRoundRate(history, "de_cache");
assert.equal(cache.rounds, 900);
assert.ok(cache.rate >= 0.33 && cache.rate < 0.37, `Cache ${cache.rate}`);
assert.ok(historicalCtRoundRate(history, "Nuke").rate > 0.44);

// A map nobody has played leans on the other maps, and a few rounds barely move it.
const unseen = historicalCtRoundRate(history, "Train");
assert.equal(unseen.rounds, 0);
assert.ok(Math.abs(unseen.rate - 0.42) < 0.02, `Train ${unseen.rate}`);
const lucky = [...history, save(makeMatch("Train", 10, () => true), 99)];
assert.ok(historicalCtRoundRate(lucky, "Train").rate - unseen.rate < 0.05);

// No history means an even split, one match moves it only a little, and broken data stays inside the limits.
for (const empty of [[], null, undefined, [{}], [{ match: { map: "Cache", rounds: [{}] } }]]) assert.deepEqual(historicalCtRoundRate(empty, "Cache"), { rounds: 0, rate: 0.5 });
assert.ok(historicalCtRoundRate([save(makeMatch("Cache", 16, () => false), 0)], "Cache").rate > 0.4);
const oneSided = (ct) => Array.from({ length: 400 }, () => makeMatch("Cache", 16, () => ct)).map(save);
assert.equal(historicalCtRoundRate(oneSided(false), "Cache").rate, 0.2);
assert.equal(historicalCtRoundRate(oneSided(true), "Cache").rate, 0.8);

// One new match moves the rate by a percent at most, and a longer history is counted again.
const grown = [...history];
const before = historicalCtRoundRate(grown, "Cache");
grown.push(save(thirty("Cache", 3), 100));
assert.equal(historicalCtRoundRate(grown, "Cache").rounds, before.rounds + 30);
assert.ok(Math.abs(historicalCtRoundRate(grown, "Cache").rate - before.rate) <= 0.01 + 1e-9);

// The live page, the match page, the season totals and the admin summary agree.
for (const map of ["Cache", "Nuke", "Train"]) {
  const { rate } = historicalCtRoundRate(history, map);
  assert.ok(Math.abs(rate - ctRoundRate(history, map)) <= 0.005 + 1e-9, `${map} live`);
  assert.equal(archiveCtRoundRate(history, { map }), rate);
}
const sample = history[0].match;
const full = calculatePlayerRoundSwing(sample, calculateMatchSwing({ match: sample, matchHistory: history }));
const archived = buildArchiveSwing(sample, archiveCtRoundRate(history, sample));
const totals = aggregatePlayers([history[0]], history);
for (const player of full.players) {
  near(archived.players.find((item) => item.playerId === player.playerId).totalSwing, player.totalSwing, "admin summary");
  near(totals.find((item) => item.name === player.playerName).roundSwing, player.wpa * 100, "season total");
}

// A win is worth what was missing before it: 67% of a round for CT and 33% for T at a 33% CT rate.
const teamRound = (match, rate) => calculatePlayerRoundSwing(match, { ctRoundRate: rate }).rounds[0].contributions
  .filter((item) => item.wpa > 0).reduce((sum, item) => sum + item.wpa, 0);
near(teamRound(makeMatch("Cache", 1, () => true), 0.33), 0.67, "CT win");
near(teamRound(makeMatch("Cache", 1, () => false), 0.33), 0.33, "T win");
near(teamRound(makeMatch("Cache", 1, () => true), undefined), 0.5, "no rate");

// When CT wins as often as expected, neither side gains just for being that side.
const fair = calculatePlayerRoundSwing(sample, { ctRoundRate: 1 / 3 });
for (const side of ["ct", "t"]) near([...summarizePlayerRoundSwingBySide(sample, fair, side).values()].reduce((sum, item) => sum + item.totalSwing, 0), 0, `${side} average`);

// An unfinished map works, and the win chart stays a probability.
const open = makeMatch("Cache", 7, (number) => number % 3 === 0);
open.rounds.push({ number: 8, killFeed: [], teamSides: open.rounds[0].teamSides });
const chart = calculateMatchSwing({ match: open, matchHistory: history, initialTeam1Probability: 0.6 });
assert.equal(chart.swings.length, 7);
near(Math.round(chart.points[0].team1Probability * 1e4) / 1e4, 0.6, "chart starts from the prediction");
assert.ok(chart.points.every((point) => point.team1Probability > 0 && point.team1Probability < 1));
assert.equal(calculatePlayerRoundSwing(open, chart).roundsPlayed, 7);
// T is the easier side, so 8-7 after starting CT is a better half than an even map suggests.
const half = calculateMatchSwing({ match: makeMatch("Cache", 15, (number) => number % 2 === 0), matchHistory: history });
assert.ok(half.points.at(-1).team1Probability > 0.6, "seven CT rounds in a T-sided half is a lead");

// Locked awards are read back exactly as saved, whatever the swing numbers say now.
const finalAwards = Object.freeze({ impactPlayer: { name: "Saved", roundSwing: 9.9 } });
assert.equal(getSeasonAwardsArchive({ id: "s1", status: "Completed", finalAwards, tournamentIds: ["t1"] }, [], history), finalAwards);
const locked = { id: "t1", awardsLocked: true, mvp: { name: "Saved" }, allStarTeam: [{ name: "Saved" }], evps: [] };
const summary = calculateTournamentSummary(locked, history.map((item) => ({ ...item, tournamentId: "t1" })));
assert.deepEqual([summary.mvp, summary.allStarTeam, summary.players], [locked.mvp, locked.allStarTeam, []]);

console.log("Round Swing uses the real CT win rate.");
