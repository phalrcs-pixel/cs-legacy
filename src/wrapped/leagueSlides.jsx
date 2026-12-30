// This file exports a slide builder, not a component, so fast refresh does not apply.
/* oxlint-disable react/only-export-components */
import { EventLink, LinkedText, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { Action, BigNumber, Count, Figure, Figures, Headline, Lead, Note } from "./parts.jsx";
import "./league.css";

const delay = (d) => ({ "--d": d });
const number = (value) => value.toLocaleString("en-US");
const range = (count) => Array.from({ length: count }, (_, index) => index);
const teamOf = (label) => label.split(" · ").reverse().join(" ");
const shortStage = (stage) => stage.replace(/ · .*/, "");

// Inline names that open a player, team or match. Plain text when there is nothing to open.
const Tap = ({ known, open, className = "", children }) => known
  ? <button type="button" className={`wl-b ${className}`} onClick={open}>{children}</button>
  : <span className={className}>{children}</span>;
const Player = ({ to, who, className, children }) => <Tap known={to.players[who?.key]} open={() => to.actions.openPlayer(who.key)} className={className}>{children ?? who?.name}</Tap>;
const Team = ({ to, name, className, children }) => <Tap known={to.teams[name]} open={() => to.actions.openTeam(name)} className={className}>{children ?? name}</Tap>;
const Match = ({ to, id, className, children }) => <Tap known={id} open={() => to.actions.openMatch(id)} className={className}>{children}</Tap>;

export function buildLeagueSlides(data, actions) {
  const { league, players, teams } = data;
  const { totals, awards } = league;

  const to = { actions, players, teams };
  const slides = [];
  const add = (id, theme, seconds, content, layout = "") => slides.push({ id, theme, seconds, content: <div className={`wl ${layout}`}>{content}</div> });

  // ---------- the year ----------
  add("league-opening", "sand", 6, <>
    <h2 className="wl-year" aria-label={`CS Legacy ${data.year} Wrapped`}><span className="w-in">20</span><span className="w-in wl-year-ct" style={delay(2)}>26</span></h2>
    <Headline>CS Legacy, wrapped</Headline>
    <Lead>{totals.teams} teams from different eras. {totals.events} trophies. One year on the record.</Lead>
  </>);

  add("league-numbers", "blue", 7, <>
    <Lead>This year you could have watched</Lead>
    <div className="wl-scale">
      <p className="w-in" style={delay(1)}><strong className="wl-n1"><Count value={totals.maps} /></strong><span>maps</span></p>
      <p className="w-in" style={delay(4)}><strong className="wl-n2"><Count value={totals.rounds} /></strong><span>rounds</span></p>
      <p className="w-in" style={delay(7)}><strong className="wl-n3"><Count value={totals.kills} /></strong><span>kills</span></p>
    </div>
    <Note>That is about {Math.round(totals.kills / totals.rounds)} kills every round, from {totals.players} players.</Note>
  </>);

  add("league-sides", "ink", 7, <>
    <Headline size="m">Attacking was the easy part</Headline>
    <div className="wl-sides">
      <div className="wl-side-t w-in" style={{ flexGrow: league.sides.t }}><strong><Count value={league.sides.t} digits={1} suffix="%" /></strong><span>of rounds won by the T side</span></div>
      <div className="wl-side-ct w-in" style={{ flexGrow: league.sides.ct, ...delay(4) }}><strong><Count value={league.sides.ct} digits={1} suffix="%" /></strong><span>won by the CT side</span></div>
    </div>
    <Note>Attackers planted the bomb {number(totals.plants)} times. Defenders defused it {number(totals.defuses)} times.</Note>
  </>);

  add("league-maps", "blue", 7, <>
    <Headline size="m">{league.maps[0].name} was the most played map</Headline>
    <ol className="wl-podium wl-played">{league.maps.map((map, index) => <li key={map.name} className="w-in" style={{ width: `${Math.max(48, 100 * map.count / league.maps[0].count)}%`, ...delay(index + 1) }}><span className="wl-bar"><span>{map.name}</span><b>{map.count}</b></span></li>)}</ol>
    <Note>Times each map was played, out of {totals.maps}.</Note>
  </>);

  // Largest-remainder rounding, so the squares always add up to exactly 100.
  const named = league.weapons.reduce((sum, weapon) => sum + weapon.kills, 0);
  const exact = [...league.weapons, { name: "Everything else", kills: totals.kills - named }].map((weapon) => ({ name: weapon.name, value: 100 * weapon.kills / totals.kills }));
  const spare = 100 - exact.reduce((sum, weapon) => sum + Math.floor(weapon.value), 0);
  const roundedUp = [...exact].sort((one, two) => two.value % 1 - one.value % 1).slice(0, spare);
  const cells = exact.map((weapon) => ({ name: weapon.name, share: Math.floor(weapon.value) + (roundedUp.includes(weapon) ? 1 : 0) }));
  add("league-weapons", "bone", 8, <>
    <Headline size="m">If 2026 were 100 kills, the {cells[0].name} got {cells[0].share}</Headline>
    <div className="wl-waffle w-in" aria-hidden="true">{cells.flatMap((weapon, index) => range(weapon.share).map((cell) => <i key={`${weapon.name}-${cell}`} className={`wl-w${index}`} />))}</div>
    <ul className="wl-legend w-in" style={delay(3)}>{cells.map((weapon, index) => <li key={weapon.name}><i className={`wl-w${index}`} /><span>{weapon.name}</span><b>{weapon.share}</b></li>)}</ul>
    <Note>The knife still got {number(totals.knives)}.</Note>
  </>);

  add("league-busiest", "green", 7, <>
    <BigNumber label={`maps in a single day, ${league.busiest.date}`}><Count value={league.busiest.maps} /></BigNumber>
    <div className="wl-tally" aria-hidden="true">{range(Math.ceil(league.busiest.maps / 5)).map((group) => <span key={group} className="w-in" style={delay(group)}>{range(Math.min(5, league.busiest.maps - group * 5)).map((index) => <i key={index} />)}</span>)}</div>
    <Lead>The busiest day of the year. The average match day had {Math.round(totals.maps / league.busiest.days)} maps.</Lead>
    <Note>{totals.maps} maps were played on {league.busiest.days} different days.</Note>
  </>);

  // ---------- trophies and teams ----------
  const half = Math.ceil(league.trophies.length / 2);
  const titles = league.trophies.reduce((map, event) => ({ ...map, [event.champion]: (map[event.champion] || 0) + 1 }), {});
  const repeat = Object.entries(titles).filter(([, count]) => count > 1);
  const timeline = (events) => <ol className="wl-timeline">{events.map((event, index) => <li key={event.name} className="w-in" style={delay(index + 1)}>
    <time>{event.date}</time>
    <div><small><EventLink name={event.name} /></small><Team to={to} name={event.champion} className="wl-champ" />{event.mvp && <p>MVP <Player to={to} who={event.mvp} className="wl-mvp" /></p>}</div>
  </li>)}</ol>;
  add("league-trophies-1", "sand", 9, <><Headline size="m">{league.trophies.length} trophies, {Object.keys(titles).length} different champions</Headline>{timeline(league.trophies.slice(0, half))}</>);
  add("league-trophies-2", "ink", 9, <><Headline size="m">{repeat.length === 1 ? `Only ${repeat[0][0]} won twice` : "The road to the last trophy"}</Headline>{timeline(league.trophies.slice(half))}</>);

  const joint = league.teamsOfYear.map((name) => teams[name]);
  add("league-teams-of-year", "blue", 10, <>
    <Headline size="m">Teams of the year</Headline>
    <div className="wl-joint">{joint.map((team, index) => <Team key={team.name} to={to} name={team.name} className={`w-in ${index ? "wl-t" : "wl-paper"}`}>
      <strong>{team.name}</strong>
      {team.trophies.map((event) => <span key={event} className="wl-joint-cup"><Cup /><em>{event}</em></span>)}
      <span className="wl-joint-record"><span><b>{team.seriesWins}-{team.series - team.seriesWins}</b>series</span><span><b>{team.mapWins}-{team.maps - team.mapWins}</b>maps</span></span>
    </Team>)}</div>
    <Note>One won the World Championship. The other was the only team with {joint[1].trophies.length} trophies. They never met in {data.year}.</Note>
  </>);

  const { rivalry } = league;
  add("league-rivalry", "bone", 9, <>
    <Headline size="m">The rivalry of the year</Headline>
    <div className="wl-versus">{rivalry.teams.map((name, index) => <div key={name} className={`w-in ${index ? "wl-ct" : "wl-t"}`} style={delay(index + 1)}><strong>{rivalry.wins[index]}</strong><Team to={to} name={name} /></div>)}</div>
    <ol className="wl-meetings">{rivalry.meetings.map((meeting, index) => <li key={`${meeting.date}-${meeting.stage}`} className="w-in" style={delay(index + 3)}>
      <b>{meeting.score}</b><div><strong><TeamLink name={meeting.winner} /></strong><small><EventLink name={meeting.event} />, {shortStage(meeting.stage).toLowerCase().replace(/^group (\w)/, (_, group) => `group ${group.toUpperCase()}`)}, {meeting.date}</small></div>
    </li>)}</ol>
    <Note>No two teams met in more series this year.</Note>
  </>);

  add("league-streak", "green", 7, <>
    <div className="wl-streak" aria-hidden="true">{range(league.streak.length).map((index) => <i key={index} className="w-in" style={{ height: `${100 * (index + 1) / league.streak.length}%`, ...delay(index) }}>{index + 1}</i>)}</div>
    <Headline size="m"><Team to={to} name={league.streak.team} /> won {league.streak.length} series in a row</Headline>
    <Lead>The run lasted from {league.streak.from} to {league.streak.to}.</Lead>
    <Note>Group stage matches count too.</Note>
  </>);

  add("league-blowouts", "red", 8, <>
    <Headline size="m">{league.blowouts.length} maps ended 16-0</Headline>
    <ol className="wl-board">{league.blowouts.map((game, index) => <li key={game.matchId} className="w-in" style={delay(index + 1)}><Match to={to} id={game.matchId}><span><strong>{game.winner}</strong><small>beat {game.loser}</small></span><b>{game.map}</b></Match></li>)}</ol>
    <Note>The losing team did not win a single round.</Note>
  </>);

  add("league-map-kings", "ink", 9, <>
    <Headline size="m">Do not pick these maps against them</Headline>
    <ol className="wl-kings">{league.mapKings.map((king, index) => <li key={king.map} className="w-in" style={delay(index + 1)}><Team to={to} name={king.team}><strong>{king.map}</strong><span>{king.team}</span><b>{king.wins}-{king.losses}</b></Team></li>)}</ol>
    <Note>Best win rate with at least 5 games on that map.{league.mapKings.filter((king) => king.tied.length).map((king) => ` ${king.tied.join(" and ")} matched it on ${king.map}.`)}</Note>
  </>);

  // ---------- craziest moments ----------
  const [topGame, ...otherGames] = league.performances;
  add("league-performances", "sand", 9, <>
    <Lead>The best map anyone played all year</Lead>
    <Match to={to} id={topGame.matchId} className="wl-topgame w-in"><strong style={{ fontSize: `${Math.min(44, Math.floor(230 / topGame.name.length))}px` }}>{topGame.name}</strong><em>{topGame.kills}-{topGame.deaths}</em><span>{topGame.adr.toFixed(1)} damage per round. {topGame.won ? "Won" : "Lost"} {topGame.score} against {topGame.opponent} on {topGame.map}.</span></Match>
    <ol className="wl-board">{otherGames.map((game, index) => <li key={game.matchId} className="w-in" style={delay(index + 4)}><Match to={to} id={game.matchId}><i>{index + 2}</i><span><strong>{game.name}</strong><small>against {game.opponent}, {game.map}</small></span><b>{game.kills}-{game.deaths}</b></Match></li>)}</ol>
    <Note>Kills and deaths. Ranked by rating, with the same formula for both seasons.</Note>
  </>);

  const [shock, ...shocks] = league.upsets;
  add("league-upsets", "red", 9, <>
    <BigNumber label="chance before the match, and they won">{shock.chance}%</BigNumber>
    <p className="wl-shock w-in" style={delay(2)}><Team to={to} name={shock.winner} /> beat <Team to={to} name={shock.loser} /></p>
    <ol className="wl-upsets">{shocks.map((upset, index) => <li key={`${upset.winner}-${upset.date}`} className="w-in" style={delay(index + 4)}><b>{upset.chance}%</b><div><strong><TeamLink name={upset.winner} /></strong><small>beat <TeamLink name={upset.loser} /> {upset.score}</small></div></li>)}</ol>
  </>);

  const { longest, closest } = league;
  add("league-longest", "bone", 7, <>
    <Lead>The longest game of the year</Lead>
    <Headline size="m">{longest.rounds} rounds for one map</Headline>
    <div className="wl-score w-in" style={delay(1)}>{longest.teams.map((name, index) => <p key={name}><Team to={to} name={name} /><b>{longest.score[index]}</b></p>)}<small>{longest.map}, <EventLink name={longest.event} /></small></div>
    <Note>{totals.overtimeMaps} maps went to overtime this year. None went further than this one.</Note>
  </>);

  add("league-closest", "blue", 8, <>
    <Lead>As close as a series gets</Lead>
    <Headline size="m">Three maps, never more than {Math.max(...closest.maps.map((map) => Math.abs(map.score.split("-")[0] - map.score.split("-")[1])))} rounds apart</Headline>
    <div className="wl-score wl-score-ct w-in" style={delay(4)}>{[closest.winner, closest.loser].map((name, side) => <p key={name}><Team to={to} name={name} />{closest.maps.map((map) => <b key={map.map} className="wl-small">{map.score.split("-")[side]}</b>)}</p>)}<small><EventLink name={closest.event} />, {closest.stage.toLowerCase()}</small></div>
    <Note><TeamLink name={closest.winner} /> won it {closest.score}.</Note>
  </>);

  const { comeback } = league;
  const needed = 15 - Number(comeback.from.split("-")[0]);
  add("league-comeback", "ink", 8, <>
    <Lead><TeamLink name={comeback.winner} /> were losing</Lead>
    <strong className="wl-from w-in">{comeback.from}</strong>
    <div className="wl-climb" aria-hidden="true">{range(needed).map((index) => <i key={index} className="w-in" style={delay(index + 5)} />)}</div>
    <Lead>They won {needed} rounds in a row to force overtime, then beat <TeamLink name={comeback.loser} /></Lead>
    <strong className="wl-to w-in" style={delay(needed + 7)}>{comeback.score}</strong>
    <Match to={to} id={comeback.matchId} className="wl-pill w-in">See the match on {comeback.map}</Match>
  </>);

  add("league-aces", "red", 7, <>
    <BigNumber label="aces, one player killing all five"><Count value={league.aces.total} /></BigNumber>
    <Lead>That is one every {Math.round(totals.rounds / league.aces.total)} rounds.</Lead>
    <ol className="wl-aces">{league.aces.leaders.map((leader, index) => <li key={leader.key} className="w-in" style={delay(index + 3)}><Player to={to} who={leader}><strong>{leader.name}</strong><span className="wl-spades" aria-hidden="true">{range(leader.count).map((ace) => <Spade key={ace} />)}</span><b>{leader.count}</b></Player></li>)}</ol>
  </>);

  add("league-clutches", "blue", 9, <>
    <div className="wl-odds" aria-hidden="true"><span className="w-in"><Head /></span>{range(5).map((index) => <span key={index} className="wl-foe w-in" style={delay(index + 2)}><Head /></span>)}</div>
    <Headline size="m">One against five, won {league.clutches.big.five} times</Headline>
    <Note>Another {league.clutches.big.four} rounds were won from one against four. The latest five 1v5s:</Note>
    <ol className="wl-board">{league.clutches.best.map((clutch, index) => <li key={clutch.matchId} className="w-in" style={delay(index + 5)}><Match to={to} id={clutch.matchId}><span><strong>{clutch.name}</strong><small>against {clutch.opponent}</small></span><b>{clutch.map}</b></Match></li>)}</ol>
  </>);

  // ---------- awards ----------
  const { awper, rifler, entry, clutcher, improved } = awards;
  const perMap = (award) => (award.value / award.maps).toFixed(1);
  add("league-awper", "green", 7, <>
    <Lead>AWPer of the year</Lead>
    <div className="wl-scope w-in" style={delay(2)}><strong><Count value={awper.value} /></strong><span>{awper.stat}</span></div>
    <Headline size="xl"><Player to={to} who={awper} /></Headline>
    <Note><LinkedText>{teamOf(awper.label)}</LinkedText>. {perMap(awper)} AWP kills per map and a {awper.rating.toFixed(2)} rating.</Note>
  </>, "wl-center");

  add("league-rifler", "bone", 7, <>
    <Headline size="l"><Player to={to} who={rifler} /></Headline>
    <Lead>Rifler of the year, <LinkedText>{teamOf(rifler.label)}</LinkedText></Lead>
    <div className="wl-spray" aria-hidden="true">{range(30).map((index) => <i key={index} className="w-in" style={{ left: `${50 + 38 * Math.sin(index / 4.2) * Math.min(1, index / 9)}%`, bottom: `${3 + 88 * (1 - (1 - index / 29) ** 2)}%`, ...delay(index / 3) }} />)}</div>
    <Figures><Figure label="Rifle kills">{number(rifler.value)}</Figure><Figure label="Rifle kills per map">{perMap(rifler)}</Figure></Figures>
  </>);

  add("league-entry", "sand", 7, <>
    <div className="wl-door" aria-hidden="true"><i /><b className="w-in" style={delay(3)}>1st</b></div>
    <Lead>Entry player of the year</Lead>
    <Headline size="xl"><Player to={to} who={entry} /></Headline>
    <Lead>{entry.value} opening kills in {entry.maps} maps{entry.key === awper.key ? ". Yes, the same player who won best AWPer." : `, for ${teamOf(entry.label)}.`}</Lead>
  </>);

  add("league-clutcher", "ink", 7, <>
    <Lead>Clutch player of the year</Lead>
    <Headline size="xl"><Player to={to} who={clutcher} /></Headline>
    <div className="wl-grid" aria-hidden="true">{range(clutcher.value).map((index) => <i key={index} className="w-in" style={delay(index / 4)} />)}</div>
    <Lead>{clutcher.value} clutches won in {clutcher.maps} maps for <LinkedText>{teamOf(clutcher.label)}</LinkedText>.</Lead>
  </>);

  const mostMvps = awards.mvps[0].count;
  const eventStars = awards.eventMvps.filter((item) => item.count === awards.eventMvps[0].count);
  add("league-mvps", "red", 8, <>
    <Headline size="m">{awards.mvps[0].name} was the best player on the map {mostMvps} times</Headline>
    <ol className="wl-podium">{awards.mvps.map((item, index) => <li key={item.key} className="w-in" style={{ width: `${100 * item.count / mostMvps}%`, ...delay(index + 1) }}><Player to={to} who={item}><span>{item.name}</span><b>{item.count}</b></Player></li>)}</ol>
    <Note>Match MVP awards. {eventStars.map((item, index) => <span key={item.key}>{index ? " and " : ""}<PlayerLink name={item.key}>{item.name}</PlayerLink></span>)} {eventStars.length > 1 ? "each " : ""}took {eventStars[0].count} event MVPs, more than anyone else.</Note>
  </>);

  add("league-improved", "green", 7, <>
    <Lead>Most improved player</Lead>
    <Headline size="xl"><Player to={to} who={improved} /></Headline>
    <div className="wl-rise w-in" style={delay(2)}>
      <svg viewBox="0 0 312 170" aria-hidden="true"><path d="M20 146 L292 32" fill="none" stroke="currentColor" strokeWidth="8" /><circle cx="20" cy="146" r="13" fill="currentColor" /><circle cx="292" cy="32" r="17" className="wl-dot" /></svg>
      <p className="wl-rise-from"><b>{improved.from.toFixed(2)}</b>Season 1</p><p className="wl-rise-to"><b>{improved.to.toFixed(2)}</b>Season 2</p>
    </div>
    <Note>Rating by season, on the original rating formula. {improved.name} also added {improved.adrGain} damage per round.</Note>
  </>);

  add("league-lineup", "blue", 9, <>
    <Headline>The five players of the year</Headline>
    <ol className="wl-lineup">{league.lineup.map((player, index) => <li key={player.key} className="w-in" style={delay(index * 2 + 1)}><Player to={to} who={player}><span><strong>{player.name}</strong><small>{player.role.replace(" / Impact", "")}, {teamOf(player.label)}</small></span><b>{player.rating.toFixed(2)}</b></Player></li>)}</ol>
    <Note>Average rating across the year, on the right.</Note>
  </>);

  // ---------- player of the year ----------
  const [winner, ...chasers] = league.playerOfYear;
  add("league-countdown", "ink", 8, <>
    <Headline size="m">Player of the year, from five to two</Headline>
    <ol className="wl-countdown">{chasers.map((player, index) => ({ player, place: index + 2 })).reverse().map(({ player, place }, index) => <li key={player.key} className={`w-in wl-place${place}`} style={delay(index * 7 + 2)}><Player to={to} who={player}><i>{place}</i><span><strong>{player.name}</strong><small>{teamOf(player.label)}, {player.rating.toFixed(2)} rating</small></span></Player></li>)}</ol>
    <Note>Rating is only part of it. Maps played, trophies and playoff form count too.</Note>
  </>);

  add("league-player-of-year", "sand", 9, <>
    <p className="wl-build">The {data.year} player of the year is</p>
    <div className="wl-reveal"><i aria-hidden="true" /><i aria-hidden="true" /><h2 style={{ fontSize: `${Math.min(76, Math.floor(420 / winner.name.length))}px` }}><Player to={to} who={winner} /></h2><p><LinkedText>{teamOf(winner.label)}</LinkedText></p></div>
    <dl className="wl-proof">
      <div><dt>Rating</dt><dd>{winner.rating.toFixed(2)}</dd></div>
      <div><dt>Kills</dt><dd>{number(winner.kills)}</dd></div>
      <div><dt>Match MVPs</dt><dd>{winner.mvps}</dd></div>
      <div><dt>Event MVPs</dt><dd>{winner.eventMvps}</dd></div>
    </dl>
    {players[winner.key]?.trophies.length > 0 && <p className="wl-crown"><Cup /><span><LinkedText>{players[winner.key].trophies.join(", ")}</LinkedText></span></p>}
  </>);

  add("league-closing", "red", 8, <>
    <Headline size="xl">Now find your own story</Headline>
    <Lead>All {totals.players} players and {totals.teams} teams have a {data.year} Wrapped of their own.</Lead>
    <Action onClick={() => actions.openPicker()}>Pick a player or team</Action>
  </>);

  return slides;
}

const Cup = () => <svg className="wl-cup" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 2h12v2h4v3c0 3-2 5-5 5.400A6 6 0 0 1 13 15v3h4v4H7v-4h4v-3a6 6 0 0 1-4-2.600C4 12 2 10 2 7V4h4V2Zm0 4H4v1c0 1.500.8 2.600 2.200 3.100L6 6Zm12 0-.2 4.100C19.200 9.600 20 8.500 20 7V6h-2Z" /></svg>;
const Spade = () => <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1c3 5 10 8 10 13a5 5 0 0 1-8.500 3.500L16 23H8l2.500-5.500A5 5 0 0 1 2 14C2 9 9 6 12 1Z" /></svg>;
const Head = () => <svg viewBox="0 0 40 64"><path fill="currentColor" d="M20 0a12 12 0 0 1 12 12v6a12 12 0 0 1-24 0v-6A12 12 0 0 1 20 0ZM0 64V46c0-7 6-12 13-12h14c7 0 13 5 13 12v18Z" /></svg>;
