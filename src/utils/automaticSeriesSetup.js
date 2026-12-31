import { buildAutomaticVeto, buildManualVeto, getPredictionHistoryForSeries } from "./v21MatchIntelligence.js";
import { buildVetoSidePlan, flipDeciderSide, setOpponentSideChoice } from "./vetoSideSelection.js";
import { recoverSeriesVeto } from "./seriesVetoRecovery.js";

const missingSides = (entry) => !entry.ctStartTeamId || !entry.tStartTeamId;

// Chooses the side of every map that is still open: the recommended one for the team
// that did not pick the map, and a coin flip for the decider.
function fillSides(veto, series, history, random) {
  const { team1, team2 } = series;
  const played = (series.games || []).length;
  let next = { ...veto, sidePlan: buildVetoSidePlan({ veto, team1, team2, matchHistory: history, previousSidePlan: veto.sidePlan || [] }) };
  next.sidePlan.filter((entry) => entry.gameNumber > played && missingSides(entry)).forEach((entry) => {
    next = entry.method === "coin-flip"
      ? flipDeciderSide(next, entry.gameNumber, team1, team2, random)
      : setOpponentSideChoice(next, entry.gameNumber, entry.history?.recommendedSide || "CT", team1, team2);
  });
  return next;
}

function freshVeto(series, history) {
  const { team1, team2 } = series;
  const automatic = buildAutomaticVeto({
    matchHistory: history, team1, team2, bestOf: series.bestOf || 3,
    seedKey: series.id || `${team1?.name || "team1"}|${team2?.name || "team2"}`,
  });
  const played = (series.games || []).map((game) => game.map).filter(Boolean);
  if (!played.length) return automatic;
  // Maps that were already played stay first; the veto only fills what is left.
  const left = automatic.selectedMaps.filter((map) => !played.includes(map));
  return { ...buildManualVeto({ team1, team2, bestOf: series.bestOf || 3, selectedMaps: [...played, ...left] }), mode: "automatic" };
}

export function buildAutomaticSetup({ series, matchHistory = [], random = Math.random }) {
  const history = getPredictionHistoryForSeries(series, matchHistory);
  return fillSides(freshVeto(series, history), series, history, random);
}

// What a series needs before its next map can start. A veto or side that was already chosen is never replaced.
export function prepareSeriesVeto({ series, matchHistory = [], random = Math.random }) {
  const saved = recoverSeriesVeto({ series, matchHistory }).veto;
  const history = getPredictionHistoryForSeries(series, matchHistory);
  const veto = saved?.selectedMaps?.length ? saved : freshVeto(series, history);
  const nextGame = (series.games || []).length + 1;
  const side = (veto.sidePlan || []).find((entry) => Number(entry.gameNumber) === nextGame);
  return side && !missingSides(side) ? veto : fillSides(veto, series, history, random);
}
