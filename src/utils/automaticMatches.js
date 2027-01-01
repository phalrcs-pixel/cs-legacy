// Series that can be played now: an unfinished one first, then bracket order.
export function playableSeries(tournament) {
  if (!tournament || tournament.champion || tournament.status === "Completed") return [];
  return [
    ...(tournament.groupStage?.groups || []).flatMap((group) => (group.matches || []).map((series) => ({ series, stage: series.swissRound ? `${group.name}, round ${series.swissRound}` : group.name, ref: { stageType: "group", groupId: group.id, matchId: series.id } }))),
    ...(tournament.rounds || []).flatMap((round) => (round.matches || []).map((series) => ({ series, stage: round.name, ref: { stageType: "bracket", matchId: series.id } }))),
  ].filter(({ series }) => series.team1?.name && series.team2?.name && !series.winner && series.status !== "Completed" && (series.games || []).length < (series.bestOf || 3))
    .sort((a, b) => Boolean(b.series.games?.length) - Boolean(a.series.games?.length));
}

// Automatic matches finish one group or round completely before the next: group by group,
// then every bracket round in order. Within it, a series that was started goes first.
export function nextPlayableSeries(tournament) {
  const ready = playableSeries(tournament);
  const stages = [...(tournament?.groupStage?.groups || []), ...(tournament?.rounds || [])];
  const current = stages.find((stage) => (stage.matches || []).some((series) => !series.winner && series.status !== "Completed"));
  return ready.find(({ series }) => current?.matches.includes(series)) || null;
}

// The companion acts once for each request id.
export function createGameLaunch(teamOneSide = "") {
  return { id: crypto.randomUUID(), requestedAt: new Date().toISOString(), ...(teamOneSide ? { teamOneSide } : {}) };
}

// Why the companion cannot load a match now, or "" when it can.
export function gameControlProblem(status) {
  if (!status?.serviceAvailable) return "The companion app is not connected.";
  if (!status.gameControl) return "Update the companion app to let the site start matches in CS:GO.";
  if (!status.gameControl.enabled) return "Turn on \"Let the site start matches in CS:GO\" in the companion app.";
  return "";
}
