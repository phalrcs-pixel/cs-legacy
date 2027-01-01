import { useState } from "react";
import { inviteMix, setInviteMix } from "../utils/qualificationEngine.js";
import { openFutureEvents } from "../utils/tournamentPlan.js";
import "../site/builder.css";

const WAYS = [
  ["Season Standings invite", "Season standings", "The best teams this season"],
  ["Power Ranking invite", "Power Rankings", "The best in the latest Power Rankings"],
  ["Team Rating invite", "Team rating", "The highest rated teams"],
  ["Wildcard", "Wild cards", "Drawn from the 8 teams with the fewest maps this season, not counting teams that have not played"],
];

function Mix({ event, onSave }) {
  const saved = inviteMix(event);
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState("");
  const now = counts || saved.counts;
  const left = saved.total - WAYS.reduce((sum, [method]) => sum + now[method], 0);
  const changed = WAYS.some(([method]) => now[method] !== saved.counts[method]);
  const step = (method, by) => setCounts({ ...now, [method]: now[method] + by });
  const save = () => {
    try { onSave(setInviteMix(event, now)); setCounts(null); setError(""); }
    catch (problem) { setError(problem.message); }
  };
  const other = event.fieldSize - saved.total;
  return <details className="tb-more">
    <summary>Who gets into {event.name}</summary>
    <p className="tb-note">{other > 0 && `${other} of ${event.fieldSize} spots are already taken or go to tournament results. `}You choose how the other {saved.total} are filled. Teams are picked when you set the tournament up.</p>
    <ul className="tb-mix">{WAYS.map(([method, label, about]) => <li key={method}>
      <span><strong>{label}</strong><small>{about}</small></span>
      <button type="button" aria-label={`One less from ${label}`} disabled={now[method] <= 0} onClick={() => step(method, -1)}>−</button>
      <b aria-live="polite" aria-label={`${label}: ${now[method]}`}>{now[method]}</b>
      <button type="button" aria-label={`One more from ${label}`} disabled={left <= 0 || (method === "Wildcard" && now[method] >= 8)} onClick={() => step(method, 1)}>+</button>
    </li>)}</ul>
    {error && <p className="tb-error" role="alert">{error}</p>}
    {(changed || left > 0) && <div className="tb-mix-save">
      <button type="button" className="ctl-button is-main" disabled={left !== 0 || !changed} onClick={save}>{left > 0 ? `${left} more to give out` : "Save spots"}</button>
      {changed && <button type="button" className="ctl-button" onClick={() => setCounts(null)}>Undo</button>}
    </div>}
  </details>;
}

// How the open spots of each planned event are filled. Works while another tournament is being played.
export default function InviteMixes({ seasonStore, setSeasonStore, tournamentHistory = [] }) {
  if (!setSeasonStore) return null;
  const events = openFutureEvents(seasonStore?.futureTournaments || [], tournamentHistory).filter((event) => inviteMix(event).total > 0);
  const save = (next) => setSeasonStore((current) => ({ ...current, futureTournaments: (current.futureTournaments || []).map((event) => event.id === next.id ? next : event) }));
  return events.length ? <div className="tb">{events.map((event) => <Mix key={event.id} event={event} onSave={save} />)}</div> : null;
}
