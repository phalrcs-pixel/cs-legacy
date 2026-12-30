import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { EventLink, LinkRow, TeamLink } from "../components/SiteLinks.jsx";
import { MapPhoto, TeamTag } from "./parts.jsx";

// Version labels read "2018 · Astralis"; the team itself is "Astralis 2018".
export const teamOfVersion = (label) => String(label || "").replace(/^(\d{4}) · (.+)$/, "$2 $1");

// The open section. It is kept with this history entry, so the browser's Back returns to it.
export function useSection(name) {
  const [section, setSection] = useState(() => {
    const saved = window.history.state?.profileSection;
    return saved?.name === name ? saved.id : "overview";
  });
  const tabs = useRef(null);
  function open(id, { jump = false } = {}) {
    flushSync(() => setSection(id));
    window.history.replaceState({ ...window.history.state, profileSection: { name, id } }, "");
    if (jump) tabs.current?.scrollIntoView({ block: "start" });
  }
  return { section, open, tabs };
}

export const Sections = ({ items, nav }) => (
  <nav className="site-tabs prof-tabs" aria-label="Profile sections" ref={nav.tabs}>
    {items.map(([id, label]) => <button type="button" key={id} aria-pressed={nav.section === id} onClick={(event) => { nav.open(id); event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); }}>{label}</button>)}
  </nav>
);

export const Figures = ({ items, className = "" }) => (
  <dl className={`prof-figures ${className}`.trim()}>{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
);

export const Meter = ({ value, marks = [] }) => (
  <span className="prof-meter" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />{marks.map((mark) => <em key={mark} style={{ left: `${mark}%` }} />)}</span>
);

// A table on a wide screen. On a phone each row is its name and main number, with the rest below.
export function StatTable({ columns, rows, lead }) {
  return (
    <table className="site-table prof-table">
      <thead><tr>{columns.map((label, index) => <th key={label} scope="col" className={index ? "num" : undefined}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.key} className={row.dim ? "is-dim" : undefined}>{row.cells.map((cell, index) => (
        <td key={columns[index]} data-label={columns[index]} className={[index ? "num" : "is-name", index === lead && "is-lead", (cell === null || cell === "") && "is-empty"].filter(Boolean).join(" ")}>{cell === null || cell === "" ? "–" : cell}</td>
      ))}</tr>)}</tbody>
    </table>
  );
}

const VERBS = { Win: "Beat", Loss: "Lost to", Tie: "Drew with" };

// One played map: on its photo in the overview, or as a line with the opponent's logo in a long list.
export function MatchItem({ match, photo = false, onOpen }) {
  const { opponent, result, score, map, event, rating, when } = match;
  return (
    <LinkRow className={`${photo ? "prof-tile on-photo" : "prof-row"} is-${result.toLowerCase()}`} label={`Open the match against ${opponent} on ${map}`} onOpen={onOpen}>
      {photo && <MapPhoto map={map} />}
      <TeamTag name={opponent} />
      <div className="prof-match-name"><strong><span>{VERBS[result]}</span> <TeamLink name={opponent} /></strong><small>{map}{event && <>, <EventLink name={event.name} id={event.id} /></>}{when && <>, {when}</>}</small></div>
      <b>{score[0]}-{score[1]}{rating !== undefined && <small>{rating} rating</small>}</b>
    </LinkRow>
  );
}

// A map on its own photo. Pressing it shows the rest of the numbers.
export function MapTile({ name, value, note, share, best, stats }) {
  return (
    <li className="prof-map on-photo"><MapPhoto map={name} />
      <details>
        <summary><strong>{name}</strong><b className={best ? "is-best" : undefined}>{value}</b><span>{note}</span><Meter value={share} /></summary>
        <Figures items={stats} className="is-close" />
      </details>
    </li>
  );
}

export const TrophyCard = ({ team, event, children }) => (
  <li className="prof-trophy"><div><TeamTag name={team} size="is-bare" /></div><strong><EventLink name={event.name} id={event.id} /></strong><p>{children}</p></li>
);

export const Fold = ({ title, children }) => <details className="prof-fold"><summary>{title}</summary>{children}</details>;
