import { sameLiveMatchIdentity, sameRosterIdentity } from "./liveMatchIdentity.js";

function clean(value) {
  return String(value || "").trim().toLowerCase();
}

function sameMap(left, right) {
  const a = clean(left?.map);
  const b = clean(right?.map);
  return !a || !b || a === b;
}

export function bindCompanionLiveMatchToActiveSession(activeLive, incomingLive) {
  if (!activeLive?.match || !incomingLive?.match) {
    return { accepted: false, rebound: false, liveMatch: null, reason: "missing-match" };
  }

  const activeSessionId = String(activeLive.sessionId || activeLive.match.liveSessionToken || "").trim();
  const incomingSessionId = String(incomingLive.sessionId || incomingLive.match.liveSessionToken || "").trim();
  if (!activeSessionId) {
    return { accepted: false, rebound: false, liveMatch: null, reason: "missing-active-session" };
  }

  if (
    incomingSessionId === activeSessionId &&
    sameLiveMatchIdentity(incomingLive.match, activeLive.match)
  ) {
    return {
      accepted: true,
      rebound: false,
      reason: "exact-session",
      liveMatch: {
        ...incomingLive,
        sessionId: activeSessionId,
        match: { ...incomingLive.match, liveSessionToken: activeSessionId },
      },
    };
  }

  // Tournament/new-match handoffs can leave the desktop parser with a stale
  // session token for one heartbeat. Rebind only when the roster and map prove
  // that the parsed data belongs to the currently active match. A previous
  // match roster can never cross this guard.
  if (sameRosterIdentity(incomingLive.match, activeLive.match) && sameMap(incomingLive.match, activeLive.match)) {
    return {
      accepted: true,
      rebound: true,
      reason: "roster-map-rebind",
      liveMatch: {
        ...incomingLive,
        sessionId: activeSessionId,
        match: {
          ...incomingLive.match,
          liveSessionToken: activeSessionId,
          matchName: activeLive.match.matchName || incomingLive.match.matchName,
          map: activeLive.match.map || incomingLive.match.map,
        },
      },
    };
  }

  return { accepted: false, rebound: false, liveMatch: null, reason: "identity-mismatch" };
}

export function canonicalizeLivePayload(payload) {
  const sessionId = String(payload?.sessionId || payload?.match?.liveSessionToken || "").trim();
  if (!payload?.match || !sessionId) return payload;
  return {
    ...payload,
    sessionId,
    match: { ...payload.match, liveSessionToken: sessionId },
  };
}
