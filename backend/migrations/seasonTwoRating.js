import { RATING_VERSION } from "../../shared/statEngine/rating3.js";
import { SEASON_TWO_RATINGS } from "./seasonTwoRatings.js";

// The saved matches do not hold purchases or damage order, so these ratings
// were read from the original server logs with the live parser.
export const SEASON_TWO_RATING_MARKER = "seasonTwoRating261223";

export function applySavedRatings(savedMatch, ratings = SEASON_TWO_RATINGS) {
  const match = savedMatch?.match;
  const saved = ratings[savedMatch?.id];
  if (!saved) return { status: "no-game-log" };
  if (!match?.players?.length || match.players.some((player) =>
    player.advancedStats?.source !== "csgo-log" || !saved[player.id])) return { status: "unsupported" };
  if (match.players.every((player) => player.advancedStats.rating3)) return { status: "already-rated" };
  return { status: "recalculated", savedMatch: { ...savedMatch, match: { ...match,
    players: match.players.map((player) => {
      const [rating, ct, t] = saved[player.id];
      return { ...player, advancedStats: { ...player.advancedStats, rating3: { version: RATING_VERSION, rating, ct, t } } };
    }),
  } } };
}
