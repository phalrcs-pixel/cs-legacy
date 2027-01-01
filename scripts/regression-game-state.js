// The game's own live feed: what the companion accepts and sends, who the server shows it to, and what the page makes of it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createBackendServer } from "../backend/httpApi.js";
import { TrackerDatabase } from "../backend/database.js";
import { isOlderLiveCopy, newerLive } from "../src/utils/liveOrder.js";
import { compactGameState, FEED_FILE, GameStateFeed } from "../companion/GameStateFeed.js";
import { LivePlayback } from "../src/utils/livePlayback.js";
import { addSteps, clockText, feedForMatch, feedShows, feedSteps, gunName, isLower, isNextRound, playbackDelay, playOn, radarKey, RADARS, radarPoint, roundClock, spotAt } from "../src/utils/gameState.js";

const person = (name, team, health, more = {}) => ({ name, team, position: "-100.4, 200.0, 5.0", forward: "0.00, 1.00, 0.00", state: { health, armor: 100, helmet: true, money: 2400 }, weapons: {
  weapon_0: { name: "weapon_knife_t", type: "Knife", state: "holstered" }, weapon_1: { name: "weapon_ak47", type: "Rifle", state: "active" },
  weapon_2: { name: "weapon_flashbang", type: "Grenade", ammo_reserve: 2, state: "holstered" }, weapon_3: { name: "weapon_smokegrenade", type: "Grenade", ammo_reserve: 1, state: "holstered" } }, ...more });
const payload = (token) => ({
  auth: { token }, map: { name: "de_nuke", phase: "live", round: 4, team_ct: { score: 3 }, team_t: { score: 1 } }, round: { phase: "live" },
  phase_countdowns: { phase: "bomb", phase_ends_in: "31.5" }, bomb: { state: "planted", position: "10.0, 20.0, -600.0", countdown: "31.5" },
  allplayers: { 1: person("ann", "CT", 100), 2: person("bob", "T", 0), 3: person("cat", "T", 37, { weapons: { weapon_0: { name: "weapon_glock", type: "Pistol", state: "holstered" }, weapon_1: { name: "weapon_c4", type: "C4", state: "active" } } }) },
});

// --- What the companion keeps ----------------------------------------------
const state = compactGameState(payload("x"));
assert.equal(state.map, "de_nuke"); assert.equal(state.round, 5);
assert.deepEqual(state.players[0], { name: "ann", side: "CT", hp: 100, armor: 100, helmet: true, kit: false, money: 2400, held: "ak47", gun: "ak47", nades: 3, bomb: false, at: [-100, 200, 5], to: [0, 100, 0] });
assert.equal(state.players[1].side, "TERRORIST");
assert.equal(state.players[2].gun, "glock", "the bomb in hand does not hide the gun"); assert.equal(state.players[2].held, "c4"); assert.equal(state.players[2].bomb, true);
assert.ok(!JSON.stringify(state).includes("auth"), "the secret never leaves this computer");
assert.equal(compactGameState({}), null, "the menu has no map");
assert.deepEqual(compactGameState({ map: { name: "workshop/1/de_cache" } }).players, [], "no players while nobody spectates");

// --- The settings file and who may post -------------------------------------
const game = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-feed-"));
fs.mkdirSync(path.join(game, "cfg"));
let clock = 100000, sent = [];
const relay = { enabled: true, backendOrigin: "http://site", headers: () => ({}) };
const feed = new GameStateFeed({ url: "http://127.0.0.1:4177/api/csgo/game-state", service: { getStatus: () => ({ logDir: path.join(game, "logs") }) }, relay: () => relay, now: () => clock, fetcher: async (url, options) => { sent.push([url, options.body]); return { ok: true, json: async () => ({ viewers: sent.length > 1 ? 1 : 0 }) }; } });
assert.equal(feed.accept(payload("")), false, "nothing is accepted before the file exists");
assert.equal(feed.install(), true);
const text = fs.readFileSync(path.join(game, "cfg", FEED_FILE), "utf8"), token = feed.token;
assert.match(text, /"allplayers_position" "1"/); assert.match(token, /^[0-9a-f]{32}$/);
feed.install(); assert.equal(feed.token, token, "the secret stays the same between starts");
assert.equal(feed.accept(payload("0".repeat(32))), false); assert.equal(feed.accept({ map: {} }), false);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
assert.equal(feed.accept(payload(token)), true); await settle(); assert.equal(sent.length, 1);
clock += 600; feed.accept(payload(token)); await settle(); assert.equal(sent.length, 1, "nobody is watching, so it waits");
clock += 5000; feed.accept(payload(token)); await settle(); assert.equal(sent.length, 2);
clock += 600; feed.accept(payload(token)); await settle(); assert.equal(sent.length, 3, "somebody is watching");
assert.ok(!sent.some(([, body]) => body.includes(token)));
// What came in between two messages travels along with the next one.
const moved = (x) => { const next = payload(token); for (const player of Object.values(next.allplayers)) if (player.position) player.position = `${x}, 0, 0`; return next; };
for (const x of [10, 20, 30]) { clock += 200; feed.accept(moved(x)); await settle(); }
const body = JSON.parse(sent.at(-1)[1]), withSpot = body.players.findIndex((player) => player.hp > 0 && player.at);
assert.equal(sent.length, 4); assert.deepEqual(body.trail.map(([ago]) => ago), [400, 200]);
assert.deepEqual([...body.trail.map(([, spots]) => spots[withSpot][0]), body.players[withSpot].at[0]], [10, 20, 30]);
fs.rmSync(game, { recursive: true, force: true });

// --- The page ----------------------------------------------------------------
const match = { map: "Nuke", players: [["a", "ann", "team-1"], ["b", "bob", "team-2"], ["c", "Cat", "team-2"]].map(([id, name, teamId]) => ({ id, name, teamId })) };
const shown = feedForMatch(state, match);
assert.equal(shown.byId.get("c").hp, 37);
assert.equal(feedForMatch(state, { ...match, map: "Inferno" }), null, "the map before or after");
assert.equal(feedForMatch(state, { map: "Nuke", players: [{ id: "z", name: "zed" }, { id: "y", name: "yan" }] }), null, "another match");
assert.equal(feedForMatch({ ...state, players: [] }, match), null);
assert.equal(radarKey("Dust II"), "dust2"); assert.equal(radarKey("de_dust2"), "dust2"); assert.equal(radarKey("Cobblestone"), "cbble");
for (const key of Object.keys(RADARS)) assert.ok(fs.existsSync(new URL(`../public/art/radars/${key}.webp`, import.meta.url)), key);
assert.deepEqual(radarPoint("Nuke", [-3166, 1074, 0]), { left: 0, top: 0 }); assert.equal(radarPoint("Nuke", [99999, 0, 0]).left, 100); assert.equal(radarPoint("Nuke", null), null); assert.equal(radarPoint("Office", [0, 0, 0]), null);
assert.equal(isLower("Nuke", [0, 0, -600]), true); assert.equal(isLower("Nuke", [0, 0, -100]), false); assert.equal(isLower("Mirage", [0, 0, -9000]), false);
assert.deepEqual([roundClock(state, 2, 3).label, roundClock(state, 2, 3).seconds, roundClock(state, 2, 3).urgent], ["Bomb", 25.5, true], "a match at triple speed counts down three times as fast");
assert.equal(roundClock(state, 99, 3).seconds, 0); assert.equal(roundClock({ phase: "live", endsIn: null }), null); assert.equal(roundClock({ phase: "paused", endsIn: 20 }, 9).seconds, 20);
assert.equal(clockText(114.2), "1:55"); assert.equal(clockText(9), "0:09"); assert.equal(clockText(60), "1:00"); assert.equal(clockText(0), "0:00");
assert.equal(gunName("m4a1_silencer"), "M4A1-S"); assert.equal(gunName("knife_t"), "Knife"); assert.equal(gunName(""), "");

// --- Movement between two messages -------------------------------------------
const stepFeed = (at, x, more = {}) => ({ at, map: "de_nuke", players: [{ name: "Ann", hp: 100, at: [x, 0, 0], to: [100, 0, 0] }], ...more });
let steps = addSteps([], feedSteps(stepFeed(1000, 0))); steps = addSteps(steps, feedSteps(stepFeed(2000, 100)));
assert.deepEqual([900, 1000, 1250, 1900, 2000, 5000].map((time) => Math.round(spotAt(steps, time, "ann").at[0])), [0, 0, 25, 90, 100, 100], "an even pace, and no guessing past the last message");
assert.equal(addSteps(steps, feedSteps(stepFeed(1500, 50))).length, 2, "a late message is not played backwards");
assert.equal(addSteps(steps, feedSteps({ ...stepFeed(3000, 0), map: "de_mirage" })).length, 1, "a new map starts over");
assert.equal(spotAt(addSteps(steps, feedSteps(stepFeed(3000, 9000))), 2500, "ann").at[0], 100, "a new round is a jump");
assert.deepEqual(feedSteps(stepFeed(2000, 100, { sentAt: 1900, age: 0, trail: [[400, [[20, 5, 0, 0, 100]]], [200, [0]]] })).map((step) => [step.at, step.spots.get("ann")?.at[0] ?? null]), [[1500, 20], [1700, null], [1900, 100]]);
const turning = [{ at: 0, spots: new Map([["a", { at: [0, 0, 0], turn: 170 }]]) }, { at: 100, spots: new Map([["a", { at: [0, 0, 0], turn: -170 }]]) }];
assert.equal(spotAt(turning, 50, "a").turn, 180, "turns the short way round");
assert.equal(playbackDelay([]), 1500); assert.equal(playbackDelay([500, 800, 2000, 700]), 2300, "one long wait counts"); assert.equal(playbackDelay([9000]), 3500);

// A player who runs without stopping, with the waits of a real match at triple speed: the circle never stands still.
{
  const waits = [952, 553, 512, 978, 504, 1000, 1012, 542, 534, 945, 1327, 599, 783, 784, 824, 719, 788, 772, 941, 781, 733, 911, 739, 723, 791, 283, 930, 503, 766, 820, 504, 989, 962, 919, 510, 978, 1000, 512, 510, 984, 1004];
  let sentAt = 0, run = [], heard = [], shownAt = 0, still = 0, frames = 0, last = null, next = 0, fastest = 0;
  const arrivals = waits.map((wait, index) => { sentAt += wait; return { at: sentAt, heard: sentAt + 60 + (index % 4) * 25 }; });
  for (let time = 0; time < sentAt; time += 16) {
    while (next < arrivals.length && arrivals[next].heard <= time) { if (next) heard = [...heard, arrivals[next].heard - arrivals[next - 1].heard].slice(-20); run = addSteps(run, feedSteps(stepFeed(arrivals[next].at, arrivals[next].at / 2))); next += 1; }
    if (!run.length) continue;
    shownAt = playOn(shownAt, time - 60 - playbackDelay(heard), 16, run.at(-1).at);
    const x = spotAt(run, shownAt, "ann").at[0];
    if (time > 5000) { frames += 1; if (last !== null) { if (x - last < 1) still += 1; fastest = Math.max(fastest, x - last); } }
    last = x;
  }
  assert.ok(still / frames < .02, `stands still in ${still} of ${frames} frames`); assert.ok(fastest < 12, `never leaps (${fastest})`);
  // The glide of half a second it replaces, with the same waits.
  const before = waits.slice(5).reduce((sum, wait) => sum + Math.max(0, wait - 500), 0) / waits.slice(5).reduce((sum, wait) => sum + wait, 0);
  assert.ok(before > .3); if (process.env.SHOW) console.log("still before", before, "after", still / frames, "fastest", fastest);
}

// --- The server -------------------------------------------------------------
const db = new TrackerDatabase(":memory:");
const server = createBackendServer({ database: db, host: "127.0.0.1", port: 0, syncToken: "feed-test-token", backupManager: { createBackup: () => ({ ok: true }), requestBackup: () => {} } });
await server.listen();
const base = `http://127.0.0.1:${server.server.address().port}/api/v1`;
const headers = { "Content-Type": "application/json", "X-CSMT-Sync-Token": "feed-test-token" };
const put = (body, given = headers) => fetch(`${base}/companion/game-state`, { method: "PUT", headers: given, body: JSON.stringify(body) });
// The whole page follows the map: a kill or a score never shows before the circles have reached it.
{
  const gaps = [780, 640, 1010, 820, 560, 1300, 790, 930, 700, 1120, 850, 610], clockGap = 1e9, play = new LivePlayback();
  const player = (hp) => [{ name: "s1mple", hp, at: [0, 0, 0], to: null }], kills = [], mail = [];
  let sent = 4000;
  for (let index = 0; index < 120; index += 1) {
    sent += gaps[index % gaps.length];
    const happened = sent - 200, kill = index % 4 === 3;
    mail.push({ arrives: sent + 60 + (index % 5) * 20, feed: { map: "de_nuke", sentAt: sent + clockGap, age: 0, number: kills.length + (kill ? 1 : 0), players: player(kill ? 0 : 100) } });
    if (kill) { kills.push({ happened, log: happened + 150 + (index % 7) * 150 }); mail.push({ arrives: kills.at(-1).log, update: { key: "m", number: kills.length } }); }
  }
  mail.sort((a, b) => a.arrives - b.arrives);
  play.hearUpdate({ key: "m", number: 0 }, 0);
  const seen = [], dead = [];
  for (let now = 3500; now < sent + 6000; now += 16) {
    while (mail.length && mail[0].arrives <= now) { const next = mail.shift(); if (next.feed) play.hearFeed({ ...next.feed, receivedAt: next.arrives }); else play.hearUpdate(next.update, next.arrives); }
    play.tick(now);
    while (seen.length < play.update.number) { const kill = kills[seen.length]; seen.push(now - kill.happened); assert(play.time - clockGap >= kill.happened, `kill ${seen.length} showed ${Math.round(kill.happened - play.time + clockGap)} ms before the map`); assert((play.feed?.number || 0) >= seen.length, "nor before the health shows it"); }
    while (dead.length < (play.feed?.number || 0)) { dead.push(now); assert(play.time >= play.feed.sentAt, "health follows the map as well"); }
  }
  assert.equal(seen.length, kills.length, "every kill shows"); assert.equal(dead.length, kills.length);
  const slow = [...seen].sort((a, b) => a - b).at(-2); assert(slow < 4500, `no kill takes long: ${Math.round(slow)} ms`);
  play.hearUpdate({ key: "m", number: 99, isFinal: true }, 1e7); play.tick(1e7 + 100); assert.equal(play.update.number, kills.length, "nor does the final score");
  play.tick(1e7 + 6001); assert.equal(play.update.number, 99, "a stalled feed does not hold it for long");
  play.hearUpdate({ key: "m", number: 100 }, 1e7 + 5000); play.stop(); assert.equal(play.update.number, 100); assert.equal(play.feed, null);
  play.hearUpdate({ key: "m", number: 101 }, 1e7 + 5100); assert.equal(play.update.number, 101, "without the feed nothing waits");
  play.hearFeed({ map: "de_nuke", sentAt: 5, age: 0, players: player(100), receivedAt: 2e7 }); play.hearUpdate({ key: "next", number: 0 }, 2e7 + 10); assert.equal(play.update.key, "next", "another match shows at once");
  console.log(`  kills show ${Math.round(Math.min(...seen))}-${Math.round(Math.max(...seen))} ms after they happen, never before the map`);
}
// From a recording: the map froze and leapt, the clock went back, "1 v 2" became "2 v 4", and a won round stayed into the next one.
{
  const five = (down = []) => ["a", "b", "c", "d"].map((name) => ({ name, hp: down.includes(name) ? 0 : 100, at: [0, 0, 0], to: null }));
  const round = (number, victims = [], winnerTeamId = "") => ({ round: { number, winnerTeamId, killFeed: victims.map((victimName) => ({ victimName })) } });
  const game = (number, phase, down) => ({ round: number, phase, players: five(down) });
  assert.equal(feedShows(game(5, "live", ["a"]), round(5, ["A"])), true); assert.equal(feedShows(game(5, "live", []), round(5, ["a"])), false, "the kill waits for the map");
  assert.equal(feedShows(game(5, "live", ["a"]), round(6, ["a"])), false, "down last round is not down in this one"); assert.equal(feedShows(game(5, "over", ["a"]), round(5, ["a"])), false);
  assert.equal(feedShows(game(5, "live", ["a"]), round(5, ["a"], "team-1")), false, "nor is the round over before the game says so"); assert.equal(feedShows(game(6, "over", ["a"]), round(5, ["a"], "team-1")), true);
  assert.equal(feedShows(game(5, "live", []), { ...round(5), isFinal: true }), false); assert.equal(feedShows(null, round(5)), false);
  assert.equal(isNextRound(game(6, "live"), round(5, [], "team-1").round), true); assert.equal(isNextRound(game(6, "over"), round(5, [], "team-1").round), false); assert.equal(isNextRound(game(5, "live"), round(5, [], "team-1").round), false); assert.equal(isNextRound(game(6, "live"), round(5).round), false);

  const play = new LivePlayback(), waits = [700, 800, 2800, 750, 700, 3000, 700, 720]; let sent = 1e6, now = 1e6, still = 0, longest = 0, fastest = 0, before = 0;
  const hear = () => play.hearFeed({ map: "de_nuke", sentAt: sent, age: 0, endsIn: 100 - (sent - 1e6) / 1000, trail: Array.from({ length: 12 }, (_, index) => [(12 - index) * 250, [[0, 0, 0]]]), players: five().slice(0, 1), receivedAt: now });
  hear();
  for (let index = 0; index < 60; index += 1) { const until = now + waits[index % waits.length]; for (; now < until; now += 16) { play.tick(now);
    if (index < 12) { before = play.time; continue; }
    const moved = play.time - before; before = play.time; still = moved ? 0 : still + 16; longest = Math.max(longest, still); fastest = Math.max(fastest, moved / 16);
    assert(moved >= 0, "time never runs back"); } sent = now; hear(); }
  assert(longest < 100, `pauses of three seconds do not freeze the map: ${longest} ms`); assert(fastest <= 2.01, "and nobody leaps");

  let working = true; const bodies = [], feed = new GameStateFeed({ url: "", relay: () => ({ enabled: true, backendOrigin: "", headers: () => ({}) }), now: () => now, fetcher: async (_, { body }) => { bodies.push(JSON.parse(body)); if (!working) throw new Error("slow"); return { ok: true, json: async () => ({ viewers: 1 }) }; } });
  feed.token = "x"; const say = async () => { now += 600; feed.accept({ auth: { token: "x" }, map: { name: "de_nuke" }, allplayers: { 1: { name: "a", team: "CT", state: { health: 100 }, position: "1, 2, 3" } } }); await new Promise((resolve) => setImmediate(resolve)); await new Promise((resolve) => setImmediate(resolve)); };
  await say(); await say(); working = false; await say(); working = true; await say();
  assert.equal(bodies.length, 4, "after a failed message the next one follows at once"); assert.equal(bodies[3].trail.length, 1, "with the places that were lost");
}
const first = async () => {
  const stop = new AbortController(), response = await fetch(`${base}/game-state-events`, { signal: stop.signal });
  const { value } = await response.body.getReader().read(); stop.abort();
  return JSON.parse(new TextDecoder().decode(value).replace(/^data: /, ""));
};
const live = (more = {}) => ({ kind: "cs-match-tracker-live-match", sessionId: "m", status: "live", match: { liveSessionToken: "m", map: "Nuke", teams: [], players: [], rounds: [], ...more } });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
assert.equal((await put(state, { "Content-Type": "application/json" })).status, 401, "only the companion may send it");
assert.equal((await put({ map: "de_nuke" })).status, 400);
assert.equal((await put(state)).status, 200);
assert.equal(await first(), null, "nothing is shown while no match is live");
db.setLiveMatch(live()); await wait(2100);
assert.equal((await first()).players.length, 3, "a live match shows its feed");
// The companion is ahead of an open Admin page, whose older copy may not take a kill back.
const fight = (kills, more = {}) => ({ ...live({ rounds: [{ number: 1, killFeed: Array.from({ length: kills }, (_, id) => ({ id })) }] }), currentRoundIndex: 0, ...more });
const admin = async (body) => { const answer = await fetch(`${base}/live-match`, { method: "PUT", headers, body: JSON.stringify(body) }); assert.equal(answer.status, 200); return answer.json(); };
const kills = () => db.getLiveMatch().liveMatch.match.rounds[0].killFeed.length;
db.setLiveMatch(fight(3, { source: "desktop-companion" }));
assert.equal((await admin(fight(2))).ignored, true); assert.equal(kills(), 3);
assert.equal((await admin(fight(4))).ignored, undefined); assert.equal(kills(), 4, "a newer copy counts");
const known = (status, ago) => ({ updatedAt: new Date(1e12 - ago).toISOString(), liveMatch: fight(3, { source: "desktop-companion", status }) });
assert.equal(isOlderLiveCopy(fight(2), known("live", 1000), 1e12), true);
assert.equal(isOlderLiveCopy(fight(2), known("live", 9000), 1e12), false, "without the companion a correction counts");
assert.equal(isOlderLiveCopy(fight(2, { status: "completed" }), known("live", 1000), 1e12), false); assert.equal(isOlderLiveCopy(fight(2, { sessionId: "next" }), known("live", 1000), 1e12), false);
assert.equal(newerLive(known("live", 0), known("live", 500)).updatedAt, known("live", 0).updatedAt); assert.equal(newerLive(known("live", 500), known("live", 0)).updatedAt, known("live", 0).updatedAt); assert.deepEqual(newerLive(known("live", 0), { liveMatch: null }), { liveMatch: null });
db.setLiveMatch({ ...live({ testMode: true }), sessionId: "test" }); await wait(2100);
assert.equal(await first(), null, "a test match stays private");
await server.close(); await wait(200); db.close();
console.log("✓ live feed: companion, secret, clocks, map places and server verified");
process.exit(0);
