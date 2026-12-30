import {
  applyEraRosterCatalog,
  isEraRosterCatalogCurrent,
  migrateSeasonStoreTeamNames,
  migrateTournamentHistoryTeamNames,
  migrateTournamentTeamNames,
  renameSavedMatchTeams,
} from "../data/eraRosterCatalog.js";
import { normalizeSeasonStore } from "./seasonEngine.js";

export function normalizePublicTrackerData(payload) {
  const data = payload?.data || payload || {};
  const savedTeams = Array.isArray(data.teamDatabase) ? data.teamDatabase : [];
  const savedPlayers = Array.isArray(data.playerDatabase) ? data.playerDatabase : [];
  const roster = isEraRosterCatalogCurrent(savedTeams)
    ? { teams: structuredClone(savedTeams), players: structuredClone(savedPlayers) }
    : applyEraRosterCatalog(savedTeams, savedPlayers);

  return {
    matchHistory: (data.matchHistory || []).filter(m=>m.dataQuality?.status!=="quarantined").map(renameSavedMatchTeams),
    dataQualityIssues: Array.isArray(data.dataQualityIssues) ? data.dataQualityIssues : [],
    teamDatabase: roster.teams,
    playerDatabase: roster.players,
    tournament: migrateTournamentTeamNames(data.tournament || null),
    tournamentHistory: migrateTournamentHistoryTeamNames(data.tournamentHistory),
    seasonStore: normalizeSeasonStore(migrateSeasonStoreTeamNames(data.seasonStore)),
    powerRankingSnapshots: Array.isArray(data.powerRankingSnapshots)
      ? structuredClone(data.powerRankingSnapshots)
      : [],
    lineupProfiles: Array.isArray(data.lineupProfiles)
      ? data.lineupProfiles.map(({ name, tier, role }) => ({ name, tier, role }))
      : [],
  };
}
