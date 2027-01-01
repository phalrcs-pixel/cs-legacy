import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { GameControl, gameMapName, inspectGameLog, lineupProblem } from "../companion/GameControl.js";
import { CloudRelay } from "../companion/CloudRelay.js";
import { CsgoLogService } from "../companion/CsgoLogService.js";
import { buildCsBotConsoleCommandGroups } from "../shared/csConsoleSetup.js";
import { applyCompletedMapToTournament, createTournamentStructure, getTournamentSeries } from "../src/utils/tournamentEngine.js";
import { TrackerDatabase } from "../backend/database.js";
import { createGameLaunch, gameControlProblem, nextPlayableSeries } from "../src/utils/automaticMatches.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-auto-"));
const logDir = path.join(root, "logs");
fs.mkdirSync(logDir);
process.env.CSGO_LOG_DIR = logDir;

// --- Match settings -------------------------------------------------------
const settingsFor = (map) => buildCsBotConsoleCommandGroups({ map, hostTimescale: 3, players: [] })[0].command;
assert.match(settingsFor("Nuke"), /mp_freezetime 6; sv_falldamage_scale 0; host_timescale 3$/);
for (const map of ["Mirage", "Cache", "", undefined]) assert.match(settingsFor(map), /mp_freezetime 6; sv_falldamage_scale 1;/, "fall damage comes back after Nuke");
assert.equal(gameMapName("Dust II"), "de_dust2");
assert.equal(gameMapName("Cobblestone"), "de_cbble");
assert.equal(gameMapName("Nowhere"), "");

// --- A stand-in for CS:GO: a console port that writes logs like the game ---
class FakeGame {
  constructor(password) {
    this.password = password; this.commands = []; this.logging = false; this.files = 0; this.ids = 10; this.bots = new Map(); this.breakLineup = false; this.offline = true; this.sockets = new Set();
    this.server = net.createServer((socket) => {
      this.sockets.add(socket); socket.on("error", () => {});
      let allowed = false, rest = "";
      socket.on("data", (data) => {
        const lines = (rest + data).split("\n"); rest = lines.pop();
        for (const line of lines) {
          if (line.startsWith("PASS ")) { allowed = line === `PASS ${this.password}`; continue; }
          if (!allowed) { socket.write("This server is password protected for console access. Must send PASS command\n"); continue; }
          this.run(line, socket);
        }
      });
    });
  }
  listen() { return new Promise((resolve) => this.server.listen(0, "127.0.0.1", () => resolve(this.server.address().port))); }
  quit() { for (const socket of this.sockets) socket.destroy(); this.sockets.clear(); }
  log(text) { if (this.logging && this.file) fs.appendFileSync(this.file, `L 12/31/2026 - 18:05:30: ${text}\n`); }
  leave(id) { const bot = this.bots.get(id); this.log(`"${bot.name}<${id}><BOT>" switched from team <${bot.side}> to <Unassigned>`); this.bots.delete(id); }
  join(name, side) { const id = String(this.ids += 1); this.bots.set(id, { name, side }); this.log(`"${name}<${id}><BOT>" switched from team <Unassigned> to <${side}>`); }
  run(line, socket) {
    this.commands.push(line);
    const [command, ...args] = line.split(" "); const value = args.join(" ").replace(/^"|"$/g, "");
    if (command === "echo") socket.write(`${value}\n`);
    else if (line === "exec ai_stats") this.logging = true;
    else if (command === "map") {
      this.log("Log file closed"); this.file = path.join(logDir, `game_${String(this.files += 1).padStart(3, "0")}.log`);
      if (this.logging) fs.writeFileSync(this.file, "");
      this.log(`Loading map "${value}"`); this.bots.clear();
      setTimeout(() => { this.log(`Started map "${value}" (CRC "1")`); this.log('"Jer<9><STEAM_1:0:1><>" entered the game'); this.human = "Unassigned"; this.botMode = this.offline ? "fill" : "competitive"; }, 20);
    } else if (line === "jointeam 1") {
      if (this.human === "Spectator" || this.ignoreTeam) return;
      this.log(`"Jer<9><STEAM_1:0:1>" switched from team <${this.human}> to <Spectator>`); this.human = "Spectator"; this.log(`MatchStatus: Score: 0:0 on map "x" RoundsPlayed: -1`); this.join("filler one", "CT"); this.join("filler two", "TERRORIST");
    } else if (line === "mp_warmup_end") {
      if (!this.stuckWarmup) this.log('MatchStatus: Score: 0:0 on map "x" RoundsPlayed: 0');
      if (this.botMode === "fill" && !this.frozen) this.log('"Ace<31><BOT><CT>" purchased "item_kevlar"');
      if (!this.frozen) for (const gun of this.guns || ["ak47", "sg556", "awp"]) this.log(`"Ace<31><BOT><CT>" purchased "${gun}"`);
    } else if (line === "bot_quota_mode") { socket.write(`"bot_quota_mode" = "${this.botMode}" ( def. "normal" ) game replicated\n`);
    } else if (command === "bot_quota_mode") { this.botMode = value;
    } else if (line === "bot_kick") for (const id of [...this.bots.keys()]) this.leave(id);
    else if (command === "bot_add_ct" || command === "bot_add_t") this.join(this.breakLineup && value === "Ace" ? "Random" : value, command.endsWith("ct") ? "CT" : "TERRORIST");
  }
}

const names = [["Ace", "b2", "c-3", "d_4", "GeT RiGhT"], ["f6", "g7", "h8", "i9", "j10"]];
const matchFor = (map, extra = {}) => ({
  map, hostTimescale: 3, liveSessionToken: `session-${map}`, gameLaunch: createGameLaunch(), rounds: [{ number: 1, winnerTeamId: "" }],
  teams: [{ id: "team-1", name: "Alpha" }, { id: "team-2", name: "Bravo" }],
  players: names.flatMap((team, index) => team.map((name) => ({ id: name, name, teamId: `team-${index + 1}` }))), ...extra,
});
const service = new CsgoLogService({ configPath: path.join(root, "companion.json") });
const timing = { poll: 5, mapLoad: 1500, settle: 30, spectate: 200, lineup: 120, firstAction: 100, answer: 200, watch: 60 };
const settingsPath = path.join(root, "game-control.json");
const control = new GameControl({ service, settingsPath, timing });
const game = new FakeGame(control.settings.password);
control.settings.port = await game.listen();
const play = async (match, target = control) => { target.handleMatchConfig({ currentMatch: { match } }); await target.running; await new Promise((resolve) => setTimeout(resolve, 30)); return target.getStatus(); };
const since = (mark) => game.commands.slice(mark);

// Off until the owner turns it on.
assert.equal((await play(matchFor("Mirage"))).state, "idle");
assert.equal(game.commands.length, 0);
control.setEnabled(true);

// The whole start, in order, with the planned sides.
const first = matchFor("Nuke", { tournamentStartingSides: { ctStartTeamName: "Bravo" } });
const started = await play(first);
assert.equal(started.state, "playing", started.message);
assert.equal(started.requestId, first.gameLaunch.id);
assert.doesNotMatch(JSON.stringify(started), new RegExp(control.settings.password), "the site never receives the password");
const order = ["exec ai_stats", "sv_cheats 1", "sv_game_mode_flags 16", "custom_bot_difficulty 5", "map de_nuke", "jointeam 1", "bot_quota_mode fill", "bot_difficulty 3", "bot_kick", "mp_freezetime 6", "sv_falldamage_scale 0", "host_timescale 3", "bot_add_ct f6", 'bot_add_t "GeT RiGhT"', "mp_warmup_end"].map((command) => game.commands.indexOf(command));
assert.ok(order.every((index, position) => index >= 0 && (!position || index > order[position - 1])), `wrong order: ${order}`);
assert.equal(lineupProblem(names.flatMap((team, index) => team.map((name) => ({ name, side: index ? "ct" : "t" }))), inspectGameLog(fs.readFileSync(game.file, "utf8")).bots), "", "the fillers are gone");

// One request starts one match, also after the companion restarts.
let mark = game.commands.length;
await play(first);
await play(first, new GameControl({ service, settingsPath, timing }));
assert.equal(since(mark).length, 0);

// A match in progress is never interrupted.
game.log('MatchStatus: Score: 3:2 on map "de_nuke" RoundsPlayed: 5');
const refused = await play(matchFor("Cache"));
assert.equal(refused.state, "stopped");
assert.match(refused.message, /still being played/);
assert.ok(!since(mark).some((command) => command.startsWith("map")));

// After Game Over the next match starts. The two start-up commands are not repeated.
game.log("Game Over: competitive mg_de_nuke de_nuke score 16:4 after 20 min");
// The game restarts the map by itself; those rounds are not a match.
game.log('MatchStatus: Score: 0:0 on map "de_nuke" RoundsPlayed: 0');
game.log('MatchStatus: Score: 1:0 on map "de_nuke" RoundsPlayed: 1');
mark = game.commands.length;
assert.equal((await play(matchFor("Cache"))).state, "playing");
assert.ok(since(mark).includes("sv_falldamage_scale 1"));
assert.ok(!since(mark).includes("exec ai_stats") && !since(mark).includes("sv_cheats 1"));

// Reopening the game needs them again.
game.quit(); game.logging = false;
await new Promise((resolve) => setTimeout(resolve, 30));
mark = game.commands.length;
assert.equal((await play(matchFor("Inferno"))).state, "playing");
assert.equal(since(mark).filter((command) => command === "exec ai_stats").length, 1);

// A wrong lineup is tried once more, then the bots are removed so nothing can be saved.
game.breakLineup = true;
const wrong = await play(matchFor("Train"));
assert.equal(wrong.state, "stopped");
assert.match(wrong.message, /wrong twice.*Ace/);
assert.equal(game.bots.size, 0);
game.breakLineup = false;
game.stuckWarmup = true;
assert.match((await play(matchFor("Vertigo"))).message, /stayed in warmup/);
assert.equal(game.bots.size, 0);
game.stuckWarmup = false;
game.frozen = true;
assert.match((await play(matchFor("Anubis"))).message, /did not start playing/);
assert.equal(game.bots.size, 0);
game.frozen = false;

// Without a normal start from the menu, no bots are added at all.
game.offline = false;
mark = game.commands.length;
assert.match((await play(matchFor("Anubis"))).message, /Start any map with bots from the CS:GO menu once/);
assert.ok(!since(mark).some((command) => command.startsWith("bot_add")));
game.offline = true;
// One odd gun is not proof; two stop the match before it can be saved.
game.guns = ["ak47", "nova"];
assert.equal((await play(matchFor("Anubis"))).state, "playing");
game.guns = ["nova", "scar20"];
const oddGuns = await play(matchFor("Mirage"));
assert.equal(oddGuns.state, "stopped");
assert.match(oddGuns.message, /random guns.*Match Tools/);
assert.equal(game.bots.size, 0);
game.guns = null;

// The bots wait until the player is on Spectator.
game.ignoreTeam = true;
mark = game.commands.length;
assert.match((await play(matchFor("Overpass"))).message, /not on Spectator/);
assert.ok(!since(mark).some((command) => command.startsWith("bot_add")));
game.ignoreTeam = false;
// A second match on the same map, started by hand, is still protected.
const again = inspectGameLog(['Loading map "de_nuke"', "Game Over: x", 'MatchStatus: Score: 0:0 on map "de_nuke" RoundsPlayed: 0', 'MatchStatus: Score: 1:0 on map "de_nuke" RoundsPlayed: 1'].map((line) => `L 1: ${line}`).join("\n"));
assert.ok(inspectGameLog('L 1: "a<1><BOT><CT>" [1 -2 3] killed "b<2><BOT><TERRORIST>" [4 5 6] with "ak47"').botsActive);
assert.deepEqual([again.gameOver, again.roundsPlayed], [false, 1]);

// Requests that must not start anything.
mark = game.commands.length;
await play(matchFor("Mirage", { gameLaunch: { id: "old", requestedAt: new Date(Date.now() - 3600_000).toISOString() } }));
await play(matchFor("Mirage", { rounds: [{ number: 1, winnerTeamId: "team-1" }] }));
await play(matchFor("Mirage", { gameLaunch: undefined }));
assert.equal(since(mark).length, 0);
assert.match((await play(matchFor("Nowhere"))).message, /does not know the map/);
assert.match((await play(matchFor("Mirage", { players: matchFor("x").players.slice(1) }))).message, /five players/);

// The wrong password and a closed game are explained.
const stranger = new GameControl({ service, settingsPath: path.join(root, "other.json"), timing });
Object.assign(stranger.settings, { enabled: true, port: control.settings.port, password: "0".repeat(24) });
assert.match((await play(matchFor("Mirage"), stranger)).message, /did not accept/);
stranger.stop(); control.stop(); game.quit();
await new Promise((resolve) => game.server.close(resolve));
assert.match((await play(matchFor("Mirage"))).message, /not open/);

// The relay hands over the match and reports back.
let sent = null, seen = null;
const relay = new CloudRelay({ service, backendUrl: "http://127.0.0.1:9", syncToken: "token", gameControl: { handleMatchConfig: (config) => { seen = config; }, getStatus: () => ({ enabled: true, state: "idle" }) } });
relay.getMatchConfig = async () => ({ currentMatch: null });
relay.sendSnapshot = async (payload) => { sent = payload; };
await relay.push({ force: true });
assert.deepEqual(seen, { currentMatch: null });
assert.equal(sent.status.gameControl.enabled, true);

// --- Which match is next ----------------------------------------------------
const team = (name) => ({ id: name, name });
const series = (id, a, b, extra = {}) => ({ id, team1: a && team(a), team2: b && team(b), games: [], bestOf: 1, ...extra });
const bracket = { rounds: [
  { matches: [series("m1", "A", "B", { winner: team("A"), games: [{}] }), series("m2", "C", "D")] },
  { matches: [series("m3", "A", null, { bestOf: 3 })] },
] };
assert.equal(nextPlayableSeries(bracket).series.id, "m2");
bracket.rounds[0].matches[1].winner = team("C");
assert.equal(nextPlayableSeries(bracket), null, "waits when an opponent is not known");
bracket.rounds[1].matches[0].team2 = team("C");
assert.deepEqual(nextPlayableSeries(bracket).ref, { stageType: "bracket", matchId: "m3" });
bracket.rounds[1].matches.unshift(series("m0", "E", "F"));
bracket.rounds[1].matches[1].games = [{}];
assert.equal(nextPlayableSeries(bracket).series.id, "m3", "a started series is finished first");
bracket.rounds.unshift({ matches: [series("m9", "X", "Y")] });
assert.equal(nextPlayableSeries(bracket).series.id, "m9", "a later round waits until this one is done");
bracket.rounds.shift();
assert.equal(nextPlayableSeries({ ...bracket, champion: team("A") }), null);
assert.equal(nextPlayableSeries(null), null);
assert.equal(nextPlayableSeries({ groupStage: { groups: [{ id: "g", matches: [series("g1", "A", "B")] }] }, rounds: [] }).ref.groupId, "g");

// Whole tournaments of every format reach a champion, one group or round at a time.
const formats = [
  ["single-elimination", 32, { earlyBestOf: 1 }], ["double-elimination", 16, {}],
  ["groups-playoffs", 32, { groupFormat: "gsl" }], ["groups-playoffs", 32, { groupFormat: "round-robin" }],
  ["groups-playoffs", 16, { groupFormat: "gsl", playoffFormat: "double-elimination" }],
];
for (const [format, size, settings] of formats) {
  const label = `${format} ${JSON.stringify(settings)}`;
  const teams = Array.from({ length: size }, (_, index) => ({ id: `t${index}`, name: `Team ${index}`, seed: index + 1 }));
  let event = createTournamentStructure({ id: "x", name: "X", format, selectedTeams: teams, seededTeams: teams, seedingMode: "manual", settings, createdAt: "2026-01-01" });
  const played = [];
  let open = "";
  let longSeries = 0;
  for (let map = 0; map < 600 && !event.champion; map += 1) {
    const next = nextPlayableSeries(event);
    assert.ok(next, `${label} got stuck after ${played.length} maps`);
    const stages = [...(event.groupStage?.groups || []), ...event.rounds];
    const index = stages.findIndex((stage) => stage.matches.includes(next.series));
    assert.ok(stages.slice(0, index).every((stage) => stage.matches.every((match) => match.winner)), `${label}: ${next.stage} started too early`);
    if (next.stage !== played.at(-1)) { assert.ok(!played.includes(next.stage), `${label} went back to ${next.stage}`); played.push(next.stage); }
    if (open) assert.equal(next.series.id, open, `${label} left a series before it was decided`);
    const firstWins = (map * 7) % 3 !== 0;
    event = applyCompletedMapToTournament(event, next.ref, { team1Id: next.series.team1.id, team2Id: next.series.team2.id, team1Name: next.series.team1.name, team2Name: next.series.team2.name, mapName: "Nuke", team1Score: firstWins ? 16 : 9, team2Score: firstWins ? 9 : 16, winnerName: (firstWins ? next.series.team1 : next.series.team2).name, completedMatchId: `m${map}` });
    const after = getTournamentSeries(event, next.ref).series;
    open = after.winner ? "" : after.id;
    if (after.winner && after.games.length > 1) longSeries += 1;
  }
  assert.ok(event.champion, `${label} has no champion`);
  assert.ok(longSeries > 3, `${label} played no best-of-3`);
  assert.equal(played.length, (event.groupStage?.groups.length || 0) + event.rounds.length, `${label} skipped a stage`);
  if (process.env.SHOW_ORDER) console.log(label, "→", played.join(" > "));
}

assert.match(gameControlProblem(null), /not connected/);
assert.match(gameControlProblem({ serviceAvailable: true }), /Update/);
assert.match(gameControlProblem({ serviceAvailable: true, gameControl: { enabled: false } }), /Turn on/);
assert.equal(gameControlProblem({ serviceAvailable: true, gameControl: { enabled: true } }), "");

fs.rmSync(root, { recursive: true, force: true });
// A deleted match is gone from the server too, so a refresh does not bring it back.
{
  const db = new TrackerDatabase(":memory:");
  const match = { liveSessionToken: "gone", matchName: "x", teams: [], players: [], rounds: [] };
  db.setCurrentMatch({ match });
  assert.ok(db.getSingleton("currentMatch")?.match);
  db.clearLiveMatch();
  assert.equal(db.getSingleton("currentMatch"), null);
  assert.equal(db.getLiveMatch().liveMatch, null);
  db.close();
}

// A refresh must not reopen a match that is already saved: that kept the countdown from starting.
{
  const { reopenableMatch } = await import("../src/utils/reopenableMatch.js");
  const feed = (status, match = {}) => ({ updatedAt: "now", liveMatch: { status, sessionId: "s1", currentRoundIndex: 3, match: { liveSessionToken: "s1", ...match } } });
  assert.equal(reopenableMatch(feed("completed"), [{ id: "s1" }]), null, "a saved match stays closed");
  assert.equal(reopenableMatch(feed("completed"), [{ id: "other" }])?.currentRoundIndex, 3, "a finished match that was not saved reopens");
  assert.equal(reopenableMatch(feed("live"), [])?.savedAt, "now", "a running match reopens");
  assert.equal(reopenableMatch(feed("completed", { testMode: true }), []), null, "a finished test match stays closed");
  assert.equal(reopenableMatch(null, []), null);
}

// Maps of one series share a roster: the finished log of map 1 must not become map 2.
{
  const { createBackendServer } = await import("../backend/httpApi.js");
  const { repeatsSavedMap, savedMatchLog } = await import("../src/utils/matchDataQuality.js");
  const teams = [{ id: "team-1", name: "A" }, { id: "team-2", name: "B" }];
  const players = Array.from({ length: 10 }, (_, index) => ({ id: `p${index}`, name: `Player${index}`, teamId: index < 5 ? "team-1" : "team-2" }));
  const rounds = [{ number: 1, winnerTeamId: "team-1", killFeed: [{ killerName: "Player0", victimName: "Player5" }] }];
  const finished = { source: "csgo-log", fileName: "map1.log", gameOver: true, gameOverDetails: { mode: "competitive", map: "de_nuke", score1: 1, score2: 0, minutes: 9, time: "12:00:00" } };
  const mapOne = { liveSessionToken: "map-1", matchName: "Final - Map 1", map: "Nuke", teams, players, rounds, logTracking: finished };
  const mapTwo = { liveSessionToken: "map-2", matchName: "Final - Map 2", map: "Inferno", teams, players, rounds: [], gameLaunch: { id: "launch-2", requestedAt: "now" } };
  const history = [{ id: "map-1", match: mapOne }];
  assert.equal(savedMatchLog(finished, "map1.log", history, "map-2")?.id, "map-1", "map 2 does not read the log of map 1");
  assert.equal(savedMatchLog(finished, "map1.log", history, "map-1"), null, "map 1 still reads its own log");
  assert.equal(savedMatchLog({ gameOver: false }, "map1.log", history, "map-2"), null);
  assert.equal(savedMatchLog({ ...finished, gameOverDetails: { ...finished.gameOverDetails, time: "12:40:00" } }, "map1.log", history, "map-2"), null, "a later match in a shared file is new");

  const db = new TrackerDatabase(":memory:");
  const server = createBackendServer({ database: db, host: "127.0.0.1", port: 0, syncToken: "series-test-token", backupManager: { createBackup: () => ({ ok: true }), requestBackup: () => {} } });
  await server.listen();
  const send = (match, status) => fetch(`http://127.0.0.1:${server.server.address().port}/api/v1/companion/snapshot`, {
    method: "PUT",
    headers: { Authorization: "Bearer series-test-token", "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "cs-match-tracker-companion-snapshot", status: { hasLog: true, fileName: match.logTracking.fileName }, parsedSnapshot: {}, parsedLiveMatch: { kind: "cs-match-tracker-live-match", sessionId: "map-2", status, score: {}, match } }),
  });
  db.applyStateDelta({ collections: { matches: { upsert: [{ id: "map-1", team1Name: "A", team2Name: "B", team1Score: 1, team2Score: 0, map: "Nuke", completedAt: "2027-01-01T08:00:00.000Z", match: mapOne }] } } });
  db.setLiveMatch({ kind: "cs-match-tracker-live-match", sessionId: "map-2", status: "live", match: mapTwo });
  const old = await send({ ...mapTwo, rounds, logTracking: finished }, "completed");
  assert.equal(old.status, 200, "the old log is not an error that disconnects the companion");
  assert.equal(db.getLiveMatch().liveMatch.status, "live");
  assert.equal(db.getLiveMatch().liveMatch.match.rounds.length, 0, "map 2 stays at 0-0");
  assert.equal(db.getLiveMatch().liveMatch.match.gameLaunch.id, "launch-2", "the request to load map 2 is still there");
  assert.equal(db.getCollection("matches").length, 1);
  // The companion can also send it as "not over yet".
  const long = Array.from({ length: 19 }, (_, index) => ({ number: index + 1, winnerTeamId: index < 3 ? "team-1" : "team-2", killFeed: rounds[0].killFeed }));
  db.applyStateDelta({ collections: { matches: { upsert: [{ id: "map-1", team1Name: "A", team2Name: "B", team1Score: 3, team2Score: 16, map: "Nuke", completedAt: "2027-01-01T08:00:00.000Z", match: { ...mapOne, rounds: long } }] } } });
  const again = { source: "csgo-log", fileName: "map1.log", gameOver: false };
  await send({ ...mapTwo, rounds: long, logTracking: again }, "live");
  assert.equal(db.getLiveMatch().liveMatch.match.rounds.length, 0, "map 2 does not show the score of map 1");
  assert.equal(repeatsSavedMap({ sessionId: "map-2", match: { rounds: long.slice(0, 5), logTracking: again } }, db.getCollection("matches")), false, "other rounds in the same file are a new match");
  const fresh = await send({ ...mapTwo, rounds, logTracking: { source: "csgo-log", fileName: "map2.log", gameOver: false } }, "live");
  assert.equal(fresh.status, 200);
  assert.equal(db.getLiveMatch().liveMatch.match.rounds.length, 1, "the new log of map 2 is read");
  await server.close(); await new Promise((resolve) => setTimeout(resolve, 200));
  db.close();
}

console.log("✓ automatic matches: settings, game control, safety checks and next match verified");
process.exit(0);
