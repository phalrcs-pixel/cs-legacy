import { mapPhoto, playerPortrait, teamLogo } from "./art.js";
import { teamTag } from "./teamTag.js";
import { mapTone, teamTone, usePageTone } from "./tones.js";
import "./site.css";

// The team's logo, or its initials when there is none. It only repeats the name beside it, so screen readers skip it.
export function TeamTag({ name, size = "" }) {
  const logo = teamLogo(name);
  const tone = size === "is-bare" ? teamTone(name) : null;
  return <i style={tone ? { "--team": tone } : undefined} className={`team-tag ${size} ${logo ? "has-logo" : ""}`.trim()} aria-hidden="true">{logo ? <img src={logo} alt="" loading="lazy" /> : teamTag(name)}</i>;
}

// A player's portrait, or their team's logo when the game has no picture of them.
export function PlayerFace({ player, team, size = "" }) {
  const face = playerPortrait(player, team);
  return face ? <i className={`player-face ${size}`.trim()} aria-hidden="true"><img src={face} alt="" loading="lazy" /></i> : <TeamTag name={team} size={size} />;
}

// The large version leads its page, so it also sets the page colour.
export function MapPhoto({ map, small = true }) {
  usePageTone(small ? null : mapTone(map));
  const photo = mapPhoto(map, small);
  return photo ? <img className="map-photo" src={photo} alt="" loading={small ? "lazy" : "eager"} /> : null;
}

// How one map went: the line climbs when `team` wins a round and falls when they lose one.
export function LeadChart({ match, team }) {
  const side = match?.teams?.find((item) => item.name === team);
  const rounds = (match?.rounds || []).filter((round) => round.winnerTeamId);
  if (!side || !rounds.length) return null;
  const leads = [0];
  rounds.forEach((round) => leads.push(leads.at(-1) + (round.winnerTeamId === side.id ? 1 : -1)));
  const top = Math.max(2, ...leads), low = Math.min(0, ...leads);
  const x = (index) => (100 * index) / rounds.length, y = (lead) => (40 * (top - lead)) / (top - low);
  const line = leads.map((lead, index) => {
    if (!index) return `M0 ${y(0)}`;
    const middle = (x(index - 1) + x(index)) / 2;
    return `C${middle} ${y(leads[index - 1])} ${middle} ${y(lead)} ${x(index)} ${y(lead)}`;
  }).join("");
  return (
    <svg className="lead-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${team} led by up to ${Math.max(...leads)} and trailed by up to ${-low} rounds`}>
      <path className="even" d={`M0 ${y(0)}H100`} /><path className="area" d={`${line}V${y(0)}H0Z`} /><path className="line" d={line} />
    </svg>
  );
}

export const SectionHead = ({ title, action, onAction }) => (
  <header className="site-head"><h2>{title}</h2>{action && <button type="button" className="site-more" onClick={onAction}>{action}</button>}</header>
);
