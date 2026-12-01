const TIER_DEFS = {
  S: { id: 'S', label: 'S-Tier', subtitle: 'Premier / Majors', weight: 1.50, minimumTeams: 16 },
  A: { id: 'A', label: 'A-Tier', subtitle: 'Major / High-Level', weight: 1.25, minimumTeams: 16 },
  B: { id: 'B', label: 'B-Tier', subtitle: 'Mid-Level', weight: 1.00, minimumTeams: 4 },
  C: { id: 'C', label: 'C-Tier', subtitle: 'Lower-Level / Regional', weight: 0.75, minimumTeams: 4 },
};

export const TOURNAMENT_TIERS = Object.freeze(Object.values(TIER_DEFS));

export function inferTournamentTier(tournament = {}) {
  const stored = String(tournament?.tier || tournament?.tournamentTier || '').toUpperCase();
  if (TIER_DEFS[stored]) return stored;
  const teams = Number(tournament?.teamCount || tournament?.teams?.length || 0);
  // Legacy events did not store tiers. Infer a conservative tier by field size so
  // old 4-team invitationals do not carry the same résumé value as 16/32-team events.
  if (teams >= 32) return 'S';
  if (teams >= 16) return 'A';
  if (teams >= 8) return 'B';
  return 'C';
}

export function getTournamentTier(tournament = {}) {
  const id = inferTournamentTier(tournament);
  return TIER_DEFS[id];
}

export function tournamentTierLabel(tournament = {}, compact = false) {
  const tier = getTournamentTier(tournament);
  return compact ? tier.label : `${tier.label} (${tier.subtitle})`;
}

export function tournamentFieldFactor(tournament = {}) {
  const teams = Number(tournament?.teamCount || tournament?.teams?.length || 0);
  if (teams >= 32) return 1.10;
  if (teams >= 16) return 1.00;
  if (teams >= 8) return 0.88;
  return 0.72;
}

export function tournamentResumeWeight(tournament = {}) {
  return getTournamentTier(tournament).weight * tournamentFieldFactor(tournament);
}

function norm(value) { return String(value || '').trim().toLowerCase(); }

export function getTournamentPlacement(tournament = {}, teamName = '') {
  const target = norm(teamName);
  if (!target) return 'Participant';
  if (norm(tournament?.champion?.name) === target) return 'Champion';

  const rounds = tournament?.rounds || [];
  const completed = rounds.flatMap((round, roundIndex) =>
    (round.matches || []).map((series, matchIndex) => ({ series, round, roundIndex, matchIndex }))
  ).filter(({ series }) => series?.status === 'Completed' && series?.winner && (
    norm(series?.team1?.name) === target || norm(series?.team2?.name) === target
  ));

  if (!completed.length) return 'Participant';
  const losses = completed.filter(({ series }) => norm(series?.winner?.name) !== target);
  if (!losses.length) return 'Participant';
  const last = losses[losses.length - 1];
  const name = String(last.round?.name || '').toLowerCase();

  if (last.series?.isChampionship || /grand final|\bfinal\b/.test(name) && !/losers final|winners final/.test(name)) return 'Runner-Up';
  if (/losers final/.test(name)) return '3rd';
  if (/semifinal/.test(name)) return '3rd-4th';
  if (/quarterfinal/.test(name)) return '5th-8th';
  if (/losers round/.test(name)) return last.round?.name || 'Eliminated';
  return last.round?.name || 'Eliminated';
}
