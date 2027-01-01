// The game's own live feed: what the companion accepts and sends, who the server shows it to, and what the page makes of it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createBackendServer } from "../backend/httpApi.js";
import { TrackerDatabase } from "../backend/database.js";
import { compactGameState, FEED_FILE, GameStateFeed } from "../companion/GameStateFeed.js";
import { clockText, feedForMatch, gunName, isLower, radarKey, RADARS, radarPoint, roundClock } from "../src/utils/gameState.js";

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

// --- The server -------------------------------------------------------------
const db = new TrackerDatabase(":memory:");
const server = createBackendServer({ database: db, host: "127.0.0.1", port: 0, syncToken: "feed-test-token", backupManager: { createBackup: () => ({ ok: true }), requestBackup: () => {} } });
await server.listen();
const base = `http://127.0.0.1:${server.server.address().port}/api/v1`;
const headers = { "Content-Type": "application/json", "X-CSMT-Sync-Token": "feed-test-token" };
const put = (body, given = headers) => fetch(`${base}/companion/game-state`, { method: "PUT", headers: given, body: JSON.stringify(body) });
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
db.setLiveMatch({ ...live({ testMode: true }), sessionId: "test" }); await wait(2100);
assert.equal(await first(), null, "a test match stays private");
await server.close(); await wait(200); db.close();
console.log("✓ live feed: companion, secret, clocks, map places and server verified");
process.exit(0);
