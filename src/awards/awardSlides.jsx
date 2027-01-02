// This file exports a slide builder, not a component, so fast refresh does not apply.
/* oxlint-disable react/only-export-components */
import { EventLink, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { mapPhoto, playerPicture } from "../site/art.js";
import { PhotoFrom, PlayerFace, TeamTag } from "../site/parts.jsx";
import { mapTone, playerTone, teamTone } from "../site/tones.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { Count, Fit, Headline, Lead, Note } from "../wrapped/parts.jsx";
import { ordinal } from "./compare.js";
import "./awards.css";

const delay = (d) => ({ "--d": d });
const nameOf = (player) => getPlayerDisplayName(player);
const teamLabel = (player) => getPlayerVersionLabel(player, player.teamName) || player.teamName;
const toneOf = (player) => playerTone(player, player.teamName);
const count = (value, one, many) => `${value} ${value === 1 ? one : many}`;
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const word = (value) => WORDS[value] || String(value);

function Portrait({ player }) {
  const photo = playerPicture(player, player.teamName);
  return <div className={`aw-portrait ${photo ? "" : "is-logo"} ${photo?.wide ? "is-wide" : ""}`} aria-hidden="true">{photo ? <><img src={photo.src} alt="" /><PhotoFrom from={photo.from} /></> : <TeamTag name={player.teamName} size="is-bare" />}</div>;
}
const Figures = ({ rows, from = 4 }) => <dl className="aw-figures">{rows.map(([label, value], index) => <div key={label} className="w-in" style={delay(index + from)}><dd>{value}</dd><dt>{label}</dt></div>)}</dl>;

// A picture on one side and the words on the other; on a phone the picture is on top.
const Split = ({ picture, children, className = "" }) => <div className={`aw-split ${className}`}>{picture}<div className="aw-words">{children}</div></div>;

const Who = ({ player, label }) => <>
  <p className="aw-label w-in">{label}</p>
  <Fit className="aw-name" max={104} d={1} link={<PlayerLink name={player.name}>{nameOf(player)}</PlayerLink>}>{nameOf(player)}</Fit>
  <p className="aw-team w-in" style={delay(2)}><TeamTag name={player.teamName} size="is-small" /><TeamLink name={player.teamName}>{teamLabel(player)}</TeamLink></p>
</>;

// The winner against the others, in the order they finished.
const Compare = ({ columns, rows }) => <table className="aw-compare w-in" style={delay(4)}>
  <thead><tr><th scope="col" aria-label="Name" />{columns.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
  <tbody>{rows.map(({ id, name, values }, index) => <tr key={id} className={index ? "" : "is-winner"}><th scope="row">{name}</th>{values.map((value, cell) => <td key={columns[cell]}>{value}</td>)}</tr>)}</tbody>
</table>;
const Ranks = ({ rows, total, from = 7 }) => <ol className="aw-stats w-in" style={delay(from)}>{rows.map(({ label, value, place, tied }) => <li key={label} className={place === 1 ? "is-first" : ""}><b>{value}</b><span>{label}</span><strong>{tied ? "Joint " : ""}{ordinal(place)}<small> of {total}</small></strong></li>)}</ol>;

const Score = ({ values }) => <b className="aw-score" aria-label={`${values[0]} to ${values[1]}`}>{values[0]}<i>-</i>{values[1]}</b>;

export function buildAwardSlides(show) {
  const slides = [];
  let chapter = "Opening";
  const add = (id, content, { tone = null, next, photo = null, theme = "ink" } = {}) => slides.push({ id, theme, tone, next, chapter,
    content: <div className={`aw slide-${id}`}>{photo && <img className="aw-backdrop" src={photo} alt="" />}{content}</div> });

  const { totals, previous, champions, final } = show;
  const finalMap = final?.maps?.at(-1)?.map;
  add("open", <div className="aw-open">
    <h2><span className="w-in">{show.name}</span><span className="w-in" style={delay(3)}>Awards</span></h2>
    <Lead>{word(champions.length)} events are in the books. Now for the trophies nobody could win in a single weekend.</Lead>
  </div>, { photo: mapPhoto(finalMap), tone: mapTone(finalMap), next: "Start the show" });

  const change = (name) => previous && <small>{previous.totals[name].toLocaleString("en-US")} in {previous.name}</small>;
  add("numbers", <>
    <Headline size="m">{previous && totals.maps > previous.totals.maps ? `Bigger than ${previous.name}` : `${show.name} in numbers`}</Headline>
    <dl className="aw-totals">{[["maps", "maps"], ["rounds", "rounds"], ["teams", "teams"], ["events", "events"]].map(([name, label], index) => <div key={name} className="w-in" style={delay(index * 2 + 1)}><dt>{label}{change(name)}</dt><dd><Count value={totals[name]} /></dd></div>)}</dl>
  </>, { tone: mapTone("nuke") });

  chapter = "Champions";
  const winners = new Set(champions.map((event) => event.champion)).size;
  add("champions", <>
    <Headline size="m">{winners === champions.length ? `${word(champions.length)} events, a new champion every time` : `${word(champions.length)} events, ${word(winners).toLowerCase()} champions`}</Headline>
    <ol className={`aw-champions ${champions.length > 4 ? "is-many" : ""}`}>{champions.map((event, index) => <li key={event.id} className="w-in" style={delay(index + 1)}>
      <TeamTag name={event.champion} size="is-bare" />
      <div><strong><TeamLink name={event.champion} /></strong><small><EventLink name={event.name} id={event.id} /></small>{event.mvp && <small>MVP <PlayerLink name={event.mvp.name}>{nameOf(event.mvp)}</PlayerLink></small>}</div>
    </li>)}</ol>
  </>, { next: final?.winner ? "See the last final" : undefined });

  if (final?.winner) add("final", <Split picture={<div className="aw-portrait is-logo w-in" aria-hidden="true"><TeamTag name={final.winner} size="is-bare" /></div>}>
    <p className="aw-label w-in"><EventLink name={final.event} id={final.id} /></p>
    <Fit className="aw-name is-team" max={76} d={1} link={<TeamLink name={final.winner} />}>{final.winner}</Fit>
    <Lead>Beat <TeamLink name={final.loser} /> {final.score.join("-")} to win the last trophy of the season.</Lead>
    <ol className="aw-maps">{final.maps.map((game, index) => <li key={`${game.map}-${index}`} className="w-in" style={delay(index + 4)}><span>{game.map}</span><Score values={game.score} /></li>)}</ol>
  </Split>, { tone: teamTone(final.winner) });

  const addAward = (award) => {
    chapter = "Awards";
    add(`${award.type}-nominees`, <>
      <Headline>{award.title}</Headline>
      <Lead>{award.about}</Lead>
      <ul className="aw-nominees">{award.nominees.map(({ player, figures }, index) => <li key={player.name} className="w-in" style={delay(index + 2)}>
        <PlayerFace player={player} team={player.teamName} size="is-bare" />
        <div><strong>{nameOf(player)}</strong><small>{teamLabel(player)}</small></div>
        <p><b>{figures[0][1]}</b><span>{figures[0][0].toLowerCase()}</span></p>
      </li>)}</ul>
    </>, { next: "Reveal the winner" });
    const { winner, compared } = award;
    add(`${award.type}-winner`, <Split picture={<Portrait player={winner.player} />}>
      <Who player={winner.player} label={award.title} />
      <Compare columns={[...winner.figures.map(([label]) => label), "Score"]} rows={compared.map(({ player, figures, score }) => ({ id: player.name, name: nameOf(player), values: [...figures.map(([, value]) => value), score.toFixed(1)] }))} />
    </Split>, { tone: toneOf(winner.player) });
  };
  const late = show.awards.filter((award) => ["impact", "rifler", "awper"].includes(award.type));
  show.awards.filter((award) => !late.includes(award)).forEach(addAward);

  chapter = "Moments";
  const [back, ...moreBacks] = show.comebacks;
  if (back) add("comeback", <>
    <Headline size="m">The comeback of the season</Headline>
    <div className="aw-turn"><p className="w-in"><Score values={back.from} /><span>{back.winner} were {back.down} rounds down</span></p><p className="w-in" style={delay(8)}><Score values={back.score} /><span>and beat <TeamLink name={back.loser} /> on {back.map}</span></p></div>
    <Note><EventLink name={back.event} /></Note>
    {moreBacks.length > 0 && <ol className="aw-list">{moreBacks.map((item, index) => <li key={item.id} className="w-in" style={delay(index + 11)}><div><strong><TeamLink name={item.winner} /></strong><small>from {item.from.join("-")} down to beat {item.loser} on {item.map}</small></div><Score values={item.score} /></li>)}</ol>}
  </>, { photo: mapPhoto(back.map), tone: mapTone(back.map) });
  const [shock, ...shocks] = show.upsets;
  if (shock) add("upset", <>
    <Headline size="m">The upset of the season</Headline>
    <div className="aw-versus">{[shock.winner, shock.loser].map((name, index) => <div key={name} className={`w-in ${index ? "is-out" : ""}`} style={delay(index + 1)}><TeamTag name={name} size="is-bare" /><strong><TeamLink name={name} /></strong><small>Rated {Math.round(shock.ratings[index])}</small></div>)}<Score values={shock.score} /></div>
    <Note><EventLink name={shock.event} />, {shock.stage}. Nobody beat a team rated further above them on the day.</Note>
    {shocks.length > 0 && <ol className="aw-list">{shocks.map((item, index) => <li key={`${item.event}-${item.winner}`} className="w-in" style={delay(index + 5)}><div><strong><TeamLink name={item.winner} /></strong><small>rated {Math.round(item.ratings[0])}, beat {item.loser}, rated {Math.round(item.ratings[1])}, {item.event}</small></div><Score values={item.score} /></li>)}</ol>}
  </>, { tone: teamTone(shock.winner) });
  const { longest } = show;
  if (longest) add("longest", <>
    <Headline size="m">The map that would not end</Headline>
    <p className="aw-big w-in"><Count value={longest.score[0] + longest.score[1]} /><span>rounds</span></p>
    <ol className="aw-list is-large">{[longest.winner, longest.loser].map((name, index) => <li key={name} className="w-in" style={delay(index + 3)}><TeamTag name={name} /><div><strong><TeamLink name={name} /></strong></div><b className="aw-score">{longest.score[index]}</b></li>)}</ol>
    <Note>{longest.map}, <EventLink name={longest.event} /></Note>
  </>, { photo: mapPhoto(longest.map), tone: mapTone(longest.map) });

  late.forEach((award) => { addAward(award); slides.slice(-2).forEach((slide) => { slide.chapter = "The big awards"; }); });

  chapter = "Teams";
  if (show.team) {
    const { winner, nominees } = show.team;
    const ranked = [winner, ...nominees.filter((team) => team.name !== winner.name).sort((a, b) => b.points - a.points)];
    add("team-nominees", <>
      <Headline>Team of the season</Headline>
      <Lead>Points for every title, deep run, series and map</Lead>
      <ul className="aw-nominees">{nominees.map((team, index) => <li key={team.name} className="w-in" style={delay(index + 2)}>
        <TeamTag name={team.name} size="is-bare" /><div><strong>{team.name}</strong><small>{count(team.titles || 0, "title", "titles")}</small></div>
        <p><b>{team.mapWins}-{team.mapLosses}</b><span>maps won and lost</span></p>
      </li>)}</ul>
    </>, { next: "Reveal the winner" });
    add("team-winner", <Split picture={<div className="aw-portrait is-logo w-in" aria-hidden="true"><TeamTag name={winner.name} size="is-bare" /></div>}>
      <p className="aw-label w-in">Team of the season</p>
      <Fit className="aw-name is-team" max={76} d={1} link={<TeamLink name={winner.name} />}>{winner.name}</Fit>
      <Compare columns={["Titles", "Series", "Maps", "Points"]} rows={ranked.map((team) => ({ id: team.name, name: team.name, values: [team.titles || 0, `${team.seriesWins || 0}-${team.seriesLosses || 0}`, `${team.mapWins || 0}-${team.mapLosses || 0}`, team.points] }))} />
    </Split>, { tone: teamTone(winner.name) });
  }
  if (show.lineup.length === 5) add("lineup", <>
    <Headline size="m">The five of the season</Headline>
    <Lead>One AWPer, one entry and three more you would not want to face</Lead>
    <ol className="aw-five">{show.lineup.map(({ label, player }, index) => <li key={player.name} className="w-in" style={delay(index + 2)}><PlayerFace player={player} team={player.teamName} size="is-bare" /><div><strong><PlayerLink name={player.name}>{nameOf(player)}</PlayerLink></strong><small>{label.replace(" / Impact", "")}, {teamLabel(player)}</small></div></li>)}</ol>
  </>, { tone: mapTone("nuke") });

  chapter = "Top 20";
  const { playerOfSeason, top20 } = show;
  const listed = top20.filter((row) => !(playerOfSeason.isFirst && row.place === 1));
  add("top20-open", <div className="aw-open is-top"><h2 aria-label={`Top ${top20.length}`}><span className="w-in">Top</span><span className="w-in" style={delay(2)}>{top20.length}</span></h2><Lead>The best players of {show.name}, from number {top20.length} to number one.</Lead></div>, { next: `Number ${top20.length}` });
  [...listed].reverse().forEach(({ place, player, honors, record, ranks }, index, all) => {
    if (place === 10) chapter = "Top 10";
    const following = all[index + 1]?.place;
    add(`place-${place}`, <Split className="is-place" picture={<Portrait player={player} />}>
      <p className="aw-place w-in" aria-label={`Number ${place}`}>{place}</p>
      <Fit className="aw-name" max={88} d={1} link={<PlayerLink name={player.name}>{nameOf(player)}</PlayerLink>}>{nameOf(player)}</Fit>
      <p className="aw-team w-in" style={delay(2)}><TeamTag name={player.teamName} size="is-small" /><TeamLink name={player.teamName}>{teamLabel(player)}</TeamLink></p>
      <Figures rows={record} from={3} />
      {honors.length > 0 && <p className="aw-honors w-in" style={delay(7)}>{honors.join(", ")}</p>}
      <Ranks rows={ranks} total={top20.length} />
    </Split>, { tone: toneOf(player), next: following ? `Number ${following}` : playerOfSeason.isFirst ? "One left" : undefined });
  });

  chapter = "Player of the Season";
  const best = playerOfSeason.player;
  add("one-left", <>
    <Headline>{playerOfSeason.isFirst ? "Number one, and player of the season" : "One award left"}</Headline>
    <dl className="aw-totals is-clues">{[["rating", Number(best.rating || 0).toFixed(2)], ["damage per round", Number(best.adr || 0).toFixed(1)], ["clutches won", best.clutchesWon], ["opening kills", best.openingKills]].map(([label, value], index) => <div key={label} className="w-in" style={delay(index * 3 + 2)}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </>, { next: "Reveal the player of the season" });
  add("player", <Split className="is-final" picture={<Portrait player={best} />}>
    <Who player={best} label={`${show.name} player of the season`} />
    <Figures rows={playerOfSeason.record} />
    {playerOfSeason.honors.length > 0 && <p className="aw-honors w-in" style={delay(8)}>Also {playerOfSeason.honors.map((name) => name.toLowerCase().replace("awp", "AWP")).join(", ")}</p>}
    <Ranks rows={playerOfSeason.ranks} total={top20.length} from={9} />
  </Split>, { theme: "sand" });

  chapter = "All winners";
  const all = [["Player of the season", best], ...(show.team ? [["Team of the season", null]] : []), ...[...show.awards].reverse().map((award) => [award.title, award.winner.player])];
  add("winners", <>
    <Headline size="m">Every {show.name} winner</Headline>
    <ol className="aw-winners">{all.map(([title, player], index) => <li key={title} className="w-in" style={delay(index / 2)}>
      {player ? <PlayerFace player={player} team={player.teamName} /> : <TeamTag name={show.team.winner.name} />}
      <div><small>{title}</small><strong>{player ? <PlayerLink name={player.name}>{nameOf(player)}</PlayerLink> : <TeamLink name={show.team.winner.name} />}</strong></div>
    </li>)}</ol>
  </>, { next: `See the whole Top ${top20.length}` });
  add("top20-list", <>
    <Headline size="m">The Top {top20.length} of {show.name}</Headline>
    <ol className="aw-ranks">{top20.map(({ place, player }) => <li key={place}><b>{place}</b><PlayerLink name={player.name}>{nameOf(player)}</PlayerLink><small>{teamLabel(player)}</small></li>)}</ol>
  </>);
  return slides;
}
