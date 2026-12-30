import assert from "node:assert/strict";
import fs from "node:fs";
import { buildSiteDirectory } from "../src/utils/siteLinks.js";
import { packData, unpackData } from "../src/utils/packedData.js";
import { getCorrectedTeamSide } from "../src/utils/sideStats.js";
import { aggregatePlayers } from "../src/utils/seasonEngine.js";
import { calculateMatchSwing, calculatePlayerRoundSwing } from "../src/utils/matchSwing.js";

// Names on the public site open their own page.
const event = { id: "worlds", name: "CS Legacy World Championship" };
const saved = { id: "m1", match: { teams: [{ name: "Virtus.pro 2014" }, { name: "NAVI 2021" }], players: [{ name: "guest" }] } };
const directory = buildSiteDirectory({ matchHistory: [saved], teamDatabase: [{ name: "NAVI" }, { name: "NAVI 2021" }], playerDatabase: [{ id: "ethan_2019", name: "Ethan_2019" }], tournamentHistory: [event] });
assert.equal(directory.find("team", " navi 2021 "), "NAVI 2021");
assert.equal(directory.find("team", "Virtus.pro 2014"), "Virtus.pro 2014", "a team known only from a match still has a page");
assert.equal(directory.find("player", "ethan_2019"), "Ethan_2019");
assert.equal(directory.find("player", "guest"), "guest");
assert.equal(directory.find("match", "m1"), saved);
assert.equal(directory.find("event", "worlds"), event);
assert.equal(directory.find("event", event.name), event);
for (const [type, value] of [["team", "Team 1"], ["player", ""], ["match", undefined], ["event", null], ["other", "NAVI"]]) assert.equal(directory.find(type, value), null);
assert.deepEqual("NAVI 2021 wins CS Legacy World Championship".split(directory.pattern), ["", "NAVI 2021", " wins ", "CS Legacy World Championship", ""], "the longest name wins");
assert.equal("NAVIgate".split(directory.pattern).length, 1, "part of a word is not a name");
assert.equal(buildSiteDirectory({}).pattern, null);

// Teams were renamed, but old match titles keep the name they were saved with.
{
  const old = (id, matchName, team1Name, team2Name) => ({ id, matchName, team1Name, team2Name, match: { teams: [{ name: team1Name }, { name: team2Name }] } });
  const names = buildSiteDirectory({ matchHistory: [
    old("a", "MLT - Grand Final - Astralis Prime vs Vitality - Map 3", "Astralis 2018", "Vitality 2026"),
    old("b", "Cup - Final - Shared vs Vitality", "NiP 2014", "Vitality 2026"), old("c", "Cup - Final - Shared vs Vitality", "NiP 2026", "Vitality 2026"),
    old("d", "Legacy vs Spirit", "Legacy 2026", "Spirit 2026"),
  ], seasonStore: { futureTournaments: [{ id: "next", name: "Season Finals", status: "Announced" }, { id: "off", name: "Dropped Cup", status: "Cancelled" }, { id: "planned", name: "Played Cup", status: "Field Locked" }] }, tournamentHistory: [{ id: "played", name: "Played Cup" }] });
  assert.equal(names.find("team", "Astralis Prime"), "Astralis 2018");
  assert.equal(names.find("team", "Shared"), null, "a name two teams have used is not guessed");
  assert.equal("CS Legacy beat 2023 · Spirit".split(names.pattern).length, 1, "the site name and line-up labels are not teams");
  assert.equal(names.find("event", "Season Finals").upcoming, true);
  assert.equal(names.find("event", "Dropped Cup"), null);
  assert.equal(names.find("event", "planned").id, "played", "a played event replaces its announcement");
}

// A link inside a button is invalid and cannot be tapped reliably: such rows use LinkRow.
for (const folder of ["pages", "top20", "wrapped"]) for (const file of fs.readdirSync(new URL(`../src/${folder}/`, import.meta.url)).filter((name) => name.endsWith(".jsx"))) {
  const source = fs.readFileSync(new URL(`../src/${folder}/${file}`, import.meta.url), "utf8").replace(/<button\b[^<]*?\/>/g, "");
  for (const block of source.match(/<button\b[\s\S]*?<\/button>/g) || []) assert.ok(!/<(TeamLink|PlayerLink|MatchLink|EventLink|LinkedText)\b/.test(block), `${file} has a link inside a button`);
}
{
  const bad = "<button type=\"button\"><TeamLink name={name} /></button>".replace(/<button\b[^<]*?\/>/g, "");
  assert.match(bad, /<button[\s\S]*TeamLink/, "the check above still sees a link inside a button");
}

// The smaller download must open to exactly the data it was made from, key order included.
{
  const data = { a: "", list: [[], {}, [1, -1, 0, 2.5], "same", "same", null, true, false], nested: { id: "same", kills: [{ id: "x", hs: false }, { id: "y", hs: true }, { hs: true, id: "x" }] }, gone: undefined, holes: [undefined, NaN], when: new Date(0), 7: "number key" };
  const plain = JSON.stringify(data);
  assert.equal(JSON.stringify(unpackData(JSON.parse(JSON.stringify(packData(data))))), plain);
}

// Starting sides come from the lowest numbered round that knows them, in whatever order rounds were saved.
{
  const teams = [{ id: "team-1" }, { id: "team-2" }];
  const match = { teams, rounds: [{ number: 16, teamSides: { "team-1": "CT", "team-2": "TERRORIST" } }, { number: 1, teamSides: {} }, { number: 2, teamSides: { "team-1": "TERRORIST" } }] };
  assert.deepEqual([1, 15, 16, 31, 34].map((number) => getCorrectedTeamSide(match, { number }, "team-2")), ["CT", "CT", "TERRORIST", "TERRORIST", "CT"]);
  assert.equal(getCorrectedTeamSide({ teams, rounds: [{ number: 1 }] }, { number: 1, teamSides: { "team-1": "CT" } }, "team-1"), "CT");
}

// Player totals skip the map win probabilities, but Round Swing must equal the full calculation on a match page.
{
  const players = ["team-1", "team-2"].flatMap((teamId) => [1, 2].map((n) => ({ id: `${teamId}-${n}`, name: `${teamId}-${n}`, teamId, advancedStats: { source: "csgo-log", roundsPlayed: 20 } })));
  const rounds = Array.from({ length: 20 }, (_, index) => {
    const winnerTeamId = index % 5 ? "team-1" : "team-2", loser = winnerTeamId === "team-1" ? "team-2" : "team-1";
    return { number: index + 1, winnerTeamId, playerRoundStats: {}, playerStats: {}, teamSides: { "team-1": index < 15 ? "CT" : "TERRORIST", "team-2": index < 15 ? "TERRORIST" : "CT" }, killFeed: [1, 2].map((n) => ({ killerId: `${winnerTeamId}-1`, victimId: `${loser}-${n}` })), bomb: { planted: index % 2 === 0 } };
  });
  const match = { map: "Mirage", teams: [{ id: "team-1", name: "A", score: 16 }, { id: "team-2", name: "B", score: 4 }], players, rounds };
  const history = [{ id: "m", map: "Mirage", team1Name: "A", team2Name: "B", team1Score: 16, team2Score: 4, match }];
  const full = calculatePlayerRoundSwing(match, calculateMatchSwing({ match, matchHistory: history }));
  const totals = aggregatePlayers(history, history);
  const list = Array.isArray(totals) ? totals : Object.values(totals);
  for (const player of full.players) assert.ok(Math.abs(list.find((item) => item.name === player.playerName).roundSwing - player.wpa * 100) < 1e-9, player.playerName);
  assert.ok(full.players.some((player) => player.wpa > 0));
}
console.log("v26.12.28 name links, exact packed data, starting sides and Round Swing regression passed");
