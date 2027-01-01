// CS:GO's own live feed (Game State Integration): clocks, health, guns and where everyone stands.
// The game posts it to this computer; a small copy goes to the website while somebody is watching.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const FEED_FILE = "gamestate_integration_cslegacy.cfg";
const PUSH_MS = 500, IDLE_PUSH_MS = 5000, TRAIL_STEPS = 20;
const PARTS = ["provider", "map", "round", "player_id", "allplayers_id", "allplayers_state", "allplayers_weapons", "allplayers_position", "bomb", "phase_countdowns"];

const number = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0);
const spot = (text) => {
  const values = String(text || "").split(",").map((part) => Number(part));
  return values.length === 3 && values.every(Number.isFinite) ? values.map(Math.round) : null;
};
const weaponName = (name) => String(name || "").replace(/^weapon_/, "");
const HANDHELD = new Set(["Knife", "Grenade", "C4", "StackableItem"]);

export function feedConfig(url, token) {
  return [
    '"CS Legacy live match"', "{", `  "uri" "${url}"`, '  "timeout" "1.0"', '  "buffer" "0.1"', '  "throttle" "0.25"', '  "heartbeat" "5.0"',
    '  "auth"', "  {", `    "token" "${token}"`, "  }", '  "data"', "  {", ...PARTS.map((part) => `    "${part}" "1"`), "  }", "}", "",
  ].join("\n");
}

// Only what the live page shows. The game leaves allplayers out unless this computer is spectating.
export function compactGameState(payload) {
  const map = weaponName(payload?.map?.name).split("/").pop();
  if (!map) return null;
  const players = Object.values(payload.allplayers || {}).filter((player) => player?.name).map((player) => {
    const state = player.state || {}, weapons = Object.values(player.weapons || {});
    const held = weapons.find((weapon) => weapon.state === "active" || weapon.state === "reloading") || null;
    const best = weapons.find((weapon) => !HANDHELD.has(weapon.type) && weapon.type !== "Pistol") || weapons.find((weapon) => weapon.type === "Pistol") || null;
    return {
      name: String(player.name), side: player.team === "CT" ? "CT" : "TERRORIST",
      hp: number(state.health), armor: number(state.armor), helmet: Boolean(state.helmet), kit: Boolean(state.defusekit), money: number(state.money),
      held: weaponName(held?.name), gun: weaponName(best?.name),
      nades: weapons.filter((weapon) => weapon.type === "Grenade").reduce((sum, weapon) => sum + Math.max(1, number(weapon.ammo_reserve)), 0),
      bomb: weapons.some((weapon) => weapon.type === "C4"), at: spot(player.position), to: spot(player.forward?.split?.(",").map((part) => Number(part) * 100).join(",")),
    };
  });
  const clock = payload.phase_countdowns || {}, bomb = payload.bomb || {};
  return {
    map, round: number(payload.map?.round) + 1, mapPhase: String(payload.map?.phase || ""),
    score: [number(payload.map?.team_ct?.score), number(payload.map?.team_t?.score)],
    phase: String(clock.phase || payload.round?.phase || ""), endsIn: clock.phase_ends_in === undefined ? null : Math.max(0, Number(clock.phase_ends_in) || 0),
    bomb: bomb.state ? { state: String(bomb.state), at: spot(bomb.position), endsIn: bomb.countdown === undefined ? null : Math.max(0, Number(bomb.countdown) || 0) } : null,
    players,
  };
}

export class GameStateFeed {
  constructor({ url, service, relay = () => null, now = () => Date.now(), fetcher = (...args) => fetch(...args) }) {
    Object.assign(this, { url, service, relay, now, fetcher });
    this.token = ""; this.state = null; this.receivedAt = 0; this.viewers = 0; this.pushedAt = 0; this.pushing = false; this.problem = ""; this.trail = [];
  }

  get file() {
    const logs = this.service?.getStatus?.().logDir;
    return logs ? path.join(path.dirname(logs), "cfg", FEED_FILE) : "";
  }

  // The file keeps its secret between starts, so the game does not need a restart each time.
  install() {
    try {
      const file = this.file;
      if (!file || !fs.existsSync(path.dirname(file))) return false;
      const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      this.token = old.match(/"token"\s+"([0-9a-f]{32})"/)?.[1] || crypto.randomBytes(16).toString("hex");
      const text = feedConfig(this.url, this.token);
      if (old !== text) fs.writeFileSync(file, text, "utf8");
      this.problem = "";
      return true;
    } catch (error) {
      this.problem = String(error?.message || error);
      return false;
    }
  }

  allowed(payload) {
    const given = Buffer.from(String(payload?.auth?.token || "")), own = Buffer.from(this.token);
    return own.length > 0 && given.length === own.length && crypto.timingSafeEqual(given, own);
  }

  accept(payload) {
    if (!this.allowed(payload)) return false;
    this.state = compactGameState(payload);
    this.receivedAt = this.now();
    if (this.state) this.trail = [...this.trail, { at: this.receivedAt, map: this.state.map, players: this.state.players }].slice(-TRAIL_STEPS);
    void this.push();
    return true;
  }

  // Where everyone stood at each message since the last one that was sent, in the order of the players, so nobody cuts a corner.
  withTrail() {
    const { players, map } = this.state, sentAt = this.now();
    const same = (step) => step.at < this.receivedAt && step.map === map && step.players.length === players.length && step.players.every((player, index) => player.name === players[index].name);
    const trail = this.trail.filter(same).map((step) => [sentAt - step.at, step.players.map((player) => (player.hp > 0 && player.at ? [...player.at, ...(player.to || []).slice(0, 2)] : 0))]);
    return { ...this.state, sentAt, age: sentAt - this.receivedAt, trail };
  }

  async push() {
    const relay = this.relay();
    if (!relay?.enabled || this.pushing || !this.state) return;
    if (this.now() - this.pushedAt < (this.viewers > 0 ? PUSH_MS : IDLE_PUSH_MS)) return;
    this.pushing = true; this.pushedAt = this.now();
    const body = JSON.stringify(this.withTrail()), sent = this.trail;
    this.trail = [];
    try {
      const response = await this.fetcher(`${relay.backendOrigin}/api/v1/companion/game-state`, { method: "PUT", headers: relay.headers(), body, signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error(`The website answered ${response.status}.`);
      this.viewers = Number((await response.json()).viewers) || 0;
    } catch {
      // People are still watching: the next one follows at once and brings the places this one had.
      this.trail = [...sent, ...this.trail].slice(-TRAIL_STEPS);
    } finally {
      this.pushing = false;
    }
  }

  getStatus() {
    return { installed: Boolean(this.token), receiving: this.now() - this.receivedAt < 15000, players: this.state?.players.length || 0, problem: this.problem };
  }
}
