// Pieces the public match pages share: the photo header, scoreboards, the round strip and the flow chart.
import { Fragment } from "react";
import { MatchLink, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { getPhaseMetadata, getWinReasonLabel } from "../utils/matchInsights.js";
import { formatRoundSwing } from "../utils/matchSwing.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { getCorrectedWinnerSide } from "../utils/sideStats.js";
import { MapPhoto, PlayerFace, TeamTag } from "./parts.jsx";
import "./matches.css";

export const sideName = (side) => (side === "CT" ? "CT" : side === "TERRORIST" ? "T" : "");
const sentence = (text) => String(text || "").charAt(0) + String(text || "").slice(1).toLowerCase();

// Both logos and the score on a photo of the map. `children` is the caption under them.
export function ScoreHero({ map, teams, scores, winner, children }) {
  const cls = (name) => (winner ? (name === winner ? "is-winner" : "is-loser") : undefined);
  return (
    <header className="mx-hero on-photo">
      <MapPhoto map={map} small={false} />
      <h1 className="mx-versus">
        {teams.map((name, side) => <span className={`mx-side ${cls(name) || ""}`} key={side}>
          <TeamTag name={name} size="is-bare" /><b>{scores[side]}</b><strong><TeamLink name={name} /></strong>
        </span>)}
      </h1>
      <div className="mx-caption">{children}</div>
    </header>
  );
}

export const SideTabs = ({ value, onChange, label }) => (
  <div className="site-tabs" role="group" aria-label={label}>
    {[["all", "Both sides"], ["ct", "CT"], ["t", "T"]].map(([id, text]) => (
      <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>
    ))}
  </div>
);

export const Facts = ({ items }) => (
  <dl className="mx-facts">{items.filter(Boolean).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
);

// rows: { id, player, totals, swing (percent), mvp }. `details(row)` fills the opened row.
export function Scoreboard({ team, won, rows, openId, onToggle, details }) {
  const swing = rows.some((row) => row.swing !== undefined);
  return (
    <section className={`mx-board ${won ? "is-winner" : ""}`}>
      <h3><TeamTag name={team} /><TeamLink name={team} /></h3>
      <table className="site-table">
        <thead><tr><th>Player</th><th className="num">K</th><th className="num">A</th><th className="num">D</th><th className="num">ADR</th><th className="num">KAST</th>{swing && <th className="num">Round Swing</th>}<th className="num">Rating</th>{details && <th><span className="mx-hidden">Details</span></th>}</tr></thead>
        <tbody>{rows.map((row) => {
          const { totals } = row, name = getPlayerDisplayName(row.player), open = openId === row.id;
          return <Fragment key={row.id}>
            <tr className={row.mvp ? "is-mvp" : undefined}>
              <td className="mx-player"><span><PlayerFace player={row.player} team={team} /><strong><PlayerLink name={row.player.name}>{name}</PlayerLink></strong>{row.mvp && <small>MVP</small>}</span></td>
              <td className="num" data-label="K">{totals.totalKills}</td><td className="num" data-label="A">{totals.totalAssists}</td><td className="num" data-label="D">{totals.totalDeaths}</td>
              <td className="num" data-label="ADR">{Number(totals.averageAdr || 0).toFixed(1)}</td><td className="num" data-label="KAST">{totals.kasPercentage}%</td>
              {swing && <td className="num" data-label="Swing">{formatRoundSwing(row.swing)}</td>}
              <td className="num mx-rating">{totals.playerRating}</td>
              {details && <td className="mx-toggle"><button type="button" aria-expanded={open} aria-label={`${open ? "Less" : "More"} about ${name}`} onClick={() => onToggle(row.id)}>{open ? "Less" : "More"}</button></td>}
            </tr>
            {open && details && <tr className="mx-open"><td colSpan={swing ? 9 : 8}>{details(row)}</td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </section>
  );
}

// How one player did on each map of a series.
export const MapLines = ({ maps }) => (
  <ul className="mx-maplines">{maps.map((map) => <li key={map.matchId}>
    <MatchLink id={map.matchId}>{map.mapName}</MatchLink>
    <span>{map.totalKills} K</span><span>{map.adr} ADR</span><span>{formatRoundSwing(map.wpa)} swing</span><b>{map.playerRating}</b>
  </li>)}</ul>
);

// Every round as its winner's logo. Pressing one picks it.
export function RoundStrip({ match, rounds = match.rounds, selected, onPick }) {
  const phases = getPhaseMetadata(match.rounds);
  return (
    <ol className="mx-rounds">{rounds.map((round) => {
      const index = match.rounds.indexOf(round), phase = phases[index] || {};
      const winner = match.teams.find((team) => team.id === round.winnerTeamId)?.name;
      const side = sideName(getCorrectedWinnerSide(match, round));
      return <Fragment key={round.number}>
        {phase.marker && <li className="mx-half">{sentence(phase.marker)}</li>}
        <li><button type="button" aria-pressed={selected === round.number} onClick={() => onPick(round.number)}
          aria-label={`Round ${round.number}, ${winner ? `${winner} won${side ? ` as ${side}` : ""}, ${getWinReasonLabel(round.winReason).toLowerCase()}` : "no winner"}`}>
          <span>{round.number}</span>{winner ? <TeamTag name={winner} size="is-small" /> : <i className="mx-none" />}<span>{side || "–"}</span>
        </button></li>
      </Fragment>;
    })}</ol>
  );
}

export const KillList = ({ kills }) => (
  <ol className="mx-kills">{kills.map((kill, index) => <li key={index}>
    <strong><PlayerLink name={kill.killerName} /></strong>
    <span>{kill.weapon}{kill.headshot && ", headshot"}</span>
    <strong><PlayerLink name={kill.victimName} /></strong>
    <small>{[kill.opening && "Opening kill", kill.trade && (kill.opening ? "trade" : "Trade")].filter(Boolean).join(", ")}{kill.assistName && <>{kill.opening || kill.trade ? ", assist " : "Assist "}<PlayerLink name={kill.assistName} /></>}</small>
  </li>)}</ol>
);

// A line through values from 0 (bottom team) to 1 (top team), with the picked point marked.
export function FlowPlot({ values, picked, onPick, label }) {
  const last = Math.max(1, values.length - 1), x = (index) => (100 * index) / last, y = (value) => 100 * (1 - value);
  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    onPick(Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * (values.length - 1)));
  };
  const line = values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("");
  return (
    <div className="mx-plot" onPointerMove={pick} onPointerDown={pick}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={label}>
        <path className="even" d="M0 50H100" /><path className="area" d={`${line}V50H0Z`} /><path className="guide" d={`M${x(picked)} 0V100`} /><path className="line" d={line} />
      </svg>
      <i style={{ left: `${x(picked)}%`, top: `${y(values[picked])}%` }} />
    </div>
  );
}
