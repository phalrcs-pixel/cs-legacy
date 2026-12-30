import { useEffect, useState } from "react";
import { widest } from "./parts.jsx";
import "./profileWrapped.css";

const THEMES = ["sand", "blue", "red"];
let loaded = null; // Kept for the visit, so the next profile shows its banner at once.

const plural = (value, one, many = `${one}s`) => [value.toLocaleString("en-US"), value === 1 ? one : many];
const playerFigures = (item) => [
  plural(item.trophies.length, "trophy", "trophies"), plural(item.eventMvps, "event MVP"),
  plural(item.mvps, "match MVP"), plural(item.clutches, "clutch won", "clutches won"), plural(item.kills, "kill"), plural(item.maps, "map"),
];
const teamFigures = (item) => [
  plural(item.trophies.length, "trophy", "trophies"), [`${item.seriesWins} of ${item.series}`, "series won"], plural(item.maps, "map"),
];

// The 2026 Wrapped of one player or team, at the top of their profile. Tapping it plays the story.
export default function ProfileWrapped({ type, name, onOpen }) {
  const [data, setData] = useState(loaded);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) return undefined;
    let gone = false;
    import("../data/wrapped2026.json").then((file) => { loaded = file.default; if (!gone) setData(loaded); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);

  const group = data?.[type === "team" ? "teams" : "players"];
  // Players are stored by internal name, so every version of a player has their own story.
  const key = type === "team" ? name.trim() : name.trim().toLowerCase();
  const item = group && (Object.hasOwn(group, key) ? group[key] : null);
  if (failed || item === null) return null;

  const theme = THEMES[[...key].reduce((sum, letter) => sum + letter.codePointAt(0), 0) % THEMES.length];
  if (!item) return <div className={`pw pw-${theme}`} aria-hidden="true" />;
  const figures = (type === "team" ? teamFigures : playerFigures)(item).filter(([value]) => value !== "0" && !String(value).startsWith("0 of")).slice(0, 2);
  return (
    <button type="button" className={`pw pw-${theme}`} onClick={() => onOpen({ type, key })} aria-label={`Play the 2026 Wrapped of ${item.name}: ${item.title}`}>
      <span className="pw-year" aria-hidden="true">26</span>
      <span className="pw-body">
        <span className="pw-who">{item.name} in 2026</span>
        <strong className="pw-title" style={{ "--pw-word": widest(item.title).toFixed(2), "--pw-line": widest(item.title.replaceAll(" ", "-")).toFixed(2) }}>{item.title}</strong>
        <span className="pw-tagline">{item.tagline}</span>
        <span className="pw-foot">
          <span className="pw-figures">{figures.map(([value, label]) => <span key={label}><b>{value}</b> {label}</span>)}</span>
          <span className="pw-play"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.500v13l11-6.500Z" /></svg><span>Play<span className="pw-play-more"> Wrapped</span></span></span>
        </span>
      </span>
    </button>
  );
}
