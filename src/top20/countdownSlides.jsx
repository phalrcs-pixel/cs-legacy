// This file exports a slide builder, not a component, so fast refresh does not apply.
/* oxlint-disable react/only-export-components */
import { playerTone } from "../site/tones.js";
import { Headline, Lead, Note } from "../wrapped/parts.jsx";
import Top20Card from "./Top20Card.jsx";
import "../wrapped/personal.css";
import "./countdown.css";

const delay = (d) => ({ "--d": d });

// From 20 to 1, each player with their whole card.
export function buildCountdownSlides(data, actions) {
  const slides = [];
  const add = (id, theme, seconds, place, content, tone) => slides.push({ id, theme, tone, seconds, place, content: <div className={`wp t20s slide-${id}`}>{content}</div> });
  const { players } = data;

  add("open", "sand", 6, 20, <>
    <p className="t20s-open w-in" aria-hidden="true"><b>Top</b><b>20</b></p>
    <Headline size="m">The best players of {data.year}</Headline>
    <Lead>{data.qualified} players qualified. We start at number 20.</Lead>
  </>);

  [...players].reverse().forEach((player, index) => {
    const { place, name, team } = player;
    if (place === 1) {
      const best = player.notable.filter((item) => item.rank === 1 && !item.tied);
      add("clues", "ink", 8, 2, <>
        <Headline>One player left</Headline>
        <Lead>Nobody on the list did better in any of these</Lead>
        <ul className="t20s-clues">{best.map((item, at) => <li key={item.label} className="w-in" style={delay(at * 3 + 3)}><b>{item.value.toFixed(item.digits)}{item.unit}</b><span>{item.label}</span></li>)}</ul>
      </>);
    }
    slides.push({ id: `card-${place}`, theme: "ink", tone: playerTone(name, team), seconds: 20, place, content: <div className="t20s-card w-in">
      <Top20Card player={player} year={data.year} onOpenPlayer={actions.openPlayer} onOpenTeam={actions.openTeam} onOpenMatch={actions.openMatch} />
    </div> });
  });

  add("all", "ink", 20, 1, <>
    <Headline size="m">The Top 20 of {data.year}</Headline>
    <ol className="t20s-all">{[...players].reverse().map((player) => <li key={player.place}><button type="button" onClick={() => actions.openPlace(player.place)}><b>{player.place}</b><span>{player.name}</span></button></li>)}</ol>
    <Note>Tap a name to open their card.</Note>
  </>);
  return slides;
}
