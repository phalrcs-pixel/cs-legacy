const AWARD_FIELDS = ['mvp', 'allStarTeam', 'evps', 'recap', 'awardPolicy'];

export function lockTournamentAwards(tournament, frozenTournament, seasonId) {
  const locked = { ...tournament, awardsLocked: true, lockedSeasonId: seasonId };
  for (const key of AWARD_FIELDS) {
    if (Object.hasOwn(frozenTournament, key)) locked[key] = frozenTournament[key];
    else delete locked[key];
  }
  return locked;
}

export function lockedSeasonTournaments(seasonStore) {
  const locked = new Map();
  for (const season of seasonStore?.seasons || []) {
    if (season.status !== 'Completed') continue;
    for (const id of season.tournamentIds || []) {
      const archived = season.finalSnapshot?.tournaments?.find(t => t.id === id);
      locked.set(id, { seasonId: season.id, tournament: archived || null });
    }
  }
  return locked;
}
