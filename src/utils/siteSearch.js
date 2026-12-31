const lower = (value) => String(value || "").toLowerCase();
// "simple" finds s1mple and "liseyoung" finds L1seYoung.
const plain = (value) => lower(value).replace(/[^\p{L}\p{N}]/gu, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s");
const shownName = (player) => player.displayName || player.name;

// Allows up to two letters left out, so "kyosuke" still finds kyousuke.
function nearlySame(query, name) {
  if (query.length < 4 || query[0] !== name[0] || name.length <= query.length || name.length > query.length + 2) return false;
  let at = 0;
  for (const letter of name) if (letter === query[at]) at += 1;
  return at === query.length;
}

function rank(query, names, extra = "") {
  const wanted = plain(query);
  const found = names.map(plain);
  if (wanted) {
    if (found.includes(wanted)) return 0;
    if (found.some((name) => name.startsWith(wanted))) return 1;
    if (found.some((name) => name.includes(wanted))) return 2;
  }
  if ([...names, extra].some((text) => lower(text).includes(lower(query).trim()))) return 3;
  return wanted && found.some((name) => nearlySame(wanted, name)) ? 4 : -1;
}

const best = (rows, limit) => rows.filter((row) => row.rank >= 0).sort((a, b) => a.rank - b.rank || a.left - b.left).slice(0, limit);

// Players without a team are found too, after the ones who play now. Someone who moved keeps
// their older stats under the old line-up, which is listed as such.
export function searchSite(query, { teams = [], players = [] } = {}) {
  if (!String(query || "").trim()) return { teams: [], players: [] };
  const person = (player) => `${lower(player.canonicalName || shownName(player))}|${player.era || ""}`;
  const playing = new Set(players.filter((player) => player.active !== false).map(person));
  const note = (player) => {
    if (player.active !== false) return player.versionLabel || "Player";
    const last = player.versionLabel || player.archivedTeamName || "";
    if (player.era && playing.has(person(player))) return `Before the move, ${last}`;
    return last ? `No team now, last ${last}` : "No team now";
  };
  return {
    teams: best(teams.map((team) => ({ team, left: 0, rank: rank(query, [team.name]) })), 5).map((row) => row.team),
    players: best(players.map((player) => ({ player, left: player.active === false ? 1 : 0, rank: rank(query, [player.name, shownName(player)], player.versionLabel) })), 8)
      .map(({ player }) => ({ player, name: shownName(player), note: note(player) })),
  };
}
