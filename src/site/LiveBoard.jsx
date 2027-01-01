// The live match on one screen: score, series and odds on top, a team on each side and the round between them.
// The public live page and admin both show this.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LinkedText, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { getBackendGameStateUrl, getBackendLiveSeries } from "../services/backendClient.js";
import { getCorrectedSideSplits, getCorrectedTeamSide, getCorrectedWinnerSide } from "../utils/sideStats.js";
import { calculatePlayerStats, finalizePlayerStats } from "../utils/playerStats.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { getWinReasonLabel } from "../utils/matchInsights.js";
import { buildRoundTimeline, getMatchDuels, getMatchHighlights, getRoundAliveState } from "../utils/v19Insights.js";
import { clockText, feedForMatch, gunName, isLower, isNextRound, radarKey, radarPoint, roundClock, spotAt } from "../utils/gameState.js";
import { LivePlayback } from "../utils/livePlayback.js";
import { openSteadyEvents } from "../utils/steadyEvents.js";
import { halfScores, liveChances, seriesPlayerKey } from "../utils/liveSeries.js";
import { Facts, Scoreboard, sideName } from "./matchParts.jsx";
import { MapPhoto, PlayerFace, SectionHead, TeamTag } from "./parts.jsx";
import "./live.css";

// A rating from one or two rounds says nothing yet (it can read 8.54), so it waits for a few.
const RATING_ROUNDS = 3;
const sideClass = (side) => (side === "CT" ? "is-ct" : side === "TERRORIST" ? "is-t" : "");
const percent = (value) => Math.round(Math.min(0.99, Math.max(0.01, value)) * 100);
const shown = (name) => getPlayerDisplayName({ name });
const wonRounds = (match) => (match.rounds || []).filter((round) => round.winnerTeamId);
const scoreOf = (match) => ["team-1", "team-2"].map((id) => wonRounds(match).filter((round) => round.winnerTeamId === id).length);

const REASONS = {
  elimination: <path d="M8 1.5a5.5 5.5 0 0 0-3.2 10v2.2h6.4v-2.2A5.5 5.5 0 0 0 8 1.5ZM5.8 8.6a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Zm4.4 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" />,
  bomb_exploded: <path d="M8 0l1.7 4.3L13.7 2.3 11.7 6.3 16 8l-4.3 1.7 2 4-4-2L8 16l-1.7-4.3-4 2 2-4L0 8l4.3-1.7-2-4 4 2Z" />,
  bomb_defused: <path d="M8 .8 2 3v4.6c0 3.5 2.5 6.2 6 7.6 3.500-1.400 6-4.100 6-7.600V3L8 .8Zm-.9 10.300L4.200 8.200l1.200-1.200 1.700 1.700 3.600-3.600L11.900 6.300l-4.800 4.800Z" />,
  time: <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm.9 7.400 3 1.800-.8 1.300L7.300 9.200V3.800h1.600v4.600Z" />,
};
const ReasonIcon = ({ reason }) => <svg viewBox="0 0 16 16" aria-hidden="true">{REASONS[reason] || <circle cx="8" cy="8" r="4" />}</svg>;

// The series only changes when a map starts or is saved, so this asks again then, and once a minute in case a save is slow.
export function useLiveSeries(match, sessionId = "") {
  const [series, setSeries] = useState(null);
  const names = (match?.teams || []).map((team) => team.name).join("|");
  const key = match ? [sessionId, names, match.map, match.tournamentContext?.gameNumber, Boolean(match.logTracking?.gameOver)].join("~") : "";
  useEffect(() => {
    if (!key) return undefined;
    let stopped = false;
    // Without a server there are no series details, and the page does without them.
    const load = () => getBackendLiveSeries().then((result) => { if (!stopped) setSeries(result?.series || null); }).catch(() => {});
    load();
    const timer = window.setInterval(load, 60000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [key]);
  // An answer about the map before, or another match, must not be shown with this one.
  const fits = series && series.teams.join("|") === names && Number(series.gameNumber) === (Number(match?.tournamentContext?.gameNumber) || 1);
  return fits ? series : null;
}

// What the game itself reports twice a second. Without it, or once it goes quiet, the page shows what the log says.
function useGameFeed(on) {
  const [feed, setFeed] = useState(null);
  useEffect(() => {
    if (!on || !("EventSource" in window)) return undefined;
    let quiet = 0;
    const source = openSteadyEvents(getBackendGameStateUrl(), { onSource: (opened) => { opened.onmessage = (event) => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => setFeed(null), 12000);
      try { const state = JSON.parse(event.data); setFeed(state && { ...state, receivedAt: performance.now() }); } catch { /* The next one comes in half a second. */ }
    }; } });
    return () => { window.clearTimeout(quiet); source.close(); setFeed(null); };
  }, [on]);
  return on ? feed : null;
}

// Counts on between two messages, as fast as the game runs. It stands still when the map does, so it never jumps back.
function Clock({ feed, speed, passed }) {
  const [, setNow] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, []);
  const clock = roundClock(feed, passed() / 1000, speed);
  if (!clock) return null;
  return <p className={`lv-clock ${clock.urgent ? "is-urgent" : ""}`} role="timer" aria-live="off"><span>{clock.planting ? "Planting" : clock.label}</span><b>{clockText(clock.seconds)}</b></p>;
}

// Shows the match, the game's feed and the circles at the same moment, a little behind the game.
// The circles move on every frame, without drawing the page again.
function useInStep(latest) {
  const [play] = useState(() => new LivePlayback());
  const [shown, setShown] = useState({ update: latest, feed: null });
  const dots = useRef(new Map()), show = useCallback(() => setShown({ update: play.update, feed: play.feed }), [play]);
  const raw = useGameFeed(!shown.update.isFinal || shown.update.key !== latest.key);
  const fits = useMemo(() => Boolean(feedForMatch(raw, latest.match)), [raw, latest.match]);
  const { key, match, round, isFinal, status, scores } = latest;
  useEffect(() => {
    const before = play.update;
    play.hearUpdate({ key, match, round, isFinal, status, scores: [scores[0], scores[1]] }, performance.now());
    if (play.update !== before) show();
  }, [play, show, key, match, round, isFinal, status, scores[0], scores[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fits) play.hearFeed(raw); }, [play, raw, fits]);
  const map = shown.update.match.map;
  useEffect(() => {
    if (!fits) return undefined;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = (time) => {
      frame = window.requestAnimationFrame(draw);
      if (play.tick(time)) show();
      if (!play.steps.length) return;
      const moment = still ? play.steps.findLast((step) => step.at <= play.time)?.at ?? play.time : play.time;
      for (const [name, dot] of dots.current) {
        const spot = spotAt(play.steps, moment, name), at = spot && radarPoint(map, spot.at);
        dot.style.visibility = at ? "" : "hidden";
        if (!at) continue;
        dot.style.left = `${at.left}%`; dot.style.top = `${at.top}%`;
        if (spot.turn !== null) dot.firstChild.style.rotate = `${spot.turn.toFixed(1)}deg`;
      }
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [play, show, fits, map]);
  useEffect(() => {
    if (fits) return undefined;
    play.stop(); show();
    return undefined;
  }, [play, show, fits]);
  const dot = useCallback((name) => (element) => { if (element) dots.current.set(name, element); else dots.current.delete(name); }, []);
  const feed = useMemo(() => feedForMatch(shown.feed, shown.update.match), [shown]);
  const passed = useCallback(() => Math.max(0, play.time - play.feedAt), [play]);
  return { ...shown.update, feed, dot, passed };
}

function Radar({ match, feed, dot }) {
  const alive = feed.players.filter((player) => player.hp > 0 && player.at);
  const lower = alive.filter((player) => isLower(match.map, player.at)).length > alive.length / 2;
  const bomb = feed.bomb?.at && !["carried", "exploded"].includes(feed.bomb.state) ? radarPoint(match.map, feed.bomb.at) : null;
  const key = radarKey(match.map);
  if (!alive.length || !radarPoint(match.map, alive[0].at)) return null;
  return (
    <div className="lv-radar" role="img" aria-label={`Map of ${match.map} with ${alive.length} players alive`}>
      <img src={`/art/radars/${key}${lower ? "-lower" : ""}.webp`} alt="" />
      {feed.players.map((player) => {
        const name = getPlayerDisplayName(player.player);
        return <span key={player.player.id} ref={dot(player.name)} title={name} className={`${sideClass(player.side)} ${!player.at || isLower(match.map, player.at) === lower ? "" : "is-other-floor"} ${player.bomb ? "has-bomb" : ""}`}>
          <i /><b>{name.slice(0, 1)}</b>
        </span>;
      })}
      {bomb && <em className={feed.bomb.state === "dropped" ? "" : "is-planted"} title="Bomb" style={{ left: `${bomb.left}%`, top: `${bomb.top}%` }} />}
    </div>
  );
}

// Health, gun, armour, grenades and money under a player's name.
function Kit({ state }) {
  if (!state.hp) return <div className="lv-kit"><span>${state.money.toLocaleString("en-US")}</span></div>;
  const gear = [state.armor > 0 && (state.helmet ? "Helmet" : "Kevlar"), state.nades > 0 && `${state.nades} ${state.nades === 1 ? "grenade" : "grenades"}`, state.kit && "Kit"].filter(Boolean).join(", ");
  return (
    <div className={`lv-kit ${state.hp <= 25 ? "is-low" : ""}`}>
      <i style={{ "--hp": `${Math.min(100, state.hp)}%` }} /><b aria-label={`${state.hp} health`}>{state.hp}</b>
      <strong title={state.held && state.held !== state.gun ? `Holding: ${gunName(state.held)}` : undefined}>{gunName(state.gun || state.held)}</strong>{state.bomb && <em>Bomb</em>}
      <small>{gear}</small><span>${state.money.toLocaleString("en-US")}</span>
    </div>
  );
}

function liveStats(match, player, round, rounds) {
  const now = round?.playerStats?.[player.id] || {};
  const final = finalizePlayerStats(calculatePlayerStats(match, player), Number(player.adr) || 0, 1);
  return {
    kills: Number(now.kills) || 0, assists: Number(now.assists) || 0, deaths: Number(now.deaths) || 0,
    adr: Number(player.adr) || 0, kast: Number(player.advancedStats?.kastPercentage ?? final.kasPercentage) || 0,
    rating: Number(final.playerRating) || 0, rounds,
  };
}

function withSeries(stats, before) {
  if (!before) return stats;
  const rounds = stats.rounds + before.rounds;
  const mean = (total, value) => (rounds ? (total + value * stats.rounds) / rounds : 0);
  return {
    kills: stats.kills + before.kills, assists: stats.assists + before.assists, deaths: stats.deaths + before.deaths,
    adr: mean(before.damage, stats.adr), kast: mean(before.kast, stats.kast), rating: mean(before.rating, stats.rating), rounds,
  };
}

const ratingText = (stats) => (stats.rounds < RATING_ROUNDS ? "–" : stats.rating.toFixed(2));

function TeamBoard({ team, side, rows, alive, over, place, feed }) {
  return (
    <section className={`lv-board ${sideClass(side)} is-${place}`} aria-label={team.name}>
      <table>
        <thead><tr>
          <th><TeamTag name={team.name} size="is-small" /><TeamLink name={team.name} />{side && <em>{sideName(side)}</em>}</th>
          <th>K</th><th className="lv-a">A</th><th>D</th><th>ADR</th><th title="Shown after three rounds">Rating</th>
        </tr></thead>
        <tbody>{rows.map(({ player, stats }) => {
          const now = feed?.byId.get(player.id), dead = now ? now.hp <= 0 : !over && !alive.has(player.name);
          return <tr key={player.id} className={dead ? "is-dead" : undefined}>
            <td><span><PlayerFace player={player} team={team.name} /><strong><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink></strong>{dead && <small className="mx-hidden">dead</small>}</span>{now && <Kit state={now} />}</td>
            <td>{stats.kills}</td><td className="lv-a">{stats.assists}</td><td>{stats.deaths}</td><td>{stats.adr.toFixed(0)}</td><td className="lv-rating">{ratingText(stats)}</td>
          </tr>;
        })}</tbody>
      </table>
    </section>
  );
}

// What matters most about the round right now, in a few words.
export function roundCallout(match, round, state) {
  const winner = match.teams.find((team) => team.id === round?.winnerTeamId);
  if (winner) {
    const clutch = round.clutch?.won ? round.clutch : null;
    return {
      side: getCorrectedWinnerSide(match, round),
      title: clutch ? `${shown(clutch.playerName)} wins the 1v${Math.max(1, Number(clutch.opponents) || 1)}` : `${winner.name} win the round`,
      detail: getWinReasonLabel(round.winReason),
    };
  }
  const [one, two] = state.teams;
  for (const [last, rest] of [[one, two], [two, one]]) {
    if (last?.alive === 1 && rest?.alive >= 1 && last.total > 1) {
      const both = rest.alive === 1;
      return both
        ? { side: "", title: `${shown(one.alivePlayers[0])} vs ${shown(two.alivePlayers[0])}`, detail: "1v1", hot: true }
        : { side: last.side, title: `${shown(last.alivePlayers[0])} in a 1v${rest.alive}`, detail: "Clutch", hot: true };
    }
  }
  return null;
}

// The feed is a second ahead of the log, so its count is used until everyone is back for the next round.
function aliveNow(state, feed) {
  if (!feed || !["live", "bomb", "defuse", "over"].includes(feed.phase)) return state;
  return { ...state, teams: state.teams.map((team, index) => {
    const own = feed.players.filter((player) => player.player.teamId === `team-${index + 1}`), up = own.filter((player) => player.hp > 0);
    return { ...team, alive: up.length, total: own.length, alivePlayers: up.map((player) => player.player.name) };
  }) };
}

function Centre({ match, round: logged, live, onLive, feed, dot, passed }) {
  const round = isNextRound(feed, logged) ? { number: logged.number + 1, killFeed: [] } : logged;
  const state = aliveNow(getRoundAliveState(match, round), feed);
  // Between the last kill and the log's word on who won, nobody is in a clutch any more.
  const callout = feed?.phase === "over" && !round?.winnerTeamId ? null : roundCallout(match, round, state);
  const kills = [...(round?.killFeed || [])].reverse();
  const teamSide = (playerId) => sideClass(getCorrectedTeamSide(match, round, match.players.find((player) => player.id === playerId)?.teamId));
  const bomb = state.bombStatus;
  return (
    <section className="lv-centre" aria-label={`Round ${round?.number || 1}`}>
      <div className="lv-state">
        <p>Round {round?.number || 1}</p>
        <div><b className={sideClass(state.teams[0]?.side)}>{state.teams[0]?.alive}</b><i>v</i><b className={sideClass(state.teams[1]?.side)}>{state.teams[1]?.alive}</b></div>
        <p className={bomb === "Planted" && !round?.winnerTeamId ? "lv-planted" : undefined}>{bomb === "Not planted" ? "Bomb not planted" : `Bomb ${bomb.toLowerCase()}`}</p>
      </div>
      {feed && <Clock feed={feed} speed={match.logTracking?.hostTimescale || match.hostTimescale} passed={passed} />}
      {callout && <p className={`lv-callout ${sideClass(callout.side)} ${callout.hot ? "is-hot" : ""}`}><strong>{callout.title}</strong><span>{callout.detail}</span></p>}
      {!live && <button type="button" className="lv-back" onClick={onLive}>Back to the live round</button>}
      {feed && <Radar match={match} feed={feed} dot={dot} />}
      {kills.length ? <ol className="lv-kills">{kills.map((kill) => <li key={`${kill.killerId}-${kill.victimId}-${kill.time}`}>
        <strong className={teamSide(kill.killerId)}><PlayerLink name={kill.killerName}>{shown(kill.killerName)}</PlayerLink></strong>
        <span>{kill.weapon}{kill.headshot && <abbr title="Headshot">HS</abbr>}</span>
        <strong className={teamSide(kill.victimId)}><PlayerLink name={kill.victimName}>{shown(kill.victimName)}</PlayerLink></strong>
        {(kill.opening || kill.trade || kill.assistName) && <small>{[kill.opening && "Opening kill", kill.trade && "Trade", kill.assistName && `Assist ${shown(kill.assistName)}`].filter(Boolean).join(", ")}</small>}
      </li>)}</ol> : <p className="lv-quiet">No kills yet this round.</p>}
    </section>
  );
}

// Each round sits in its winner's row, coloured by the side they won it on, with how they won it.
function History({ match, picked, onPick }) {
  const strip = useRef(null);
  const rounds = wonRounds(match);
  useEffect(() => { if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth; }, [rounds.length]);
  const cells = Array.from({ length: Math.max(30, rounds.length) }, (_, index) => rounds[index] || null);
  return (
    <section className="lv-history" aria-label="Rounds">
      <div className="lv-names">{match.teams.map((team) => <TeamTag key={team.id} name={team.name} size="is-small" />)}</div>
      <ol ref={strip} style={{ "--count": cells.length }}>{cells.map((round, index) => {
        const number = index + 1, edge = index === 15 || (index >= 30 && (index - 30) % 3 === 0);
        if (!round) return <li key={number} className={`is-empty ${edge ? "is-half" : ""}`}><span>{number}</span></li>;
        const team = match.teams.find((item) => item.id === round.winnerTeamId), side = getCorrectedWinnerSide(match, round);
        return <li key={number} className={edge ? "is-half" : undefined}>
          <button type="button" aria-pressed={picked === round.number} onClick={() => onPick(round.number)} aria-label={`Round ${round.number}, ${team?.name} won${sideName(side) && ` as ${sideName(side)}`}, ${getWinReasonLabel(round.winReason).toLowerCase()}`}>
            <i className={`${sideClass(side)} ${round.winnerTeamId === "team-1" ? "is-top" : "is-bottom"}`}><ReasonIcon reason={round.winReason} /></i><span>{round.number}</span>
          </button>
        </li>;
      })}</ol>
    </section>
  );
}

const halvesText = (halves) => halves.map((half) => half.join("-")).join(", ");

function MapList({ match, series, scores, isFinal }) {
  if (!series || series.bestOf < 2) return null;
  return (
    <ol className="lv-maps">{series.maps.map((map) => {
      const live = map.status === "live", result = live ? scores : map.scores;
      const ahead = result && result[0] !== result[1] ? series.teams[result[0] > result[1] ? 0 : 1] : "";
      const halves = live ? halfScores(match) : map.halves || [];
      return <li key={map.gameNumber} className={`is-${map.status}`}>
        <p><strong>{map.map || "To be decided"}</strong>{live && !isFinal && <em>Live</em>}</p>
        {result ? <p><b>{result.join("-")}</b>{ahead && <TeamTag name={ahead} size="is-small" />}</p> : <p><b>–</b></p>}
        <small>{halves.length ? halvesText(halves) : map.pickedBy ? `${map.pickedBy} pick` : "Left over"}</small>
      </li>;
    })}</ol>
  );
}

function Odds({ label, chance, teams }) {
  const left = percent(chance);
  return (
    <div className="lv-odds" role="img" aria-label={`${label}: ${teams[0]} ${left}%, ${teams[1]} ${100 - left}%`}>
      <b>{left}%</b><div><span>{label}</span><i style={{ "--left": `${left}%` }} /></div><b>{100 - left}%</b>
    </div>
  );
}

const playerFacts = (match, player) => {
  const stats = player.advancedStats || {}, multi = stats.multiKills || {}, splits = getCorrectedSideSplits(match, player);
  const split = (side) => `${side?.kills || 0}-${side?.deaths || 0}, ${(Number(side?.adr) || 0).toFixed(0)} ADR`;
  return [
    ["Opening duels", `${stats.openingKills || 0}-${stats.openingDeaths || 0}`], ["Trade kills", stats.tradeKills || 0],
    ["Clutches won", `${stats.clutchesWon || 0} of ${stats.clutchAttempts || 0}`],
    ["3K, 4K, 5K rounds", `${multi.three || 0}, ${multi.four || 0}, ${multi.five || 0}`],
    ["On CT", split(splits.ct)], ["On T", split(splits.t)],
  ];
};

export default function LiveBoard({ sessionId = "", links = null, ...latest }) {
  const { match, round, scores, isFinal, status, feed: gameFeed, dot, passed } = useInStep({
    key: [sessionId, latest.match.map, ...latest.match.teams.map((team) => team.name)].join("~"), match: latest.match, round: latest.round,
    scores: latest.scores || scoreOf(latest.match), isFinal: Boolean(latest.isFinal), status: latest.status || "",
  });
  const series = useLiveSeries(match, sessionId);
  const [scope, setScope] = useState("map");
  const [picked, setPicked] = useState(null);
  const [openId, setOpenId] = useState("");
  const played = wonRounds(match);
  const liveNumber = round?.number || played.at(-1)?.number || 1;
  const view = (picked && match.rounds.find((item) => item.number === picked)) || round || match.rounds.at(-1);
  const live = !picked || picked === liveNumber;
  const chances = useMemo(() => (isFinal ? null : liveChances(match, series, scores)), [match, series, scores[0], scores[1], isFinal]); // eslint-disable-line react-hooks/exhaustive-deps
  const wholeSeries = scope === "series" && Boolean(series) && Object.keys(series.players).length > 0;
  const state = getRoundAliveState(match, view);
  const feed = live ? gameFeed : null;
  const sidesNow = getRoundAliveState(match, round).teams;
  const winner = isFinal && scores[0] !== scores[1] ? match.teams[scores[0] > scores[1] ? 0 : 1].name : "";
  const wins = series ? series.wins.map((count, side) => count + (winner === series.teams[side] ? 1 : 0)) : null;
  const names = match.teams.map((team) => team.name);

  const rowsOf = (team) => match.players.filter((player) => player.teamId === team.id).map((player) => {
    const stats = liveStats(match, player, round, played.length);
    return { player, stats: wholeSeries ? withSeries(stats, series.players[seriesPlayerKey(team.name, player.name)]) : stats };
  }).sort((a, b) => b.stats.kills - a.stats.kills || a.stats.deaths - b.stats.deaths);
  const boards = match.teams.map((team) => ({ team, rows: rowsOf(team) }));

  const highlights = getMatchHighlights(match).filter((item) => isFinal || item.type !== "comeback").slice(0, 6);
  const duels = getMatchDuels(match).slice(0, 6);
  const timeline = buildRoundTimeline(view, match);
  const teamOf = (name) => match.teams.find((team) => team.id === match.players.find((player) => player.name === name)?.teamId)?.name;

  return (
    <div className="lv">
      <div className="lv-top on-photo">
        <MapPhoto map={match.map} small={false} />
        <h1>
          {match.teams.map((team, side) => <span key={team.id} className={`lv-side ${winner ? (winner === team.name ? "is-winner" : "is-loser") : ""}`}>
            <TeamTag name={team.name} size="is-bare" />
            <strong><TeamLink name={team.name} /></strong>
            <b className={winner ? undefined : sideClass(sidesNow[side]?.side)}>{scores[side]}</b>
          </span>)}
          <span className="lv-middle">
            <em className={isFinal ? undefined : "is-live"}>{isFinal ? "Final" : "Live"}</em>
            <strong>{match.map || "Map not selected"}</strong>
            {series && series.bestOf > 1 && <span>Series {wins.join("-")}, best of {series.bestOf}</span>}
          </span>
        </h1>
        <p className="lv-where"><span><LinkedText>{series?.tournamentName ? [series.tournamentName, series.stage].filter(Boolean).join(", ") : match.matchName || names.join(" vs ")}</LinkedText></span>{status && <span role="status">{status}</span>}</p>
      </div>
      <MapList match={match} series={series} scores={scores} isFinal={isFinal} />
      {chances && <div className="lv-chances">
        <Odds label="To win this map" chance={chances.map} teams={names} />
        {series.bestOf > 1 && <Odds label="To win the series" chance={chances.series} teams={names} />}
      </div>}

      <div className="lv-play">
      {played.length > 0 && <History match={match} picked={view?.number} onPick={(number) => setPicked(number === liveNumber ? null : number)} />}
      <div className="lv-main">
        {boards.map(({ team, rows }, index) => <TeamBoard key={team.id} team={team} rows={rows} side={state.teams[index]?.side} alive={new Set(state.teams[index]?.alivePlayers)} over={isFinal || Boolean(view?.winnerTeamId && live)} place={index ? "right" : "left"} feed={feed} />)}
        <Centre match={match} round={view} live={live} feed={feed} dot={dot} passed={passed} onLive={() => setPicked(null)} />
        {series && Object.keys(series.players).length > 0 && <div className="lv-scope site-tabs" role="group" aria-label="Player stats from">
          {[["map", "This map"], ["series", "Whole series"]].map(([id, text]) => <button type="button" key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>{text}</button>)}
        </div>}
      </div>
      </div>

      <details>
        <summary>All player stats</summary>
        {boards.map(({ team, rows }) => <Scoreboard key={team.id} team={team.name} won={team.name === winner} openId={openId} onToggle={(id) => setOpenId(openId === id ? "" : id)}
          details={(row) => <><p className="mx-note">This map</p><Facts items={playerFacts(match, row.player)} /></>}
          rows={rows.map(({ player, stats }) => ({ id: player.id, player, totals: { totalKills: stats.kills, totalAssists: stats.assists, totalDeaths: stats.deaths, averageAdr: stats.adr, kasPercentage: stats.kast.toFixed(1), playerRating: ratingText(stats) } }))} />)}
      </details>
      {timeline.length > 0 && <details>
        <summary>Everything in round {view.number}</summary>
        <ol className="mx-sides">{timeline.map((event) => <li key={event.id}><strong>{event.title}</strong><p>{[event.time, event.detail].filter(Boolean).join(" ")}</p></li>)}</ol>
      </details>}
      {highlights.length > 0 && <section>
        <SectionHead title="Highlights" />
        <ul className="mx-high">{highlights.map((item) => <li key={item.id}><div>
          {item.playerName && <PlayerFace player={item.playerName} team={teamOf(item.playerName)} />}
          <strong><LinkedText player={item.playerName}>{item.title}</LinkedText></strong><small>{item.detail}</small>
        </div></li>)}</ul>
      </section>}
      {duels.length > 0 && <section>
        <SectionHead title="Key duels" />
        <ul className="mx-compare lv-duels">{duels.map(({ key, players: [left, right], killsByPlayer }) => <li key={key}>
          <strong><PlayerLink name={left.name}>{shown(left.name)}</PlayerLink></strong><span><b>{killsByPlayer[left.id] || 0} - {killsByPlayer[right.id] || 0}</b></span><strong><PlayerLink name={right.name}>{shown(right.name)}</PlayerLink></strong>
        </li>)}</ul>
      </section>}
      {links}
    </div>
  );
}
