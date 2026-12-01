import { useEffect, useState } from "react";
import { getBackendLiveMatch, getSpectatorUrl } from "../services/backendClient";

function formatTime(value) {
  if (!value) return "No broadcast yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No broadcast yet";
  return date.toLocaleString();
}

export default function PublicLandingPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const next = await getBackendLiveMatch();
        if (cancelled) return;
        setSnapshot(next);
        setState("ready");
      } catch {
        if (!cancelled) setState("offline");
      }
    }

    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const liveMatch = snapshot?.liveMatch || null;
  const match = liveMatch?.match || null;
  const spectatorUrl = getSpectatorUrl(liveMatch?.sessionId || "");
  const isFinal = liveMatch?.status === "completed" || Boolean(match?.logTracking?.gameOver);

  return (
    <main className="public-landing">
      <section className="public-landing-card">
        <span className="public-landing-kicker">CS LEGACY MATCH TRACKER</span>
        <h1>Live Match Broadcasts</h1>
        <p className="public-landing-subtitle">
          Read-only live statistics relayed from the local CS:GO tracker.
        </p>

        {state === "offline" && (
          <div className="public-landing-state warning">
            The broadcast service is temporarily unavailable.
          </div>
        )}

        {state === "loading" && (
          <div className="public-landing-state">Checking for a broadcast…</div>
        )}

        {state === "ready" && !liveMatch && (
          <div className="public-landing-state">
            No match is being broadcast yet. Keep this page open and check back when a match starts.
          </div>
        )}

        {liveMatch && match && (
          <div className="public-broadcast-card">
            <div className="public-broadcast-topline">
              <span className={`spectator-status ${isFinal ? "final" : "live"}`}>
                <i /> {isFinal ? "FINAL" : "LIVE"}
              </span>
              <small>{formatTime(snapshot?.updatedAt || liveMatch.updatedAt)}</small>
            </div>
            <h2>{match.matchName || `${match.teams?.[0]?.name || "Team 1"} vs ${match.teams?.[1]?.name || "Team 2"}`}</h2>
            <p>{match.map || "Map not selected"}</p>
            <div className="public-broadcast-score">
              <span>{match.teams?.[0]?.name || "Team 1"}</span>
              <strong>{liveMatch.score?.team1 ?? 0} : {liveMatch.score?.team2 ?? 0}</strong>
              <span>{match.teams?.[1]?.name || "Team 2"}</span>
            </div>
            <a className="public-watch-button" href={spectatorUrl}>
              {isFinal ? "View Final Match" : "Watch Live"}
            </a>
          </div>
        )}

        <footer>
          Spectator pages are public and read-only. Match control and raw CS:GO logs are protected behind the admin login.
          <a className="public-admin-link" href="/admin">Admin</a>
        </footer>
      </section>
    </main>
  );
}
