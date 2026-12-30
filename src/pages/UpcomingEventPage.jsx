import { LinkedText, TeamLink } from "../components/SiteLinks.jsx";
import "./upcomingEvent.css";

const FORMATS = { "groups-playoffs": "Groups, then playoffs", "single-elimination": "Single elimination", "double-elimination": "Double elimination", swiss: "Swiss stage, then playoffs" };

// The page of an event that has been announced but not played yet.
export default function UpcomingEventPage({ event, onBack }) {
  const slots = event?.slots || [];
  const qualified = slots.filter((slot) => slot.team?.name);
  const open = new Map();
  slots.filter((slot) => !slot.team?.name).forEach((slot) => {
    const source = slot.source || slot.method || "To be decided";
    open.set(source, (open.get(source) || 0) + 1);
  });
  return (
    <main className="app public-page-v17 upcoming-event">
      <button type="button" className="secondary-button upcoming-back" onClick={onBack}>← Tournaments</button>
      <header>
        <h1>{event.name}</h1>
        <p>{event.status === "Field Locked" ? "All teams are set. No matches played yet." : "Not played yet."}</p>
      </header>
      <dl className="upcoming-facts">
        <div><dt>Teams</dt><dd>{event.fieldSize || slots.length}</dd></div>
        <div><dt>Tier</dt><dd>{event.tier}</dd></div>
        <div><dt>Format</dt><dd>{FORMATS[event.plannedFormat] || "To be announced"}</dd></div>
      </dl>
      <section>
        <h2>{qualified.length ? `${qualified.length} of ${slots.length} teams are in` : "Nobody has qualified yet"}</h2>
        {qualified.length > 0 && <ul className="upcoming-teams">{qualified.map((slot) => <li key={slot.id}><strong><TeamLink name={slot.team.name} /></strong><span><LinkedText>{slot.source || slot.method}</LinkedText></span></li>)}</ul>}
      </section>
      {open.size > 0 && <section>
        <h2>Places still open</h2>
        <ul className="upcoming-open">{[...open].map(([source, count]) => <li key={source}><b>{count}</b><span><LinkedText>{source}</LinkedText></span></li>)}</ul>
      </section>}
    </main>
  );
}
