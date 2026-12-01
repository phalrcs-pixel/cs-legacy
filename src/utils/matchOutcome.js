function norm(value) {
  return String(value || "").trim().toLowerCase();
}

export function getSavedMatchTeamOutcome(savedMatch, { teamId = "", teamName = "" } = {}) {
  const completedMatch = savedMatch?.match || savedMatch;
  const teams = completedMatch?.teams || [];
  if (teams.length < 2) return null;

  const normalizedId = String(teamId || "");
  const normalizedName = norm(teamName);
  const teamIndex = teams.findIndex((team) =>
    (normalizedId && String(team?.id || "") === normalizedId) ||
    (normalizedName && norm(team?.name) === normalizedName)
  );
  if (teamIndex < 0 || teamIndex > 1) return null;

  const team1Score = Number(
    savedMatch?.team1Score ?? completedMatch?.team1Score ?? teams[0]?.score ?? 0
  );
  const team2Score = Number(
    savedMatch?.team2Score ?? completedMatch?.team2Score ?? teams[1]?.score ?? 0
  );
  const selectedTeamScore = teamIndex === 0 ? team1Score : team2Score;
  const opponentScore = teamIndex === 0 ? team2Score : team1Score;
  const result = selectedTeamScore > opponentScore
    ? "Win"
    : selectedTeamScore < opponentScore
      ? "Loss"
      : "Tie";

  return {
    result,
    teamIndex,
    opponentIndex: teamIndex === 0 ? 1 : 0,
    team1Score,
    team2Score,
    selectedTeamScore,
    opponentScore,
  };
}
