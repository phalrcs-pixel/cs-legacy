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
import { getWinReasonLabel } from "../utils/matchInsights";
import { KillList, RoundStrip, Scoreboard, ScoreHero, sideName } from "../site/matchParts.jsx";
import { MapPhoto, PlayerFace, SectionHead } from "../site/parts.jsx";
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

function LiveRound({ match, round }) {
  const state = getRoundAliveState(match, round);
  const leaders = getMatchLeaders(match, round);
  const { openingKill } = state;
  return (
    <section>
      <SectionHead title={round ? `Round ${round.number}, ${state.label}` : state.label} />
      <div className="mx-alive">{state.teams.map((team) => {
        const leader = leaders.find((item) => item.teamId === team.id);
        return <div key={team.id}>
          <strong>{team.alive} of {team.total} alive</strong>
          <p><TeamLink name={team.name} />{sideName(team.side) && `, ${sideName(team.side)}`}</p>
          <p>{team.alivePlayers.length ? <LinkedText player={playerNames(match)}>{team.alivePlayers.join(", ")}</LinkedText> : "No players alive"}</p>
          {leader?.playerId && <p>Leading: <PlayerLink name={leader.playerName}>{getPlayerDisplayName({ name: leader.playerName })}</PlayerLink>, {leader.kills} kills, {leader.adr.toFixed(1)} ADR</p>}
        </div>;
      })}</div>
      <p className="mx-note">Bomb {state.bombStatus.toLowerCase()}.{openingKill && <> Opening kill: <PlayerLink name={openingKill.killerName} /> on <PlayerLink name={openingKill.victimName} />.</>}</p>
      {round?.killFeed?.length ? <KillList kills={round.killFeed} /> : <p>No kills yet this round.</p>}
      <RoundTimeline match={match} round={round} />
    </section>
  );
}

function RoundTimeline({ match, round }) {
  const timeline = buildRoundTimeline(round, match);
  if (!round || timeline.length === 0) return null;
  const words = { OPEN: "opening kill", TRADE: "trade", HS: "headshot" };
  return (
    <details>
      <summary>Everything this round</summary>
      <ol className="mx-sides">{timeline.map((event) => <li key={event.id}>
        <strong><LinkedText player={playerNames(match)}>{event.title}</LinkedText></strong>
        <p>{event.time && `${event.time} `}<LinkedText player={playerNames(match)}>{[event.detail, ...event.tags.map((tag) => words[tag])].filter(Boolean).join(", ")}</LinkedText></p>
      </li>)}</ol>
    </details>
  );
}

function RoundHistory({ match }) {
  const [picked, setPicked] = useState(null);
  const rounds = (match.rounds || []).filter((round) => round.winnerTeamId);
  const round = rounds.find((item) => item.number === picked) || rounds.at(-1);
  if (!round) return null;
  const side = sideName(getCorrectedWinnerSide(match, round));
  return (
    <section>
      <SectionHead title="Rounds" />
      <RoundStrip match={match} rounds={rounds} selected={round.number} onPick={setPicked} />
      <p className="mx-note">Round {round.number}: <TeamLink name={match.teams.find((team) => team.id === round.winnerTeamId)?.name} /> won{side && ` as ${side}`}, {getWinReasonLabel(round.winReason).toLowerCase()}</p>
    </section>
  );
}

function MatchAnalysis({ match }) {
  const highlights = getMatchHighlights(match).slice(0, 5);
  const duels = getMatchDuels(match).slice(0, 5);
  const teamOf = (name) => match.teams.find((team) => team.id === match.players.find((player) => player.name === name)?.teamId)?.name;
  return <>
    {highlights.length > 0 && <section>
      <SectionHead title="Highlights" />
      <ul className="mx-high">{highlights.map((highlight) => <li key={highlight.id}><div>
        {highlight.playerName && <PlayerFace player={highlight.playerName} team={teamOf(highlight.playerName)} />}
        <strong><LinkedText player={highlight.playerName}>{highlight.title}</LinkedText></strong><small><LinkedText>{highlight.detail}</LinkedText></small>
      </div></li>)}</ul>
    </section>}
    {duels.length > 0 && <section>
      <SectionHead title="Key duels" />
      <ul className="mx-compare">{duels.map(({ key, players: [left, right], killsByPlayer }) => <li key={key}>
        <strong><PlayerLink name={left.name} /></strong><span><b>{killsByPlayer[left.id] || 0} - {killsByPlayer[right.id] || 0}</b></span><strong><PlayerLink name={right.name} /></strong>
      </li>)}</ul>
    </section>}
  </>;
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

  const teams = match.teams.map((team) => team.name);
  const scores = [score.team1, score.team2];
  const winner = isFinal && scores[0] !== scores[1] ? teams[scores[0] > scores[1] ? 0 : 1] : "";

  return (
    <SiteLinksContext.Provider value={links}>
    <main className="site-ui mx-live">
      <div className="site-page mx">
        <a className="site-back" href="/">CS Legacy</a>
        <ScoreHero map={match.map} teams={teams} scores={scores} winner={winner}>
          <span>{isFinal ? "Final" : <><span className="mx-loud">Live</span>{currentRound && `, round ${currentRound.number}`}</>}</span>
          <span>{match.map || "Map not selected"}</span>
          <span><LinkedText>{match.matchName || teams.join(" vs ")}</LinkedText></span>
          <span role="status">{connection === "connected" ? formatUpdatedAt(snapshot?.updatedAt || liveMatch.updatedAt) : "Reconnecting…"}</span>
        </ScoreHero>
        {error && <p role="alert" className="mx-note mx-loud">{error} Showing the last update we got.</p>}

        <LiveRound match={match} round={currentRound} />

        <section>
          <SectionHead title="Players" />
          {match.teams.map((team) => <Scoreboard key={team.id} team={team.name} won={team.name === winner} rows={match.players.filter((player) => player.teamId === team.id).map((player) => {
            const stats = getPlayerDisplayStats(match, player, currentRound);
            return { id: player.id, player, totals: { totalKills: stats.kills, totalAssists: stats.assists, totalDeaths: stats.deaths, averageAdr: stats.adr, kasPercentage: stats.kast.toFixed(1), playerRating: stats.rating } };
          })} />)}
        </section>

        <RoundHistory match={match} />
        <MatchAnalysis match={match} />
        {sessionId && <p className="mx-note">Session {sessionId.slice(0, 8)}</p>}
      </div>
    </main>
    </SiteLinksContext.Provider>
  );
}
