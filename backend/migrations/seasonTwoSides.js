import { getCorrectedSideSplits, getCorrectedTeamSide } from "../../src/utils/sideStats.js";
import { recalculateSavedMatch } from "./seasonTwoStats.js";

// Older companions stored the last round before each swap (15, 33, 39...) on the
// next half's side. Pages already correct that when they show CT/T numbers; this
// makes the stored rounds and splits agree, and counts both deaths of a double trade.
export const SEASON_TWO_SIDES_MARKER = "seasonTwoSidesAndTrades261231";

function correctSides(match) {
  const teamOf = new Map(match.players.map((player) => [player.id, player.teamId]));
  return { ...match, rounds: match.rounds.map((round) => {
    // Rounds that were opened but never played keep what was logged.
    if (!round.winnerTeamId) return round;
    const side = (teamId) => getCorrectedTeamSide(match, round, teamId);
    return {
      ...round,
      teamSides: Object.fromEntries(match.teams.map(({ id }) => [id, side(id)])),
      playerRoundStats: Object.fromEntries(Object.entries(round.playerRoundStats || {}).map(([id, stats]) =>
        [id, { ...stats, side: stats.side && (side(teamOf.get(id)) || stats.side) }])),
    };
  }) };
}

export function correctSidesAndTrades(savedMatch) {
  const retraded = recalculateSavedMatch(savedMatch);
  if (retraded.status !== "recalculated") return retraded;
  const match = correctSides(retraded.savedMatch.match);
  // Never store a side the server's own round result contradicts.
  if (match.rounds.some((round) => round.winnerTeamId && round.winnerSide && round.teamSides[round.winnerTeamId] !== round.winnerSide)) {
    return { status: "sides-disagree" };
  }
  return { status: "recalculated", savedMatch: { ...retraded.savedMatch, match: { ...match,
    players: match.players.map((player) => {
      const splits = getCorrectedSideSplits(match, player);
      const merge = (side) => ({ ...player.advancedStats[side], ...splits[side] });
      return { ...player, advancedStats: { ...player.advancedStats, ct: merge("ct"), t: merge("t") } };
    }),
  } } };
}
