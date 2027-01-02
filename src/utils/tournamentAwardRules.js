import { isQuarantinedMatch } from "./matchDataQuality.js";
import { getTournamentStageMetadata } from './statScopes.js';

export const TOURNAMENT_AWARD_VERSION = 4;
// The rules events finished before 2027 were decided by. Those awards stay as they are.
const OLD_AWARD_DESCRIPTION = 'EVP / All-Star: playoffs, at least 4 maps (scaled for short events) and 40% of the largest sample; no rating cutoff. Ranked by 75% overall + 25% playoff rating, plus placement bonuses. EVP caps: 4 teams → 1, 8 → 2, 16 → 4, 32+ → 6. MVP: champion preference unless a qualified losing finalist leads by more than 0.05 in weighted performance; no MVP placement bonuses.';
export const TOURNAMENT_AWARD_DESCRIPTION = 'The All-Star team is the MVP, one AWPer and the best of the rest. Everyone on a team that reached the last eight can be picked if they played at least half of its maps. Score: 60% event rating + 40% rating from the quarterfinals on, plus 0.06 for the champions, 0.04 for the runners-up and 0.02 for the semifinalists. EVPs are the next best players, in any role: 1 at a 4-team event, 2 at 8, 4 at 16, 6 at 32. The MVP is the best champion, unless a player on the losing finalist leads by more than 0.05 (75% event rating + 25% playoff rating).';
const norm = value => String(value || '').trim().toLowerCase();

export function tournamentAwardVersion(tournament) {
  const finished = Date.parse(tournament?.completedAt || '');
  return finished < Date.UTC(2026, 11, 31) ? 3 : TOURNAMENT_AWARD_VERSION;
}

// The last rounds of the bracket, back to where eight teams were left, and who was in them.
// With double elimination the winners bracket is listed before the losers bracket, so eight teams are known
// before its rounds come up. They count too, as long as only those teams played in them.
export function lastEight(tournament) {
  const teams = new Set(), rounds = new Set();
  for (const round of [...(tournament?.rounds || [])].reverse()) {
    const names = (round.matches || []).flatMap(series => [series.team1?.name, series.team2?.name]).filter(Boolean).map(norm);
    if (teams.size && new Set([...teams, ...names]).size > 8) continue;
    names.forEach(name => teams.add(name));
    rounds.add(norm(round.name));
  }
  return { teams, rounds };
}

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
    if (isQuarantinedMatch(saved)) return false;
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

const byScore = key => (a, b) => b[key] - a[key] || b.rating - a.rating || b.maps - a.maps || b.kills - a.kills || String(a.id).localeCompare(String(b.id));

// Who may be picked no longer depends on how many maps the final took, and a deep run counts.
function selectHonours(tournament, players, mvp, places) {
  const { teams } = lastEight(tournament);
  const teamMaps = new Map();
  for (const p of players) teamMaps.set(norm(p.teamName), Math.max(teamMaps.get(norm(p.teamName)) || 0, p.maps));
  const ranked = players.map(p => {
    const team = norm(p.teamName);
    const placementBonus = team === places.champion ? 0.06 : places.finalists.has(team) ? 0.04 : places.semifinalists.has(team) ? 0.02 : 0;
    const performanceScore = p.lateMaps ? p.rating * 0.6 + p.lateRating * 0.4 : p.rating;
    const eligible = (!teams.size || teams.has(team)) && p.maps * 2 >= teamMaps.get(team);
    return { ...p, performanceScore, awardScore: performanceScore + placementBonus, awardEligible: eligible, sampleEligible: eligible, placementBonus };
  }).sort(byScore('awardScore'));
  const eligible = ranked.filter(p => p.awardEligible);
  const team = eligible.filter(p => p.id === mvp?.id);
  const take = player => { if (player && team.length < 5 && !team.includes(player)) team.push(player); };
  const isAwper = p => p.role === 'AWPer';
  if (!team.some(isAwper)) take(eligible.find(isAwper));
  eligible.filter(p => !isAwper(p)).forEach(take);
  return { ranked, eligible, allStarTeam: team.sort(byScore('awardScore')) };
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
    const performanceScore = p.rating * 0.75 + playoffRating * 0.25;
    return { ...p, performanceScore, awardScore: performanceScore + placementBonus,
      awardEligible: sampleEligible, sampleEligible, placementBonus };
  }).sort((a,b) => b.awardScore - a.awardScore || b.rating - a.rating || b.maps - a.maps || b.kills - a.kills || String(a.id).localeCompare(String(b.id)));
  const candidates = ranked.filter(p => p.sampleEligible && (finalistNames.size ? finalistNames.has(norm(p.teamName)) : norm(p.teamName) === champion));
  const performanceOrder = [...candidates].sort((a,b) => b.performanceScore - a.performanceScore || b.rating - a.rating || b.maps - a.maps || b.kills - a.kills || String(a.id).localeCompare(String(b.id)));
  const bestChampion = performanceOrder.find(p => norm(p.teamName) === champion);
  const bestFinalist = performanceOrder.find(p => norm(p.teamName) !== champion);
  const challengerLead = bestChampion && bestFinalist ? bestFinalist.performanceScore - bestChampion.performanceScore : null;
  const mvp = bestChampion && (!bestFinalist || challengerLead <= 0.05 + 1e-9)
    ? bestChampion : bestFinalist || bestChampion || null;
  const teamCount = Number(tournament.teamCount) > 0 ? Number(tournament.teamCount)
    : tournament.teams?.length || new Set(players.map(p => norm(p.teamName)).filter(Boolean)).size;
  const maximumEvps = teamCount <= 4 ? 1 : teamCount <= 8 ? 2 : teamCount <= 16 ? 4 : 6;
  if (tournamentAwardVersion(tournament) !== 3) {
    const honours = selectHonours(tournament, players, mvp, { champion, finalists: finalistNames, semifinalists: semifinalNames });
    return { mvp, allStarTeam: honours.allStarTeam, evps: honours.eligible.filter(p => p.id !== mvp?.id).slice(0, maximumEvps),
      awardPolicy: { version: TOURNAMENT_AWARD_VERSION, teamCount, maximumEvps, mvpChampionMargin: 0.05, mvpChallengerLead: challengerLead,
        playoffRequired: hasPlayoffs, description: TOURNAMENT_AWARD_DESCRIPTION }, awardCandidates: honours.ranked };
  }
  const eligible = ranked.filter(p => p.awardEligible);
  return { mvp, allStarTeam: eligible.slice(0,5), evps: eligible.filter(p => p.id !== mvp?.id).slice(0,maximumEvps),
    awardPolicy: { version: 3, minimumMaps, maximumMaps: maxMaps, minimumRating: null, teamCount, maximumEvps,
      mvpChampionMargin: 0.05, mvpChallengerLead: challengerLead,
      playoffRequired: hasPlayoffs, description: OLD_AWARD_DESCRIPTION }, awardCandidates: ranked };
}
