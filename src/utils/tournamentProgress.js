import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { calculateTeamElo, getUpsetLevelFromRatings } from "./teamElo.js";
import { rankingTimestamp } from "./rankingTime.js";
import { calculateTournamentSummary } from "./seasonEngine.js";
import { reconcileTournamentFromMatchHistory } from "./tournamentEngine.js";

const normalize = (value) => String(value || "").trim().toLowerCase();

// The Match MVP rule End Match uses: best "both sides" rating, first listed wins a tie.
export function getMatchMvpName(match) {
  let mvpName = "";
  let highestRating = -Infinity;
  (match?.players || []).forEach((player) => {
    const stats = finalizePlayerStats(calculatePlayerStats(match, player), Number(player.adr) || 0, 1);
    const rating = stats.playerRating === "N/A" ? null : Number(stats.playerRating);
    if (rating !== null && rating > highestRating) {
      highestRating = rating;
      mvpName = player.name;
    }
  });
  return mvpName;
}

// Always calculated, as on the match page: some old records store an MVP from an
// earlier rating formula, and server-archived ones may store none.
export function getSavedMatchMvpName(savedMatch) {
  return getMatchMvpName(savedMatch?.match || savedMatch) || savedMatch?.mvpName || "";
}

export function getUpsetFields(savedMatch, priorHistory) {
  const ratings = new Map(calculateTeamElo(priorHistory).map((team) => [normalize(team.name), team.elo]));
  const team1EloBefore = ratings.get(normalize(savedMatch.team1Name)) ?? 50;
  const team2EloBefore = ratings.get(normalize(savedMatch.team2Name)) ?? 50;
  const team1Won = Number(savedMatch.team1Score) > Number(savedMatch.team2Score);
  const decided = Number(savedMatch.team1Score) !== Number(savedMatch.team2Score);
  const winnerElo = team1Won ? team1EloBefore : team2EloBefore;
  const loserElo = team1Won ? team2EloBefore : team1EloBefore;
  const isUpset = decided && winnerElo < loserElo;
  return {
    team1EloBefore,
    team2EloBefore,
    isUpset,
    upsetLevel: isUpset ? getUpsetLevelFromRatings(winnerElo, loserElo) : null,
    eloDifference: isUpset ? loserElo - winnerElo : 0,
  };
}

// Every played bracket map, with the link End Match stores on the saved match.
export function getBracketMapLinks(tournament) {
  const links = new Map();
  const add = (series, location) => (series?.games || []).forEach((game, index) => {
    const id = String(game?.completedMatchId || "").trim();
    if (!id) return;
    links.set(id, {
      ...location,
      matchId: series.id || null,
      seriesBestOf: Number(series.bestOf) || 3,
      gameNumber: Number(game.gameNumber) || index + 1,
      isChampionship: Boolean(series.isChampionship),
    });
  });
  (tournament?.groupStage?.groups || []).forEach((group, groupIndex) =>
    (group.matches || []).forEach((series, matchIndex) => add(series, {
      stageType: "group",
      stageName: series.label ? `${group.name} · ${series.label}` : group.name,
      groupIndex,
      groupId: group.id || null,
      matchIndex,
      bracket: group.name || "",
    })));
  (tournament?.rounds || []).forEach((round, roundIndex) =>
    (round.matches || []).forEach((series, matchIndex) => add(series, {
      stageType: "bracket",
      stageName: round.name,
      roundIndex,
      matchIndex,
      bracket: series.bracket || "",
    })));
  return links;
}

// Fills in missing links only. A link that already points elsewhere is left alone.
export function linkSavedMatch(savedMatch, tournament, link) {
  if (savedMatch.tournamentId && savedMatch.tournamentId !== tournament.id) return savedMatch;
  const currentId = String(savedMatch.tournamentMatch?.matchId || "");
  if (currentId && currentId !== String(link.matchId || "")) return savedMatch;
  if (savedMatch.tournamentId && savedMatch.tournamentName && currentId) return savedMatch;
  return {
    ...savedMatch,
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    tournamentRound: savedMatch.tournamentRound || link.stageName,
    seriesBestOf: savedMatch.seriesBestOf || link.seriesBestOf,
    tournamentMatch: {
      ...(savedMatch.match?.tournamentContext || {}),
      ...link,
      ...(savedMatch.tournamentMatch || {}),
      matchId: link.matchId,
      gameNumber: link.gameNumber,
    },
  };
}

const eventTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "2-digit", second: "2-digit",
});

// Tournament dates are stored and shown as the tracker's local wall time.
export function formatEventTime(value) {
  const timestamp = rankingTimestamp(value);
  return Number.isFinite(timestamp)
    ? eventTimeFormat.format(new Date(timestamp)).replace(/\u202f/g, " ")
    : String(value || "");
}

// Rebuilds the bracket from saved maps, links those maps to the event and, once
// the championship is decided, closes the event with its awards.
// Admin can save a finished event a moment before it writes the finish date. Its last map has it.
export function withFinishDate(tournament, matchHistory = []) {
  if (tournament?.status !== "Completed" || tournament.completedAt) return tournament;
  const links = getBracketMapLinks(tournament);
  const times = matchHistory.filter((savedMatch) => links.has(String(savedMatch?.id || ""))).map((savedMatch) => rankingTimestamp(savedMatch.completedAt)).filter(Number.isFinite);
  return times.length ? { ...tournament, completedAt: formatEventTime(new Date(Math.max(...times)).toISOString()) } : tournament;
}

export function reconcileTournamentProgress(tournament, matchHistory) {
  const wasCompleted = tournament.status === "Completed";
  const next = wasCompleted
    ? withFinishDate(tournament, matchHistory)
    : (() => {
        const result = reconcileTournamentFromMatchHistory(tournament, matchHistory);
        return result.repaired ? result.tournament : tournament;
      })();
  const links = getBracketMapLinks(next);
  const history = matchHistory.map((savedMatch) => {
    const link = links.get(String(savedMatch?.id || ""));
    return link ? linkSavedMatch(savedMatch, next, link) : savedMatch;
  });
  if (wasCompleted || next.status !== "Completed" || !next.champion?.name) {
    return { tournament: next, matchHistory: history };
  }

  const awards = calculateTournamentSummary(next, history);
  const lastMap = Math.max(...history
    .filter((savedMatch) => links.has(String(savedMatch?.id || "")))
    .map((savedMatch) => rankingTimestamp(savedMatch.completedAt))
    .filter(Number.isFinite));
  const completedAt = next.completedAt ||
    formatEventTime(Number.isFinite(lastMap) ? new Date(lastMap).toISOString() : new Date().toISOString());
  return {
    tournament: {
      ...next,
      rewardDefinition: next.rewardDefinition
        ? { ...next.rewardDefinition, frozen: true, frozenAt: next.rewardDefinition.frozenAt || new Date().toISOString() }
        : null,
      mvp: awards.mvp,
      allStarTeam: awards.allStarTeam,
      evps: awards.evps,
      recap: awards.recap,
      awardPolicy: awards.awardPolicy,
      completedAt,
    },
    matchHistory: history,
  };
}

export function countTournamentTitles(tournamentHistory, teamName) {
  const name = normalize(teamName);
  return new Set((tournamentHistory || [])
    .filter((event) => event?.status === "Completed" && normalize(event.champion?.name) === name)
    .map((event) => event.id)).size;
}
