import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { getCanonicalPlayerKey } from "./playerCareerStats.js";

// Careers, seasons and events rate a player by the average of their map
// ratings. Series use the same rule so every page agrees.
export function averageMapRating(ratings) {
  const valid = ratings.filter((rating) => rating !== "N/A" && rating !== null && rating !== undefined && rating !== "")
    .map(Number).filter(Number.isFinite);
  return valid.length ? valid.reduce((sum, rating) => sum + rating, 0) / valid.length : null;
}

// Highest average map rating; more kills breaks a tie.
export function getSeriesMvp(savedMatches = []) {
  const totals = new Map();
  savedMatches.forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    (match?.players || []).forEach((player) => {
      const stats = finalizePlayerStats(calculatePlayerStats(match, player), Number(player.adr) || 0, 1);
      const key = getCanonicalPlayerKey(player);
      const total = totals.get(key) || { player, ratings: [], kills: 0 };
      total.ratings.push(stats.playerRating);
      total.kills += Number(stats.totalKills) || 0;
      totals.set(key, total);
    });
  });
  return [...totals.values()]
    .map(({ ratings, ...total }) => ({ ...total, rating: averageMapRating(ratings) }))
    .filter((total) => total.rating !== null)
    .sort((a, b) => b.rating - a.rating || b.kills - a.kills)[0] || null;
}
