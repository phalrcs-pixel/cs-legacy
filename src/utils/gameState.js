// The game's own live feed on the live page: which match it belongs to, its clocks, and its places on the map picture.

// West edge, north edge, width and height of each picture, in game units (from CS:GO's own overview files).
export const RADARS = {
  ancient: [-2423, 1889, 3945, 4510], anubis: [-2102, 3302, 4040, 5225], cache: [-1945, 2464, 5384, 4059], cbble: [-3624, 2928, 4668, 5106],
  dust2: [-2326, 3239, 4224, 4506], inferno: [-1886, 3723, 4689, 4626], mirage: [-2800, 1038, 4400, 3785], nuke: [-3166, 1074, 6853, 3731],
  overpass: [-4119, 1781, 4269, 5325], train: [-2411, 1908, 4587, 3840], vertigo: [-2744, 1270, 2844, 3056], tuscan: [-4758, 1049, 4113, 4903],
};
// Two-storey maps: below this height a player is on the lower picture.
const LOWER_BELOW = { nuke: -495, vertigo: 11700 };
const GUNS = {
  ak47: "AK-47", m4a1: "M4A4", m4a1_silencer: "M4A1-S", awp: "AWP", ssg08: "SSG 08", galilar: "Galil AR", famas: "FAMAS", aug: "AUG", sg556: "SG 553", g3sg1: "G3SG1", scar20: "SCAR-20",
  deagle: "Desert Eagle", revolver: "R8 Revolver", glock: "Glock-18", usp_silencer: "USP-S", hkp2000: "P2000", p250: "P250", fiveseven: "Five-SeveN", tec9: "Tec-9", cz75a: "CZ75", elite: "Dual Berettas",
  mac10: "MAC-10", mp9: "MP9", mp7: "MP7", mp5sd: "MP5-SD", ump45: "UMP-45", p90: "P90", bizon: "PP-Bizon", nova: "Nova", xm1014: "XM1014", mag7: "MAG-7", sawedoff: "Sawed-Off", m249: "M249", negev: "Negev",
  hegrenade: "HE grenade", flashbang: "Flashbang", smokegrenade: "Smoke", molotov: "Molotov", incgrenade: "Incendiary", decoy: "Decoy", c4: "Bomb", taser: "Zeus",
};

export const radarKey = (map) => {
  const key = String(map || "").toLowerCase().replace(/^de_/, "").replace(/[^a-z0-9]/g, "");
  return ({ dustii: "dust2", cobblestone: "cbble" })[key] || key;
};
export const gunName = (gun) => (!gun ? "" : /^(knife|bayonet)/.test(gun) ? "Knife" : GUNS[gun] || gun);
const nameKey = (name) => String(name || "").trim().toLowerCase();

// The feed is only shown with the map it belongs to. Most of its players have to be in this match.
export function feedForMatch(feed, match) {
  if (!feed?.players?.length || radarKey(feed.map) !== radarKey(match?.map)) return null;
  const names = new Map((match.players || []).map((player) => [nameKey(player.name), player]));
  const players = feed.players.map((player) => ({ ...player, player: names.get(nameKey(player.name)) })).filter((player) => player.player);
  if (players.length < Math.ceil(names.size / 2)) return null;
  return { ...feed, players, byId: new Map(players.map((player) => [player.player.id, player])) };
}

export const isLower = (map, at) => Boolean(at) && LOWER_BELOW[radarKey(map)] !== undefined && at[2] < LOWER_BELOW[radarKey(map)];

// Left and top in percent of the picture, or null when the place is unknown.
export function radarPoint(map, at) {
  const radar = RADARS[radarKey(map)];
  if (!radar || !at || !at.every(Number.isFinite)) return null;
  const clamp = (value) => Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
  return { left: clamp(((at[0] - radar[0]) / radar[2]) * 100), top: clamp(((radar[1] - at[1]) / radar[3]) * 100) };
}

// Which clock runs now, and what it reads this many seconds of real time after the feed was sent.
export function roundClock(feed, elapsedSeconds = 0, speed = 1) {
  if (feed?.endsIn === null || feed?.endsIn === undefined) return null;
  const { phase, bomb } = feed, gone = Math.max(0, elapsedSeconds) * (Number(speed) || 1);
  const names = { freezetime: "Buy time", live: "Round", bomb: "Bomb", defuse: "Defusing", over: "Next round", warmup: "Warmup", paused: "Paused", timeout_ct: "Timeout", timeout_t: "Timeout" };
  if (!names[phase]) return null;
  const stands = phase === "paused" ? 0 : gone;
  const seconds = Math.max(0, feed.endsIn - stands);
  return { label: names[phase], seconds, urgent: phase === "bomb" || phase === "defuse" || (phase === "live" && seconds < 10), kind: phase, planting: bomb?.state === "planting" };
}

export const clockText = (seconds) => `${Math.floor(Math.ceil(seconds) / 60)}:${String(Math.ceil(seconds) % 60).padStart(2, "0")}`;

// True when the game itself already reports everything in this update: its round, who went down in it, and that it is over.
export function feedShows(feed, update) {
  const { round } = update || {};
  if (!feed?.players?.length || !round?.number || update.isFinal) return false;
  const over = Boolean(round.winnerTeamId), ended = feed.round === round.number + 1 && feed.phase === "over";
  // While a round is over, the game already counts to the next one.
  if (over ? !ended : feed.round !== round.number || !["live", "bomb", "defuse"].includes(feed.phase)) return false;
  const down = new Set(feed.players.filter((player) => player.hp <= 0).map((player) => nameKey(player.name)));
  return (round.killFeed || []).every((kill) => down.has(nameKey(kill.victimName)));
}

// The next round is being played, and the log has not said so yet.
export const isNextRound = (feed, round) => Boolean(round?.winnerTeamId) && feed?.round > round.number && ["live", "bomb", "defuse"].includes(feed.phase);

// Movement on the map. Messages come unevenly, so the page plays them back a moment later, at an even pace.
const KEEP_STEPS = 40, JUMP_UNITS = 2500;
const turnOf = (to) => (to ? Math.atan2(-to[1], to[0]) * 180 / Math.PI : null);

// The steps in one message, oldest first. Times are the sender's, so a slow connection does not bend them.
export function feedSteps(feed) {
  const sent = Number(feed?.sentAt) || Number(feed?.at) || 0;
  if (!sent || !feed.players) return [];
  const names = feed.players.map((player) => nameKey(player.name));
  const older = (Array.isArray(feed.trail) ? feed.trail : []).map(([ago, spots]) => ({
    at: sent - ago, map: feed.map, spots: new Map(names.map((name, index) => [name, spots?.[index] ? { at: spots[index].slice(0, 3), turn: spots[index].length > 3 ? turnOf(spots[index].slice(3)) : null } : null])),
  }));
  return [...older, { at: sent - (Number(feed.age) || 0), map: feed.map, spots: new Map(feed.players.map((player, index) => [names[index], player.hp > 0 && player.at ? { at: player.at, turn: turnOf(player.to) } : null])) }];
}

export function addSteps(steps, next) {
  const fresh = next.filter((step) => !steps.length || step.at > steps.at(-1).at);
  return fresh.length && steps.length && steps.at(-1).map !== fresh[0].map ? fresh : [...steps, ...fresh].slice(-KEEP_STEPS);
}

// How far behind to play, in milliseconds: a little more than the longest recent wait between messages.
export function playbackDelay(waits) {
  return Math.round(Math.min(3500, Math.max(1500, Math.max(0, ...waits) * 1.15)));
}

// The next moment to show. Small differences are caught up by playing slightly faster or slower, and a pause by playing
// up to twice as fast, so nobody leaps. It never runs past the newest step: that would make everyone leap once the next one comes.
export function playOn(time, wanted, passed, newest = Infinity) {
  const behind = wanted - time;
  return Math.min(newest, Math.abs(behind) > 8000 ? wanted : time + passed * (1 + Math.max(-.2, Math.min(behind > 800 ? 1 : .2, behind / 2000))));
}

// Where a player is at this moment: between two steps, or on the last one when nothing newer has come.
export function spotAt(steps, time, player) {
  const name = nameKey(player), last = steps.findLastIndex((step) => step.at <= time);
  const from = steps[Math.max(0, last)]?.spots.get(name) || null, next = last >= 0 ? steps[last + 1] : null, to = next?.spots.get(name);
  // A new round puts everyone back at the start: that is a jump, not a run across the map.
  if (!from || !to || Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]) > JUMP_UNITS) return from;
  const part = (time - steps[last].at) / (next.at - steps[last].at), between = (a, b) => a + (b - a) * part;
  const swing = from.turn === null || to.turn === null ? null : ((to.turn - from.turn + 540) % 360) - 180;
  return { at: from.at.map((value, index) => between(value, to.at[index])), turn: swing === null ? to.turn : from.turn + swing * part };
}
