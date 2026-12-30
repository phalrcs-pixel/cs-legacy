import { useEffect, useMemo, useRef, useState } from "react";
import {
  getBackendLiveEventsUrl,
  getBackendLiveMatch,
} from "../services/backendClient";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";
import { LinkedText, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { buildSiteDirectory } from "../utils/siteLinks.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { getCorrectedWinnerSide } from "../utils/sideStats.js";
import {
  getWinReasonIcon,
  getWinReasonLabel,
} from "../utils/matchInsights";
import {
  buildRoundTimeline,
  getMatchDuels,
  getMatchHighlights,
  getMatchLeaders,
  getRoundAliveState,
} from "../utils/v19Insights.js";

function formatUpdatedAt(value) {
  if (!value) return "Waiting for update";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Waiting for update";
  return `Updated ${date.toLocaleTimeString()}`;
}

const playerNames = (match) => match.players.map((player) => player.name);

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

function getPlayerDisplayStats(match, player, currentRound) {
  const cumulative = currentRound?.playerStats?.[player.id] || {};
  const rawStats = calculatePlayerStats(match, player);
  const finalStats = finalizePlayerStats(rawStats, Number(player.adr) || 0, 1);
  const advanced = player.advancedStats || {};

  return {
    kills: Number(cumulative.kills) || 0,
    assists: Number(cumulative.assists) || 0,
    deaths: Number(cumulative.deaths) || 0,
    adr: Number(player.adr) || 0,
    kast: Number(advanced.kastPercentage ?? finalStats.kasPercentage) || 0,
    rating: finalStats.playerRating,
  };
}

function PlayerTable({ match, team, currentRound }) {
  const players = match.players.filter((player) => player.teamId === team.id);

  return (
    <section className="spectator-team-card">
      <div className="spectator-team-title">
        <h2><TeamLink name={team.name} /></h2>
        <span>{players.length} players</span>
      </div>

      <div className="spectator-table-wrap">
        <table className="spectator-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>K</th>
              <th>A</th>
              <th>D</th>
              <th>ADR</th>
              <th>KAST</th>
              <th>Rating</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player) => {
              const stats = getPlayerDisplayStats(match, player, currentRound);
              return (
                <tr key={player.id}>
                  <td><strong><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink></strong></td>
                  <td>{stats.kills}</td>
                  <td>{stats.assists}</td>
                  <td>{stats.deaths}</td>
                  <td>{stats.adr.toFixed(1)}</td>
                  <td>{stats.kast.toFixed(1)}%</td>
                  <td><strong>{stats.rating}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RoundHistory({ match }) {
  const completedRounds = (match.rounds || []).filter((round) => round.winnerTeamId);

  return (
    <section className="spectator-panel">
      <div className="spectator-section-heading">
        <div>
          <span>ROUND BY ROUND</span>
          <h2>Round History</h2>
        </div>
        <div className="spectator-side-legend">
          <span className="ct">CT</span>
          <span className="t">T</span>
        </div>
      </div>

      {completedRounds.length === 0 ? (
        <p className="spectator-empty">No completed rounds yet.</p>
      ) : (
        <div className="spectator-round-grid">
          {completedRounds.map((round) => {
            const side = getCorrectedWinnerSide(match, round);
            const winner = match.teams.find((team) => team.id === round.winnerTeamId);
            const sideClass = side === "CT" ? "ct" : side === "TERRORIST" ? "t" : "unknown";
            return (
              <div className={`spectator-round ${sideClass}`} key={round.number}>
                <div>
                  <span>R{round.number}</span>
                  <small>{side === "TERRORIST" ? "T" : side || "?"}</small>
                </div>
                <strong>{winner ? <TeamLink name={winner.name} /> : "No winner"}</strong>
                <small>{getWinReasonIcon(round.winReason)} {getWinReasonLabel(round.winReason)}</small>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function KillFeed({ round }) {
  const kills = round?.killFeed || [];

  return (
    <section className="spectator-panel">
      <div className="spectator-section-heading">
        <div>
          <span>LIVE EVENTS</span>
          <h2>{round ? `Round ${round.number} Kill Feed` : "Kill Feed"}</h2>
        </div>
      </div>

      {kills.length === 0 ? (
        <p className="spectator-empty">Waiting for a kill event.</p>
      ) : (
        <div className="spectator-kill-feed">
          {kills.map((kill, index) => (
            <div className="spectator-kill" key={`${index}-${kill.killerName}-${kill.victimName}`}>
              <span className="spectator-kill-index">{index + 1}</span>
              <div>
                <strong><PlayerLink name={kill.killerName} /></strong>
                {kill.assistName && <small> + <PlayerLink name={kill.assistName} /></small>}
              </div>
              <span className="spectator-weapon">{kill.weapon}{kill.headshot ? " · HS" : ""}</span>
              <strong><PlayerLink name={kill.victimName} /></strong>
              <div className="spectator-kill-tags">
                {kill.opening && <span>OPEN</span>}
                {kill.trade && <span>TRADE</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}


function LiveRoundOverview({ match, round }) {
  const state = getRoundAliveState(match, round);
  const leaders = getMatchLeaders(match, round);

  return (
    <section className="spectator-broadcast-strip-v19">
      <div className="spectator-round-state-v19">
        <span>ROUND STATE</span>
        <strong>{state.label}</strong>
        <small>Bomb: {state.bombStatus}</small>
      </div>

      {state.teams.map((team) => (
        <div className="spectator-alive-team-v19" key={team.id}>
          <span>{team.side === "TERRORIST" ? "T" : team.side || "?"} · <TeamLink name={team.name} /></span>
          <strong>{team.alive}/{team.total} alive</strong>
          <small>{team.alivePlayers.length ? <LinkedText player={playerNames(match)}>{team.alivePlayers.join(", ")}</LinkedText> : "No players alive"}</small>
        </div>
      ))}

      <div className="spectator-opening-v19">
        <span>OPENING DUEL</span>
        <strong>
          {state.openingKill
            ? <><PlayerLink name={state.openingKill.killerName} /> → <PlayerLink name={state.openingKill.victimName} /></>
            : "Waiting"}
        </strong>
      </div>

      <div className="spectator-leaders-v19">
        <span>TEAM LEADERS</span>
        {leaders.map((leader) => (
          <small key={leader.teamId}>
            <strong><PlayerLink name={leader.playerName}>{getPlayerDisplayName({ name: leader.playerName })}</PlayerLink></strong> · {leader.kills}K · {leader.adr.toFixed(1)} ADR
          </small>
        ))}
      </div>
    </section>
  );
}

function RoundTimeline({ match, round }) {
  const timeline = buildRoundTimeline(round, match);
  if (!round || timeline.length === 0) return null;

  return (
    <section className="spectator-panel spectator-timeline-panel-v19">
      <div className="spectator-section-heading">
        <div>
          <span>ROUND FLOW</span>
          <h2>Event Timeline</h2>
        </div>
        <small>{timeline.length} events</small>
      </div>

      <div className="spectator-timeline-v19">
        {timeline.map((event) => (
          <div className={`spectator-timeline-event-v19 ${event.type}`} key={event.id}>
            <time>{event.time || "—"}</time>
            <div>
              <strong><LinkedText player={playerNames(match)}>{event.title}</LinkedText></strong>
              {event.detail && <small><LinkedText player={playerNames(match)}>{event.detail}</LinkedText></small>}
            </div>
            <div className="spectator-timeline-tags-v19">
              {event.tags.map((tag) => <span key={tag}>{tag}</span>)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MatchAnalysis({ match }) {
  const highlights = getMatchHighlights(match).slice(0, 5);
  const duels = getMatchDuels(match).slice(0, 5);
  if (highlights.length === 0 && duels.length === 0) return null;

  return (
    <div className="spectator-analysis-grid-v19">
      {highlights.length > 0 && (
        <section className="spectator-panel">
          <div className="spectator-section-heading">
            <div>
              <span>AUTOMATIC</span>
              <h2>Match Highlights</h2>
            </div>
          </div>

          <div className="spectator-highlights-v19">
            {highlights.map((highlight) => (
              <div key={highlight.id}>
                <span>{highlight.badge}</span>
                <div>
                  <strong><LinkedText player={highlight.playerName}>{highlight.title}</LinkedText></strong>
                  <small><LinkedText>{highlight.detail}</LinkedText></small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {duels.length > 0 && (
        <section className="spectator-panel">
          <div className="spectator-section-heading">
            <div>
              <span>HEAD TO HEAD</span>
              <h2>Key Duels</h2>
            </div>
          </div>

          <div className="spectator-duels-v19">
            {duels.map((duel) => {
              const [left, right] = duel.players;
              return (
                <div key={duel.key}>
                  <strong><PlayerLink name={left.name} /></strong>
                  <span>{duel.killsByPlayer[left.id] || 0} - {duel.killsByPlayer[right.id] || 0}</span>
                  <strong><PlayerLink name={right.name} /></strong>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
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
        setSnapshot(result);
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
      const source = new EventSource(getBackendLiveEventsUrl(sessionId || null));
      sourceRef.current = source;

      source.addEventListener("live-match", (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data);
          setSnapshot(payload);
          setConnection("connected");
          setError("");
        } catch {
          setError("Received an unreadable live update.");
        }
      });

      source.onopen = () => {
        if (!cancelled) setConnection("connected");
      };

      source.onerror = () => {
        if (cancelled) return;
        setConnection("reconnecting");
        // EventSource retries by itself. A small polling fallback also keeps
        // the scoreboard current through proxies that interrupt SSE.
      };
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
      <main className="spectator-app spectator-centered">
        <div className="spectator-empty-card">
          <span className={`spectator-connection-dot ${connection}`} />
          <h1>Live Match Viewer</h1>
          <p>{error || "Waiting for the live match relay..."}</p>
          <button type="button" onClick={() => setRetryCount((count) => count + 1)}>
            Retry Connection
          </button>
          {sessionId && <small>Session: {sessionId}</small>}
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
    <main className="spectator-app">
      <header className="spectator-header">
        <div>
          <a href="/" className="spectator-brand spectator-brand-link">← CS LEGACY · SPECTATOR</a>
          <h1><LinkedText>{match.matchName || `${match.teams[0].name} vs ${match.teams[1].name}`}</LinkedText></h1>
          <p>{match.map || "Map not selected"}</p>
        </div>
        <div className="spectator-status-block">
          <span className={`spectator-status ${isFinal ? "final" : "live"}`}>
            <i /> {isFinal ? "FINAL" : "LIVE"}
          </span>
          <small className={`spectator-connection ${connection}`}>
            {connection === "connected" ? "Connected" : "Reconnecting..."}
          </small>
          <small>{formatUpdatedAt(snapshot?.updatedAt || liveMatch.updatedAt)}</small>
        </div>
      </header>

      <section className="spectator-score-card">
        <div className="spectator-score-team left">
          <span><TeamLink name={match.teams[0].name} /></span>
          <strong>{score.team1}</strong>
        </div>
        <div className="spectator-score-center">
          <span>{isFinal ? "FINAL" : currentRound ? `ROUND ${currentRound.number}` : "LIVE"}</span>
          <small>{sessionId ? `Session ${sessionId.slice(0, 8)}` : "Current broadcast"}</small>
        </div>
        <div className="spectator-score-team right">
          <strong>{score.team2}</strong>
          <span><TeamLink name={match.teams[1].name} /></span>
        </div>
      </section>

      {error && <div className="spectator-warning">{error} Showing the most recent received snapshot.</div>}

      <LiveRoundOverview match={match} round={currentRound} />

      <div className="spectator-team-grid">
        <PlayerTable match={match} team={match.teams[0]} currentRound={currentRound} />
        <PlayerTable match={match} team={match.teams[1]} currentRound={currentRound} />
      </div>

      <RoundTimeline match={match} round={currentRound} />

      <div className="spectator-lower-grid">
        <KillFeed round={currentRound} />
        <RoundHistory match={match} />
      </div>

      <MatchAnalysis match={match} />

      <footer className="spectator-footer">
        Read-only live view · Stats are relayed from the CS Match Tracker companion and backend.
      </footer>
    </main>
    </SiteLinksContext.Provider>
  );
}
