import { useMemo } from "react";
import { finalizeAutomaticInvites } from "../utils/qualificationEngine.js";
import { buildSeasonSnapshot } from "../utils/seasonEngine.js";
import { isTeamPlayable } from "../utils/rosterCompleteness.js";
import { calculateTeamElo } from "../utils/teamElo.js";

// Fills an announced event's ranking invites and wildcards from the current standings.
export function useFieldInvites({ seasonStore, teamDatabase = [], playerDatabase = [], matchHistory = [], tournamentHistory = [], powerRankingSnapshots = [], activeTournament = null }) {
  const ratingRows = useMemo(() => calculateTeamElo(matchHistory).map((row, index) => ({ team: teamDatabase.find((team) => team.id === row.id) || teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: index + 1, score: row.elo })).filter((row) => row.team?.name), [matchHistory, teamDatabase]);
  const powerRows = useMemo(() => {
    const latest = [...powerRankingSnapshots].sort((a, b) => (Date.parse(b.completedAt || "") || 0) - (Date.parse(a.completedAt || "") || 0))[0];
    return (latest?.rankings || []).map((row) => ({ team: teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: row.rank, score: row.powerScore }));
  }, [powerRankingSnapshots, teamDatabase]);

  const fillField = (event) => {
    const season = (seasonStore?.seasons || []).find((item) => item.id === event.seasonId);
    const snapshot = !season ? null : season.status === "Completed" && season.finalSnapshot ? season.finalSnapshot : buildSeasonSnapshot(season, tournamentHistory, matchHistory, seasonStore, activeTournament);
    const mapCounts = {};
    (snapshot?.teams || []).forEach((row) => {
      const maps = Number(row.mapWins || 0) + Number(row.mapLosses || 0);
      if (row.id != null) mapCounts[String(row.id)] = maps;
      mapCounts[String(row.name || "").trim().toLowerCase()] = maps;
    });
    const seasonRows = (snapshot?.teams || []).map((row, index) => ({ team: teamDatabase.find((team) => team.id === row.id) || teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: index + 1, score: row.points }));
    return finalizeAutomaticInvites(event, { ratingRows, powerRows, seasonRows, teamDatabase, mapCounts, futureEvents: seasonStore?.futureTournaments || [], tournamentHistory, isPlayable: (team) => isTeamPlayable(team, playerDatabase) });
  };
  return { ratingRows, fillField };
}
