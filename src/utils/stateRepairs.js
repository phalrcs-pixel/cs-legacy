import { sameRosterIdentity } from "../../shared/statEngine/liveMatchIdentity.js";

const norm = (value) => String(value || "").trim().toLowerCase();

// Repair only dangling references. Ambiguous names and valid historical IDs
// must never be reassigned to a different team/era.
export function repairSavedMatchReferences(saved, teams = [], players = []) {
  if (!saved?.match) return saved;
  const result = structuredClone(saved);
  const teamIds = new Set(teams.map((team) => team.id));
  const playerIds = new Set(players.map((player) => player.id));
  let changed = false;
  for (const team of result.match.teams || []) {
    if (teamIds.has(team.databaseTeamId)) continue;
    const candidates = teams.filter((item) => norm(item.name) === norm(team.name));
    if (candidates.length === 1) {
      team.databaseTeamId = candidates[0].id;
      changed = true;
    }
  }
  for (const player of result.match.players || []) {
    if (playerIds.has(player.masterPlayerId)) continue;
    const team = result.match.teams?.find((item) => item.id === player.teamId);
    if (!teamIds.has(team?.databaseTeamId)) continue;
    const candidates = players.filter((item) =>
      norm(item.name) === norm(player.name) &&
      (item.statsTeamId || item.teamId) === team.databaseTeamId
    );
    if (candidates.length === 1) {
      player.masterPlayerId = candidates[0].id;
      changed = true;
    }
  }
  return changed ? result : saved;
}

export function findSavedLiveResult(live, matches = []) {
  if (!live?.match) return null;
  const token = String(live.sessionId || live.match.liveSessionToken || "");
  const exact = matches.find((saved) => token &&
    (saved.id === token || saved.match?.liveSessionToken === token));
  if (exact) return exact;
  const candidates = matches.filter((saved) => {
    const match = saved.match;
    if (!match) return false;
    const savedToken = String(match.liveSessionToken || "");
    if (token && savedToken && token !== savedToken) return false;
    // Older backups lack session tokens. Require the full named map/series
    // identity and roster, not merely the same teams playing the same map.
    return norm(match.matchName) &&
      norm(match.matchName) === norm(live.match.matchName) &&
      norm(match.map) === norm(live.match.map) &&
      sameRosterIdentity(match, live.match);
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function reconcileCompletedLiveMatch(live, matches = []) {
  const saved = findSavedLiveResult(live, matches);
  if (!saved) return live;
  return {
    ...live,
    status: "completed",
    score: { team1: Number(saved.team1Score) || 0, team2: Number(saved.team2Score) || 0 },
    match: {
      ...saved.match,
      logTracking: { ...saved.match?.logTracking, gameOver: true },
    },
  };
}
