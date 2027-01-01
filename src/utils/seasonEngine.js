import { isQuarantinedMatch } from "./matchDataQuality.js";
import { getTournamentStageMetadata } from "./statScopes.js";
import { TOURNAMENT_AWARD_VERSION, getTournamentAwardMatches, lastEight, selectTournamentAwards } from "./tournamentAwardRules.js";
import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { getCanonicalPlayerKey } from "./playerCareerStats.js";
import { getPlayerIdentityFields } from "./playerIdentity.js";
import { calculateTeamElo } from "./teamElo.js";
import { tournamentResumeWeight } from "./tournamentTier.js";
import { renameCatalogTeamName } from "../data/eraRosterCatalog.js";
import { calculatePlayerRoundSwing, historicalCtRoundRate } from "./matchSwing.js";
import { normalizeTournamentRewards, tournamentPlacementAwards } from "./tournamentRewards.js";
import { normalizeFutureTournament } from "./qualificationEngine.js";

const norm = (value) => String(value || "").trim().toLowerCase();
const num = (value) => Number(value) || 0;
const seasonRoundSwingCache = new WeakMap();

function cachedRoundSwing(match, matchHistory) {
  if (!match?.rounds?.some((round) => round?.winnerTeamId)) return null;
  // Round Swing only needs the CT rate, so the map win probabilities are not worked out here.
  // Compact Admin matches carry the totals calculated from their full record.
  if (match.archiveCompact) return match.archiveSummary?.swing || null;
  const historySize = matchHistory?.length || 0;
  const cached = seasonRoundSwingCache.get(match);
  if (cached?.historySize === historySize) return cached.value;
  const value = calculatePlayerRoundSwing(match, { ctRoundRate: historicalCtRoundRate(matchHistory, match.map).rate });
  seasonRoundSwingCache.set(match, { historySize, value });
  return value;
}

export const DEFAULT_SEASON_POINTS = Object.freeze({
  tournamentTitle: 100,
  runnerUp: 70,
  seriesWin: 8,
  mapWin: 2,
  mapLoss: 0,
});

export const SEASON_STATUSES = Object.freeze({
  planned: "Planned",
  active: "Active",
  completed: "Completed",
});

export function createSeason(name, index = 1, status = SEASON_STATUSES.active) {
  const cleanName = String(name || "").trim() || `Season ${index}`;
  return {
    id: globalThis.crypto?.randomUUID?.() || `season-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: cleanName,
    status,
    createdAt: new Date().toISOString(),
    completedAt: null,
    tournamentIds: [],
    pointsConfig: { ...DEFAULT_SEASON_POINTS },
  };
}

export function normalizeSeasonStore(value) {
  const base = value && typeof value === "object" ? value : {};
  const normalizedSeasons = Array.isArray(base.seasons) ? base.seasons.map((season) => ({
    ...season,
    status: season?.status === SEASON_STATUSES.completed
      ? SEASON_STATUSES.completed
      : season?.status === SEASON_STATUSES.planned
        ? SEASON_STATUSES.planned
        : SEASON_STATUSES.active,
    tournamentIds: Array.isArray(season?.tournamentIds) ? [...new Set(season.tournamentIds.filter(Boolean))] : [],
    pointsConfig: { ...DEFAULT_SEASON_POINTS, ...(season?.pointsConfig || {}) },
  })) : [];
  const requestedActiveId = normalizedSeasons.some((season) =>
    season.id === base.activeSeasonId && season.status !== SEASON_STATUSES.completed
  ) ? base.activeSeasonId : null;
  const activeSeasonId = requestedActiveId || normalizedSeasons.find((season) =>
    season.status === SEASON_STATUSES.active
  )?.id || [...normalizedSeasons].reverse().find((season) =>
    season.status !== SEASON_STATUSES.completed && (season.tournamentIds || []).length > 0
  )?.id || null;

  return {
    version: 26,
    activeSeasonId,
    futureTournaments: Array.isArray(base.futureTournaments) ? base.futureTournaments.map(normalizeFutureTournament) : [],
    seasons: normalizedSeasons.map((season) => {
      if (season.status === SEASON_STATUSES.completed) return season;
      return {
        ...season,
        status: season.id === activeSeasonId ? SEASON_STATUSES.active : SEASON_STATUSES.planned,
      };
    }),
  };
}

export function getTournamentSeasonOwner(seasonStore, tournamentId) {
  if (!tournamentId) return null;
  return (seasonStore?.seasons || []).find((season) =>
    (season?.tournamentIds || []).includes(tournamentId)
  ) || null;
}

export function assignTournamentToSeason(seasonStore, seasonId, tournamentId) {
  const normalized = normalizeSeasonStore(seasonStore);
  const target = normalized.seasons.find((season) => season.id === seasonId);
  if (!target) throw new Error("That season could not be found.");
  if (target.status === SEASON_STATUSES.completed) {
    throw new Error("Reopen the completed season before changing its tournaments.");
  }

  const owner = getTournamentSeasonOwner(normalized, tournamentId);
  if (owner?.id !== target.id && owner?.status === SEASON_STATUSES.completed) {
    throw new Error(`${owner.name} is completed. Reopen it before moving this tournament.`);
  }

  return {
    ...normalized,
    seasons: normalized.seasons.map((season) => {
      const ids = (season.tournamentIds || []).filter((id) => id !== tournamentId);
      if (season.id !== target.id) return ids.length === season.tournamentIds.length ? season : { ...season, tournamentIds: ids };
      return { ...season, tournamentIds: [...ids, tournamentId] };
    }),
  };
}

export function unassignTournamentFromSeason(seasonStore, seasonId, tournamentId) {
  const normalized = normalizeSeasonStore(seasonStore);
  const target = normalized.seasons.find((season) => season.id === seasonId);
  if (!target) throw new Error("That season could not be found.");
  if (target.status === SEASON_STATUSES.completed) {
    throw new Error("Reopen the completed season before changing its tournaments.");
  }
  return {
    ...normalized,
    seasons: normalized.seasons.map((season) => season.id === seasonId
      ? { ...season, tournamentIds: (season.tournamentIds || []).filter((id) => id !== tournamentId) }
      : season),
  };
}

export function activateSeasonInStore(seasonStore, seasonId, { reopen = false } = {}) {
  const normalized = normalizeSeasonStore(seasonStore);
  const target = normalized.seasons.find((season) => season.id === seasonId);
  if (!target) throw new Error("That season could not be found.");
  if (target.status === SEASON_STATUSES.completed && !reopen) {
    throw new Error("Use the reopen action to activate a completed season.");
  }
  return {
    ...normalized,
    activeSeasonId: seasonId,
    seasons: normalized.seasons.map((season) => {
      if (season.id === seasonId) {
        return {
          ...season,
          status: SEASON_STATUSES.active,
          completedAt: null,
          finalAwards: null,
          finalSnapshot: null,
        };
      }
      return season.status === SEASON_STATUSES.completed
        ? season
        : { ...season, status: SEASON_STATUSES.planned };
    }),
  };
}

export function completeSeasonInStore(seasonStore, seasonId, { finalAwards, finalSnapshot, completedAt } = {}) {
  const normalized = normalizeSeasonStore(seasonStore);
  const target = normalized.seasons.find((season) => season.id === seasonId);
  if (!target) throw new Error("That season could not be found.");
  return {
    ...normalized,
    activeSeasonId: normalized.activeSeasonId === seasonId ? null : normalized.activeSeasonId,
    seasons: normalized.seasons.map((season) => season.id === seasonId ? {
      ...season,
      status: SEASON_STATUSES.completed,
      completedAt: completedAt || new Date().toISOString(),
      finalAwards: finalAwards || null,
      finalSnapshot: finalSnapshot || null,
    } : season),
  };
}

function duplicatesByNormalizedName(items = []) {
  const counts = new Map();
  (items || []).forEach((item) => {
    const key = norm(item?.name);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  });
  return [...counts.values()].filter((count) => count > 1).length;
}

export function analyzeSeasonReadiness({
  seasonStore,
  seasonId,
  tournamentHistory = [],
  activeTournament = null,
  teamDatabase = [],
  playerDatabase = [],
} = {}) {
  const seasons = seasonStore?.seasons || [];
  const season = seasons.find((item) => item.id === seasonId) || null;
  const membership = new Map();
  seasons.forEach((item) => (item.tournamentIds || []).forEach((id) => {
    membership.set(id, [...(membership.get(id) || []), item]);
  }));
  const duplicateMemberships = [...membership.values()].filter((owners) => owners.length > 1);
  const tournamentIds = new Set([
    ...(tournamentHistory || []).map((item) => item?.id),
    activeTournament?.id,
  ].filter(Boolean));
  const missingTournamentIds = (season?.tournamentIds || []).filter((id) => !tournamentIds.has(id));
  const activeSeasons = seasons.filter((item) => item.status === SEASON_STATUSES.active);
  const duplicateTeams = duplicatesByNormalizedName(teamDatabase);
  const duplicatePlayers = duplicatesByNormalizedName(playerDatabase);
  const invalidPoints = Object.values({ ...DEFAULT_SEASON_POINTS, ...(season?.pointsConfig || {}) })
    .some((value) => !Number.isFinite(Number(value)) || Number(value) < 0);
  const checks = [
    { id: "name", ok: Boolean(String(season?.name || "").trim()), label: "Season identity", detail: "A clear season name is saved." },
    { id: "active", ok: activeSeasons.length <= 1 && (!seasonStore?.activeSeasonId || activeSeasons[0]?.id === seasonStore.activeSeasonId), label: "Active-season control", detail: "Only one season can receive newly completed tournaments." },
    { id: "membership", ok: duplicateMemberships.length === 0, label: "Exclusive tournaments", detail: duplicateMemberships.length ? `${duplicateMemberships.length} tournament assignment conflict(s) found.` : "Every tournament belongs to at most one season." },
    { id: "references", ok: missingTournamentIds.length === 0, label: "Tournament references", detail: missingTournamentIds.length ? `${missingTournamentIds.length} assigned tournament(s) are missing from history.` : "All assigned tournaments are available." },
    { id: "rules", ok: !invalidPoints, label: "Points configuration", detail: invalidPoints ? "One or more point values are invalid." : "All point values are valid and non-negative." },
    { id: "teams", ok: duplicateTeams === 0, label: "Team identities", detail: duplicateTeams ? `${duplicateTeams} duplicate normalized team name(s) found.` : "No duplicate team names were found." },
    { id: "players", ok: duplicatePlayers === 0, label: "Player identities", detail: duplicatePlayers ? `${duplicatePlayers} duplicate normalized player name(s) found.` : "No duplicate player names were found." },
  ];
  return {
    ready: Boolean(season) && checks.every((check) => check.ok),
    checks,
    assignedTournamentCount: season?.tournamentIds?.length || 0,
  };
}

export function seasonTournaments(season, tournamentHistory = [], activeTournament = null) {
  const ids = new Set(season?.tournamentIds || []);
  const tournaments = (tournamentHistory || []).filter((tournament) => ids.has(tournament?.id));
  if (activeTournament?.id && ids.has(activeTournament.id) && !tournaments.some((item) => item.id === activeTournament.id)) {
    tournaments.unshift(activeTournament);
  }
  return tournaments;
}

export function seasonMatches(season, tournamentHistory = [], matchHistory = [], activeTournament = null) {
  const tournaments = seasonTournaments(season, tournamentHistory, activeTournament);
  const ids = new Set(season?.tournamentIds || []);
  const linked = new Map(tournaments.flatMap(t => getTournamentAwardMatches(t, matchHistory).map(m => [m.id, m])));
  return (matchHistory || []).filter(saved => ids.has(saved?.tournamentId) || linked.has(saved?.id)).map(saved => linked.get(saved.id) || saved);
}

function addWeaponKills(target, player) {
  const weapons = player?.advancedStats?.weaponKills || player?.advancedStats?.weapons || {};
  if (Array.isArray(weapons)) {
    weapons.forEach((item) => {
      const key = String(item?.weapon || item?.name || "").toLowerCase();
      if (key) target[key] = (target[key] || 0) + num(item?.kills ?? item?.count);
    });
    return;
  }
  Object.entries(weapons || {}).forEach(([weapon, kills]) => {
    target[String(weapon).toLowerCase()] = (target[String(weapon).toLowerCase()] || 0) + num(kills);
  });
}

export function aggregatePlayers(matches = [], allMatchHistory = matches) {
  const totals = {};
  const eloByTeam = Object.fromEntries(calculateTeamElo(allMatchHistory || []).map((team) => [norm(team.name), num(team.elo)]));
  matches.filter(m=>!isQuarantinedMatch(m)).forEach((savedMatch) => {
    const match = savedMatch?.match;
    if (!match?.players || !match?.teams) return;
    const matchRoundSwing = cachedRoundSwing(match, allMatchHistory);
    match.players.forEach((player) => {
      const key = getCanonicalPlayerKey(player);
      const teamName = match.teams.find((team) => team.id === player.teamId)?.name || "";
      if (!totals[key]) {
        totals[key] = {
          id: key, name: player.name, ...getPlayerIdentityFields(player), teamName, maps: 0, kills: 0, assists: 0, deaths: 0,
          totalRating: 0, totalClassicRating: 0, rating3Maps: 0, totalAdr: 0, totalDamage: 0, roundsPlayed: 0, kastRounds: 0,
          trackedMaps: 0, openingKills: 0, openingDeaths: 0, tradeKills: 0, tradedDeaths: 0,
          clutchesWon: 0, clutchAttempts: 0, clutchDifficultyPoints: 0, clutchAttemptDifficulty: 0, twoKillRounds: 0, threeKillRounds: 0,
          fourKillRounds: 0, aces: 0, bombPlants: 0, bombDefuses: 0, weaponKills: {},
          ratingSamples: [], playoffRatingTotal: 0, playoffMaps: 0, opponentRatingTotal: 0, opponentMaps: 0,
          roundSwingTotal: 0, roundSwingRounds: 0,
        };
      }
      const total = totals[key];
      total.teamName = teamName || total.teamName;
      const raw = calculatePlayerStats(match, player);
      const final = finalizePlayerStats(raw, num(player.adr), 1);
      const rating = final.playerRating === "N/A" ? 0 : num(final.playerRating);
      total.ratingSamples.push(rating);
      if (matchRoundSwing) {
        const playerSwing = matchRoundSwing.players.find((entry) => String(entry.playerId) === String(player.id));
        total.roundSwingTotal += num(playerSwing?.totalSwing);
        total.roundSwingRounds += num(matchRoundSwing.roundsPlayed);
      }
      const opponent = match.teams.find((team) => team.id !== player.teamId);
      if (opponent?.name) {
        total.opponentRatingTotal += eloByTeam[norm(opponent.name)] || 50;
        total.opponentMaps += 1;
      }
      if (getTournamentStageMetadata(savedMatch).isPlayoff) {
        total.playoffRatingTotal += rating;
        total.playoffMaps += 1;
      }
      total.maps += 1;
      total.kills += num(raw.totalKills);
      total.assists += num(raw.totalAssists);
      total.deaths += num(raw.totalDeaths);
      total.totalRating += rating;
      total.totalClassicRating += num(final.classicRating);
      if (final.usesRating3) total.rating3Maps += 1;
      total.totalAdr += num(player.adr);
      total.roundsPlayed += num(raw.roundsPlayed);
      total.kastRounds += num(raw.kasRounds);
      if (final.isLogTracked) {
        total.trackedMaps += 1;
        total.totalDamage += num(player?.advancedStats?.totalDamage);
        total.openingKills += num(final.openingKills);
        total.openingDeaths += num(final.openingDeaths);
        total.tradeKills += num(final.tradeKills);
        total.tradedDeaths += num(final.tradedDeaths);
        total.clutchesWon += num(final.clutchesWon);
        total.clutchAttempts += num(final.clutchAttempts);
        (player?.advancedStats?.clutchDetails || []).forEach((detail) => {
          const opponents = Math.min(5, Math.max(1, num(detail?.opponents) || 1));
          total.clutchAttemptDifficulty += opponents;
          if (detail?.won) total.clutchDifficultyPoints += opponents;
        });
        total.twoKillRounds += num(final.twoKillRounds);
        total.threeKillRounds += num(final.threeKillRounds);
        total.fourKillRounds += num(final.fourKillRounds);
        total.aces += num(final.fiveKillRounds);
        total.bombPlants += num(final.bombPlants);
        total.bombDefuses += num(final.bombDefuses);
        addWeaponKills(total.weaponKills, player);
      }
    });
  });

  return Object.values(totals).map((player) => {
    const openingAttempts = player.openingKills + player.openingDeaths;
    const avgAdr = player.trackedMaps === player.maps && player.roundsPlayed > 0
      ? player.totalDamage / player.roundsPlayed
      : player.maps ? player.totalAdr / player.maps : 0;
    const awpKills = num(player.weaponKills.awp);
    const rifleKills = ["ak47", "m4a1", "m4a1_silencer", "famas", "galilar", "aug", "sg556"]
      .reduce((sum, key) => sum + num(player.weaponKills[key]), 0);
    return {
      ...player,
      rating: player.maps ? player.totalRating / player.maps : 0,
      classicRating: player.maps ? player.totalClassicRating / player.maps : 0,
      adr: avgAdr,
      kd: player.deaths ? player.kills / player.deaths : player.kills,
      kast: player.roundsPlayed ? (player.kastRounds / player.roundsPlayed) * 100 : 0,
      openingAttempts,
      openingSuccess: openingAttempts ? (player.openingKills / openingAttempts) * 100 : 0,
      clutchSuccess: player.clutchAttempts ? (player.clutchesWon / player.clutchAttempts) * 100 : 0,
      clutchDifficultyPoints: player.clutchDifficultyPoints || 0,
      clutchAttemptDifficulty: player.clutchAttemptDifficulty || 0,
      awpKills,
      rifleKills,
      ratingStdDev: (() => {
        const samples = player.ratingSamples || [];
        if (samples.length < 2) return 0;
        const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
        return Math.sqrt(samples.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / samples.length);
      })(),
      mapsAboveOne: (player.ratingSamples || []).filter((value) => value >= 1).length,
      mapsAbove115: (player.ratingSamples || []).filter((value) => value >= 1.15).length,
      playoffRating: player.playoffMaps ? player.playoffRatingTotal / player.playoffMaps : (player.maps ? player.totalRating / player.maps : 0),
      playoffMaps: player.playoffMaps || 0,
      opponentRating: player.opponentMaps ? player.opponentRatingTotal / player.opponentMaps : 50,
      role: awpKills > 0 && awpKills >= rifleKills * 0.55 ? "AWPer" : "Rifler",
      roundSwing: player.roundSwingRounds ? (player.roundSwingTotal / player.roundSwingRounds) * 100 : 0,
    };
  }).sort((a, b) => b.rating - a.rating || b.kills - a.kills);
}

function getTournamentSeries(tournament) {
  const groupSeries = (tournament?.groupStage?.groups || []).flatMap((group) => group.matches || []);
  const bracketSeries = (tournament?.rounds || []).flatMap((round) => round.matches || []);
  return [...groupSeries, ...bracketSeries].filter((series) => series?.status === "Completed" && series?.team1 && series?.team2);
}

function tournamentRunnerUp(tournament) {
  const championship = getTournamentSeries(tournament).find((series) => series?.isChampionship) ||
    [...(tournament?.rounds || [])].reverse().flatMap((round) => round.matches || []).find((series) => series?.status === "Completed" && series?.winner);
  if (!championship?.winner) return null;
  return championship.winner.id === championship.team1?.id ? championship.team2 : championship.team1;
}

export function aggregateTeams(season, tournaments = [], matches = []) {
  const rows = {};
  const ensure = (name, id = "") => {
    const key = id || norm(name);
    if (!key) return null;
    if (!rows[key]) rows[key] = { id: id || key, name, points: 0, titles: 0, runnerUps: 0, semifinalFinishes: 0, quarterfinalFinishes: 0, seriesWins: 0, seriesLosses: 0, mapWins: 0, mapLosses: 0, roundsWon: 0, roundsLost: 0, pointLedger: [] };
    return rows[key];
  };
  const config = { ...DEFAULT_SEASON_POINTS, ...(season?.pointsConfig || {}) };

  tournaments.forEach((tournament) => {
    (tournament?.teams || []).forEach((team) => ensure(team.name, team.id));
    const storedRewards = tournament?.rewardDefinition ? normalizeTournamentRewards(tournament.rewardDefinition, tournament.tier) : null;
    const eventWeight = tournamentResumeWeight(tournament);
    const champion = tournament?.champion;
    if (champion?.name) ensure(champion.name, champion.id).titles += 1;
    const runnerUp = tournamentRunnerUp(tournament);
    if (runnerUp?.name) ensure(runnerUp.name, runnerUp.id).runnerUps += 1;
    if (storedRewards) {
      tournamentPlacementAwards(tournament).forEach((award) => {
        const row = ensure(award.team.name, award.team.id);
        row.points += award.points;
        if (award.key === "semifinal") row.semifinalFinishes += 1;
        if (award.key === "quarterfinal") row.quarterfinalFinishes += 1;
        row.pointLedger.push({ tournamentId: tournament.id, tournamentName: tournament.name, type: "placement", label: award.placement, points: award.points });
      });
    } else {
      if (champion?.name) { const row = ensure(champion.name, champion.id); const points = Math.round(config.tournamentTitle * eventWeight); row.points += points; row.pointLedger.push({ tournamentId: tournament.id, tournamentName: tournament.name, type: "placement", label: "Champion", points }); }
      if (runnerUp?.name) { const row = ensure(runnerUp.name, runnerUp.id); const points = Math.round(config.runnerUp * eventWeight); row.points += points; row.pointLedger.push({ tournamentId: tournament.id, tournamentName: tournament.name, type: "placement", label: "Runner-Up", points }); }
    }
    getTournamentSeries(tournament).forEach((series) => {
      const team1 = ensure(series.team1.name, series.team1.id);
      const team2 = ensure(series.team2.name, series.team2.id);
      const seriesPoints = storedRewards ? storedRewards.seriesWin : config.seriesWin;
      if (series.winner?.id === series.team1?.id) { team1.seriesWins += 1; team2.seriesLosses += 1; team1.points += seriesPoints; team1.pointLedger.push({ tournamentId: tournament.id, tournamentName: tournament.name, type: "series", label: "Series wins", points: seriesPoints }); }
      else if (series.winner?.id === series.team2?.id) { team2.seriesWins += 1; team1.seriesLosses += 1; team2.points += seriesPoints; team2.pointLedger.push({ tournamentId: tournament.id, tournamentName: tournament.name, type: "series", label: "Series wins", points: seriesPoints }); }
    });
  });

  matches.filter(m=>!isQuarantinedMatch(m)).forEach((savedMatch) => {
    const match = savedMatch?.match;
    if (!match?.teams?.[0] || !match?.teams?.[1]) return;
    const a = ensure(match.teams[0].name, match.teams[0].databaseTeamId || match.teams[0].id);
    const b = ensure(match.teams[1].name, match.teams[1].databaseTeamId || match.teams[1].id);
    const scoreA = num(savedMatch.team1Score ?? match.teams[0].score);
    const scoreB = num(savedMatch.team2Score ?? match.teams[1].score);
    a.roundsWon += scoreA; a.roundsLost += scoreB;
    b.roundsWon += scoreB; b.roundsLost += scoreA;
    const owningTournament = tournaments.find((item) => item.id === savedMatch.tournamentId || (!savedMatch.tournamentId && norm(item.name) === norm(savedMatch.tournamentName)));
    const mapPoints = owningTournament?.rewardDefinition ? normalizeTournamentRewards(owningTournament.rewardDefinition, owningTournament.tier).mapWin : config.mapWin;
    if (scoreA > scoreB) { a.mapWins += 1; b.mapLosses += 1; a.points += mapPoints; b.points += config.mapLoss; a.pointLedger.push({ tournamentId: owningTournament?.id, tournamentName: owningTournament?.name || savedMatch.tournamentName, type: "map", label: "Map wins", points: mapPoints }); }
    else if (scoreB > scoreA) { b.mapWins += 1; a.mapLosses += 1; b.points += mapPoints; a.points += config.mapLoss; b.pointLedger.push({ tournamentId: owningTournament?.id, tournamentName: owningTournament?.name || savedMatch.tournamentName, type: "map", label: "Map wins", points: mapPoints }); }
  });

  return Object.values(rows).sort((a, b) => b.points - a.points || b.titles - a.titles || b.seriesWins - a.seriesWins || (b.roundsWon - b.roundsLost) - (a.roundsWon - a.roundsLost) || a.name.localeCompare(b.name));
}

function percentileScore(rows, player, getter) {
  if (!rows.length) return 0;
  const value = num(getter(player));
  const values = rows.map((row) => num(getter(row))).sort((a, b) => a - b);
  if (values.length === 1) return 100;
  let below = 0;
  let equal = 0;
  values.forEach((candidate) => {
    if (candidate < value) below += 1;
    else if (candidate === value) equal += 1;
  });
  return ((below + Math.max(0, equal - 1) / 2) / (values.length - 1)) * 100;
}

function weightedMetricScore(rows, player, metrics = []) {
  const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0) || 1;
  return metrics.reduce((sum, metric) => sum + percentileScore(rows, player, metric.get) * metric.weight, 0) / totalWeight;
}

function consistencyScore(player) {
  const maps = Math.max(1, num(player.maps));
  const aboveOne = (num(player.mapsAboveOne) / maps) * 100;
  const above115 = (num(player.mapsAbove115) / maps) * 100;
  // Lower map-to-map rating volatility is better, but star-level maps still matter.
  const stability = Math.max(0, Math.min(100, 100 - num(player.ratingStdDev) * 180));
  return aboveOne * 0.45 + above115 * 0.25 + stability * 0.30;
}

function buildTournamentResume(players, tournaments = [], matchHistory = []) {
  const byPlayer = new Map(players.map((player) => [player.id, {
    tournamentMvps: 0, allStarSelections: 0, evps: 0, titles: 0, resumePoints: 0,
  }]));
  const findPlayer = (candidate) => {
    if (!candidate) return null;
    const id = candidate.id || candidate.masterPlayerId;
    if (id && byPlayer.has(id)) return id;
    const key = norm(candidate.name);
    return players.find((player) => norm(player.name) === key)?.id || null;
  };
  tournaments.forEach((tournament) => {
    const derived = calculateTournamentSummary(tournament, matchHistory);
    const mvp = derived.mvp;
    const allStars = derived.allStarTeam;
    const evps = derived.evps;
    const championName = norm(tournament?.champion?.name);

    const eventWeight = tournamentResumeWeight(tournament);
    const mvpId = findPlayer(mvp);
    if (mvpId) { byPlayer.get(mvpId).tournamentMvps += 1; byPlayer.get(mvpId).resumePoints += 7 * eventWeight; }
    (allStars || []).forEach((candidate) => {
      const id = findPlayer(candidate);
      if (id) { byPlayer.get(id).allStarSelections += 1; byPlayer.get(id).resumePoints += 3 * eventWeight; }
    });
    (evps || []).forEach((candidate) => {
      const id = findPlayer(candidate);
      if (id) { byPlayer.get(id).evps += 1; byPlayer.get(id).resumePoints += 2 * eventWeight; }
    });
    players.filter((player) => norm(player.teamName) === championName).forEach((player) => {
      byPlayer.get(player.id).titles += 1;
      byPlayer.get(player.id).resumePoints += 3 * eventWeight;
    });
  });
  return byPlayer;
}

function awardEligibility(players = []) {
  const maxMaps = players.reduce((max, player) => Math.max(max, num(player.maps)), 0);
  const minimumMaps = maxMaps ? Math.max(5, Math.ceil(maxMaps * 0.5)) : 0;
  return { maxMaps, minimumMaps };
}

function accomplishmentScore(rows, player) {
  return percentileScore(rows, player, (row) => row.resumePoints || 0);
}

function rolePerformanceScore(rows, player, type) {
  if (type === "awper") {
    return weightedMetricScore(rows, player, [
      { weight: 0.36, get: (p) => p.rating },
      { weight: 0.18, get: (p) => p.adr },
      { weight: 0.14, get: (p) => p.kast },
      { weight: 0.25, get: (p) => p.awpKills / Math.max(1, p.roundsPlayed) },
      { weight: 0.07, get: (p) => p.kd },
    ]);
  }
  if (type === "rifler") {
    return weightedMetricScore(rows, player, [
      { weight: 0.34, get: (p) => p.rating },
      { weight: 0.22, get: (p) => p.adr },
      { weight: 0.14, get: (p) => p.kast },
      { weight: 0.24, get: (p) => p.rifleKills / Math.max(1, p.roundsPlayed) },
      { weight: 0.06, get: (p) => p.kd },
    ]);
  }
  if (type === "entry") {
    return weightedMetricScore(rows, player, [
      { weight: 0.25, get: (p) => (p.openingKills - p.openingDeaths) / Math.max(1, p.maps) },
      { weight: 0.25, get: (p) => p.openingSuccess },
      { weight: 0.25, get: (p) => p.openingKills / Math.max(1, p.roundsPlayed) },
      { weight: 0.25, get: (p) => p.rating },
    ]);
  }
  if (type === "clutcher") {
    return weightedMetricScore(rows, player, [
      { weight: 0.30, get: (p) => p.clutchesWon / Math.max(1, p.maps) },
      { weight: 0.25, get: (p) => p.clutchSuccess },
      { weight: 0.30, get: (p) => p.clutchDifficultyPoints / Math.max(1, p.maps) },
      { weight: 0.15, get: (p) => p.rating },
    ]);
  }
  return weightedMetricScore(rows, player, [
    { weight: 0.40, get: (p) => p.rating },
    { weight: 0.20, get: (p) => p.adr },
    { weight: 0.15, get: (p) => p.kast },
    { weight: 0.15, get: (p) => p.kd },
    { weight: 0.10, get: (p) => p.kills / Math.max(1, p.roundsPlayed) },
  ]);
}

function addAwardScore(rows, player, type) {
  const rating = percentileScore(rows, player, (row) => row.rating);
  const consistency = consistencyScore(player);
  const resume = accomplishmentScore(rows, player);
  let components;
  if (type === "awper") {
    components = [
      { label: "AWP impact", weight: 0.45, value: percentileScore(rows, player, (p) => p.awpKills / Math.max(1, p.roundsPlayed)) },
      { label: "Rating", weight: 0.25, value: rating },
      { label: "Consistency", weight: 0.15, value: consistency },
      { label: "Tournament résumé", weight: 0.15, value: resume },
    ];
  } else if (type === "rifler") {
    components = [
      { label: "Rifle impact", weight: 0.40, value: percentileScore(rows, player, (p) => p.rifleKills / Math.max(1, p.roundsPlayed)) },
      { label: "Rating", weight: 0.25, value: rating },
      { label: "ADR / KAST", weight: 0.20, value: weightedMetricScore(rows, player, [{ weight: 0.55, get: (p) => p.adr }, { weight: 0.45, get: (p) => p.kast }]) },
      { label: "Tournament résumé", weight: 0.15, value: resume },
    ];
  } else if (type === "entry") {
    components = [
      { label: "Opening-kill rate", weight: 0.45, value: percentileScore(rows, player, (p) => p.openingKills / Math.max(1, p.roundsPlayed)) },
      { label: "Opening success", weight: 0.25, value: percentileScore(rows, player, (p) => p.openingSuccess) },
      { label: "Rating", weight: 0.15, value: rating },
      { label: "Tournament résumé", weight: 0.15, value: resume },
    ];
  } else {
    components = [
      { label: "Clutch wins", weight: 0.40, value: percentileScore(rows, player, (p) => p.clutchesWon / Math.max(1, p.maps)) },
      { label: "Clutch difficulty", weight: 0.25, value: percentileScore(rows, player, (p) => p.clutchDifficultyPoints / Math.max(1, p.maps)) },
      { label: "Clutch success", weight: 0.20, value: percentileScore(rows, player, (p) => p.clutchSuccess) },
      { label: "Tournament résumé", weight: 0.15, value: resume },
    ];
  }
  return {
    ...player,
    awardScore: components.reduce((score, component) => score + component.value * component.weight, 0),
    awardBreakdown: {
      components,
      // Compatibility fields retained for archived views and older backups.
      performance: components[0].value,
      volumeConsistency: components.find((component) => component.label === "Consistency")?.value || consistency,
      accomplishments: resume,
    },
  };
}

function addSeasonScore(rows, player, maxMaps) {
  const rawPerformance = rolePerformanceScore(rows, player, "overall");
  const consistency = consistencyScore(player);
  const performance = rawPerformance * 0.85 + consistency * 0.15;
  const longevity = maxMaps ? Math.min(100, (num(player.maps) / maxMaps) * 100) : 0;
  const resume = accomplishmentScore(rows, player);
  const playoff = percentileScore(rows, player, (row) => row.playoffRating || row.rating);
  const schedule = percentileScore(rows, player, (row) => row.opponentRating || 50);
  return {
    ...player,
    seasonScore: performance * 0.60 + longevity * 0.10 + resume * 0.15 + playoff * 0.10 + schedule * 0.05,
    seasonScoreBreakdown: { performance, longevity, resume, playoff, schedule, consistency },
  };
}

function buildMostImprovedRace(eligible = [], previousPlayers = []) {
  const { minimumMaps: previousMinimumMaps } = awardEligibility(previousPlayers);
  const previousByIdentity = new Map();
  previousPlayers.forEach((player) => {
    if (num(player.maps) < previousMinimumMaps) return;
    [player.id, player.name].filter(Boolean).forEach((identity) => previousByIdentity.set(norm(identity), player));
  });

  const candidates = eligible.map((player) => {
    const previous = previousByIdentity.get(norm(player.id)) || previousByIdentity.get(norm(player.name));
    if (!previous) return null;
    // Seasons rated with different formulas are compared on the original one.
    const sameFormula = Boolean(player.rating3Maps) === Boolean(previous.rating3Maps);
    const comparisonRating = num(sameFormula ? player.rating : player.classicRating);
    const previousRating = num(sameFormula ? previous.rating : previous.classicRating ?? previous.rating);
    return {
      ...player,
      previousMaps: previous.maps,
      previousRating,
      comparisonRating,
      previousAdr: previous.adr,
      previousKd: previous.kd,
      previousKast: previous.kast,
      ratingGain: comparisonRating - previousRating,
      adrGain: num(player.adr) - num(previous.adr),
      kdGain: num(player.kd) - num(previous.kd),
      kastGain: num(player.kast) - num(previous.kast),
    };
  // Less bad is not most improved: it also takes an average season or better.
  }).filter((player) => player && player.ratingGain > 0 && num(player.rating) >= 1);

  return candidates.map((player) => {
    const ratingImprovement = percentileScore(candidates, player, (row) => row.ratingGain);
    const adrImprovement = percentileScore(candidates, player, (row) => row.adrGain);
    const kdImprovement = percentileScore(candidates, player, (row) => row.kdGain);
    const kastImprovement = percentileScore(candidates, player, (row) => row.kastGain);
    return {
      ...player,
      awardScore: ratingImprovement * 0.60 + adrImprovement * 0.20 + kdImprovement * 0.10 + kastImprovement * 0.10,
      awardBreakdown: { ratingImprovement, adrImprovement, kdImprovement, kastImprovement },
    };
  }).sort((a, b) => b.awardScore - a.awardScore || b.ratingGain - a.ratingGain || b.adrGain - a.adrGain);
}

export function calculateSeasonAwards(players = [], tournaments = [], matchHistory = [], comparison = {}) {
  const { maxMaps, minimumMaps } = awardEligibility(players);
  const resumeByPlayer = buildTournamentResume(players, tournaments, matchHistory);
  const enriched = players.map((player) => ({ ...player, ...(resumeByPlayer.get(player.id) || {}) }));
  // A yearly list may also admit named players, such as event MVPs, below the minimum.
  const eligible = enriched.filter((player) => player.maps >= minimumMaps || comparison.alsoEligible?.has(player.id));

  const overallRanked = eligible.map((player) => addSeasonScore(eligible, player, maxMaps))
    .sort((a, b) => b.seasonScore - a.seasonScore || b.rating - a.rating || b.maps - a.maps);
  const roleRequirements = (player) => ({
    awper: player.role === "AWPer" && player.awpKills / Math.max(1, player.roundsPlayed) >= 0.12,
    rifler: player.role === "Rifler" && player.awpKills / Math.max(1, player.roundsPlayed) < 0.12,
    // AWPers win most opening duels from range. They have their own award.
    entry: player.role !== "AWPer" && player.openingAttempts >= Math.max(8, player.roundsPlayed * 0.08),
    clutcher: player.clutchAttempts >= Math.max(3, Math.ceil(player.maps * 0.3)),
  });
  const awpPool = eligible.filter((player) => roleRequirements(player).awper);
  const riflePool = eligible.filter((player) => roleRequirements(player).rifler);
  const entryPool = eligible.filter((player) => roleRequirements(player).entry);
  const clutchPool = eligible.filter((player) => roleRequirements(player).clutcher);

  const awpers = awpPool.map((player) => addAwardScore(awpPool, player, "awper", maxMaps)).sort((a, b) => b.awardScore - a.awardScore);
  const riflers = riflePool.map((player) => addAwardScore(riflePool, player, "rifler", maxMaps)).sort((a, b) => b.awardScore - a.awardScore);
  const entries = entryPool.map((player) => addAwardScore(entryPool, player, "entry", maxMaps)).sort((a, b) => b.awardScore - a.awardScore);
  const clutchers = clutchPool.map((player) => addAwardScore(clutchPool, player, "clutcher", maxMaps)).sort((a, b) => b.awardScore - a.awardScore);
  const improved = buildMostImprovedRace(eligible, comparison.players || []);
  const impactPool = eligible.filter((player) => player.roundSwingRounds > 0);
  const impact = impactPool
    .map((player) => {
      const roundSwing = percentileScore(impactPool, player, (row) => row.roundSwing);
      const rating = percentileScore(impactPool, player, (row) => row.rating);
      return { ...player, awardScore: roundSwing * 0.8 + rating * 0.2, awardBreakdown: { roundSwing, rating } };
    })
    .sort((a, b) => b.awardScore - a.awardScore || b.roundSwing - a.roundSwing);
  const previousIdentities = new Set((comparison.players || []).flatMap((player) => [norm(player.id), norm(player.name)]));
  const breakthrough = comparison.players?.length
    ? overallRanked.filter((player) => !previousIdentities.has(norm(player.id)) && !previousIdentities.has(norm(player.name)))
    : [];

  // Season Top 20 is an unrestricted overall ranking: no role quotas.
  const top20 = overallRanked.slice(0, 20);

  const takeUnique = (pool, used) => pool.find((player) => !used.has(player.id || player.name)) || null;
  const lineup = [];
  const used = new Set();
  const addLineupPlayer = (label, pool) => {
    const player = takeUnique(pool, used);
    if (!player) return;
    used.add(player.id || player.name);
    lineup.push({ label, player });
  };
  addLineupPlayer("AWPer", awpers);
  addLineupPlayer("Entry", entries);
  addLineupPlayer("Rifler", riflers);
  addLineupPlayer("Rifler", riflers);
  // One AWPer is enough, unless there is nobody else left.
  const others = (pool) => pool.filter((player) => player.role !== "AWPer");
  addLineupPlayer("Flex / Impact", [...others(impact), ...others(overallRanked), ...overallRanked]);
  while (lineup.length < Math.min(5, eligible.length)) addLineupPlayer("Flex", [...others(overallRanked), ...overallRanked]);

  const eligibility = enriched.map((player) => {
    const requirements = roleRequirements(player);
    const mapsNeeded = Math.max(0, minimumMaps - player.maps);
    const categories = [];
    if (!mapsNeeded) categories.push("Overall", "Impact", "Breakthrough");
    if (!mapsNeeded && requirements.awper) categories.push("AWPer");
    if (!mapsNeeded && requirements.rifler) categories.push("Rifler");
    if (!mapsNeeded && requirements.entry) categories.push("Entry");
    if (!mapsNeeded && requirements.clutcher) categories.push("Clutcher");
    return {
      id: player.id,
      name: player.name,
      displayName: player.displayName,
      teamName: player.teamName,
      maps: player.maps,
      eligible: mapsNeeded === 0,
      reason: mapsNeeded ? `Needs ${mapsNeeded} more map${mapsNeeded === 1 ? "" : "s"}` : `Qualified for ${categories.join(", ")}`,
    };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.maps - a.maps);

  return {
    minimumMaps,
    maxMaps,
    eligibleCount: eligible.length,
    playerOfSeason: overallRanked[0] || null,
    bestAWPer: awpers[0] || null,
    bestRifler: riflers[0] || null,
    bestEntry: entries[0] || null,
    bestClutcher: clutchers[0] || null,
    mostImproved: improved[0] || null,
    impactPlayer: impact[0] || null,
    breakthroughPlayer: breakthrough[0] || null,
    seasonLineup: lineup,
    eligibility,
    mostImprovedEligibleCount: improved.length,
    previousSeasonName: comparison.seasonName || null,
    top20,
    ranked: overallRanked,
    races: {
      overall: overallRanked,
      awper: awpers,
      rifler: riflers,
      entry: entries,
      clutcher: clutchers,
      improved,
      impact,
      breakthrough,
    },
  };
}

// The team with the most season points wins. The order is the one of the standings.
export function calculateTeamOfSeason(teams = []) {
  const teamRace = teams.filter((team) => num(team?.points) > 0).slice(0, 10).map((team) => Object.fromEntries(
    ["id", "name", "points", "titles", "runnerUps", "seriesWins", "seriesLosses", "mapWins", "mapLosses"].map((key) => [key, team[key]])
  ));
  return { teamOfSeason: teamRace[0] || null, teamRace };
}

function compactAwardPlayer(player) {
  if (!player) return null;
  return {
    id: player.id,
    name: player.name,
    displayName: player.displayName,
    canonicalName: player.canonicalName,
    versionLabel: player.versionLabel,
    era: player.era,
    teamName: player.teamName,
    role: player.role,
    maps: player.maps,
    roundsPlayed: player.roundsPlayed,
    rating: player.rating,
    classicRating: player.classicRating,
    rating3Maps: player.rating3Maps,
    adr: player.adr,
    kast: player.kast,
    rifleKills: player.rifleKills,
    awpKills: player.awpKills,
    openingKills: player.openingKills,
    openingDeaths: player.openingDeaths,
    openingSuccess: player.openingSuccess,
    clutchAttempts: player.clutchAttempts,
    clutchesWon: player.clutchesWon,
    clutchSuccess: player.clutchSuccess,
    clutchDifficultyPoints: player.clutchDifficultyPoints,
    tournamentMvps: player.tournamentMvps,
    evps: player.evps,
    allStarSelections: player.allStarSelections,
    titles: player.titles,
    seasonScore: player.seasonScore,
    awardScore: player.awardScore,
    seasonScoreBreakdown: player.seasonScoreBreakdown,
    awardBreakdown: player.awardBreakdown,
    previousMaps: player.previousMaps,
    previousRating: player.previousRating,
    comparisonRating: player.comparisonRating,
    previousAdr: player.previousAdr,
    previousKd: player.previousKd,
    previousKast: player.previousKast,
    ratingGain: player.ratingGain,
    adrGain: player.adrGain,
    kdGain: player.kdGain,
    kastGain: player.kastGain,
    roundSwing: player.roundSwing,
  };
}

export function createFinalSeasonAwards(awards) {
  if (!awards) return null;
  const race = (key) => (awards.races?.[key] || []).slice(0, 10).map(compactAwardPlayer);
  return {
    tournamentAwardVersion: TOURNAMENT_AWARD_VERSION,
    finalizedAt: new Date().toISOString(),
    minimumMaps: awards.minimumMaps,
    eligibleCount: awards.eligibleCount,
    playerOfSeason: compactAwardPlayer(awards.playerOfSeason),
    bestAWPer: compactAwardPlayer(awards.bestAWPer),
    bestRifler: compactAwardPlayer(awards.bestRifler),
    bestEntry: compactAwardPlayer(awards.bestEntry),
    bestClutcher: compactAwardPlayer(awards.bestClutcher),
    mostImproved: compactAwardPlayer(awards.mostImproved),
    impactPlayer: compactAwardPlayer(awards.impactPlayer),
    breakthroughPlayer: compactAwardPlayer(awards.breakthroughPlayer),
    seasonLineup: (awards.seasonLineup || []).map((slot) => ({ label: slot.label, player: compactAwardPlayer(slot.player) })),
    eligibility: (awards.eligibility || []).map((row) => ({ ...row })),
    teamOfSeason: awards.teamOfSeason || null,
    teamRace: (awards.teamRace || []).map((team) => ({ ...team })),
    mostImprovedEligibleCount: awards.mostImprovedEligibleCount || 0,
    previousSeasonName: awards.previousSeasonName || null,
    top20: (awards.top20 || awards.ranked || []).slice(0, 20).map(compactAwardPlayer),
    races: { overall: race("overall"), awper: race("awper"), rifler: race("rifler"), entry: race("entry"), clutcher: race("clutcher"), improved: race("improved"), impact: race("impact"), breakthrough: race("breakthrough") },
  };
}

export function getSeasonAwardsArchive(season, tournamentHistory = [], matchHistory = []) {
  if (!season || season.status !== "Completed") return null;
  if (season.finalAwards) return season.finalAwards;
  return createFinalSeasonAwards(buildSeasonSnapshot(season, tournamentHistory, matchHistory).awards);
}

export function getPlayerSeasonHonors(playerOrName, seasonStore, tournamentHistory = [], matchHistory = []) {
  const targetPlayer = typeof playerOrName === "string" ? { name: playerOrName } : (playerOrName || {});
  const target = norm(targetPlayer.name);
  const targetCanonical = norm(targetPlayer.canonicalName || targetPlayer.displayName);
  const targetVersion = norm(targetPlayer.versionLabel);
  if (!target) return [];
  const honors = [];
  for (const season of seasonStore?.seasons || []) {
    if (season.status !== "Completed") continue;
    const awards = getSeasonAwardsArchive(season, tournamentHistory, matchHistory);
    if (!awards) continue;
    const add = (label, player) => {
      const exactIdentity = norm(player?.name) === target || norm(player?.id) === target;
      const sameVersion = targetCanonical && targetVersion &&
        norm(player?.canonicalName || player?.displayName) === targetCanonical &&
        norm(player?.versionLabel) === targetVersion;
      if (exactIdentity || sameVersion) honors.push({ seasonId: season.id, seasonName: season.name, label, player });
    };
    add("Player of the Season", awards.playerOfSeason);
    add("Best AWPer", awards.bestAWPer);
    add("Best Rifler", awards.bestRifler);
    add("Best Entry", awards.bestEntry);
    add("Best Clutcher", awards.bestClutcher);
    add("Most Improved", awards.mostImproved);
    add("Impact Player", awards.impactPlayer);
    add("Breakthrough Player", awards.breakthroughPlayer);
    const top20 = awards.top20 || [];
    const topIndex = top20.findIndex((player) => norm(player?.name) === target);
    if (topIndex >= 0) add(`#${topIndex + 1} Season Top 20`, top20[topIndex]);
  }
  return honors;
}

export function getTeamSeasonHonors(teamName, seasonStore, tournamentHistory = [], matchHistory = []) {
  const target = norm(renameCatalogTeamName(teamName));
  if (!target) return [];
  const honors = [];
  for (const season of seasonStore?.seasons || []) {
    if (season.status !== "Completed") continue;
    const awards = getSeasonAwardsArchive(season, tournamentHistory, matchHistory);
    if (!awards) continue;
    const add = (label, player) => {
      if (norm(renameCatalogTeamName(player?.teamName)) === target) {
        honors.push({ seasonId: season.id, seasonName: season.name, label, player });
      }
    };
    if (awards.teamOfSeason && norm(renameCatalogTeamName(awards.teamOfSeason.name)) === target) {
      honors.push({ seasonId: season.id, seasonName: season.name, label: "Team of the Season", team: awards.teamOfSeason });
    }
    add("Player of the Season", awards.playerOfSeason);
    add("Best AWPer", awards.bestAWPer);
    add("Best Rifler", awards.bestRifler);
    add("Best Entry", awards.bestEntry);
    add("Best Clutcher", awards.bestClutcher);
    add("Most Improved", awards.mostImproved);
    add("Impact Player", awards.impactPlayer);
    add("Breakthrough Player", awards.breakthroughPlayer);
    for (const [index, player] of (awards.top20 || []).entries()) add(`#${index + 1} Season Top 20`, player);
  }
  return honors;
}

function getPreviousCompletedSeason(season, seasonStore) {
  const seasons = seasonStore?.seasons || [];
  const currentIndex = seasons.findIndex((candidate) => candidate.id === season?.id);
  if (currentIndex < 0) return null;
  return seasons.slice(currentIndex + 1).find((candidate) => candidate.status === SEASON_STATUSES.completed) || null;
}

export function buildSeasonSnapshot(season, tournamentHistory = [], matchHistory = [], seasonStore = null, activeTournament = null) {
  const tournaments = seasonTournaments(season, tournamentHistory, activeTournament);
  const matches = seasonMatches(season, tournamentHistory, matchHistory, activeTournament);
  const players = aggregatePlayers(matches, matchHistory);
  const teams = aggregateTeams(season, tournaments, matches);
  const previousSeason = getPreviousCompletedSeason(season, seasonStore);
  const previousPlayers = previousSeason?.finalSnapshot?.players || (previousSeason
    ? aggregatePlayers(seasonMatches(previousSeason, tournamentHistory, matchHistory), matchHistory)
    : []);
  const awards = calculateSeasonAwards(players, tournaments, matchHistory, {
    players: previousPlayers,
    seasonName: previousSeason?.name || null,
  });
  return { tournaments, matches, players, teams, awards: { ...awards, ...calculateTeamOfSeason(teams) } };
}

export function calculateTournamentSummary(tournament, matchHistory = []) {
  if (!tournament) return { players: [], mvp: null, allStarTeam: [], evps: [], recap: {} };
  if (tournament.awardsLocked) return { players: [], mvp: tournament.mvp || null,
    allStarTeam: tournament.allStarTeam || [], evps: tournament.evps || [],
    recap: tournament.recap || {}, awardPolicy: null, awardCandidates: [] };
  const matches = getTournamentAwardMatches(tournament, matchHistory);
  if (!matches.length) return { players: [], mvp: tournament.mvp || null,
    allStarTeam: tournament.allStarTeam || [], evps: tournament.evps || [],
    recap: tournament.recap || {}, awardPolicy: null, awardCandidates: [] };
  // How each player did once eight teams were left.
  const { rounds } = lastEight(tournament);
  const late = new Map(aggregatePlayers(matches.filter((saved) => rounds.has(norm(saved.tournamentRound))), matchHistory).map((player) => [player.id, player]));
  const players = aggregatePlayers(matches, matchHistory).map((player) => ({ ...player, lateMaps: late.get(player.id)?.maps || 0, lateRating: late.get(player.id)?.rating || 0 }));
  const awards = selectTournamentAwards(tournament, players, matches);
  const biggestBlowout = [...matches].sort((a, b) => Math.abs(num(b.team1Score) - num(b.team2Score)) - Math.abs(num(a.team1Score) - num(a.team2Score)))[0] || null;
  const closestMatch = [...matches].sort((a, b) => Math.abs(num(a.team1Score) - num(a.team2Score)) - Math.abs(num(b.team1Score) - num(b.team2Score)))[0] || null;
  return {
    players, ...awards,
    recap: {
      mapsPlayed: matches.length,
      highestRated: players[0] || null,
      killLeader: [...players].sort((a, b) => b.kills - a.kills)[0] || null,
      clutchLeader: [...players].sort((a, b) => b.clutchesWon - a.clutchesWon)[0] || null,
      biggestBlowout,
      closestMatch,
    },
  };
}
