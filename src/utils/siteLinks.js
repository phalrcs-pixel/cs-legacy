const key = (value) => String(value ?? "").trim().toLowerCase();
const matchKey = (saved) => String(saved?.id || saved?.matchId || saved?.match?.id || "").trim();

// Everything on the public site that has a page of its own.
export function buildSiteDirectory({ matchHistory = [], teamDatabase = [], playerDatabase = [], tournament = null, tournamentHistory = [] }) {
  const teams = new Map(), players = new Map(), matches = new Map(), events = new Map();
  const add = (map, id, value) => { if (key(id) && !map.has(key(id))) map.set(key(id), value); };
  teamDatabase.forEach((team) => add(teams, team.name, team.name));
  playerDatabase.forEach((player) => { add(players, player.name, player.name); add(players, player.id, player.name); });
  matchHistory.forEach((saved) => {
    add(matches, matchKey(saved), saved);
    (saved.match?.teams || []).forEach((team) => add(teams, team.name, team.name));
    (saved.match?.players || []).forEach((player) => add(players, player.name, player.name));
  });
  tournamentHistory.forEach((event) => { add(events, event.id, event); add(events, event.name, event); });
  if (tournament) { add(events, tournament.id, tournament); add(events, tournament.name, tournament); }
  // Longest first, so "Virtus.pro 2014" wins over a shorter name inside it.
  const names = [...new Set([...teams.values(), ...[...events.values()].map((event) => event.name)])]
    .filter((name) => name?.length > 2).sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${names.join("|")})(?![\\p{L}\\p{N}])`, "u") : null;
  const maps = { team: teams, player: players, match: matches, event: events };
  return { pattern, find: (type, value) => maps[type]?.get(key(value)) ?? null };
}
