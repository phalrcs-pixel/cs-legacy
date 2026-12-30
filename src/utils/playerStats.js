export function calculatePlayerStats(
  currentMatch,
  player
) {
  let totalKills = 0;
  let totalAssists = 0;
  let totalDeaths = 0;
  let kasRounds = 0;
  let twoKillRounds = 0;
  let threeKillRounds = 0;
  let fourKillRounds = 0;
  let fiveKillRounds = 0;
  let roundsPlayed = 0;

  let previousKills = 0;
  let previousAssists = 0;
  let previousDeaths = 0;

  currentMatch.rounds.forEach((round) => {
    const stats = round.playerStats[player.id];

    if (!stats) {
      return;
    }

    const cumulativeKills = Number(stats.kills) || 0;
    const cumulativeAssists = Number(stats.assists) || 0;
    const cumulativeDeaths = Number(stats.deaths) || 0;

    const roundKills = cumulativeKills - previousKills;
    const roundAssists = cumulativeAssists - previousAssists;
    const roundDeaths = cumulativeDeaths - previousDeaths;

    totalKills += roundKills;
    totalAssists += roundAssists;
    totalDeaths += roundDeaths;

    roundsPlayed += 1;

    if (roundKills === 2) {
      twoKillRounds += 1;
    }

    if (roundKills === 3) {
      threeKillRounds += 1;
    }

    if (roundKills === 4) {
      fourKillRounds += 1;
    }

    if (roundKills >= 5) {
      fiveKillRounds += 1;
    }

    const earnedKas =
      roundKills > 0 ||
      roundAssists > 0 ||
      roundDeaths === 0;

    if (earnedKas) {
      kasRounds += 1;
    }

    previousKills = cumulativeKills;
    previousAssists = cumulativeAssists;
    previousDeaths = cumulativeDeaths;
  });

  const advanced = player.advancedStats;

  if (advanced?.source === "csgo-log") {
    kasRounds = Number(advanced.kastRounds) || 0;
    roundsPlayed = Number(advanced.roundsPlayed) || roundsPlayed;
    twoKillRounds = Number(advanced.multiKills?.two) || 0;
    threeKillRounds = Number(advanced.multiKills?.three) || 0;
    fourKillRounds = Number(advanced.multiKills?.four) || 0;
    fiveKillRounds = Number(advanced.multiKills?.five) || 0;
  }

  return {
    totalKills,
    totalAssists,
    totalDeaths,
    kasRounds,
    twoKillRounds,
    threeKillRounds,
    fourKillRounds,
    fiveKillRounds,
    roundsPlayed,
    openingKills: Number(advanced?.openingKills) || 0,
    openingDeaths: Number(advanced?.openingDeaths) || 0,
    openingRoundWins: Number(advanced?.openingRoundWins) || 0,
    openingSuccessPercentage: Number(advanced?.openingSuccessPercentage) || 0,
    openingRoundWinPercentage: Number(advanced?.openingRoundWinPercentage) || 0,
    tradeKills: Number(advanced?.tradeKills) || 0,
    tradedDeaths: Number(advanced?.tradedDeaths) || 0,
    clutchAttempts: Number(advanced?.clutchAttempts) || 0,
    clutchesWon: Number(advanced?.clutchesWon) || 0,
    ctSplit: advanced?.ct || null,
    tSplit: advanced?.t || null,
    weaponKills: advanced?.weaponKills || {},
    clutchDetails: advanced?.clutchDetails || [],
    bombPlants: Number(advanced?.bombPlants) || 0,
    bombDefuses: Number(advanced?.bombDefuses) || 0,
    isLogTracked: advanced?.source === "csgo-log",
    rating3: advanced?.rating3?.rating ?? null,
  };
}

export function finalizePlayerStats(
  rawStats,
  averageAdr,
  mapsPlayed
) {
  const {
    totalKills,
    totalAssists,
    totalDeaths,
    kasRounds,
    twoKillRounds,
    threeKillRounds,
    fourKillRounds,
    fiveKillRounds,
    roundsPlayed,
    openingKills = 0,
    openingDeaths = 0,
    openingRoundWins = 0,
    openingSuccessPercentage = 0,
    openingRoundWinPercentage = 0,
    tradeKills = 0,
    tradedDeaths = 0,
    clutchAttempts = 0,
    clutchesWon = 0,
    ctSplit = null,
    tSplit = null,
    weaponKills = {},
    clutchDetails = [],
    bombPlants = 0,
    bombDefuses = 0,
    isLogTracked = false,
    rating3 = null,
  } = rawStats;

  const kasPercentage =
    roundsPlayed === 0
      ? 0
      : Math.round((kasRounds / roundsPlayed) * 1000) / 10;

  let kdRatio = 0;

  if (totalKills > 0 && totalDeaths === 0) {
    kdRatio = totalKills;
  } else if (totalKills > 0) {
    kdRatio = (totalKills / totalDeaths).toFixed(2);
  }

  const killsPerRound =
    roundsPlayed === 0 ? 0 : totalKills / roundsPlayed;

  const assistsPerRound =
    roundsPlayed === 0 ? 0 : totalAssists / roundsPlayed;

  const survivalRate =
    roundsPlayed === 0
      ? 0
      : Math.max(
          0,
          (roundsPlayed - totalDeaths) / roundsPlayed
        );

  const kasRate =
    roundsPlayed === 0 ? 0 : kasRounds / roundsPlayed;

  const multiKillImpact =
    roundsPlayed === 0
      ? 0
      : (
          twoKillRounds * 0.15 +
          threeKillRounds * 0.3 +
          fourKillRounds * 0.5 +
          fiveKillRounds * 0.75
        ) / roundsPlayed;

  const adr = Number(averageAdr) || 0;

  // V22.9.4: opening impact uses opening differential per round so volume
  // and efficiency both matter. An even opening record is neutral (1.0);
  // +/-0.10 opening differential per round reaches the 0..2 clamp.
  const openingDifferentialPerRound =
    roundsPlayed === 0
      ? 0
      : (openingKills - openingDeaths) / roundsPlayed;

  const openingImpact = Math.max(
    0,
    Math.min(2, 1 + openingDifferentialPerRound / 0.10)
  );

  const normalizedPerformance =
    killsPerRound * 0.40 / 0.7 +
    assistsPerRound * 0.10 / 0.2 +
    survivalRate * 0.15 / 0.35 +
    kasRate * 0.20 / 0.75 +
    adr * 0.10 / 75 +
    openingImpact * 0.05;

  // Keep the V22.9.3 calibration: centered multi-kill impact avoids a
  // permanent positive-only bonus while preserving exceptional rounds.
  const rawRating =
    1 +
    (normalizedPerformance - 1) * 1.20 +
    (multiKillImpact - 0.03) * 0.80;

  const classicRating =
    roundsPlayed === 0
      ? "N/A"
      : Math.max(0.1, rawRating).toFixed(2);

  // Season 2 onward stores a 3.0-style rating with each map. Season 1 and maps
  // without a game log keep the original formula.
  const usesRating3 = roundsPlayed > 0 && Number.isFinite(rating3);
  const playerRating = usesRating3 ? Math.max(0, rating3).toFixed(2) : classicRating;

  return {
    totalKills,
    totalAssists,
    totalDeaths,
    averageAdr,
    kasRounds,
    kasPercentage,
    twoKillRounds,
    threeKillRounds,
    fourKillRounds,
    fiveKillRounds,
    roundsPlayed,
    mapsPlayed,
    kdRatio,
    playerRating,
    classicRating,
    usesRating3,
    openingKills,
    openingDeaths,
    openingRoundWins,
    openingSuccessPercentage,
    openingRoundWinPercentage,
    tradeKills,
    tradedDeaths,
    clutchAttempts,
    clutchesWon,
    ctSplit,
    tSplit,
    weaponKills,
    clutchDetails,
    bombPlants,
    bombDefuses,
    isLogTracked,
  };
}
