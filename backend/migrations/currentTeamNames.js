import { applyEraRosterCatalog, renameCatalogTeamName, renameTeams } from "../../src/data/eraRosterCatalog.js";
import { lockTournamentAwards, lockedSeasonTournaments } from "../../src/utils/seasonAwardLocks.js";

// The teams of today lost the year in their name: "Spirit 2026" became "Spirit". IDs, internal player
// names and eras stay, because saved maps, game logs and the bot file are matched by those.
export const hasYearTeams = (teams) => teams.some((team) => / 2026$/.test(team.name || "") && renameCatalogTeamName(team.name) !== team.name);

// Finished seasons keep the archive they were closed with. Pages show its teams by the name they have now.
export function renameStoredTeams({ teams, players, matches, tournaments, singletons, extras }) {
  const roster = applyEraRosterCatalog(teams, players);
  const locked = lockedSeasonTournaments(extras.seasonStore);
  const nextExtras = { ...renameTeams({ ...extras, seasonStore: null }), seasonStore: extras.seasonStore };
  if (extras.seasonStore?.futureTournaments) nextExtras.seasonStore = { ...extras.seasonStore, futureTournaments: renameTeams(extras.seasonStore.futureTournaments) };
  return {
    teams: renameTeams(roster.teams), players: renameTeams(roster.players), matches: matches.map((match) => renameTeams(match)),
    tournaments: tournaments.map((tournament) => {
      const next = renameTeams(tournament), frozen = locked.get(tournament.id);
      return frozen && next !== tournament ? lockTournamentAwards(next, frozen.tournament || tournament, frozen.seasonId) : next;
    }),
    singletons: Object.fromEntries(Object.entries(singletons).map(([key, value]) => [key, renameTeams(value)])),
    extras: nextExtras,
  };
}
