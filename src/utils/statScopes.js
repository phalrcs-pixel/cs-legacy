function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function parsedTime(value) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : null;
}

export const STAGE_SCOPES = ["overall", "groups", "playoffs"];

export function getTournamentStageMetadata(savedMatch) {
  const stageType = normalize(savedMatch?.tournamentMatch?.stageType);
  const stageName = String(
    savedMatch?.tournamentRound ||
      savedMatch?.tournamentMatch?.stageName ||
      savedMatch?.tournamentMatch?.bracket ||
      ""
  ).trim();
  const lower = normalize(stageName);
  const hasTournament = Boolean(savedMatch?.tournamentId || savedMatch?.tournamentName || savedMatch?.tournamentMatch);

  const isGroup = stageType === "group" || lower.includes("group") || lower.includes("swiss stage");
  const isQuarterfinal = /quarter\s*-?\s*final|quarterfinal|\bqf\b/.test(lower);
  const isSemifinal = /semi\s*-?\s*final|semifinal|\bsf\b/.test(lower);
  const isChampionshipFinal = Boolean(savedMatch?.tournamentMatch?.isChampionship) ||
    lower === "final" ||
    lower === "grand final" ||
    lower.includes("grand final") ||
    lower.includes("championship final");
  const isPlayoff = hasTournament && !isGroup && (
    stageType === "bracket" ||
    isQuarterfinal ||
    isSemifinal ||
    isChampionshipFinal ||
    /playoff|round of \d+|winners|losers|elimination|final|bracket/.test(lower)
  );

  let detail = "other";
  if (isGroup) detail = "group";
  else if (isChampionshipFinal) detail = "final";
  else if (isSemifinal) detail = "semifinal";
  else if (isQuarterfinal) detail = "quarterfinal";
  else if (isPlayoff) detail = "playoffs";

  return {
    hasTournament,
    stageType,
    stageName,
    scope: isGroup ? "groups" : isPlayoff ? "playoffs" : "other",
    detail,
    isGroup,
    isPlayoff,
    isQuarterfinal,
    isSemifinal,
    isFinal: isChampionshipFinal,
  };
}

export function matchMatchesStageScope(savedMatch, scope = "overall") {
  if (scope === "overall") return true;
  const stage = getTournamentStageMetadata(savedMatch);
  if (scope === "groups") return stage.isGroup;
  if (scope === "playoffs") return stage.isPlayoff;
  if (scope === "quarterfinal") return stage.isQuarterfinal;
  if (scope === "semifinal") return stage.isSemifinal;
  if (scope === "final") return stage.isFinal;
  return false;
}

export function filterMatchesByStageScope(matchHistory = [], scope = "overall") {
  return (matchHistory || []).filter((savedMatch) => matchMatchesStageScope(savedMatch, scope));
}

export function getHistoricalPowerSnapshot(powerRankingSnapshots = [], completedAt = "") {
  const matchTime = parsedTime(completedAt);
  if (matchTime === null) return null;

  const eligible = (powerRankingSnapshots || [])
    .map((snapshot) => ({
      snapshot,
      timestamp: parsedTime(snapshot?.completedAt) ?? parsedTime(snapshot?.createdAt),
    }))
    .filter((entry) => entry.timestamp !== null && entry.timestamp <= matchTime)
    .sort((a, b) => b.timestamp - a.timestamp);

  return eligible[0]?.snapshot || null;
}

export function getTeamRankFromSnapshot(snapshot, team = {}) {
  if (!snapshot) return null;
  const teamId = String(team?.databaseTeamId || team?.teamId || team?.id || "").trim();
  const teamName = normalize(team?.name);

  const row = (snapshot.rankings || []).find((candidate) => {
    const candidateId = String(candidate?.teamId || candidate?.databaseTeamId || candidate?.id || "").trim();
    if (teamId && candidateId && candidateId === teamId) return true;
    return teamName && normalize(candidate?.name) === teamName;
  });

  const rank = Number(row?.rank);
  return Number.isFinite(rank) && rank > 0 ? rank : null;
}

export function getHistoricalOpponentRank(savedMatch, playerTeamId, playerTeamName, powerRankingSnapshots = []) {
  const completedMatch = savedMatch?.match || savedMatch;
  const opponent = (completedMatch?.teams || []).find((team) => {
    if (playerTeamId && team?.id === playerTeamId) return false;
    if (!playerTeamId && playerTeamName && normalize(team?.name) === normalize(playerTeamName)) return false;
    return true;
  });
  if (!opponent) return { rank: null, opponent: null, snapshot: null };

  const snapshot = getHistoricalPowerSnapshot(
    powerRankingSnapshots,
    savedMatch?.completedAt || completedMatch?.completedAt || ""
  );
  return {
    rank: getTeamRankFromSnapshot(snapshot, opponent),
    opponent,
    snapshot,
  };
}
