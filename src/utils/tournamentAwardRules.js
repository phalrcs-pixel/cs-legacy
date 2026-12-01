import { getTournamentStageMetadata } from './statScopes.js';

export const TOURNAMENT_AWARD_VERSION = 2;
export const TOURNAMENT_AWARD_DESCRIPTION = 'EVP / All-Star: playoffs, at least 4 maps (scaled for short events) and 40% of the largest sample, rating ≥ 1.15. Ranked by 75% overall + 25% playoff rating, plus 0.03 champion / 0.02 finalist / 0.01 semifinal bonus. MVP: eligible finalists, without the 1.15 floor.';
const norm = value => String(value || '').trim().toLowerCase();

// Bracket game links are authoritative for legacy maps missing event tags.
// Explicit foreign event IDs never qualify through a name or a bracket link.
export function getTournamentAwardMatches(tournament, history = []) {
  if (!tournament) return [];
  const links = new Map();
  for (const group of tournament.groupStage?.groups || []) {
    for (const series of group.matches || []) for (const game of series.games || []) {
      if (game.completedMatchId) links.set(String(game.completedMatchId), { stageType: 'group', stageName: group.name });
    }
  }
  for (const round of tournament.rounds || []) {
    for (const series of round.matches || []) for (const game of series.games || []) {
      if (game.completedMatchId) links.set(String(game.completedMatchId), { stageType: 'bracket', stageName: round.name, isChampionship: Boolean(series.isChampionship) || /^(grand )?final$/i.test(round.name || '') });
    }
  }
  const seen = new Set();
  return history.filter(saved => {
    if (!saved?.match?.players?.length || seen.has(String(saved.id))) return false;
    if (saved.tournamentId && String(saved.tournamentId) !== String(tournament.id)) return false;
    const belongs = (tournament.id && String(saved.tournamentId) === String(tournament.id)) || links.has(String(saved.id)) ||
      (!saved.tournamentId && norm(tournament.name) && norm(saved.tournamentName) === norm(tournament.name));
    if (belongs) seen.add(String(saved.id));
    return belongs;
  }).map(saved => {
    const linked = links.get(String(saved.id));
    return linked ? { ...saved, tournamentId: tournament.id, tournamentRound: linked.stageName,
      tournamentMatch: { ...saved.tournamentMatch, ...linked } } : saved;
  });
}

export function selectTournamentAwards(tournament, players = [], matches = []) {
  const maxMaps = Math.max(0, ...players.map(p => p.maps));
  const minimumMaps = Math.max(Math.min(4, maxMaps), Math.ceil(maxMaps * 0.4));
  const hasPlayoffs = matches.some(m => getTournamentStageMetadata(m).isPlayoff);
  const championship = [...(tournament.rounds || [])].reverse().flatMap(r => r.matches || [])
    .find(s => s.isChampionship || (s.team1 && s.team2 && /final/i.test(s.label || '')));
  const lastRound = tournament.rounds?.at(-1);
  const final = championship || (lastRound?.matches?.length === 1 ? lastRound.matches[0] : null);
  const finalistNames = new Set([final?.team1?.name, final?.team2?.name].filter(Boolean).map(norm));
  const champion = norm(tournament.champion?.name);
  const semifinalNames = new Set((tournament.rounds || []).filter(r => /semi/i.test(r.name || '')).flatMap(r => r.matches || []).flatMap(s => [s.team1?.name, s.team2?.name]).filter(Boolean).map(norm));
  const ranked = players.map(p => {
    const team = norm(p.teamName);
    const sampleEligible = p.maps >= minimumMaps && (!hasPlayoffs || p.playoffMaps > 0);
    const placementBonus = team === champion ? 0.03 : finalistNames.has(team) ? 0.02 : semifinalNames.has(team) ? 0.01 : 0;
    const playoffRating = p.playoffMaps ? p.playoffRating : p.rating;
    return { ...p, awardScore: p.rating * 0.75 + playoffRating * 0.25 + placementBonus,
      awardEligible: sampleEligible && p.rating >= 1.15, sampleEligible, placementBonus };
  }).sort((a,b) => b.awardScore - a.awardScore || b.rating - a.rating || b.maps - a.maps || b.kills - a.kills || String(a.id).localeCompare(String(b.id)));
  const candidates = ranked.filter(p => p.sampleEligible && (finalistNames.size ? finalistNames.has(norm(p.teamName)) : norm(p.teamName) === champion));
  const mvp = candidates[0] || null;
  const eligible = ranked.filter(p => p.awardEligible);
  return { mvp, allStarTeam: eligible.slice(0,5), evps: eligible.filter(p => p.id !== mvp?.id).slice(0,4),
    awardPolicy: { version: TOURNAMENT_AWARD_VERSION, minimumMaps, maximumMaps: maxMaps, minimumRating: 1.15,
      playoffRequired: hasPlayoffs, description: TOURNAMENT_AWARD_DESCRIPTION }, awardCandidates: ranked };
}
