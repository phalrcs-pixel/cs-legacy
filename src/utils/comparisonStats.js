import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "./playerStats.js";
import { getTeamComparison } from "./matchInsights.js";
import { getCorrectedSideSplits } from "./sideStats.js";

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

export function getUniquePlayerNames(matchHistory = [], playerDatabase = []) {
  const names = new Map();
  playerDatabase.forEach((player) => names.set(norm(player.name), player.name));
  matchHistory.forEach((savedMatch) => {
    (savedMatch?.match?.players || []).forEach((player) => {
      names.set(norm(player.name), player.name);
    });
  });
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export function getUniqueTeamNames(matchHistory = [], teamDatabase = []) {
  const names = new Map();
  teamDatabase.forEach((team) => names.set(norm(team.name), team.name));
  matchHistory.forEach((savedMatch) => {
    (savedMatch?.match?.teams || []).forEach((team) => {
      names.set(norm(team.name), team.name);
    });
  });
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export function aggregatePlayerCareer(matchHistory, playerName) {
  const target = norm(playerName);
  const totals = {
    matches: 0,
    rounds: 0,
    kills: 0,
    assists: 0,
    deaths: 0,
    damage: 0,
    adrWeightedRounds: 0,
    kastRounds: 0,
    ratingTotal: 0,
    ratingMatches: 0,
    openingKills: 0,
    openingDeaths: 0,
    openingRoundWins: 0,
    tradeKills: 0,
    tradedDeaths: 0,
    clutches: 0,
    clutchAttempts: 0,
    aces: 0,
    fourKs: 0,
    threeKs: 0,
    twoKs: 0,
    plants: 0,
    defuses: 0,
    ctDamage: 0,
    ctRounds: 0,
    ctKills: 0,
    ctDeaths: 0,
    tDamage: 0,
    tRounds: 0,
    tKills: 0,
    tDeaths: 0,
  };

  (matchHistory || []).forEach((savedMatch) => {
    const match = savedMatch?.match;
    const player = (match?.players || []).find((item) => norm(item.name) === target);
    if (!match || !player) return;

    const raw = calculatePlayerStats(match, player);
    const finalStats = finalizePlayerStats(raw, Number(player.adr) || 0, 1);
    const advanced = player.advancedStats || {};
    const rounds = Number(raw.roundsPlayed) || match.rounds?.length || 0;

    totals.matches += 1;
    totals.rounds += rounds;
    totals.kills += raw.totalKills;
    totals.assists += raw.totalAssists;
    totals.deaths += raw.totalDeaths;
    totals.openingKills += raw.openingKills || 0;
    totals.openingDeaths += raw.openingDeaths || 0;
    totals.openingRoundWins += raw.openingRoundWins || 0;
    totals.tradeKills += raw.tradeKills || 0;
    totals.tradedDeaths += raw.tradedDeaths || 0;
    totals.clutches += raw.clutchesWon || 0;
    totals.clutchAttempts += raw.clutchAttempts || 0;
    totals.aces += raw.fiveKillRounds || 0;
    totals.fourKs += raw.fourKillRounds || 0;
    totals.threeKs += raw.threeKillRounds || 0;
    totals.twoKs += raw.twoKillRounds || 0;
    totals.plants += raw.bombPlants || 0;
    totals.defuses += raw.bombDefuses || 0;
    totals.kastRounds += raw.kasRounds || 0;

    if (advanced.source === "csgo-log") {
      totals.damage += Number(advanced.totalDamage) || (Number(player.adr) || 0) * rounds;
      totals.adrWeightedRounds += rounds;
    } else {
      totals.damage += (Number(player.adr) || 0) * rounds;
      totals.adrWeightedRounds += rounds;
    }

    const rating = Number(finalStats.playerRating);
    if (Number.isFinite(rating)) {
      totals.ratingTotal += rating;
      totals.ratingMatches += 1;
    }

    const splits = getCorrectedSideSplits(match, player);
    const ct = splits.ct || {};
    totals.ctDamage += Number(ct.damage) || 0;
    totals.ctRounds += Number(ct.rounds) || 0;
    totals.ctKills += Number(ct.kills) || 0;
    totals.ctDeaths += Number(ct.deaths) || 0;
    const t = splits.t || {};
    totals.tDamage += Number(t.damage) || 0;
    totals.tRounds += Number(t.rounds) || 0;
    totals.tKills += Number(t.kills) || 0;
    totals.tDeaths += Number(t.deaths) || 0;
  });

  const openingDuels = totals.openingKills + totals.openingDeaths;

  return {
    ...totals,
    name: playerName,
    rating:
      totals.ratingMatches === 0 ? 0 : totals.ratingTotal / totals.ratingMatches,
    kd: totals.deaths === 0 ? totals.kills : totals.kills / totals.deaths,
    adr:
      totals.adrWeightedRounds === 0
        ? 0
        : totals.damage / totals.adrWeightedRounds,
    kast:
      totals.rounds === 0 ? 0 : (totals.kastRounds / totals.rounds) * 100,
    openingSuccess:
      openingDuels === 0 ? 0 : (totals.openingKills / openingDuels) * 100,
    openingConversion:
      totals.openingKills === 0
        ? 0
        : (totals.openingRoundWins / totals.openingKills) * 100,
    tradedDeathRate:
      totals.deaths === 0 ? 0 : (totals.tradedDeaths / totals.deaths) * 100,
    clutchRate:
      totals.clutchAttempts === 0
        ? 0
        : (totals.clutches / totals.clutchAttempts) * 100,
    ctAdr: totals.ctRounds === 0 ? 0 : totals.ctDamage / totals.ctRounds,
    tAdr: totals.tRounds === 0 ? 0 : totals.tDamage / totals.tRounds,
  };
}

export function aggregateTeamCareer(matchHistory, teamName) {
  const target = norm(teamName);
  const totals = {
    matches: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    roundsWon: 0,
    roundsLost: 0,
    kills: 0,
    deaths: 0,
    totalDamage: 0,
    playerRounds: 0,
    kastNumerator: 0,
    kastDenominator: 0,
    openingKills: 0,
    openingDuels: 0,
    trades: 0,
    clutches: 0,
    plants: 0,
    defuses: 0,
    postPlantWins: 0,
    postPlantRounds: 0,
    pistolWins: 0,
    pistolRounds: 0,
    ctWins: 0,
    tWins: 0,
  };

  (matchHistory || []).forEach((savedMatch) => {
    const match = savedMatch?.match;
    const teamIndex = (match?.teams || []).findIndex((team) => norm(team.name) === target);
    if (!match || teamIndex === -1) return;

    const comparisons = getTeamComparison(match);
    const team = comparisons[teamIndex];
    const opponent = comparisons[teamIndex === 0 ? 1 : 0];
    if (!team) return;

    const score = Number(team.roundsWon) || 0;
    const oppScore = Number(opponent?.roundsWon) || 0;

    totals.matches += 1;
    totals.roundsWon += score;
    totals.roundsLost += oppScore;
    if (score > oppScore) totals.wins += 1;
    else if (score < oppScore) totals.losses += 1;
    else totals.ties += 1;

    totals.kills += team.kills || 0;
    totals.deaths += team.deaths || 0;
    const trackedPlayers = (match.players || []).filter(
      (player) => player.teamId === match.teams[teamIndex].id
    );
    trackedPlayers.forEach((player) => {
      const playerRounds =
        Number(player.advancedStats?.roundsPlayed) ||
        (match.rounds || []).length;
      const playerDamage =
        player.advancedStats?.source === "csgo-log"
          ? Number(player.advancedStats?.totalDamage) ||
            (Number(player.adr) || 0) * playerRounds
          : (Number(player.adr) || 0) * playerRounds;

      totals.totalDamage += playerDamage;
      totals.playerRounds += playerRounds;
      totals.kastNumerator += Number(player.advancedStats?.kastRounds) || 0;
      totals.kastDenominator += Number(player.advancedStats?.roundsPlayed) || 0;
    });
    totals.openingKills += team.openingKills || 0;
    totals.openingDuels += team.openingDuels || 0;
    totals.trades += team.trades || 0;
    totals.clutches += team.clutches || 0;
    totals.plants += team.plants || 0;
    totals.defuses += team.defuses || 0;
    totals.postPlantWins += team.postPlantWins || 0;
    totals.postPlantRounds += team.postPlantRounds || 0;
    totals.pistolWins += team.pistolWins || 0;
    totals.pistolRounds += team.pistolRounds || 0;
    totals.ctWins += team.ctWins || 0;
    totals.tWins += team.tWins || 0;
  });

  const roundsPlayed = totals.roundsWon + totals.roundsLost;

  return {
    ...totals,
    name: teamName,
    winRate: totals.matches === 0 ? 0 : (totals.wins / totals.matches) * 100,
    roundWinRate: roundsPlayed === 0 ? 0 : (totals.roundsWon / roundsPlayed) * 100,
    kd: totals.deaths === 0 ? totals.kills : totals.kills / totals.deaths,
    adr: totals.playerRounds === 0 ? 0 : totals.totalDamage / totals.playerRounds,
    kast:
      totals.kastDenominator === 0
        ? 0
        : (totals.kastNumerator / totals.kastDenominator) * 100,
    openingSuccess:
      totals.openingDuels === 0
        ? 0
        : (totals.openingKills / totals.openingDuels) * 100,
    postPlantConversion:
      totals.postPlantRounds === 0
        ? 0
        : (totals.postPlantWins / totals.postPlantRounds) * 100,
    pistolWinRate:
      totals.pistolRounds === 0
        ? 0
        : (totals.pistolWins / totals.pistolRounds) * 100,
  };
}

export function summarizeMatch(savedMatch) {
  if (!savedMatch) return null;
  const match = savedMatch.match || savedMatch;
  const teams = getTeamComparison(match);
  const players = match.players || [];
  let ratingTotal = 0;
  let ratingCount = 0;

  players.forEach((player) => {
    const raw = calculatePlayerStats(match, player);
    const finalStats = finalizePlayerStats(raw, Number(player.adr) || 0, 1);
    const rating = Number(finalStats.playerRating);
    if (Number.isFinite(rating)) {
      ratingTotal += rating;
      ratingCount += 1;
    }
  });

  return {
    id: savedMatch.id,
    name: savedMatch.matchName || match.matchName || "Untitled Match",
    map: savedMatch.map || match.map || "",
    score: `${savedMatch.team1Score ?? teams[0]?.roundsWon ?? 0}-${savedMatch.team2Score ?? teams[1]?.roundsWon ?? 0}`,
    teams: `${match.teams?.[0]?.name || "Team 1"} vs ${match.teams?.[1]?.name || "Team 2"}`,
    rounds: (match.rounds || []).filter((round) => round.winnerTeamId).length,
    kills: teams.reduce((sum, team) => sum + (team.kills || 0), 0),
    adr:
      teams.length === 0
        ? 0
        : teams.reduce((sum, team) => sum + (Number(team.adr) || 0), 0) / teams.length,
    kast:
      teams.length === 0
        ? 0
        : teams.reduce((sum, team) => sum + (Number(team.kast) || 0), 0) / teams.length,
    rating: ratingCount === 0 ? 0 : ratingTotal / ratingCount,
    openingKills: teams.reduce((sum, team) => sum + (team.openingKills || 0), 0),
    trades: teams.reduce((sum, team) => sum + (team.trades || 0), 0),
    clutches: teams.reduce((sum, team) => sum + (team.clutches || 0), 0),
    plants: teams.reduce((sum, team) => sum + (team.plants || 0), 0),
    aces: players.reduce(
      (sum, player) => sum + (Number(player.advancedStats?.multiKills?.five) || 0),
      0
    ),
  };
}
