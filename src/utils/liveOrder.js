// The live match reaches the site from the companion and from an open Admin page. These keep the newest one.
const COMPANION_QUIET_MS = 6000;

// How far a match has come: rounds won, the round being played, its kills, and whether the bomb is down.
function progress(live) {
  const rounds = live?.match?.rounds || [], index = Number(live?.currentRoundIndex) || 0, round = rounds[index] || {};
  return [rounds.filter((item) => item.winnerTeamId).length, index, (round.killFeed || []).length, round.bomb?.planted ? 1 : 0];
}

// True for a copy that is behind what the companion sent a moment ago. Without a working companion, every correction counts.
export function isOlderLiveCopy(payload, known, now = Date.now()) {
  const current = known?.liveMatch;
  if (!current || current.source !== "desktop-companion" || payload.source === "desktop-companion") return false;
  if (current.sessionId !== payload.sessionId || current.status !== "live" || payload.status !== "live") return false;
  if (now - Date.parse(known.updatedAt) > COMPANION_QUIET_MS) return false;
  const mine = progress(payload), theirs = progress(current), different = mine.findIndex((value, index) => value !== theirs[index]);
  return different >= 0 && mine[different] < theirs[different];
}

// A page that asked just before a new message came gets its answer after it.
export const newerLive = (shown, next) => (shown?.liveMatch && next?.liveMatch && shown.liveMatch.sessionId === next.liveMatch.sessionId && Date.parse(next.updatedAt) < Date.parse(shown.updatedAt) ? shown : next);
