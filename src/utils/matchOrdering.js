import { rankingTimestamp } from "./rankingTime.js";
function parsedCompletedAt(savedMatch) {
  const value =
    savedMatch?.completedAt ??
    savedMatch?.match?.completedAt ??
    "";

  const timestamp = rankingTimestamp(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function sortMatchesChronologically(matchHistory = []) {
  return (matchHistory || [])
    .map((savedMatch, index) => ({
      savedMatch,
      index,
      timestamp: parsedCompletedAt(savedMatch),
    }))
    .sort((left, right) => {
      if (left.timestamp !== null && right.timestamp !== null) {
        if (left.timestamp !== right.timestamp) {
          return left.timestamp - right.timestamp;
        }
      } else if (left.timestamp !== null) {
        return -1;
      } else if (right.timestamp !== null) {
        return 1;
      }

      // Match history is stored newest-first. Reverse that order as a
      // deterministic fallback when older/legacy imports have no date.
      return right.index - left.index;
    })
    .map((entry) => entry.savedMatch);
}

export function sortMatchesNewestFirst(matchHistory = []) {
  return sortMatchesChronologically(matchHistory).reverse();
}
