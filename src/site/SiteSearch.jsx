import { useState } from "react";
import { TeamTag } from "./parts.jsx";
import { searchSite } from "../utils/siteSearch.js";

// The search box in the main menu of the public site and of the admin.
export default function SiteSearch({ teams, players, onTeam, onPlayer }) {
  const [query, setQuery] = useState("");
  const found = searchSite(query, { teams, players });
  const pick = (open, name) => { setQuery(""); open(name); };
  return (
    <div className="site-search">
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a player or team" aria-label="Find a player or team" />
      {query.trim() && <div className="site-found">
        {found.teams.map((team) => <button type="button" key={team.id} onClick={() => pick(onTeam, team.name)}><TeamTag name={team.name} size="is-small" /><span>{team.name}</span><small>Team</small></button>)}
        {found.players.map(({ player, name, note }) => <button type="button" key={player.id} onClick={() => pick(onPlayer, player.name)}><span>{name}</span><small>{note}</small></button>)}
        {!found.teams.length && !found.players.length && <p>No players or teams found.</p>}
      </div>}
    </div>
  );
}
