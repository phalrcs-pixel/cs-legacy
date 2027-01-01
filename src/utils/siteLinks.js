import { renameCatalogTeamName } from "../data/eraRosterCatalog.js";

const key = (value) => String(value ?? "").trim().toLowerCase();
const matchKey = (saved) => String(saved?.id || saved?.matchId || saved?.match?.id || "").trim();

// Teams were renamed over time, but a match keeps the title it was saved with:
// "MLT - Grand Final - Astralis Prime vs Vitality - Map 3" was played by Astralis 2018.
function formerNames(matchHistory, teams) {
  const found = new Map();
  matchHistory.forEach((saved) => {
    const pair = String(saved.matchName || "").split(" - ").find((part) => part.includes(" vs "))?.split(" vs ");
    if (pair?.length !== 2) return;
    [saved.team1Name, saved.team2Name].forEach((current, index) => {
      const former = pair[index].trim();
      if (!key(former) || !teams.has(key(current)) || teams.has(key(former))) return;
      if (!found.has(former)) found.set(former, new Set());
      found.get(former).add(teams.get(key(current)));
    });
  });
  // A name that two different teams have used cannot be linked safely.
  return new Map([...found].filter(([, current]) => current.size === 1).map(([former, current]) => [former, [...current][0]]));
}

// Everything on the public site that has a page of its own.
export function buildSiteDirectory({ matchHistory = [], teamDatabase = [], playerDatabase = [], tournament = null, tournamentHistory = [], seasonStore = null }) {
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
  // Announced events have a page before they are played; afterwards the played one takes over.
  (seasonStore?.futureTournaments || []).filter((event) => event.status !== "Cancelled").forEach((event) => {
    const page = events.get(key(event.name)) || { ...event, upcoming: true };
    add(events, event.id, page);
    add(events, event.name, page);
  });
  const former = formerNames(matchHistory, teams);
  former.forEach((current, name) => add(teams, name, current));
  // Longest first, so "Virtus.pro 2014" wins over a shorter name inside it.
  const names = [...new Set([...teams.values(), ...former.keys(), ...[...events.values()].map((event) => event.name)])]
    .filter((name) => name?.length > 1).sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // "CS Legacy" is the site and "2023 · G2" is a player's line-up, not the teams Legacy and G2.
  const pattern = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?<!CS )(?<!\\d{4} · )(${names.join("|")})(?![\\p{L}\\p{N}])`, "u") : null;
  const maps = { team: teams, player: players, match: matches, event: events };
  // Wrapped and old links still use the name a team had then.
  return { pattern, find: (type, value) => maps[type]?.get(key(value)) ?? (type === "team" ? teams.get(key(renameCatalogTeamName(value))) : null) ?? null };
}
