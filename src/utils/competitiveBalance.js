import { rankingTimestamp } from "./rankingTime.js";
import { isQuarantinedMatch } from "./matchDataQuality.js";
import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { calculateTeamElo, getExpectedWinProbability } from "./teamElo.js";
import { sortMatchesChronologically } from "./matchOrdering.js";

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

export const POWER_SNAPSHOT_VERSION = 2702;

function matchTimestamp(savedMatch) {
  const value = savedMatch?.completedAt || savedMatch?.match?.completedAt || "";
  const timestamp = rankingTimestamp(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function scoreFor(savedMatch, completedMatch, index) {
  return Number(index === 0
    ? savedMatch?.team1Score ?? completedMatch?.team1Score ?? 0
    : savedMatch?.team2Score ?? completedMatch?.team2Score ?? 0) || 0;
}

function tournamentSeriesKey(savedMatch) {
  const tournamentId = String(savedMatch?.tournamentId || "").trim();
  if (!tournamentId) return "";
  const matchId = String(savedMatch?.tournamentMatch?.matchId || "").trim();
  if (matchId) return `${tournamentId}::${matchId}`;
  const roundIndex = savedMatch?.tournamentMatch?.roundIndex;
  const matchIndex = savedMatch?.tournamentMatch?.matchIndex;
  if (roundIndex == null || matchIndex == null) return "";
  return `${tournamentId}::${Number(roundIndex)}::${Number(matchIndex)}`;
}

function buildCurrentFormulaRatingContexts(matchHistory) {
  const chronological = sortMatchesChronologically(matchHistory);
  const calculatedTeams = calculateTeamElo(chronological);
  const eventsByTeam = new Map(calculatedTeams.map((team) => [norm(team.name), team.ratingHistory || []]));
  const seriesEventsByTeam = new Map();
  const standaloneEventsByTeam = new Map();

  eventsByTeam.forEach((events, teamKey) => {
    seriesEventsByTeam.set(teamKey, new Map(
      events.filter((event) => event.seriesKey).map((event) => [event.seriesKey, event])
    ));
    standaloneEventsByTeam.set(teamKey, events.filter((event) => !event.seriesKey));
  });

  const lastSeriesMapIndex = new Map();
  chronological.forEach((savedMatch, index) => {
    const key = tournamentSeriesKey(savedMatch);
    if (key) lastSeriesMapIndex.set(key, index);
  });

  const currentByTeam = new Map();
  const standaloneIndexByTeam = new Map();
  const contexts = new Map();
  chronological.forEach((savedMatch, index) => {
    const match = savedMatch?.match || savedMatch;
    const teams = match?.teams || [];
    if (!teams[0] || !teams[1]) return;
    const seriesKey = tournamentSeriesKey(savedMatch);
    const ratings = teams.slice(0, 2).map((team) => {
      const teamKey = norm(team.name);
      if (seriesKey) {
        const event = seriesEventsByTeam.get(teamKey)?.get(seriesKey);
        return Number(event?.before ?? currentByTeam.get(teamKey) ?? 50);
      }
      const eventIndex = standaloneIndexByTeam.get(teamKey) || 0;
      const event = standaloneEventsByTeam.get(teamKey)?.[eventIndex];
      return Number(event?.before ?? currentByTeam.get(teamKey) ?? 50);
    });
    contexts.set(savedMatch, ratings);

    teams.slice(0, 2).forEach((team) => {
      const teamKey = norm(team.name);
      if (seriesKey) {
        if (lastSeriesMapIndex.get(seriesKey) === index) {
          const event = seriesEventsByTeam.get(teamKey)?.get(seriesKey);
          if (event) currentByTeam.set(teamKey, Number(event.after));
        }
        return;
      }
      const eventIndex = standaloneIndexByTeam.get(teamKey) || 0;
      const event = standaloneEventsByTeam.get(teamKey)?.[eventIndex];
      if (event) currentByTeam.set(teamKey, Number(event.after));
      standaloneIndexByTeam.set(teamKey, eventIndex + 1);
    });
  });
  return contexts;
}

export function calculateScheduleStrength(matchHistory = [], teamDatabase = []) {
  const competitiveHistory = sortMatchesChronologically(matchHistory)
    .filter((savedMatch) => !isQuarantinedMatch(savedMatch) && !savedMatch?.testMode && !savedMatch?.ratingProtected);
  const ratingContexts = buildCurrentFormulaRatingContexts(competitiveHistory);
  const rows = new Map(
    (teamDatabase || []).map((team) => [norm(team.name), {
      teamId: team.id,
      name: team.name,
      matches: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      opponentRatingTotal: 0,
      expectedWins: 0,
      recentResults: [],
      strongestOpponent: null,
    }])
  );

  const getRow = (team) => {
    const key = norm(team?.name);
    if (!key) return null;
    if (!rows.has(key)) {
      rows.set(key, {
        teamId: team?.databaseTeamId || team?.id || key,
        name: team?.name || "Team",
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        opponentRatingTotal: 0,
        expectedWins: 0,
        recentResults: [],
        strongestOpponent: null,
      });
    }
    return rows.get(key);
  };

  competitiveHistory.forEach((savedMatch) => {
      const match = savedMatch?.match || savedMatch;
      const team1 = match?.teams?.[0];
      const team2 = match?.teams?.[1];
      if (!team1 || !team2) return;

      const row1 = getRow(team1);
      const row2 = getRow(team2);
      const [rating1 = 50, rating2 = 50] = ratingContexts.get(savedMatch) || [];
      const score1 = scoreFor(savedMatch, match, 0);
      const score2 = scoreFor(savedMatch, match, 1);
      const result1 = score1 > score2 ? 1 : score1 === score2 ? 0.5 : 0;
      const result2 = 1 - result1;

      [[row1, team2, rating1, rating2, result1], [row2, team1, rating2, rating1, result2]]
        .forEach(([row, opponent, ownRating, opponentRating, result]) => {
          row.matches += 1;
          row.opponentRatingTotal += opponentRating;
          row.expectedWins += getExpectedWinProbability(ownRating, opponentRating);
          row.recentResults.push(result);
          if (result === 1) row.wins += 1;
          else if (result === 0) row.losses += 1;
          else row.ties += 1;
          if (!row.strongestOpponent || opponentRating > row.strongestOpponent.rating) {
            row.strongestOpponent = { name: opponent.name, rating: round(opponentRating, 1) };
          }
        });
    });

  const eloByName = new Map(calculateTeamElo(competitiveHistory).map((team) => [norm(team.name), team]));
  const useSeriesForm = competitiveHistory.some(m=>m.rankingPolicy?.version===2702);
  const eventWeights = Object.fromEntries(competitiveHistory.filter(m=>m.rankingPolicy?.version===2702 && m.tournamentId).map(m=>[m.tournamentId,m.rankingPolicy.weight]));
  const finished = [...rows.values()].map((row) => {
    const recent = row.recentResults.slice(-10);
    let recentForm = recent.length
      ? recent.reduce((sum, result) => sum + result, 0) / recent.length * 100
      : 50;
    if (useSeriesForm) {
      const events=(eloByName.get(norm(row.name))?.ratingHistory || []).slice(-20);
      const denominator=Array.from({length:20},(_,i)=>.95**i).reduce((a,b)=>a+b,0);
      const effect=events.reduce((sum,event,index)=>{
        const counterpart=eloByName.get(norm(event.opponent))?.ratingHistory.find(other=>norm(other.opponent)===norm(row.name) && (event.seriesKey ? other.seriesKey===event.seriesKey : other.date===event.date && other.description===event.description));
        const opponent=counterpart?.before ?? 50;
        return sum+(event.result-getExpectedWinProbability(50,opponent))*(eventWeights[event.tournamentId]??1)*.95**(events.length-1-index);
      },0);
      recentForm=Math.max(0,Math.min(100,50+100*effect/denominator));
    }
    const opponentAverage = row.matches ? row.opponentRatingTotal / row.matches : 50;
    const rating = eloByName.get(norm(row.name))?.elo ?? 50;
    return {
      ...row,
      teamRating: round(rating, 1),
      opponentAverage: round(opponentAverage, 1),
      expectedWins: round(row.expectedWins, 1),
      performanceVsExpected: round(row.wins + row.ties * 0.5 - row.expectedWins, 1),
      recentForm: round(recentForm, 1),
      powerScore: round(rating * 0.60 + recentForm * 0.25 + (useSeriesForm ? round(opponentAverage,1) : opponentAverage) * 0.15, 1),
    };
  });

  const rankedSchedules = finished
    .filter((row) => row.matches > 0)
    .sort((a, b) => b.opponentAverage - a.opponentAverage || b.matches - a.matches);
  const scheduleRankByName = new Map(rankedSchedules.map((row, index) => [norm(row.name), index + 1]));

  return finished.map((row) => ({
    ...row,
    scheduleRank: scheduleRankByName.get(norm(row.name)) || null,
  }));
}

export function calculatePlayerScheduleStats(matchHistory = [], playerDatabase = [], options = {}) {
  const rows = new Map();
  const databaseByName = new Map((playerDatabase || []).map((player) => [norm(player.name), player]));
  const competitiveHistory = sortMatchesChronologically(matchHistory)
    .filter((savedMatch) => !isQuarantinedMatch(savedMatch) && !savedMatch?.testMode && !savedMatch?.ratingProtected);
  const ratingContexts = buildCurrentFormulaRatingContexts(competitiveHistory);

  competitiveHistory.forEach((savedMatch) => {
      const match = savedMatch?.match || savedMatch;
      if (!match?.teams?.[0] || !match?.teams?.[1]) return;
      const teamIndexById = new Map(match.teams.map((team, index) => [team.id, index]));

      (match.players || []).forEach((player) => {
        if (options.includePlayer && !options.includePlayer(player, savedMatch)) return;
        const teamIndex = teamIndexById.get(player.teamId);
        if (teamIndex !== 0 && teamIndex !== 1) return;
        const profile = databaseByName.get(norm(player.name));
        const key = options.groupPlayer?.(player, savedMatch) || norm(profile?.name || player.name);
        if (!key) return;
        const raw = calculatePlayerStats(match, player);
        const finalStats = finalizePlayerStats(raw, Number(player.adr) || 0, 1);
        // Bot calibration keeps the original formula so its baselines do not move.
        const rating = Number(options.classicRating ? finalStats.classicRating : finalStats.playerRating);
        if (!Number.isFinite(rating)) return;
        const ratings = ratingContexts.get(savedMatch) || [50, 50];
        const opponentRating = ratings[teamIndex === 0 ? 1 : 0] ?? 50;

        if (!rows.has(key)) {
          rows.set(key, {
            aggregationKey: key,
            playerId: profile?.id || player.masterPlayerId || player.id,
            internalName: profile?.name || player.name,
            displayName: profile?.displayName || player.displayName || player.name,
            versionLabel: profile?.versionLabel || player.versionLabel || "",
            teamId: profile?.teamId || "",
            maps: 0,
            ratingTotal: 0,
            adjustedRatingTotal: 0,
            opponentRatingTotal: 0,
          });
        }

        const row = rows.get(key);
        row.maps += 1;
        row.ratingTotal += rating;
        row.opponentRatingTotal += opponentRating;
        // Four hundredths of rating for each ten team-rating points above/below 50.
        row.adjustedRatingTotal += rating + (opponentRating - 50) * 0.004;
      });
    });

  return [...rows.values()].map((row) => ({
    ...row,
    rating: round(row.ratingTotal / row.maps, 2),
    adjustedRating: round(row.adjustedRatingTotal / row.maps, 2),
    opponentAverage: round(row.opponentRatingTotal / row.maps, 1),
  }));
}

export function calculatePowerRankings(matchHistory = [], teamDatabase = [], previousSnapshot = null) {
  const previousRankByTeam = new Map(
    (previousSnapshot?.rankings || []).map((row) => [norm(row.name), row.rank])
  );
  return calculateScheduleStrength(matchHistory, teamDatabase)
    .filter((row) => row.matches > 0)
    .sort((a, b) => b.powerScore - a.powerScore || b.teamRating - a.teamRating || a.name.localeCompare(b.name))
    .map((row, index) => {
      const rank = index + 1;
      const priorRank = previousRankByTeam.get(norm(row.name));
      return {
        ...row,
        rank,
        movement: priorRank == null ? "NEW" : priorRank - rank,
      };
    });
}

// An event's end is saved to the second, but its maps to the millisecond, so the
// deciding map can look later than the event it decided.
export function tournamentMatchesAfterEnd(tournament, matchHistory = []) {
  const cutoff = rankingTimestamp(tournament?.completedAt || "");
  if (!tournament?.id || !Number.isFinite(cutoff)) return [];
  return (matchHistory || []).filter((savedMatch) =>
    savedMatch?.tournamentId === tournament.id && matchTimestamp(savedMatch) > cutoff);
}

export function createPowerRankingSnapshot({
  tournament,
  matchHistory = [],
  teamDatabase = [],
  previousSnapshot = null,
}) {
  // Without a finish date the event ends with its last map. Every other team's results have to stay in.
  const dated = rankingTimestamp(tournament?.completedAt || "");
  const ownTimes = (matchHistory || []).filter((savedMatch) => tournament?.id && savedMatch?.tournamentId === tournament.id).map(matchTimestamp).filter((time) => time !== null);
  const cutoff = Number.isFinite(dated) ? dated : ownTimes.length ? Math.max(...ownTimes) : Infinity;
  const eligibleMatches = (matchHistory || []).filter((savedMatch) => {
    // The event's own maps always count, whatever their timestamps say.
    if (tournament?.id && savedMatch?.tournamentId === tournament.id) return true;
    const timestamp = matchTimestamp(savedMatch);
    return timestamp !== null && timestamp <= cutoff;
  });

  return {
    version: POWER_SNAPSHOT_VERSION,
    id: `power-${tournament?.id || Date.now()}`,
    tournamentId: tournament?.id || null,
    tournamentName: tournament?.name || "Tournament",
    completedAt: tournament?.completedAt || new Date().toLocaleString(),
    createdAt: new Date().toISOString(),
    rankings: calculatePowerRankings(eligibleMatches, teamDatabase, previousSnapshot),
  };
}

export function ensurePowerRankingSnapshots(
  existingSnapshots = [],
  tournamentHistory = [],
  matchHistory = [],
  teamDatabase = []
) {
  const existingByTournament = new Map(
    (existingSnapshots || []).map((snapshot) => [snapshot.tournamentId, snapshot])
  );
  const orderedTournaments = [...(tournamentHistory || [])]
    .filter((tournament) => tournament?.status === "Completed" && tournament?.id)
    .sort((a, b) => (rankingTimestamp(a.completedAt || "") || 0) - (rankingTimestamp(b.completedAt || "") || 0));
  const snapshots = [];
  let canReuseExisting = true;

  orderedTournaments.forEach((tournament) => {
    const existing = existingByTournament.get(tournament.id);
    if (existing && tournament.awardsLocked) { snapshots.push(existing); return; }
    const existingIsCurrent = Number(existing?.version) === POWER_SNAPSHOT_VERSION &&
      (existing?.rankings || []).every((row) =>
        Number(row?.teamRating) <= 100 &&
        Number(row?.opponentAverage) <= 100 &&
        Number(row?.powerScore) <= 100
      );
    if (existing && existingIsCurrent && canReuseExisting) {
      snapshots.push(existing);
      return;
    }
    canReuseExisting = false;
    snapshots.push(createPowerRankingSnapshot({
      tournament,
      matchHistory,
      teamDatabase,
      previousSnapshot: snapshots.at(-1) || null,
    }));
  });

  return snapshots;
}
