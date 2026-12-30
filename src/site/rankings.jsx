import { useState } from "react";
import { LinkRow } from "../components/SiteLinks.jsx";
import { MapPhoto } from "./parts.jsx";
import "./rankings.css";

// The map a player or team has played most, for the photo behind their name.
export function mostPlayedMap(matches, tookPart) {
  const counts = {};
  (matches || []).forEach((saved) => {
    const name = saved.map || saved.match?.map;
    if (name && tookPart(saved.match || saved)) counts[name] = (counts[name] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
}

export const PageHead = ({ title, onBack, children }) => (
  <header className="rk-head"><button type="button" className="site-back" onClick={onBack}>Home</button><h1 className="site-title">{title}</h1>{children}</header>
);

export const Empty = ({ children }) => <p className="rk-empty">{children}</p>;

// First to third, large. The leader stands on a map photo.
export function Podium({ rows, map, unit }) {
  return <ol className="rk-podium">{rows.slice(0, 3).map((row, index) => <li key={row.id}>
    <LinkRow className={index ? "rk-next" : "rk-first on-photo"} label={`Open ${row.label}`} onOpen={row.onOpen}>
      {!index && <MapPhoto map={map} small={false} />}
      <div className="rk-art">{row.art("is-bare")}</div>
      <div className="rk-words"><h2>{row.name || row.label}</h2><p>{row.line}</p>{row.move && <p className="rk-move">{row.move}</p>}</div>
      <p className="rk-number">{row.number}<small>{unit}</small></p>
    </LinkRow>
  </li>)}</ol>;
}

// The rest of the same ranking. `facts` are extra columns that only wide screens have room for.
export function RankList({ rows, from = 1, facts = [], unit }) {
  return <div className={`rk-list ${facts.length ? "has-facts" : ""}`} style={{ "--facts": facts.length }}>
    {facts.length > 0 && <div className="rk-row rk-labels" aria-hidden="true"><span /><span /><span />{facts.map((fact) => <span className="rk-fact" key={fact}>{fact}</span>)}<b>{unit}</b></div>}
    <ol start={from}>{rows.map((row, index) => <li key={row.id}><LinkRow className="rk-row" label={`Open ${row.label}`} onOpen={row.onOpen}>
      <em>{from + index}</em>{row.art("")}<span className="rk-name"><strong>{row.name || row.label}</strong><small>{row.line}</small></span>
      {row.facts?.map((value, column) => <span className="rk-fact" key={facts[column]}><i className="rk-sr">{facts[column]} </i>{value}</span>)}
      <b>{row.move && <small>{row.move}</small>}{row.number}</b>
    </LinkRow></li>)}</ol>
  </div>;
}

// `columns` are [label, value of a row]. The first column stays in view while the rest scroll.
export const StatTable = ({ rows, columns, name, nameLabel, id, onOpen }) => (
  <div className="site-scroll rk-table"><table className="site-table">
    <thead><tr><th>{nameLabel}</th>{columns.map(([label, , text]) => <th key={label} className={text ? undefined : "num"}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={id(row)} className={onOpen && "is-link"} onClick={onOpen && (() => onOpen(row))}>
      <td><span className="rk-cell"><em>{index + 1}</em>{name(row)}</span></td>{columns.map(([label, value, text]) => <td key={label} className={text ? undefined : "num"}>{value(row)}</td>)}
    </tr>)}</tbody>
  </table></div>
);

// Built only once opened, because these tables are long.
export function More({ title, children }) {
  const [open, setOpen] = useState(false);
  return <details className="rk-more" onToggle={(event) => setOpen(event.currentTarget.open)}><summary>{title}</summary>{open && children}</details>;
}
