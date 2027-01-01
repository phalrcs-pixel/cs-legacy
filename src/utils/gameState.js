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
  const clamp = (value) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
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
