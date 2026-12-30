import { Places } from "../site/eventParts.jsx";
import { formatText, takenSlots } from "../site/events.js";
import { SectionHead, TeamTag } from "../site/parts.jsx";
import "../site/tournaments.css";

// The page of an event that has been announced but not played yet.
export default function UpcomingEventPage({ event, onBack }) {
  const size = event?.slots?.length || event?.fieldSize || 0, taken = takenSlots(event);
  return (
    <div className="site-page events">
      <button type="button" className="site-back" onClick={onBack}>Tournaments</button>
      <header className="ev-hero is-plain on-photo">
        <div>
          <h1>{event.name}</h1>
          <p>{[event.tier && `${event.tier}-Tier`, `${event.fieldSize || size} teams`, formatText(event.plannedFormat, "format to be announced")].filter(Boolean).join(", ")}</p>
          <p>{event.status === "Field Locked" ? "All teams are set. No matches played yet." : "Not played yet."}</p>
        </div>
        {taken.length > 0 && <div className="ev-wall" aria-hidden="true">{taken.slice(0, 9).map((slot) => <TeamTag key={slot.id} name={slot.team.name} size="is-bare" />)}</div>}
      </header>
      <section className="ev-section">
        <SectionHead title={taken.length ? `${taken.length} of ${size} teams are in` : "Nobody has qualified yet"} />
        <Places event={event} />
      </section>
    </div>
  );
}
