import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { buildCsBotConsoleCommandGroups, getPlannedTeamOneSide } from "../shared/csConsoleSetup.js";

const DEFAULT_PORT = 2121;
// What the CS:GO menu sets for an offline competitive match with expert bots.
const MENU_SETTINGS = ["game_type 0", "game_mode 1", "sv_game_mode_flags 16", "custom_bot_difficulty 5"];
// A request the companion only sees much later (the PC was off) must not start a match.
const REQUEST_MAX_AGE_MS = 10 * 60_000;
const LIVE_LOG_MS = 60_000;
// Only the CS:GO menu can open the offline session that bots need. It lasts until the game is
// closed. Without it bots buy random guns, and the result does not compare with other matches.
const NORMAL_START = "Start any map with bots from the CS:GO menu once, then load this match again. CS:GO needs that each time it is opened, or the bots buy random guns.";
// No player profile asks for these, so seeing them means the bots ignore their profiles.
const ODD_GUNS = /<BOT><[^>]*>" purchased "(?:nova|xm1014|mag7|sawedoff|scar20|g3sg1|m249|negev|p90|bizon|ump45)"/;
const ODD_GUN_LIMIT = 2;
const WATCHED_ROUNDS = 8;

const GAME_MAPS = {
  ancient: "de_ancient", anubis: "de_anubis", cache: "de_cache", cobblestone: "de_cbble", dustii: "de_dust2",
  inferno: "de_inferno", mirage: "de_mirage", nuke: "de_nuke", overpass: "de_overpass", train: "de_train", vertigo: "de_vertigo",
};

export function gameMapName(map) {
  return GAME_MAPS[String(map || "").toLowerCase().replace(/[^a-z0-9]/g, "")] || "";
}

// What the newest log says about the map that is loaded now.
export function inspectGameLog(text) {
  const fresh = () => ({ map: "", started: false, humanJoined: false, humanTeam: "", botsActive: false, oddGuns: 0, bots: new Map(), roundsPlayed: 0, gameOver: false, finished: false, closed: false });
  const state = fresh();
  for (const line of String(text || "").split(/\r?\n/)) {
    const loading = line.match(/: Loading map "([^"]+)"/);
    if (loading) {
      Object.assign(state, fresh(), { map: loading[1] });
      continue;
    }
    if (/: Started map "/.test(line)) state.started = true;
    else if (/: Log file closed/.test(line)) state.closed = true;
    else if (/: Game Over: /.test(line)) state.gameOver = state.finished = true;
    else if (/: "[^"]*<STEAM_[^>]*><[^>]*>" entered the game/.test(line)) state.humanJoined = true;
    else {
      const rounds = line.match(/MatchStatus: Score: \d+:\d+ on map "[^"]+" RoundsPlayed: (-?\d+)/);
      if (rounds) {
        state.roundsPlayed = Number(rounds[1]);
        // The same map can be played again in the same log.
        if (state.roundsPlayed === 0) state.gameOver = false;
        continue;
      }
      if (ODD_GUNS.test(line)) state.oddGuns += 1;
      if (/<BOT><[^>]*>" (?:\[[^\]]*\] killed|purchased) /.test(line)) { state.botsActive = true; continue; }
      const human = line.match(/<STEAM_[^>]*>" switched from team <[^>]*> to <([^>]*)>/);
      if (human) { state.humanTeam = human[1]; continue; }
      const moved = line.match(/: "(.+)<(\d+)><BOT>" switched from team <[^>]*> to <([^>]*)>/);
      if (!moved) continue;
      const [, name, id, team] = moved;
      if (team === "CT" || team === "TERRORIST") state.bots.set(id, { name, side: team === "CT" ? "ct" : "t" });
      else state.bots.delete(id);
    }
  }
  return state;
}

export function expectedBots(match, teamOneSide) {
  return (match?.players || []).filter((player) => String(player.name || "").trim()).map((player) => ({
    name: player.name.trim(),
    side: (player.teamId === "team-1") === (teamOneSide === "ct") ? "ct" : "t",
  }));
}

export function lineupProblem(expected, bots) {
  const key = (bot) => `${bot.name.toLowerCase()}|${bot.side}`;
  const wanted = new Set(expected.map(key));
  const present = [...bots.values()];
  const missing = expected.filter((bot) => !present.some((other) => key(other) === key(bot)));
  const extra = present.filter((bot) => !wanted.has(key(bot)));
  if (missing.length) return `Missing or on the wrong side: ${missing.map((bot) => bot.name).join(", ")}.`;
  if (extra.length || present.length !== expected.length) return `Extra bots joined: ${extra.map((bot) => bot.name).join(", ") || "a duplicate"}.`;
  return "";
}

// The game's own console port (-netconport). It only ever talks to this PC.
class GameConsole {
  constructor() {
    this.socket = null;
    this.output = "";
    this.prepared = false;
  }

  get open() {
    return Boolean(this.socket && !this.socket.destroyed);
  }

  async connect({ port, password }) {
    if (this.open) return;
    this.output = "";
    this.prepared = false;
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.setEncoding("utf8");
    socket.on("data", (data) => { this.output = (this.output + data).slice(-20_000); });
    socket.on("close", () => { if (this.socket === socket) this.socket = null; });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { socket.destroy(); reject(new Error("timeout")); }, 4000);
      socket.once("connect", () => { clearTimeout(timer); resolve(); });
      socket.once("error", (error) => { clearTimeout(timer); reject(error); });
    });
    socket.on("error", () => {});
    this.socket = socket;
    this.send([`PASS ${password}`]);
  }

  send(commands) {
    if (!this.open) throw new Error("CS:GO closed the connection.");
    for (const command of commands) this.socket.write(`${command}\n`);
  }

  close() {
    this.socket?.destroy();
    this.socket = null;
  }
}

function readSettings(settingsPath) {
  try {
    return JSON.parse(fs.readFileSync(settingsPath, "utf8")) || {};
  } catch {
    return {};
  }
}

// Loads the match the site asks for: the map, the settings and the ten bots.
export class GameControl {
  constructor({ service, settingsPath, timing = {}, now = Date.now }) {
    this.service = service;
    this.settingsPath = settingsPath;
    this.now = now;
    this.timing = { poll: 500, mapLoad: 120_000, spectate: 60_000, settle: 2000, lineup: 15_000, firstAction: 45_000, answer: 4000, watch: 15 * 60_000, ...timing };
    const saved = readSettings(settingsPath);
    this.settings = {
      enabled: saved.enabled === true,
      port: Number(saved.port) || DEFAULT_PORT,
      password: /^[a-f0-9]{24}$/.test(saved.password || "") ? saved.password : crypto.randomBytes(12).toString("hex"),
      lastRequestId: String(saved.lastRequestId || ""),
    };
    this.console = new GameConsole();
    this.running = null;
    this.launchedLog = "";
    this.status = { state: "idle", message: "", requestId: "" };
  }

  save() {
    fs.mkdirSync(path.dirname(this.settingsPath), { recursive: true });
    fs.writeFileSync(this.settingsPath, `${JSON.stringify(this.settings, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  }

  setEnabled(enabled) {
    this.settings.enabled = Boolean(enabled);
    if (!enabled) this.console.close();
    this.save();
  }

  get launchOptions() {
    return `-netconport ${this.settings.port} -netconpassword ${this.settings.password}`;
  }

  // Goes to the site, so it never holds the password.
  getStatus() {
    return { enabled: this.settings.enabled, ...this.status };
  }

  setStatus(state, message) {
    this.status = { ...this.status, state, message };
  }

  handleMatchConfig(config) {
    const match = config?.currentMatch?.match;
    const request = match?.gameLaunch;
    if (!this.settings.enabled || this.running || !request?.id || request.id === this.settings.lastRequestId) return;
    const age = this.now() - new Date(request.requestedAt).getTime();
    if (!(age < REQUEST_MAX_AGE_MS) || (match.rounds || []).some((round) => round.winnerTeamId)) return;

    this.settings.lastRequestId = request.id;
    this.save();
    this.status = { state: "starting", message: "Connecting to CS:GO.", requestId: request.id };
    this.running = this.launch(match, request)
      .catch((error) => this.setStatus("stopped", error.message))
      .finally(() => { this.running = null; });
  }

  readLog() {
    try {
      const { text, fileName, modifiedAt } = this.service.getSnapshot();
      return { ...inspectGameLog(text), fileName, modifiedAt };
    } catch {
      return { ...inspectGameLog(""), fileName: "", modifiedAt: "" };
    }
  }

  wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async until(check, timeout) {
    const end = Date.now() + timeout;
    for (;;) {
      const result = check();
      if (result) return result;
      if (Date.now() > end) return null;
      await this.wait(this.timing.poll);
    }
  }

  async connect() {
    try {
      await this.console.connect(this.settings);
    } catch {
      throw new Error("CS:GO is not open, or it was started without the launch options from the companion app.");
    }
    const check = `csmt_${crypto.randomBytes(4).toString("hex")}`;
    this.console.send([`echo ${check}`]);
    if (await this.until(() => this.console.output.includes(check), this.timing.answer)) return;
    this.console.close();
    throw new Error("CS:GO did not accept the connection. Copy the launch options from the companion app again and restart the game.");
  }

  // In an offline session the game loads its offline settings, which use "fill" bots.
  async isOfflineMatch() {
    this.console.output = "";
    this.console.send(["bot_quota_mode"]);
    const mode = await this.until(() => this.console.output.match(/"bot_quota_mode" = "([^"]*)"/)?.[1], this.timing.answer);
    return mode === "fill";
  }

  async launch(match, request) {
    const map = gameMapName(match.map);
    if (!map) throw new Error(`The companion does not know the map "${match.map || "none"}".`);
    const teamOneSide = ["ct", "t"].includes(request.teamOneSide) ? request.teamOneSide : getPlannedTeamOneSide(match);
    const expected = expectedBots(match, teamOneSide);
    if (expected.length !== 10) throw new Error("Both teams need five players.");

    await this.connect();
    const before = this.readLog();
    const quietMs = this.now() - new Date(before.modifiedAt || 0).getTime();
    // After Game Over the game restarts the map by itself, which is not a match.
    const ownMatchDone = before.finished && before.fileName === this.launchedLog;
    if (!ownMatchDone && before.roundsPlayed > 0 && !before.gameOver && !before.closed && quietMs < LIVE_LOG_MS) {
      throw new Error("Another match is still being played in CS:GO, so nothing was changed.");
    }

    this.setStatus("starting", `Loading ${match.map}.`);
    // Both last until the game is closed, and the log has to be on before the map loads.
    if (!this.console.prepared) {
      this.console.send(["exec ai_stats", "sv_cheats 1"]);
      this.console.prepared = true;
      await this.wait(this.timing.settle / 2);
    }
    this.console.send(["host_timescale 1", "bot_quota_mode normal", ...MENU_SETTINGS, `mapgroup mg_${map}`, `map ${map}`]);
    const loaded = await this.until(() => {
      const log = this.readLog();
      return log.fileName !== before.fileName && log.map === map && log.started && log.humanJoined ? log : null;
    }, this.timing.mapLoad);
    if (!loaded) throw new Error(`${match.map} did not finish loading, or the game did not write a log for it.`);
    this.launchedLog = loaded.fileName;
    await this.wait(this.timing.settle);
    if (!await this.isOfflineMatch()) throw new Error(NORMAL_START);

    // Bots only join after the player picks a team, and only Spectator leaves ten places free.
    this.setStatus("starting", "Joining Spectator. If the game asks for a team, choose Spectator.");
    let asked = 0;
    const watching = await this.until(() => {
      if (this.readLog().humanTeam === "Spectator") return true;
      if (Date.now() - asked > this.timing.settle) { asked = Date.now(); this.console.send(["jointeam 1"]); }
      return false;
    }, this.timing.spectate);
    if (!watching) throw new Error("You were not on Spectator in CS:GO, so the bots were not added.");
    await this.wait(this.timing.settle / 2);

    const [settings, bots] = buildCsBotConsoleCommandGroups(match, teamOneSide).map((group) => group.command.split(/;\s*/));
    let problem = "";
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      this.setStatus("starting", attempt === 1 ? "Adding the ten bots." : "The lineup was wrong, so the bots are being added again.");
      // A map loaded from the console keeps the online bot mode, in which bots stand still.
      this.console.send(["bot_quota_mode fill", "bot_difficulty 3", "bot_kick"]);
      await this.wait(this.timing.settle);
      this.console.send(settings);
      await this.wait(this.timing.settle / 2);
      this.console.send(bots);
      await this.until(() => { problem = lineupProblem(expected, this.readLog().bots); return !problem; }, this.timing.lineup);
      // Look again after a moment: the game can still add a filler bot.
      await this.wait(this.timing.settle);
      problem = lineupProblem(expected, this.readLog().bots);
      if (!problem) {
        // A map loaded from the console starts with the competitive warmup (RoundsPlayed: -1).
        let sent = 0;
        const live = await this.until(() => {
          if (this.readLog().roundsPlayed >= 0) return true;
          if (Date.now() - sent > this.timing.settle) { sent = Date.now(); this.console.send(["mp_warmup_end"]); }
          return false;
        }, this.timing.lineup);
        if (!live) {
          this.console.send(["bot_kick"]);
          throw new Error("CS:GO stayed in warmup, so the match was stopped.");
        }
        if (!await this.until(() => this.readLog().botsActive, this.timing.firstAction)) {
          this.console.send(["bot_kick"]);
          throw new Error("The bots did not start playing, so the match was stopped.");
        }
        this.setStatus("playing", "The match is running in CS:GO.");
        await this.watchGuns(loaded.fileName);
        return;
      }
    }
    // Nobody is left to play, so a wrong lineup never becomes a result.
    this.console.send(["bot_kick"]);
    throw new Error(`The lineup was wrong twice, so the match was stopped. ${problem}`);
  }

  // The first rounds show whether the bots follow their profiles.
  async watchGuns(fileName) {
    const odd = await this.until(() => {
      const log = this.readLog();
      if (log.oddGuns >= ODD_GUN_LIMIT && log.fileName === fileName) return "odd";
      return log.fileName !== fileName || log.gameOver || log.closed || log.roundsPlayed >= WATCHED_ROUNDS || !this.console.open ? "done" : "";
    }, this.timing.watch);
    if (odd !== "odd") return;
    this.console.send(["bot_kick"]);
    throw new Error(`The bots bought random guns, so the match was stopped. Delete this match under Match Tools. ${NORMAL_START}`);
  }

  stop() {
    this.console.close();
  }
}
