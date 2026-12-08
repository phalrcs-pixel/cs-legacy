import { isQuarantinedMatch } from "./matchDataQuality.js";
import { sortMatchesChronologically } from "./matchOrdering.js";

export const TEAM_RATING_VERSION = 27;
export const STARTING_RATING = 50;
export const MINIMUM_RATING = 0;
export const MAXIMUM_RATING = 100;
export const EXPECTATION_SPREAD = 16;
export const PROVISIONAL_RATING_EVENTS = 5;

export const TEAM_RATING_SETTINGS = Object.freeze({
  version: TEAM_RATING_VERSION,
  startingRating: STARTING_RATING,
  minimumRating: MINIMUM_RATING,
  maximumRating: MAXIMUM_RATING,
  expectationSpread: EXPECTATION_SPREAD,
  provisionalRatingEvents: PROVISIONAL_RATING_EVENTS,
  kFactors: Object.freeze({
    provisional: 9,
    developing: 6.75,
    established: 4.5,
  }),
  seriesMultipliers: Object.freeze({
    bo1: 0.5,
    bo3: 1,
    bo5: 1,
    bo7: 1,
  }),
  stageMultipliers: Object.freeze({
    regular: 1,
    group: 1,
    earlyPlayoff: 1.05,
    quarterfinal: 1.1,
    semifinal: 1.2,
    eliminationFinal: 1.25,
    championship: 1.5,
  }),
});

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function clampRating(value) {
  return Math.min(MAXIMUM_RATING, Math.max(MINIMUM_RATING, value));
}

function getSavedMatchScore(savedMatch, completedMatch, index) {
  return Number(
    index === 0
      ? savedMatch?.team1Score ?? completedMatch?.team1Score ?? 0
      : savedMatch?.team2Score ?? completedMatch?.team2Score ?? 0
  ) || 0;
}

function tournamentSeriesKey(savedMatch) {
  const tournamentId = String(savedMatch?.tournamentId || "").trim();
  if (!tournamentId) return "";

  // v18+ stores a stable series matchId so every map in a BO series collapses
  // into one rating result. Keep legacy fallbacks for older saved tournaments.
  const matchId = String(savedMatch?.tournamentMatch?.matchId || "").trim();
  if (matchId) {
    return `${tournamentId}::${matchId}`;
  }

  const roundIndex = savedMatch?.tournamentMatch?.roundIndex;
  const matchIndex = savedMatch?.tournamentMatch?.matchIndex;

  if (
    roundIndex === undefined ||
    roundIndex === null ||
    matchIndex === undefined ||
    matchIndex === null ||
    !Number.isInteger(Number(roundIndex)) ||
    !Number.isInteger(Number(matchIndex))
  ) {
    return "";
  }

  return `${tournamentId}::${Number(roundIndex)}::${Number(matchIndex)}`;
}

function savedSeriesBestOf(savedMatch) {
  const bestOfCandidate = Number(
    savedMatch?.seriesBestOf ??
      savedMatch?.bestOf ??
      savedMatch?.tournamentMatch?.seriesBestOf ??
      savedMatch?.tournamentMatch?.bestOf ??
      3
  );

  return (
    Number.isFinite(bestOfCandidate) && bestOfCandidate > 0
      ? Math.max(1, Math.floor(bestOfCandidate))
      : 3
  );
}

function requiredSeriesWins(savedMatch) {
  return Math.floor(savedSeriesBestOf(savedMatch) / 2) + 1;
}

function seriesRatingMultiplier(bestOf) {
  return Number(bestOf) === 1 ? TEAM_RATING_SETTINGS.seriesMultipliers.bo1 : 1;
}

function ratingK(team) {
  const events = Number(team?.ratingEvents) || 0;
  if (events < 5) return TEAM_RATING_SETTINGS.kFactors.provisional;
  if (events < 15) return TEAM_RATING_SETTINGS.kFactors.developing;
  return TEAM_RATING_SETTINGS.kFactors.established;
}

export function getExpectedWinProbability(rating, opponentRating) {
  return (
    1 /
    (1 +
      Math.pow(
        10,
        (Number(opponentRating) - Number(rating)) / EXPECTATION_SPREAD
      ))
  );
}

export function getTeamRatingBand(rating) {
  const value = Number(rating) || 0;
  if (value >= 90) return "All-Time";
  if (value >= 80) return "Legendary";
  if (value >= 70) return "Championship";
  if (value >= 60) return "Elite";
  if (value >= 52.5) return "Strong";
  if (value >= 47.5) return "Average";
  if (value >= 40) return "Below Average";
  if (value >= 30) return "Underdog";
  if (value >= 15) return "Struggling";
  return "Historic Low";
}

function stageMetadata(savedMatch) {
  const stageName = String(
    savedMatch?.tournamentRound ||
      savedMatch?.tournamentMatch?.stageName ||
      savedMatch?.tournamentMatch?.bracket ||
      ""
  ).trim();
  const lower = normalize(stageName);
  const bracket = normalize(savedMatch?.tournamentMatch?.bracket);
  const explicitChampionship = Boolean(savedMatch?.tournamentMatch?.isChampionship);
  const isChampionship =
    explicitChampionship ||
    lower === "final" ||
    lower === "grand final" ||
    lower.includes("grand final") ||
    bracket === "grand final";

  if (!savedMatch?.tournamentId) {
    return { label: "Regular Match", multiplier: 1, isChampionship: false };
  }

  if (isChampionship) {
    return {
      label: stageName || "Championship Final",
      multiplier: TEAM_RATING_SETTINGS.stageMultipliers.championship,
      isChampionship: true,
    };
  }

  if (lower.includes("winners final") || lower.includes("losers final")) {
    return {
      label: stageName || "Elimination Final",
      multiplier: TEAM_RATING_SETTINGS.stageMultipliers.eliminationFinal,
      isChampionship: false,
    };
  }

  if (lower.includes("semi")) {
    return {
      label: stageName || "Semifinal",
      multiplier: TEAM_RATING_SETTINGS.stageMultipliers.semifinal,
      isChampionship: false,
    };
  }

  if (lower.includes("quarter")) {
    return {
      label: stageName || "Quarterfinal",
      multiplier: TEAM_RATING_SETTINGS.stageMultipliers.quarterfinal,
      isChampionship: false,
    };
  }

  if (
    savedMatch?.tournamentMatch?.stageType === "group" ||
    lower.includes("group")
  ) {
    return {
      label: stageName || "Group Stage",
      multiplier: TEAM_RATING_SETTINGS.stageMultipliers.group,
      isChampionship: false,
    };
  }

  return {
    label: stageName || "Tournament Series",
    multiplier: TEAM_RATING_SETTINGS.stageMultipliers.earlyPlayoff,
    isChampionship: false,
  };
}

function standaloneQualityMultiplier(team1Score, team2Score) {
  const difference = Math.abs(Number(team1Score) - Number(team2Score));
  // A close map is 1.00x. A very decisive map can be worth up to 1.25x.
  return 1 + Math.min(difference / 16, 1) * 0.25;
}

function seriesQualityMultiplier(series, winnerKey, loserKey) {
  const winnerWins = series.wins.get(winnerKey) || 0;
  const loserWins = series.wins.get(loserKey) || 0;
  const seriesWinMargin = Math.max(0, winnerWins - loserWins);
  const winnerRounds = series.rounds.get(winnerKey) || 0;
  const loserRounds = series.rounds.get(loserKey) || 0;
  const positiveRoundMargin = Math.max(0, winnerRounds - loserRounds);

  const seriesScoreBonus = Math.min(seriesWinMargin, 3) * 0.08;
  const roundBonus = Math.min(positiveRoundMargin / 20, 1) * 0.15;

  return 1 + seriesScoreBonus + roundBonus;
}

function makeRatingEvent({
  team,
  opponent,
  before,
  after,
  expected,
  result,
  date,
  stage,
  qualityMultiplier,
  seriesMultiplier,
  kFactor,
  tournamentId,
  seriesKey,
  description,
}) {
  return {
    date: date || "",
    opponent: opponent?.name || "Opponent",
    before: Number(before.toFixed(1)),
    after: Number(after.toFixed(1)),
    change: Number((after - before).toFixed(1)),
    expectedWinProbability: Number((expected * 100).toFixed(1)),
    result,
    stage: stage.label,
    stageMultiplier: Number(stage.multiplier.toFixed(2)),
    qualityMultiplier: Number(qualityMultiplier.toFixed(2)),
    seriesMultiplier: Number(seriesMultiplier.toFixed(2)),
    kFactor: Number(kFactor.toFixed(2)),
    tournamentId: tournamentId || null,
    seriesKey: seriesKey || null,
    isChampionship: Boolean(stage.isChampionship),
    description,
    ratingBand: getTeamRatingBand(after),
  };
}

export function getUpsetLevelFromRatings(winnerRating, loserRating) {
  if (!(Number(winnerRating) < Number(loserRating))) return null;
  const chance = getExpectedWinProbability(winnerRating, loserRating);
  if (chance < 0.15) return "Massive Upset";
  if (chance < 0.25) return "Major Upset";
  if (chance < 0.4) return "Upset";
  return "Minor Upset";
}

export function calculateTeamElo(matchHistory = []) {
  const eventWeights = Object.fromEntries(matchHistory.filter(m=>m?.rankingPolicy?.version===2702 && m.tournamentId).map(m=>[m.tournamentId,m.rankingPolicy.weight]));
  const teamRatings = {};
  const tournamentSeries = new Map();

  const getTeam = (teamName) => {
    const key = normalize(teamName);
    if (!key) return null;

    if (!teamRatings[key]) {
      teamRatings[key] = {
        name: teamName,
        elo: STARTING_RATING,
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        eloChange: 0,
        ratingEvents: 0,
        championshipsWon: 0,
        peakElo: STARTING_RATING,
        lowestElo: STARTING_RATING,
        ratingHistory: [],
      };
    }

    return teamRatings[key];
  };

  const recordMapResult = (team1, team2, team1Score, team2Score) => {
    team1.matches += 1;
    team2.matches += 1;

    if (team1Score > team2Score) {
      team1.wins += 1;
      team2.losses += 1;
    } else if (team2Score > team1Score) {
      team2.wins += 1;
      team1.losses += 1;
    } else {
      team1.ties += 1;
      team2.ties += 1;
    }
  };

  const applyRatingResult = ({
    team1,
    team2,
    team1Result,
    team2Result,
    qualityMultiplier = 1,
    seriesMultiplier = 1,
    stage = { label: "Regular Match", multiplier: 1, isChampionship: false },
    date = "",
    tournamentId = null,
    seriesKey = null,
    description = "",
  }) => {
    const team1OldElo = team1.elo;
    const team2OldElo = team2.elo;
    const team1Expected = getExpectedWinProbability(team1OldElo, team2OldElo);
    const team2Expected = 1 - team1Expected;

    // Use a shared K so each result remains zero-sum. New teams still move
    // quickly because the effective K is the average experience of both teams.
    const kFactor = (ratingK(team1) + ratingK(team2)) / 2;
    const eventMultiplier = Math.max(0.5, qualityMultiplier) * stage.multiplier * seriesMultiplier * (eventWeights[tournamentId] ?? 1);
    const rawTeam1Change =
      kFactor * eventMultiplier * (team1Result - team1Expected);

    // Keep the rating pool conserved: whatever one team gains, the other loses.
    const maxTeam1Gain = MAXIMUM_RATING - team1OldElo;
    const maxTeam1Loss = team1OldElo - MINIMUM_RATING;
    const maxTeam2Gain = MAXIMUM_RATING - team2OldElo;
    const maxTeam2Loss = team2OldElo - MINIMUM_RATING;
    const boundedTeam1Change = Math.max(
      -Math.min(maxTeam1Loss, maxTeam2Gain),
      Math.min(rawTeam1Change, maxTeam1Gain, maxTeam2Loss)
    );

    team1.elo = clampRating(team1OldElo + boundedTeam1Change);
    team2.elo = clampRating(team2OldElo - boundedTeam1Change);
    team1.eloChange += team1.elo - team1OldElo;
    team2.eloChange += team2.elo - team2OldElo;
    team1.ratingEvents += 1;
    team2.ratingEvents += 1;

    if (stage.isChampionship) {
      if (team1Result > team2Result) team1.championshipsWon += 1;
      if (team2Result > team1Result) team2.championshipsWon += 1;
    }

    team1.peakElo = Math.max(team1.peakElo, team1.elo);
    team2.peakElo = Math.max(team2.peakElo, team2.elo);
    team1.lowestElo = Math.min(team1.lowestElo, team1.elo);
    team2.lowestElo = Math.min(team2.lowestElo, team2.elo);

    team1.ratingHistory.push(
      makeRatingEvent({
        team: team1,
        opponent: team2,
        before: team1OldElo,
        after: team1.elo,
        expected: team1Expected,
        result: team1Result,
        date,
        stage,
        qualityMultiplier,
        seriesMultiplier,
        kFactor,
        tournamentId,
        seriesKey,
        description,
      })
    );
    team2.ratingHistory.push(
      makeRatingEvent({
        team: team2,
        opponent: team1,
        before: team2OldElo,
        after: team2.elo,
        expected: team2Expected,
        result: team2Result,
        date,
        stage,
        qualityMultiplier,
        seriesMultiplier,
        kFactor,
        tournamentId,
        seriesKey,
        description,
      })
    );
  };

  sortMatchesChronologically(matchHistory).filter(m=>!isQuarantinedMatch(m)).forEach((savedMatch) => {
    const completedMatch = savedMatch?.match || savedMatch;

    if (!completedMatch?.teams || completedMatch.teams.length < 2) {
      return;
    }

    const team1Name = completedMatch.teams[0]?.name || savedMatch?.team1Name;
    const team2Name = completedMatch.teams[1]?.name || savedMatch?.team2Name;
    const team1 = getTeam(team1Name);
    const team2 = getTeam(team2Name);
    if (!team1 || !team2) return;

    const team1Score = getSavedMatchScore(savedMatch, completedMatch, 0);
    const team2Score = getSavedMatchScore(savedMatch, completedMatch, 1);
    recordMapResult(team1, team2, team1Score, team2Score);

    const seriesKey = tournamentSeriesKey(savedMatch);
    const stage = stageMetadata(savedMatch);

    if (!seriesKey) {
      let team1Result = 0.5;
      let team2Result = 0.5;
      if (team1Score > team2Score) {
        team1Result = 1;
        team2Result = 0;
      } else if (team2Score > team1Score) {
        team1Result = 0;
        team2Result = 1;
      }

      applyRatingResult({
        team1,
        team2,
        team1Result,
        team2Result,
        qualityMultiplier: standaloneQualityMultiplier(team1Score, team2Score),
        seriesMultiplier: TEAM_RATING_SETTINGS.seriesMultipliers.bo1,
        stage,
        date: savedMatch?.completedAt,
        description: `${team1Name} ${team1Score}-${team2Score} ${team2Name}`,
      });
      return;
    }

    let series = tournamentSeries.get(seriesKey);
    if (!series) {
      series = {
        applied: false,
        requiredWins: requiredSeriesWins(savedMatch),
        bestOf: savedSeriesBestOf(savedMatch),
        wins: new Map(),
        rounds: new Map(),
        names: new Map(),
        stage,
        tournamentId: savedMatch?.tournamentId || null,
        completedAt: savedMatch?.completedAt || "",
      };
      tournamentSeries.set(seriesKey, series);
    }

    const team1Key = normalize(team1Name);
    const team2Key = normalize(team2Name);
    series.names.set(team1Key, team1Name);
    series.names.set(team2Key, team2Name);
    series.rounds.set(team1Key, (series.rounds.get(team1Key) || 0) + team1Score);
    series.rounds.set(team2Key, (series.rounds.get(team2Key) || 0) + team2Score);
    series.completedAt = savedMatch?.completedAt || series.completedAt;
    if (stage.multiplier > series.stage.multiplier || stage.isChampionship) {
      series.stage = stage;
    }

    if (team1Score > team2Score) {
      series.wins.set(team1Key, (series.wins.get(team1Key) || 0) + 1);
    } else if (team2Score > team1Score) {
      series.wins.set(team2Key, (series.wins.get(team2Key) || 0) + 1);
    }

    if (series.applied) return;

    const team1SeriesWins = series.wins.get(team1Key) || 0;
    const team2SeriesWins = series.wins.get(team2Key) || 0;
    if (
      team1SeriesWins < series.requiredWins &&
      team2SeriesWins < series.requiredWins
    ) {
      return;
    }

    const team1Won = team1SeriesWins > team2SeriesWins;
    const winnerKey = team1Won ? team1Key : team2Key;
    const loserKey = team1Won ? team2Key : team1Key;
    const qualityMultiplier = seriesQualityMultiplier(series, winnerKey, loserKey);
    const description = `${team1Name} ${team1SeriesWins}-${team2SeriesWins} ${team2Name}`;

    // Tournament ratings move once when the BO series is decided. The final
    // carries a 1.50x championship multiplier, so winning the tournament is
    // worth materially more than an otherwise identical regular series.
    applyRatingResult({
      team1,
      team2,
      team1Result: team1Won ? 1 : 0,
      team2Result: team1Won ? 0 : 1,
      qualityMultiplier,
      seriesMultiplier: seriesRatingMultiplier(series.bestOf),
      stage: series.stage,
      date: series.completedAt,
      tournamentId: series.tournamentId,
      seriesKey,
      description,
    });
    series.applied = true;
  });

  return Object.values(teamRatings)
    .map((team) => ({
      ...team,
      elo: Number(team.elo.toFixed(1)),
      eloChange: Number(team.eloChange.toFixed(1)),
      peakElo: Number(team.peakElo.toFixed(1)),
      lowestElo: Number(team.lowestElo.toFixed(1)),
      provisional: team.ratingEvents < PROVISIONAL_RATING_EVENTS,
      ratingBand: getTeamRatingBand(team.elo),
      winPercentage:
        team.matches === 0 ? 0 : (team.wins / team.matches) * 100,
    }))
    .sort((teamA, teamB) => teamB.elo - teamA.elo || teamA.name.localeCompare(teamB.name));
}
