// Pieces only the admin shows, in the public site's look.
import { MapPhoto, TeamTag } from "./parts.jsx";
import "./admin.css";

// The top of an admin-only page: a map photo like the public pages have, with both logos when there is a match.
export const AdminHead = ({ map, title, onBack, back = "Home", teams = [], actions, children }) => (
  <header className="ad-head">
    <div className="ad-bar"><button type="button" className="site-back" onClick={onBack}>{back}</button>{actions}</div>
    <div className="ad-hero on-photo">
      <MapPhoto map={map} small={false} />
      {teams.length > 0 && <div className="ad-logos">{teams.map((name, index) => <TeamTag key={index} name={name} size="is-bare" />)}</div>}
      <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
    </div>
  </header>
);

// Controls added to a page the public site also has.
export const AdminTools = ({ title = "Admin", children }) => (
  <section className="admin-tools" aria-label={title}><h2>{title}</h2>{children}</section>
);
