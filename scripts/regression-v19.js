import assert from "node:assert/strict";
import {
  buildRoundTimeline,
  getMatchDuels,
  getMatchHighlights,
  getPlayerMatchups,
  getRoundAliveState,
} from "../src/utils/v19Insights.js";

const players = [
  { id: "a", name: "Alpha", teamId: "team-1", adr: 90 },
  { id: "b", name: "Bravo", teamId: "team-1", adr: 75 },
  { id: "x", name: "Xray", teamId: "team-2", adr: 80 },
  { id: "y", name: "Yankee", teamId: "team-2", adr: 70 },
];

const rounds = [];
for (let number = 1; number <= 11; number += 1) {
  rounds.push({
    number,
    winnerTeamId: number <= 5 ? "team-2" : "team-1",
    teamSides: { "team-1": number <= 6 ? "TERRORIST" : "CT", "team-2": number <= 6 ? "CT" : "TERRORIST" },
    killFeed: [],
    bomb: { planted: false, defused: false, exploded: false },
    multiKills: [],
    clutch: null,
  });
}

rounds[0].killFeed = [
  { time: "18:00:10", killerId: "a", killerName: "Alpha", victimId: "x", victimName: "Xray", weapon: "ak47", headshot: true, opening: true, trade: false },
  { time: "18:00:14", killerId: "b", killerName: "Bravo", victimId: "y", victimName: "Yankee", weapon: "ak47", headshot: false, opening: false, trade: false },
];
rounds[0].openingKill = { killerId: "a", killerName: "Alpha", victimId: "x", victimName: "Xray", weapon: "ak47" };
rounds[0].bomb = { planted: true, planterId: "a", planterName: "Alpha", plantTime: "18:00:20", defused: false, exploded: true };

rounds[5].killFeed = [
  { time: "18:05:01", killerId: "x", killerName: "Xray", victimId: "a", victimName: "Alpha", weapon: "m4a1", headshot: false, opening: true, trade: false },
];
rounds[5].openingKill = { killerId: "x", killerName: "Xray", victimId: "a", victimName: "Alpha", weapon: "m4a1" };

rounds[10].killFeed = [
  { time: "18:10:01", killerId: "a", killerName: "Alpha", victimId: "x", victimName: "Xray", weapon: "ak47", headshot: false, opening: true, trade: false },
];
rounds[10].openingKill = { killerId: "a", killerName: "Alpha", victimId: "x", victimName: "Xray", weapon: "ak47" };
rounds[10].multiKills = [{ playerId: "a", playerName: "Alpha", kills: 5 }];
rounds[10].clutch = { playerId: "a", playerName: "Alpha", opponents: 2, won: true };

const match = {
  matchName: "v19 Regression",
  map: "de_test",
  teams: [
    { id: "team-1", name: "Team Alpha" },
    { id: "team-2", name: "Team X" },
  ],
  players,
  rounds,
};

const timeline = buildRoundTimeline(rounds[0], match);
assert.equal(timeline[0].type, "kill");
assert.equal(timeline[0].title, "Alpha eliminated Xray");
assert.ok(timeline.some((event) => event.tags.includes("PLANT")));
assert.equal(timeline.at(-1).type, "result");

const alive = getRoundAliveState(match, rounds[0]);
assert.equal(alive.label, "2v0");
assert.equal(alive.bombStatus, "Exploded");
assert.equal(alive.openingKill.killerName, "Alpha");

const duels = getMatchDuels(match);
const alphaXray = duels.find((duel) => duel.players.some((player) => player.id === "a") && duel.players.some((player) => player.id === "x"));
assert.ok(alphaXray);
assert.equal(alphaXray.totalDuels, 3);
assert.equal(alphaXray.killsByPlayer.a, 2);
assert.equal(alphaXray.killsByPlayer.x, 1);

const history = [{ id: "m1", match }];
const matchups = getPlayerMatchups(history, "Alpha");
const xray = matchups.find((entry) => entry.name === "Xray");
assert.ok(xray);
assert.equal(xray.kills, 2);
assert.equal(xray.deaths, 1);
assert.equal(xray.openingRecord, "2-1");
assert.equal(xray.headshotKills, 1);
assert.equal(xray.topWeapon, "ak47");

const highlights = getMatchHighlights(match);
assert.ok(highlights.some((item) => item.type === "ace" && item.playerName === "Alpha"));
assert.ok(highlights.some((item) => item.type === "clutch" && item.badge === "1v2"));
assert.ok(highlights.some((item) => item.type === "comeback" && item.title.includes("5-round comeback")));

console.log("v19 insight regressions passed:");
console.log("- chronological round event timeline");
console.log("- live alive/bomb state");
console.log("- per-match and career player-v-player duels");
console.log("- automatic ace, clutch, and comeback highlights");
