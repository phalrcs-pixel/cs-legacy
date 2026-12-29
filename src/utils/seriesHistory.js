import { rankingTimestamp } from "./rankingTime.js";
function text(value) {
  return String(value || "").trim();
}

function normalized(value) {
  return text(value).toLowerCase();
}

function completedTime(savedMatch) {
  const parsed = rankingTimestamp(savedMatch?.completedAt || savedMatch?.date);
  return Number.isFinite(parsed) ? parsed : 0;
}

function savedTeams(savedMatch) {
  return [
    text(savedMatch?.team1Name || savedMatch?.match?.teams?.[0]?.name),
    text(savedMatch?.team2Name || savedMatch?.match?.teams?.[1]?.name),
  ];
}

function stableSeriesKey(savedMatch) {
  const tournamentId = text(savedMatch?.tournamentId || savedMatch?.tournamentName);
  const matchId = text(savedMatch?.tournamentMatch?.matchId);
  if (tournamentId && matchId) return `series:${tournamentId}:${matchId}`;
  return `match:${text(savedMatch?.id)}`;
}

function seriesSignature(savedMatch) {
  const tournament = normalized(savedMatch?.tournamentName);
  const stage = normalized(savedMatch?.tournamentRound || savedMatch?.tournamentMatch?.stageName);
  const teams = savedTeams(savedMatch).map(normalized).sort();
  if (!tournament || !stage || teams.some((team) => !team)) return "";
  return [tournament, stage, ...teams].join("|");
}

function orientMap(savedMatch, team1Name, team2Name, index) {
  const [savedTeam1, savedTeam2] = savedTeams(savedMatch);
  const reversed = normalized(savedTeam1) === normalized(team2Name) && normalized(savedTeam2) === normalized(team1Name);
  const score1 = Number(savedMatch?.team1Score) || 0;
  const score2 = Number(savedMatch?.team2Score) || 0;
  const orientedScore1 = reversed ? score2 : score1;
  const orientedScore2 = reversed ? score1 : score2;
  return {
    gameNumber: Number(savedMatch?.tournamentMatch?.gameNumber) || index + 1,
    map: savedMatch?.map || savedMatch?.match?.map || "Unknown Map",
    team1Score: orientedScore1,
    team2Score: orientedScore2,
    winner: orientedScore1 === orientedScore2
      ? (savedMatch?.winnerName || "Tie")
      : orientedScore1 > orientedScore2 ? team1Name : team2Name,
    completedMatchId: savedMatch?.id,
  };
}

function savedMapFingerprint(savedMatch) {
  const [savedTeam1, savedTeam2] = savedTeams(savedMatch);
  const score1 = Number(savedMatch?.team1Score) || 0;
  const score2 = Number(savedMatch?.team2Score) || 0;
  const ordered = [
    { team: normalized(savedTeam1), score: score1 },
    { team: normalized(savedTeam2), score: score2 },
  ].sort((a, b) => a.team.localeCompare(b.team));
  return [
    normalized(savedMatch?.map || savedMatch?.match?.map),
    ordered[0].team,
    ordered[0].score,
    ordered[1].team,
    ordered[1].score,
  ].join("|");
}

function preferSeriesLinkedMatch(current, candidate) {
  const currentLinked = Boolean(current?.tournamentMatch?.matchId);
  const candidateLinked = Boolean(candidate?.tournamentMatch?.matchId);
  if (currentLinked !== candidateLinked) return candidateLinked ? candidate : current;
  const currentRounds = current?.match?.rounds?.filter((round) => round?.winnerTeamId).length || 0;
  const candidateRounds = candidate?.match?.rounds?.filter((round) => round?.winnerTeamId).length || 0;
  if (candidateRounds !== currentRounds) return candidateRounds > currentRounds ? candidate : current;
  return completedTime(candidate) >= completedTime(current) ? candidate : current;
}

function buildSeriesEntry(key, matches) {
  const uniqueSavedMaps = new Map();
  matches.forEach((match) => {
    const fingerprint = savedMapFingerprint(match);
    const previous = uniqueSavedMaps.get(fingerprint);
    uniqueSavedMaps.set(fingerprint, previous ? preferSeriesLinkedMatch(previous, match) : match);
  });
  const sorted = [...uniqueSavedMaps.values()].sort((a, b) => {
    const gameDifference = (Number(a?.tournamentMatch?.gameNumber) || 999) - (Number(b?.tournamentMatch?.gameNumber) || 999);
    return gameDifference || completedTime(a) - completedTime(b);
  });
  const uniqueGames = new Map();
  sorted.forEach((match, index) => {
    const gameNumber = Number(match?.tournamentMatch?.gameNumber);
    const gameKey = Number.isFinite(gameNumber) && gameNumber > 0
      ? "game:" + gameNumber
      : "saved:" + (text(match?.id) || index);
    const previous = uniqueGames.get(gameKey);
    const previousRounds = previous?.match?.rounds?.filter((round) => round?.winnerTeamId).length || 0;
    const currentRounds = match?.match?.rounds?.filter((round) => round?.winnerTeamId).length || 0;
    if (!previous || currentRounds > previousRounds || (currentRounds === previousRounds && completedTime(match) >= completedTime(previous))) {
      uniqueGames.set(gameKey, match);
    }
  });
  const orderedCandidates = [...uniqueGames.values()].sort((a, b) => {
    const gameDifference = (Number(a?.tournamentMatch?.gameNumber) || 999) - (Number(b?.tournamentMatch?.gameNumber) || 999);
    return gameDifference || completedTime(a) - completedTime(b);
  });
  const firstCandidate = orderedCandidates[0];
  const bestOf = Math.max(
    1,
    ...orderedCandidates.map((match) => Number(match?.seriesBestOf || match?.tournamentMatch?.seriesBestOf) || 1)
  );
  const requiredWins = Math.floor(bestOf / 2) + 1;
  const [candidateTeam1, candidateTeam2] = savedTeams(firstCandidate);
  let candidateTeam1Wins = 0;
  let candidateTeam2Wins = 0;
  const ordered = [];
  for (const match of orderedCandidates) {
    if (candidateTeam1Wins >= requiredWins || candidateTeam2Wins >= requiredWins) break;
    ordered.push(match);
    const oriented = orientMap(match, candidateTeam1, candidateTeam2, ordered.length - 1);
    if (normalized(oriented.winner) === normalized(candidateTeam1)) candidateTeam1Wins += 1;
    if (normalized(oriented.winner) === normalized(candidateTeam2)) candidateTeam2Wins += 1;
  }
  const first = ordered[0];
  const latest = ordered[ordered.length - 1];
  const [team1Name, team2Name] = savedTeams(first);
  const games = ordered.map((match, index) => orientMap(match, team1Name, team2Name, index));
  let team1SeriesWins = 0;
  let team2SeriesWins = 0;
  games.forEach((game) => {
    if (normalized(game.winner) === normalized(team1Name)) team1SeriesWins += 1;
    if (normalized(game.winner) === normalized(team2Name)) team2SeriesWins += 1;
  });
  const winner = team1SeriesWins >= requiredWins
    ? { name: team1Name }
    : team2SeriesWins >= requiredWins ? { name: team2Name } : null;
  const vetoSnapshot = orderedCandidates
    .map((match) => match?.tournamentMatch?.seriesVeto)
    .find((veto) => Array.isArray(veto?.selectedMaps) && veto.selectedMaps.length) || null;
  const series = {
    id: text(first?.tournamentMatch?.matchId) || key,
    tournamentId: text(first?.tournamentId),
    team1: { id: first?.match?.teams?.[0]?.databaseTeamId, name: team1Name },
    team2: { id: first?.match?.teams?.[1]?.databaseTeamId, name: team2Name },
    bestOf,
    team1SeriesWins,
    team2SeriesWins,
    winner,
    roundName: first?.tournamentRound || first?.tournamentMatch?.stageName || "",
    games,
    veto: vetoSnapshot ? structuredClone(vetoSnapshot) : null,
  };
  return {
    kind: "series",
    key,
    id: key,
    bestOf,
    matches: ordered,
    series,
    team1Name,
    team2Name,
    team1Score: team1SeriesWins,
    team2Score: team2SeriesWins,
    winnerName: winner?.name || "",
    tournamentName: first?.tournamentName || "",
    tournamentRound: series.roundName,
    completedAt: latest?.completedAt || first?.completedAt,
    maps: games.map((game) => game.map),
    players: [...new Set(ordered.flatMap((match) => (match?.match?.players || []).map((player) => player.name)))],
    favorite: ordered.some((match) => match.favorite),
  };
}

export function buildMatchHistoryEntries(matchHistory) {
  const savedMatches = Array.isArray(matchHistory) ? matchHistory : [];
  const linkedSeriesBySignature = new Map();
  savedMatches.forEach((savedMatch) => {
    const key = stableSeriesKey(savedMatch);
    if (!key.startsWith("series:")) return;
    const signature = seriesSignature(savedMatch);
    if (!signature) return;
    const keys = linkedSeriesBySignature.get(signature) || new Set();
    keys.add(key);
    linkedSeriesBySignature.set(signature, keys);
  });
  const groups = new Map();
  savedMatches.forEach((savedMatch) => {
    let key = stableSeriesKey(savedMatch);
    if (!key.startsWith("series:")) {
      const matchingSeries = linkedSeriesBySignature.get(seriesSignature(savedMatch));
      if (matchingSeries?.size === 1) key = [...matchingSeries][0];
      if (!matchingSeries?.size) {
        const savedName = normalized(savedMatch?.matchName || savedMatch?.match?.matchName).replace(/[·-]+/g, " ").replace(/\s+/g, " ");
        const savedTeamPair = savedTeams(savedMatch).map(normalized).sort().join("|");
        const nameMatches = [];
        linkedSeriesBySignature.forEach((seriesKeys, signature) => {
          const [tournament, stage, team1, team2] = signature.split("|");
          if (
            seriesKeys.size === 1 &&
            savedTeamPair === [team1, team2].sort().join("|") &&
            savedName.includes(tournament) &&
            savedName.includes(stage.replace(/[·-]+/g, " ").replace(/\s+/g, " "))
          ) {
            nameMatches.push([...seriesKeys][0]);
          }
        });
        if (nameMatches.length === 1) key = nameMatches[0];
      }
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(savedMatch);
  });
  return [...groups.entries()].map(([key, matches]) => {
    if (!key.startsWith("series:")) return { kind: "match", key, id: key, savedMatch: matches[0], completedAt: matches[0]?.completedAt };
    return buildSeriesEntry(key, matches);
  });
}
