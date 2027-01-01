// The match Admin reopens after a refresh: one that is still live, or one that
// finished without being saved. A finished match already in Match History stays closed.
export function reopenableMatch(liveSnapshot, matchHistory) {
  const live = liveSnapshot?.liveMatch;
  if (!live?.match) return null;
  if (live.status === "completed") {
    const ids = [live.sessionId, live.match.liveSessionToken].map((id) => String(id || "").trim()).filter(Boolean);
    const saved = (matchHistory || []).some((item) => ids.includes(String(item?.id || "").trim()));
    if (saved || live.match.testMode || live.match.ratingProtected) return null;
  } else if (live.status !== "live") {
    return null;
  }
  return {
    match: live.match,
    currentRoundIndex: Number(live.currentRoundIndex) || 0,
    savedAt: liveSnapshot.updatedAt || live.updatedAt || "",
  };
}
