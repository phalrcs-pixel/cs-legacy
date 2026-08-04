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
    const stats =
      round.playerStats[player.id];

    if (!stats) {
      return;
    }

    const cumulativeKills =
      Number(stats.kills) || 0;

    const cumulativeAssists =
      Number(stats.assists) || 0;

    const cumulativeDeaths =
      Number(stats.deaths) || 0;

    const roundKills =
      cumulativeKills - previousKills;

    const roundAssists =
      cumulativeAssists - previousAssists;

    const roundDeaths =
      cumulativeDeaths - previousDeaths;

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

    if (roundKills === 5) {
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
  } = rawStats;

  const kasPercentage =
    roundsPlayed === 0
      ? 0
      : Math.round(
          (kasRounds / roundsPlayed) *
            100
        );

  let kdRatio = 0;

  if (
    totalKills > 0 &&
    totalDeaths === 0
  ) {
    kdRatio = totalKills;
  } else if (totalKills > 0) {
    kdRatio = (
      totalKills / totalDeaths
    ).toFixed(2);
  }

  const killsPerRound =
    roundsPlayed === 0
      ? 0
      : totalKills / roundsPlayed;

  const assistsPerRound =
    roundsPlayed === 0
      ? 0
      : totalAssists / roundsPlayed;

const survivalRate =
  roundsPlayed === 0
    ? 0
    : Math.max(
        0,
        (roundsPlayed - totalDeaths) /
          roundsPlayed
      );

const kasRate =
  roundsPlayed === 0
    ? 0
    : kasRounds / roundsPlayed;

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

const normalizedPerformance =
  killsPerRound * 0.45 / 0.7 +
  assistsPerRound * 0.1 / 0.2 +
  survivalRate * 0.15 / 0.35 +
  kasRate * 0.2 / 0.75 +
  adr * 0.1 / 75;

const rawRating =
  1 +
  (normalizedPerformance - 1) *
    1.25 +
  multiKillImpact;

const playerRating =
  roundsPlayed === 0
    ? "N/A"
    : Math.max(
        0.1,
        rawRating
      ).toFixed(2);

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
  };
}