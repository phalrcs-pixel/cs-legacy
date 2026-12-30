import { createContext, useContext } from "react";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";

// Every player, team, match and tournament name on the public site can open its page.
// Without a provider (admin screens share these pages) or without a page to open,
// the same components show plain text.
export const SiteLinksContext = createContext(null);

function SiteLink({ type, value, className = "", children }) {
  const links = useContext(SiteLinksContext);
  const target = links?.resolve(type, value);
  if (!target) return className ? <span className={className}>{children}</span> : children;
  return (
    <a
      className={`site-link ${className}`.trim()}
      href={target.href}
      onClick={(event) => {
        event.stopPropagation();
        // Leave "open in a new tab" to the browser.
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        links.open(type, target);
      }}
    >{children}</a>
  );
}

export const TeamLink = ({ name, className, children }) => <SiteLink type="team" value={name} className={className}>{children ?? name}</SiteLink>;
export const PlayerLink = ({ name, className, children }) => <SiteLink type="player" value={name} className={className}>{children ?? name}</SiteLink>;
export const EventLink = ({ name, id, className, children }) => <SiteLink type="event" value={id || name} className={className}>{children ?? name}</SiteLink>;
export const MatchLink = ({ id, className, children }) => <SiteLink type="match" value={id} className={className}>{children}</SiteLink>;

// Where a whole name starts in a text, never the middle of a longer one.
const wordAt = (text, name) => (name ? text.search(new RegExp(`(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u")) : -1);

// Links the team and tournament names inside a sentence, such as "NAVI 2021 vs Spirit 2026".
// Player names could be ordinary words ("rain"), so only the player or players given are linked.
export function LinkedText({ children, player }) {
  const links = useContext(SiteLinksContext);
  const text = String(children ?? "");
  if (!links?.pattern) return text;
  const first = [].concat(player || []).filter((name) => links.resolve("player", name))
    .flatMap((name) => [name, getPlayerDisplayName({ name })].map((shown) => ({ name, shown, at: wordAt(text, shown) })))
    .filter((found) => found.at >= 0).sort((a, b) => a.at - b.at || b.shown.length - a.shown.length)[0];
  if (first) return <>
    <LinkedText>{text.slice(0, first.at)}</LinkedText>
    <PlayerLink name={first.name}>{first.shown}</PlayerLink>
    <LinkedText player={player}>{text.slice(first.at + first.shown.length)}</LinkedText>
  </>;
  return text.split(links.pattern).map((part, index) => {
    if (index % 2 === 0) return part;
    return links.resolve("team", part) ? <TeamLink key={index} name={part} /> : <EventLink key={index} name={part} />;
  });
}

// A card or row that opens one page, while the names inside it open their own.
// Use it in place of a <button> that wraps such names: links cannot sit inside a button.
export function LinkRow({ label, onOpen, className = "", children, ...rest }) {
  return (
    <div {...rest} className={`link-row ${className}`.trim()} onClick={onOpen}>
      {children}
      <button type="button" className="link-row-cover" aria-label={label} />
    </div>
  );
}
