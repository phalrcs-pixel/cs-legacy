import { useEffect, useMemo, useRef, useState } from "react";
import {
  getBackendLiveEventsUrl,
  getBackendLiveMatch,
} from "../services/backendClient";
import { SiteLinksContext } from "../components/SiteLinks.jsx";
import { buildSiteDirectory } from "../utils/siteLinks.js";
import { newerLive } from "../utils/liveOrder.js";
import { openSteadyEvents } from "../utils/steadyEvents.js";
import LiveBoard from "../site/LiveBoard.jsx";
import { MapPhoto } from "../site/parts.jsx";

function formatUpdatedAt(value) {
  if (!value) return "Waiting for update";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Waiting for update";
  return `Updated ${date.toLocaleTimeString()}`;
}

// The live page runs on its own, so it links the names in this match straight to the main site.
function liveLinks(match) {
  const directory = buildSiteDirectory({ matchHistory: [{ match }], tournament: match.tournamentName ? { name: match.tournamentName } : null });
  return {
    pattern: directory.pattern,
    resolve(type, value) {
      const item = directory.find(type, value);
      if (!item || type === "match") return null;
      return { href: type === "event" ? "/tournament" : `/${type}s/${encodeURIComponent(item)}` };
    },
    open: (type, { href }) => window.location.assign(href),
  };
}

function getCurrentRound(liveMatch) {
  const rounds = liveMatch?.match?.rounds || [];
  if (rounds.length === 0) return null;
  const requested = Number(liveMatch?.currentRoundIndex);
  const index = Number.isFinite(requested)
    ? Math.max(0, Math.min(rounds.length - 1, requested))
    : rounds.length - 1;
  return rounds[index] || rounds[rounds.length - 1];
}

export default function SpectatorPage({ sessionId }) {
  const [snapshot, setSnapshot] = useState(null);
  const [connection, setConnection] = useState("connecting");
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const sourceRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let fallbackTimer = null;

    async function loadSnapshot() {
      try {
        const result = await getBackendLiveMatch(sessionId || null);
        if (cancelled) return;
        setSnapshot((shown) => newerLive(shown, result));
        setConnection("connected");
        setError("");
      } catch (loadError) {
        if (cancelled) return;
        setConnection("reconnecting");
        setError(loadError?.message || "Live match is unavailable.");
      }
    }

    function connectEvents() {
      sourceRef.current?.close();
      const onLiveMatch = (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data);
          setSnapshot((shown) => newerLive(shown, payload));
          setConnection("connected");
          setError("");
        } catch {
          setError("Received an unreadable live update.");
        }
      };

      // A small polling fallback also keeps the scoreboard current through
      // proxies that interrupt the connection.
      sourceRef.current = openSteadyEvents(getBackendLiveEventsUrl(sessionId || null), {
        onSource: (source) => {
          source.addEventListener("live-match", onLiveMatch);
          source.onopen = () => { if (!cancelled) setConnection("connected"); };
        },
        onError: () => { if (!cancelled) setConnection("reconnecting"); },
      });
    }

    loadSnapshot();
    connectEvents();
    fallbackTimer = window.setInterval(loadSnapshot, 5000);

    return () => {
      cancelled = true;
      sourceRef.current?.close();
      if (fallbackTimer) window.clearInterval(fallbackTimer);
    };
  }, [sessionId, retryCount]);

  // Admin receives test matches from the server; the public viewer never shows them.
  const receivedMatch = snapshot?.liveMatch || null;
  const liveMatch = receivedMatch?.match?.testMode || receivedMatch?.match?.ratingProtected ? null : receivedMatch;
  const match = liveMatch?.match || null;
  const currentRound = useMemo(() => getCurrentRound(liveMatch), [liveMatch]);
  const links = useMemo(() => (match ? liveLinks(match) : null), [match]);

  if (!match) {
    return (
      <main className="site-ui mx-live">
        <div className="site-page mx">
          <header className="mx-hero on-photo">
            <MapPhoto map="Mirage" small={false} />
            <h1 className="site-title">{error || !snapshot ? "Live match" : "No live match right now"}</h1>
            <p role="status">{error || (snapshot ? "This page updates by itself when one starts." : "Connecting…")}</p>
            <div className="mx-actions">
              <button type="button" className="site-button" onClick={() => setRetryCount((count) => count + 1)}>Try again</button>
              <a className="site-button is-quiet" href="/">CS Legacy home</a>
            </div>
            {sessionId && <p className="mx-note">Session {sessionId}</p>}
          </header>
        </div>
      </main>
    );
  }

  const score = liveMatch.score || {
    team1: (match.rounds || []).filter((round) => round.winnerTeamId === "team-1").length,
    team2: (match.rounds || []).filter((round) => round.winnerTeamId === "team-2").length,
  };
  const isFinal = liveMatch.status === "completed" || Boolean(match.logTracking?.gameOver);

  return (
    <SiteLinksContext.Provider value={links}>
    <main className="site-ui mx-live">
      <div className="site-page mx">
        <a className="site-back" href="/">CS Legacy</a>
        <LiveBoard match={match} round={currentRound} sessionId={liveMatch.sessionId || ""} scores={[score.team1, score.team2]} isFinal={isFinal}
          status={connection === "connected" ? formatUpdatedAt(snapshot?.updatedAt || liveMatch.updatedAt) : "Reconnecting…"} />
        {error && <p role="alert" className="mx-note mx-loud">{error} Showing the last update we got.</p>}
        {sessionId && <p className="mx-note">Session {sessionId.slice(0, 8)}</p>}
      </div>
    </main>
    </SiteLinksContext.Provider>
  );
}
