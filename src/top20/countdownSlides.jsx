// This file exports a slide builder, not a component, so fast refresh does not apply.
/* oxlint-disable react/only-export-components */
import { EventLink, LinkedText, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { playerPortrait } from "../site/art.js";
import { TeamTag } from "../site/parts.jsx";
import { Action, Fit, Headline, Lead, Note } from "../wrapped/parts.jsx";
import "../wrapped/personal.css";
import "./countdown.css";

const THEMES = ["blue", "sand", "ink", "red", "bone", "green"];
const delay = (d) => ({ "--d": d });

// From 20 to 1. The top ten also show what they won, and the top three their best map.
export function buildCountdownSlides(data, actions) {
  const slides = [];
  const add = (id, theme, seconds, place, content) => slides.push({ id, theme, seconds, place, content: <div className={`wp t20s slide-${id}`}>{content}</div> });
  const { players } = data;

  add("open", "sand", 6, 20, <>
    <p className="t20s-open w-in" aria-hidden="true"><b>Top</b><b>20</b></p>
    <Headline size="m">The best players of {data.year}</Headline>
    <Lead>{data.qualified} players qualified. We start at number 20.</Lead>
  </>);

  [...players].reverse().forEach((player, index) => {
    const { place, name, key, team, role, reason, bestMap } = player;
    const photo = playerPortrait(name, team);
    // Neighbouring slides never share a colour.
    const theme = THEMES[index % THEMES.length], next = THEMES[(index + 2) % THEMES.length], last = THEMES[(index + 4) % THEMES.length];
    if (place === 1) {
      const best = player.notable.filter((item) => item.rank === 1 && !item.tied);
      add("clues", "ink", 8, 2, <>
        <Headline>One player left</Headline>
        <Lead>Nobody on the list did better in any of these</Lead>
        <ul className="t20s-clues">{best.map((item, at) => <li key={item.label} className="w-in" style={delay(at * 3 + 3)}><b>{item.value.toFixed(item.digits)}{item.unit}</b><span>{item.label}</span></li>)}</ul>
      </>);
    }
    add(`reveal-${place}`, place === 1 ? "sand" : theme, place === 1 ? 9 : 7, place, <>
      <div className="t20s-top"><div className={photo ? "t20s-face w-in" : "t20s-face is-logo w-in"} style={delay(5)}>{photo ? <img src={photo} alt="" /> : <TeamTag name={team} size="is-bare" />}</div><p className={`t20s-number ${place === 1 ? "is-first" : ""}`} aria-label={`Number ${place}`}><span>{place}</span></p></div>
      <div>
        <Fit max={place === 1 ? 84 : 66} d={6} link={<PlayerLink name={key}>{name}</PlayerLink>}>{name}</Fit>
        <p className="t20s-team w-in" style={delay(8)}><b><TeamLink name={team} /></b> {role}</p>
      </div>
      <p className="t20s-reason w-in" style={delay(10)}><LinkedText>{reason}</LinkedText></p>
      <Action onClick={() => actions.openPlace(place)}>See the full card</Action>
    </>);

    const honours = [["MVP", player.mvps], ["EVP", player.evps], ["1st", player.first], ["2nd", player.second], ["3rd", player.third]]
      .flatMap(([label, events]) => events.map((event) => ({ label, event })));
    if (place <= 10 && honours.length) add(`honours-${place}`, next, 7, place, <>
      <Fit max={44}>{name}</Fit>
      <Lead>Awards and finishes in {data.year}</Lead>
      <ul className="t20s-honours">{honours.map(({ label, event }, at) => <li key={`${label}-${event}`} className="w-in" style={delay(at + 2)}><b className={`is-${label.toLowerCase()}`}>{label}</b><span><EventLink name={event} /></span></li>)}</ul>
    </>);
    if (place <= 3 && bestMap) add(`map-${place}`, last, 7, place, <>
      <Lead>{name} on their best map of the year</Lead>
      <p className="t20s-score w-in" style={delay(1)} aria-label={`${bestMap.kills} kills and ${bestMap.deaths} deaths`}><b>{bestMap.kills}</b><i>-</i><b>{bestMap.deaths}</b></p>
      <Note>Kills and deaths, for a {bestMap.rating.toFixed(2)} rating.</Note>
      <Lead>{bestMap.map}, {bestMap.score} against <TeamLink name={bestMap.opponent} />{bestMap.event && <> at the <EventLink name={bestMap.event} /></>}</Lead>
      {bestMap.matchId && <Action onClick={() => actions.openMatch(bestMap.matchId)}>Open the match</Action>}
    </>);
  });

  add("all", "ink", 20, 1, <>
    <Headline size="m">The Top 20 of {data.year}</Headline>
    <ol className="t20s-all">{[...players].reverse().map((player) => <li key={player.place}><button type="button" onClick={() => actions.openPlace(player.place)}><b>{player.place}</b><span>{player.name}</span></button></li>)}</ol>
    <Note>Tap a name for their full card.</Note>
  </>);
  return slides;
}
