import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "./playerStats.js";
import { getPlayerIdentityFields } from "./playerIdentity.js";

export function getCanonicalPlayerKey(player) {
  return String(player?.name || "")
    .trim()
    .toLowerCase();
}

export function buildPlayerCareerLeaderboard(matchHistory = []) {
  const playerTotals = {};

  (matchHistory || []).forEach((savedMatch) => {
    const completedMatch = savedMatch?.match || savedMatch;

    if (
      !completedMatch?.players ||
      !completedMatch?.rounds
    ) {
      return;
    }

    let matchMvpKey = "";
    let highestMatchRating = -Infinity;

    completedMatch.players.forEach((player) => {
      const rawStats = calculatePlayerStats(
        completedMatch,
        player
      );

      const finalStats = finalizePlayerStats(
        rawStats,
        Number(player.adr) || 0,
        1
      );

      const rating =
        finalStats.playerRating === "N/A"
          ? null
          : Number(finalStats.playerRating);

      if (
        rating !== null &&
        Number.isFinite(rating) &&
        rating > highestMatchRating
      ) {
        highestMatchRating = rating;
        matchMvpKey = getCanonicalPlayerKey(player);
      }
    });

    completedMatch.players.forEach((player) => {
      const playerKey = getCanonicalPlayerKey(player);
      if (!playerKey) return;

      if (!playerTotals[playerKey]) {
        const teamName = completedMatch.teams?.find((team) => team.id === player.teamId)?.name || "";
        playerTotals[playerKey] = {
          key: playerKey,
          name: player.name,
          ...getPlayerIdentityFields(player),
          teamName,
          matches: 0,
          kills: 0,
          assists: 0,
          deaths: 0,
          adrTotal: 0,
          adrMatches: 0,
          ratingTotal: 0,
          ratingMatches: 0,
          mvps: 0,
          roundsPlayed: 0,
          kastRounds: 0,
          totalDamage: 0,
          trackedMatches: 0,
          openingKills: 0,
          openingDeaths: 0,
          openingRoundWins: 0,
          tradeKills: 0,
          tradedDeaths: 0,
          clutchesWon: 0,
          clutchAttempts: 0,
          fourKillRounds: 0,
          aces: 0,
          bombPlants: 0,
          bombDefuses: 0,
        };
      }

      const totals = playerTotals[playerKey];
      totals.teamName = completedMatch.teams?.find((team) => team.id === player.teamId)?.name || totals.teamName;
      totals.matches += 1;

      const rawStats = calculatePlayerStats(
        completedMatch,
        player
      );

      totals.kills += Number(rawStats.totalKills) || 0;
      totals.assists += Number(rawStats.totalAssists) || 0;
      totals.deaths += Number(rawStats.totalDeaths) || 0;
      totals.roundsPlayed += Number(rawStats.roundsPlayed) || 0;
      totals.kastRounds += Number(rawStats.kasRounds) || 0;

      if (
        player.adr !== "" &&
        player.adr !== null &&
        player.adr !== undefined
      ) {
        totals.adrTotal += Number(player.adr) || 0;
        totals.adrMatches += 1;
      }

      const finalStats = finalizePlayerStats(
        rawStats,
        Number(player.adr) || 0,
        1
      );

      if (finalStats.playerRating !== "N/A") {
        const rating = Number(finalStats.playerRating);
        if (Number.isFinite(rating)) {
          totals.ratingTotal += rating;
          totals.ratingMatches += 1;
        }
      }

      if (finalStats.isLogTracked) {
        totals.trackedMatches += 1;
        totals.totalDamage += Number(player.advancedStats?.totalDamage) || 0;
        totals.openingKills += finalStats.openingKills || 0;
        totals.openingDeaths += finalStats.openingDeaths || 0;
        totals.openingRoundWins += finalStats.openingRoundWins || 0;
        totals.tradeKills += finalStats.tradeKills || 0;
        totals.tradedDeaths += finalStats.tradedDeaths || 0;
        totals.clutchesWon += finalStats.clutchesWon || 0;
        totals.clutchAttempts += finalStats.clutchAttempts || 0;
        totals.fourKillRounds += finalStats.fourKillRounds || 0;
        totals.aces += finalStats.fiveKillRounds || 0;
        totals.bombPlants += finalStats.bombPlants || 0;
        totals.bombDefuses += finalStats.bombDefuses || 0;
      }

      if (playerKey === matchMvpKey) {
        totals.mvps += 1;
      }
    });
  });

  return Object.values(playerTotals).map((player) => {
    const kdRatio =
      player.deaths === 0
        ? player.kills
        : player.kills / player.deaths;

    const averageAdr =
      player.trackedMatches === player.matches &&
      player.roundsPlayed > 0
        ? player.totalDamage / player.roundsPlayed
        : player.adrMatches === 0
          ? 0
          : player.adrTotal / player.adrMatches;

    const kast =
      player.roundsPlayed === 0
        ? 0
        : (player.kastRounds / player.roundsPlayed) * 100;

    const openingDuels =
      player.openingKills + player.openingDeaths;

    const openingSuccess =
      openingDuels === 0
        ? 0
        : (player.openingKills / openingDuels) * 100;

    const openingConversion =
      player.openingKills === 0
        ? 0
        : (player.openingRoundWins / player.openingKills) * 100;

    const averageRating =
      player.ratingMatches === 0
        ? 0
        : player.ratingTotal / player.ratingMatches;

    return {
      ...player,
      kdRatio,
      kd: kdRatio,
      averageAdr,
      averageRating,
      rating: averageRating,
      kast,
      openingSuccess,
      openingConversion,
    };
  });
}
