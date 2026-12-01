function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function numericScore(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getEmbeddedScore(savedMatch) {
  const rounds = Array.isArray(savedMatch?.match?.rounds)
    ? savedMatch.match.rounds
    : [];

  return {
    team1: rounds.filter((round) => round?.winnerTeamId === "team-1").length,
    team2: rounds.filter((round) => round?.winnerTeamId === "team-2").length,
  };
}

function getSavedScores(savedMatch) {
  const embedded = getEmbeddedScore(savedMatch);
  return {
    team1: numericScore(savedMatch?.team1Score) ?? embedded.team1,
    team2: numericScore(savedMatch?.team2Score) ?? embedded.team2,
  };
}

function getSavedTeams(savedMatch) {
  return {
    team1: savedMatch?.team1Name || savedMatch?.match?.teams?.[0]?.name || "",
    team2: savedMatch?.team2Name || savedMatch?.match?.teams?.[1]?.name || "",
  };
}

function gameNumberMatches(savedMatch, game) {
  const expected = Number(game?.gameNumber) || 1;
  const stored = Number(savedMatch?.tournamentMatch?.gameNumber);
  return !Number.isFinite(stored) || stored <= 0 || stored === expected;
}

export function savedMatchMatchesSeriesGame(savedMatch, selectedSeries, game) {
  if (!savedMatch || !selectedSeries || !game) return false;

  const completedMatchId = String(game?.completedMatchId || "").trim();
  if (completedMatchId && String(savedMatch?.id || "").trim() === completedMatchId) {
    return true;
  }

  const expectedTournamentId = String(
    selectedSeries?.tournamentId || selectedSeries?.sourceRef?.tournamentId || ""
  ).trim();
  const storedTournamentId = String(savedMatch?.tournamentId || "").trim();
  if (expectedTournamentId && storedTournamentId && expectedTournamentId !== storedTournamentId) {
    return false;
  }

  const expectedTeam1 = normalizeText(selectedSeries?.team1?.name);
  const expectedTeam2 = normalizeText(selectedSeries?.team2?.name);
  if (!expectedTeam1 || !expectedTeam2) return false;

  const { team1, team2 } = getSavedTeams(savedMatch);
  const savedTeam1 = normalizeText(team1);
  const savedTeam2 = normalizeText(team2);
  const directOrder = savedTeam1 === expectedTeam1 && savedTeam2 === expectedTeam2;
  const reverseOrder = savedTeam1 === expectedTeam2 && savedTeam2 === expectedTeam1;
  if (!directOrder && !reverseOrder) return false;

  const savedMap = normalizeText(savedMatch?.map || savedMatch?.match?.map);
  const expectedMap = normalizeText(game?.map);
  if (savedMap && expectedMap && savedMap !== expectedMap) return false;

  const expectedRound = normalizeText(selectedSeries?.roundName);
  const savedRound = normalizeText(savedMatch?.tournamentRound || savedMatch?.tournamentMatch?.stageName);
  if (expectedRound && savedRound && expectedRound !== savedRound) return false;

  const mapNumber = Number(game?.gameNumber) || 1;
  const savedGameNumber = Number(savedMatch?.tournamentMatch?.gameNumber);
  if (Number.isFinite(savedGameNumber) && savedGameNumber > 0 && savedGameNumber !== mapNumber) {
    return false;
  }

  // Bracket/group series ids are intentionally reused by the tournament engine
  // (for example "group-playoff-round-2-match-1"). They are only unique inside
  // a tournament, so never accept a match solely because matchId/gameNumber match.
  // Team/map/round/tournament checks above must also agree.
  const seriesId = String(selectedSeries?.id || "").trim();
  const storedSeriesId = String(savedMatch?.tournamentMatch?.matchId || "").trim();
  if (seriesId && storedSeriesId && seriesId === storedSeriesId && gameNumberMatches(savedMatch, game)) {
    return true;
  }

  const savedScores = getSavedScores(savedMatch);
  const expectedScore1 = numericScore(game?.team1Score) ?? 0;
  const expectedScore2 = numericScore(game?.team2Score) ?? 0;
  const scoresMatch = directOrder
    ? savedScores.team1 === expectedScore1 && savedScores.team2 === expectedScore2
    : savedScores.team1 === expectedScore2 && savedScores.team2 === expectedScore1;
  if (!scoresMatch) return false;

  return true;
}

export function resolveSeriesGameMatch(matchHistory, selectedSeries, game) {
  const history = Array.isArray(matchHistory) ? matchHistory : [];
  return history.find((savedMatch) =>
    savedMatchMatchesSeriesGame(savedMatch, selectedSeries, game)
  ) || null;
}

export function findSeriesGameForSavedMatch(seriesGames, selectedSeries, savedMatch) {
  const games = Array.isArray(seriesGames) ? seriesGames : [];
  return games.find((game) =>
    savedMatchMatchesSeriesGame(savedMatch, selectedSeries, game)
  ) || null;
}
