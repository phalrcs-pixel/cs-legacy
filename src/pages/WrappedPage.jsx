import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildLeagueSlides } from "../wrapped/leagueSlides.jsx";
import { buildPlayerSlides, buildTeamSlides } from "../wrapped/personalSlides.jsx";
import "../wrapped/wrapped.css";

const HOLD_MS = 220;

function Story({ title, slides, onExit, onPicker }) {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const [hidden, setHidden] = useState(document.hidden);
  const press = useRef(null);
  const slide = slides[index];
  const paused = held || stopped || hidden;
  const go = useCallback((step) => setIndex((now) => Math.max(0, Math.min(slides.length - 1, now + step))), [slides.length]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onExit();
      if (event.target.closest?.("button, input") && (event.key === " " || event.key === "Enter")) return;
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === " ") { event.preventDefault(); setStopped((now) => !now); }
    };
    const onVisibility = () => setHidden(document.hidden);
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onVisibility); };
  }, [go, onExit]);

  function down(event) {
    if (event.target.closest("button, input, a")) return;
    press.current = { at: Date.now(), x: event.clientX, y: event.clientY };
    setHeld(true);
  }
  function up(event) {
    const start = press.current;
    press.current = null;
    setHeld(false);
    if (!start) return;
    const moved = event.clientX - start.x;
    if (Math.abs(moved) > 45) { go(moved < 0 ? 1 : -1); return; }
    if (Date.now() - start.at > HOLD_MS || Math.abs(event.clientY - start.y) > 20) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(event.clientX - box.left < box.width * 0.33 ? -1 : 1);
  }

  return (
    <section className={`w-story w-theme-${slide.theme} ${paused ? "w-paused" : ""}`} aria-roledescription="story" aria-label={title}>
      <div className="w-bars" aria-hidden="true">
        {slides.map((item, position) => (
          <span key={item.id} className={position < index ? "done" : position === index ? "now" : ""}>
            {/* The bar's own animation is the timer, so pausing one pauses both. */}
            <i style={{ "--s": `${item.seconds || 6}s` }} onAnimationEnd={position === index ? () => go(1) : undefined} />
          </span>
        ))}
      </div>
      <div className="w-top">
        <span>{title}</span>
        <button type="button" onClick={() => setStopped((now) => !now)}>{stopped ? "Play" : "Pause"}</button>
        <button type="button" onClick={onPicker}>Find</button>
        <button type="button" onClick={onExit}>Close</button>
      </div>
      <div className="w-slide" key={slide.id} aria-live="polite" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { press.current = null; setHeld(false); }}>
        {slide.content}
      </div>
    </section>
  );
}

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
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    import("../data/wrapped2026.json").then((file) => { if (!gone) setData(file.default); }).catch(() => { if (!gone) setFailed(true); });
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { gone = true; document.body.style.overflow = before; };
  }, []);

  const actions = useMemo(() => ({
    openPlayer: (key) => setStory({ type: "player", key }),
    openTeam: (key) => setStory({ type: "team", key }),
    openPicker: () => setStory({ type: "find" }),
    openLeague: () => setStory({ type: "league" }),
    openMatch: onOpenMatch,
  }), [setStory, onOpenMatch]);

  const view = useMemo(() => {
    if (!data) return null;
    if (story.type === "player") return { title: `${data.players[story.key]?.name || "Player"}, 2026 Wrapped`, slides: buildPlayerSlides(data, story.key, actions) };
    if (story.type === "team") return { title: `${data.teams[story.key]?.name || "Team"}, 2026 Wrapped`, slides: buildTeamSlides(data, story.key, actions) };
    if (story.type === "league") return { title: "CS Legacy 2026 Wrapped", slides: buildLeagueSlides(data, actions) };
    return null;
  }, [data, story, actions]);

  return (
    <div className="w-stage" role="dialog" aria-modal="true" aria-label="2026 Wrapped">
      {!data
        ? <div className="w-loading"><p>{failed ? "Wrapped could not load. Check your connection and try again." : "Loading 2026…"}</p><button type="button" className="w-action" onClick={onExit}>Back to the site</button></div>
        : view?.slides.length
          ? <Story key={`${story.type}:${story.key || ""}`} title={view.title} slides={view.slides} onExit={onExit} onPicker={actions.openPicker} />
          : <Picker data={data} actions={actions} onExit={onExit} />}
    </div>
  );
}
