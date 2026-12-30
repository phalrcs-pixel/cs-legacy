import { useContext, useEffect, useMemo, useState } from "react";
import { SiteLinksContext } from "../components/SiteLinks.jsx";
import { buildLeagueSlides } from "../wrapped/leagueSlides.jsx";
import { buildPlayerSlides, buildTeamSlides } from "../wrapped/personalSlides.jsx";
import { Stage, Story } from "../wrapped/Story.jsx";

function Picker({ data, actions, onExit }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const teams = useMemo(() => Object.values(data.teams).sort((a, b) => (a.eloRank || 999) - (b.eloRank || 999)), [data]);
  const players = useMemo(() => Object.values(data.players).sort((a, b) => (a.ratingRank || 999) - (b.ratingRank || 999) || b.maps - a.maps), [data]);
  const foundTeams = teams.filter((team) => team.name.toLowerCase().includes(needle)).slice(0, needle ? 8 : 5);
  const foundPlayers = players.filter((player) => `${player.name} ${player.label}`.toLowerCase().includes(needle)).slice(0, needle ? 30 : 12);
  return (
    <section className="w-story w-picker">
      <div className="w-top"><span>2026 Wrapped</span><button type="button" onClick={onExit}>Close</button></div>
      <div className="w-picker-body">
        <h2 className="w-headline w-headline-m">Whose year was it?</h2>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Player or team" aria-label="Find a player or team" />
        <button type="button" className="w-action" onClick={actions.openLeague}>Play the league story</button>
        {foundPlayers.length > 0 && <h3>Players</h3>}
        <ul>{foundPlayers.map((player) => <li key={player.key}><button type="button" onClick={() => actions.openPlayer(player.key)}><strong>{player.name}</strong><small>{player.label}</small></button></li>)}</ul>
        {foundTeams.length > 0 && <h3>Teams</h3>}
        <ul>{foundTeams.map((team) => <li key={team.name}><button type="button" onClick={() => actions.openTeam(team.name)}><strong>{team.name}</strong><small>{team.maps} {team.maps === 1 ? "map" : "maps"}</small></button></li>)}</ul>
        {!foundPlayers.length && !foundTeams.length && <p className="w-note">Nobody by that name played in 2026.</p>}
      </div>
    </section>
  );
}

// story: { type: "league" | "player" | "team" | "find", key? }
export default function WrappedPage({ story, setStory, onExit, onOpenMatch }) {
  const site = useContext(SiteLinksContext);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    import("../data/wrapped2026.json").then((file) => { if (!gone) setData(file.default); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);

  const actions = useMemo(() => ({
    openPlayer: (key) => setStory({ type: "player", key }),
    openTeam: (key) => setStory({ type: "team", key }),
    openPicker: () => setStory({ type: "find" }),
    openLeague: () => setStory({ type: "league" }),
    openMatch: onOpenMatch,
    openPage: (type, name) => window.location.assign(`/${type}s/${encodeURIComponent(name)}`),
  }), [setStory, onOpenMatch]);

  // Inside Wrapped a player or team name opens their own story. Everything else opens its page.
  const links = useMemo(() => {
    const storyKey = (type, value) => {
      if (type === "player") return [value, String(value).toLowerCase()].find((key) => Object.hasOwn(data?.players || {}, key));
      return type === "team" && Object.hasOwn(data?.teams || {}, value) ? value : undefined;
    };
    return {
      pattern: site?.pattern,
      resolve(type, value) {
        const key = storyKey(type, value);
        return key ? { story: { type, key }, href: `/wrapped/${type}/${encodeURIComponent(key)}` } : site?.resolve(type, value);
      },
      open: (type, target) => (target.story ? setStory(target.story) : site.open(type, target)),
    };
  }, [data, setStory, site]);

  const view = useMemo(() => {
    if (!data) return null;
    if (story.type === "player") return { title: `${data.players[story.key]?.name || "Player"}, 2026 Wrapped`, slides: buildPlayerSlides(data, story.key, actions) };
    if (story.type === "team") return { title: `${data.teams[story.key]?.name || "Team"}, 2026 Wrapped`, slides: buildTeamSlides(data, story.key, actions) };
    if (story.type === "league") return { title: "CS Legacy 2026 Wrapped", slides: buildLeagueSlides(data, actions) };
    return null;
  }, [data, story, actions]);

  return (
    <SiteLinksContext.Provider value={links}>
    <Stage label="2026 Wrapped">
      {!data
        ? <div className="w-loading"><p>{failed ? "Wrapped could not load. Check your connection and try again." : "Loading 2026…"}</p><button type="button" className="w-action" onClick={onExit}>Back to the site</button></div>
        : view?.slides.length
          ? <Story key={`${story.type}:${story.key || ""}`} title={view.title} slides={view.slides} onExit={onExit} onPicker={actions.openPicker} />
          : <Picker data={data} actions={actions} onExit={onExit} />}
    </Stage>
    </SiteLinksContext.Provider>
  );
}
