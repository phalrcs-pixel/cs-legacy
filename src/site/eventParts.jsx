import { isSwiss, swissDone, swissPools } from "../utils/swissStage.js";
import { useState } from "react";
import { EventLink, LinkedText, LinkRow, MatchLink, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { getGroupStandings } from "../utils/tournamentEngine.js";
import { tournamentTierLabel } from "../utils/tournamentTier.js";
import { eventDay, finalOf, formatText, openPlaces, plainSource, seatText, seedsOf, takenSlots } from "./events.js";
import { LeadChart, MapPhoto, PlayerFace, SectionHead, TeamTag } from "./parts.jsx";

export function Versus({ final }) {
  return (
    <div className="ev-versus">
      <TeamTag name={final.winner} size="is-bare" />
      <p aria-label={`Won ${final.score[0]} to ${final.score[1]}`}>{final.score[0]}<span>{final.score[1]}</span></p>
      <TeamTag name={final.loser} size="is-bare" />
    </div>
  );
}

// The MVP is not always on the winning team, so the picture follows the MVP's own team.
export function MvpCard({ mvp }) {
  const team = getPlayerVersionLabel(mvp, mvp.teamName);
  return (
    <figure className="ev-mvp">
      <div><PlayerFace player={mvp} team={mvp.teamName} size="is-bare" /></div>
      <figcaption><span>Event MVP</span><strong><PlayerLink name={mvp.name}>{getPlayerDisplayName(mvp)}</PlayerLink></strong>
        <span>{team && <TeamLink name={mvp.teamName}>{team}</TeamLink>}{Number(mvp.rating) > 0 && `, ${Number(mvp.rating).toFixed(2)} rating`}</span></figcaption>
    </figure>
  );
}

export const eventFacts = (event) => [tournamentTierLabel(event, true), event.teamCount && `${event.teamCount} teams`, formatText(event.format), eventDay(event.completedAt)].filter(Boolean).join(", ");

// The top of a finished event: who won it, on the map it ended on.
export function EventHero({ event, mvp, matchHistory, onOpenFinal, children }) {
  const final = finalOf(event), name = event.champion?.name;
  return <>
    <header className="ev-hero on-photo">
      <MapPhoto map={final?.maps.at(-1)?.map} small={false} />
      <div>
        {final ? <Versus final={final} /> : name && <div className="ev-versus"><TeamTag name={name} size="is-bare" /></div>}
        <h1>{name ? <><TeamLink name={name} /> won {event.name}</> : event.name}</h1>
        {final?.loser && <p className="ev-hero-against">{final.round.name} against <TeamLink name={final.loser} /></p>}
        <p>{eventFacts(event)}</p>
        <div className="ev-actions">{final && <button type="button" className="ev-main" onClick={() => onOpenFinal(final.match, final.round, final.index)}>See the final</button>}{children}</div>
      </div>
      {mvp && <MvpCard mvp={mvp} />}
    </header>
    {final?.maps.length > 0 && <ol className="ev-maps" aria-label="Maps of the final">{final.maps.map((game) => (
      <li key={game.key} className="ev-map on-photo">
        <MapPhoto map={game.map} />
        <p><strong><MatchLink id={game.id}>{game.map || "Map"}</MatchLink></strong><b>{game.score ? game.score.join("-") : "No score"}</b></p>
        <LeadChart match={matchHistory.find((saved) => saved.id === game.id)?.match} team={final.winner} />
      </li>
    ))}</ol>}
  </>;
}

// One event as a picture: champion, final score, runner-up.
export function EventTile({ event, photo, onOpen, large = false, level: Heading = "h3" }) {
  const final = finalOf(event), name = event.champion?.name;
  return (
    <LinkRow className={`ev-tile on-photo ${large ? "is-large" : ""}`} label={`Open ${event.name}`} onOpen={onOpen}>
      <MapPhoto map={photo} small={!large} />
      {final ? <Versus final={final} /> : name && <div className="ev-versus"><TeamTag name={name} size="is-bare" /></div>}
      <Heading>{name ? <TeamLink name={name} /> : event.status === "Completed" ? "Winner unknown" : "Being played"}</Heading>
      <p><EventLink id={event.id} name={event.name} /></p>
      <small>{eventFacts(event)}</small>
    </LinkRow>
  );
}

// Lines are drawn only where the results show that two matches really feed the next one.
function feedsInPairs(round, next) {
  const from = round.matches || [], to = next?.matches || [];
  return to.length > 0 && from.length === to.length * 2 && to.every((match, index) => [0, 1].every((side) => {
    const winner = from[index * 2 + side].winner;
    return !winner || !(match.team1 && match.team2) || [match.team1.id, match.team2.id].includes(winner.id);
  }));
}

const bestOfText = (round) => [...new Set((round.matches || []).map((match) => match.bestOf || 3))].map((count) => `Best of ${count}`).join(", ");

// Pointing at a team lights up every match it plays.
function useFollowed() {
  const [team, setTeam] = useState(""), point = (event) => setTeam(event.target.closest?.("[data-team]")?.dataset.team || "");
  return [team, { onMouseOver: point, onFocus: point, onMouseLeave: () => setTeam(""), onBlur: () => setTeam("") }];
}
const followClass = (followed, team) => (followed && String(team?.id) === followed ? "is-followed" : "");

function BracketMatch({ event, match, round, seeds, followed, onOpen }) {
  const started = match.status === "Completed" || match.status === "In Progress" || (match.games || []).length > 0;
  return (
    <LinkRow className="ev-match" label={`Open ${match.team1?.name || "to be decided"} against ${match.team2?.name || "to be decided"}, ${round.name}`} onOpen={onOpen}>
      {[["team1", match.team1SeriesWins], ["team2", match.team2SeriesWins]].map(([side, wins]) => {
        const team = match[side], won = match.winner && match.winner.id === team?.id;
        return <p key={side} data-team={team?.id} className={`${won ? "is-winner" : match.winner ? "is-loser" : ""} ${followClass(followed, team)}`.trim() || undefined}>
          {team ? <TeamTag name={team.name} size="is-small" /> : <i className="ev-seat" />}
          <span>{seeds.of(team) && <em className="ev-seed" aria-label={`Seed ${seeds.of(team)}`}>{seeds.of(team)}</em>}{team ? <TeamLink name={team.name} /> : <small>{seatText(event, match[`${side}Source`])}</small>}</span>{started && <b>{wins ?? 0}</b>}
        </p>;
      })}
      {match.status === "In Progress" && <small>Being played</small>}
    </LinkRow>
  );
}

export function Bracket({ event, onOpen }) {
  const rounds = event.rounds || [], seeds = seedsOf(event), [followed, follow] = useFollowed();
  const double = event.format === "double-elimination" || event.settings?.playoffFormat === "double-elimination";
  const names = [...new Set(rounds.map((round) => round.bracket || "Playoffs"))];
  const sections = (double
    ? [["Upper bracket", "Winners"], ["Lower bracket", "Losers"], ["Final", "Grand Final"]]
    : names.map((name) => [names.length > 1 ? name : "", name])
  ).map(([label, name]) => ({ label, rounds: rounds.filter((round) => (round.bracket || (double ? "" : "Playoffs")) === name) })).filter((section) => section.rounds.length);
  if (!sections.length) return null;
  return (
    <section className="ev-section" {...follow}>
      <SectionHead title={double ? "Bracket" : "Playoffs"} />
      {sections.map((section) => <div key={section.label || "only"}>
        {section.label && <h3>{section.label}</h3>}
        <div className="site-scroll ev-bracket" tabIndex={0} role="group" aria-label={section.label || "Playoff bracket"}>
          {section.rounds.map((round, index) => <div key={round.id || round.name} className={`ev-round ${feedsInPairs(round, section.rounds[index + 1]) ? "feeds" : ""} ${index && feedsInPairs(section.rounds[index - 1], round) ? "fed" : ""}`}>
            <h4>{round.name}<small>{bestOfText(round)}</small></h4>
            <div>{(round.matches || []).map((match, matchIndex) => <div className="ev-slot" key={match.id || matchIndex}><BracketMatch event={event} match={match} round={round} seeds={seeds} followed={followed} onOpen={() => onOpen(match, round, matchIndex)} /></div>)}</div>
          </div>)}
        </div>
      </div>)}
    </section>
  );
}

const signed = (value) => `${value > 0 ? "+" : ""}${value}`;

function GroupResult({ series, onOpen }) {
  const games = series.games || [], names = [series.team1?.name, series.team2?.name].map((name) => name || "To be decided");
  return (
    <LinkRow className="ev-result" label={`Open ${names.join(" against ")}`} onOpen={onOpen}>
      {names.map((name, side) => {
        const team = side ? series.team2 : series.team1, won = series.winner && series.winner.id === team?.id;
        return <p key={side} className={won ? "is-winner" : series.winner ? "is-loser" : undefined}>{team ? <TeamTag name={name} /> : <i className="ev-seat" />}<span><TeamLink name={name} /></span>{(series.winner || games.length > 0) && <b>{(side ? series.team2SeriesWins : series.team1SeriesWins) || 0}</b>}</p>;
      })}
      <small>{series.label && !series.swissRound && `${series.label}. `}Best of {series.bestOf || 3}{games.length > 0 ? ": " : ""}{games.map((game, index) => <span key={game.completedMatchId || index}>{index > 0 && ", "}<MatchLink id={game.completedMatchId}>{game.map || "Map"} {game.scoreUnavailable ? "(no score)" : `${game.team1Score}-${game.team2Score}`}</MatchLink></span>)}
        {!games.length && series.veto?.selectedMaps?.length > 0 && `: ${series.veto.selectedMaps.join(", ")}`}{!series.winner && series.status === "In Progress" && ". Being played"}</small>
    </LinkRow>
  );
}

// While it is played it comes before the playoffs, which are still empty then.
export const swissInPlay = (event) => isSwiss(event.groupStage) && !event.champion && !swissDone(event.groupStage.groups[0]);
const SWISS_STATES = [["through", "Through"], ["playing", "Still playing"], ["out", "Out"]];

// The whole stage in one picture: every record a team can have, from the first round on the left to the last results on the right.
function SwissPicture({ group, rows, onOpen }) {
  const [followed, follow] = useFollowed(), target = group.target, pools = swissPools(group.teams.length);
  const columns = Array.from({ length: target * 2 }, (_, round) => Array.from({ length: round + 1 }, (_, losses) => ({ wins: round - losses, losses, key: `${round - losses}-${losses}` }))
    .filter(({ wins, losses, key }) => pools.has(key) || (wins === target && losses < target) || (losses === target && wins < target)));
  const places = ({ wins, losses }) => (pools.get(wins === target ? `${wins - 1}-${losses}` : `${wins}-${losses - 1}`) || 0);
  return (
    <div className="site-scroll ev-swiss" tabIndex={0} role="group" aria-label="The Swiss stage, round by round" {...follow}>
      {columns.map((boxes, round) => <div key={round} className="ev-swiss-round"><h4>{round < columns.length - 1 ? `Round ${round + 1}` : "Result"}</h4><div>{boxes.map((box) => {
        const state = box.wins === target ? "through" : box.losses === target ? "out" : "";
        if (state) {
          const teams = rows.filter((row) => row.wins === box.wins && row.losses === box.losses);
          return <section key={box.key} className={`ev-swiss-end is-${state}`}><h5>{state === "through" ? "Through" : "Out"} {box.key}</h5>
            {Array.from({ length: places(box) }, (_, index) => teams[index]?.team).map((team, index) => <p key={team?.id || index} data-team={team?.id} className={followClass(followed, team) || undefined}>{team ? <><TeamTag name={team.name} /><span><TeamLink name={team.name} /></span></> : <i className="ev-seat" />}</p>)}
          </section>;
        }
        const matches = (group.matches || []).map((series, index) => ({ series, index })).filter(({ series }) => series.swissRecord === box.key);
        return <section key={box.key}><h5>{box.key}</h5>{Array.from({ length: pools.get(box.key) }, (_, place) => matches[place]).map((item, place) => {
          if (!item) return <div key={place} className="ev-swiss-match is-open" role="img" aria-label="Not decided yet"><p><i className="ev-seat" /></p><p><i className="ev-seat" /></p></div>;
          const { series, index } = item, started = series.winner || series.games?.length > 0;
          return <LinkRow key={series.id} className="ev-swiss-match" label={`Open ${series.team1.name} against ${series.team2.name}`} onOpen={() => onOpen(series, group, index)}>{[[series.team1, series.team1SeriesWins], [series.team2, series.team2SeriesWins]].map(([team, wins]) => (
            <p key={team.id} data-team={team.id} className={`${series.winner ? (series.winner.id === team.id ? "is-winner" : "is-loser") : ""} ${followClass(followed, team)}`.trim() || undefined}><TeamTag name={team.name} /><span><TeamLink name={team.name} /></span>{started && <b>{wins || 0}</b>}</p>
          ))}</LinkRow>;
        })}</section>;
      })}</div></div>)}
    </div>
  );
}

// The picture, one table for everyone, then each round with teams of the same record together.
function SwissStage({ event, group, onOpen }) {
  const [round, setRound] = useState("Overview");
  const rows = getGroupStandings(group), matches = group.matches || [];
  const rounds = [...new Set(matches.map((series) => series.swissRound))];
  const shown = matches.map((series, index) => ({ series, index })).filter(({ series }) => series.swissRound === round);
  return (
    <details className="ev-more" open={swissInPlay(event)}>
      <summary><span>Swiss stage</span><small>{group.target} wins go through, {group.target} losses are out</small></summary>
      <div className="site-tabs" role="group" aria-label="Round">
        {["Overview", "Standings", ...rounds].map((item) => <button type="button" key={item} aria-pressed={item === round} onClick={() => setRound(item)}>{typeof item === "number" ? `Round ${item}` : item}</button>)}
      </div>
      {round === "Overview" && <SwissPicture group={group} rows={rows} onOpen={onOpen} />}
      {round === "Standings" && <><div className="ev-groups is-swiss">{SWISS_STATES.map(([state, label]) => [label, rows.filter((row) => row.state === state), state]).filter(([, teams]) => teams.length).map(([label, teams, state]) => <div key={state}><h3>{label}</h3><ol>{teams.map((row) => (
        <li key={row.team.id} className={state === "out" ? "is-out" : undefined}><em>{row.rank}</em><TeamTag name={row.team.name} size="is-small" /><span><TeamLink name={row.team.name} /></span><b>{row.wins}-{row.losses}</b></li>
      ))}</ol></div>)}</div>
      <p className="ev-note">Teams meet others with the same record. Level teams are split by how well their opponents did, then by seed.</p></>}
      {[...new Set(shown.map(({ series }) => series.swissRecord))].map((record) => <div className="ev-group" key={record}>
        <h3>{record === "0-0" ? "First matches" : `Teams at ${record}`}</h3>
        <ol className="ev-results">{shown.filter(({ series }) => series.swissRecord === record).map(({ series, index }) => <li key={series.id}><GroupResult series={series} onOpen={() => onOpen(series, group, index)} /></li>)}</ol>
      </div>)}
    </details>
  );
}

export function Groups({ event, onOpen }) {
  const groups = event.groupStage?.groups || [];
  const [selected, setSelected] = useState("");
  if (!groups.length) return null;
  if (isSwiss(event.groupStage)) return <SwissStage event={event} group={groups[0]} onOpen={onOpen} />;
  const group = groups.find((item) => item.id === selected), advance = event.groupStage.advancePerGroup || 2;
  return (
    <details className="ev-more">
      <summary><span>Group stage</span><small>{groups.length} groups, top {advance} go through</small></summary>
      <div className="site-tabs" role="group" aria-label="Group">
        {[{ id: "", name: "All groups" }, ...groups].map((item) => <button type="button" key={item.id || "all"} aria-pressed={item.id === (group?.id || "")} onClick={() => setSelected(item.id)}>{item.name}</button>)}
      </div>
      {!group && <div className="ev-groups">{groups.map((item) => <div key={item.id}><h3>{item.name}</h3><ol>{getGroupStandings(item).map((row) => (
        <li key={row.team.id} className={row.rank <= advance ? undefined : "is-out"}><em>{row.rank}</em><TeamTag name={row.team.name} size="is-small" /><span><TeamLink name={row.team.name} /></span><b>{row.wins}-{row.losses}</b></li>
      ))}</ol></div>)}</div>}
      {group && <div className="ev-group">
        <div className="site-scroll"><table className="site-table">
          <thead><tr><th scope="col">Team</th><th scope="col" className="num">Won</th><th scope="col" className="num">Lost</th><th scope="col" className="num">Maps</th><th scope="col" className="num">Rounds</th></tr></thead>
          <tbody>{getGroupStandings(group).map((row) => <tr key={row.team.id} className={row.rank <= advance ? undefined : "is-out"}><td><span className="ev-who"><em>{row.rank}</em><TeamTag name={row.team.name} size="is-small" /><strong><TeamLink name={row.team.name} /></strong></span></td><td className="num">{row.wins}</td><td className="num">{row.losses}</td><td className="num">{signed(row.mapDiff)}</td><td className="num">{signed(row.roundDiff)}</td></tr>)}</tbody>
        </table></div>
        <p className="ev-note">Level teams are split by head-to-head, then maps, rounds and team rating.</p>
        <ol className="ev-results">{(group.matches || []).map((series, index) => <li key={series.id}><GroupResult series={series} onOpen={() => onOpen(series, group, index)} /></li>)}</ol>
      </div>}
    </details>
  );
}

// Every team in seed order.
export function Seeds({ event }) {
  const { by, teams } = seedsOf(event);
  if (!teams.length) return null;
  return (
    <details className="ev-more">
      <summary><span>Seeds</span><small>{by}</small></summary>
      <ol className="ev-seeds">{teams.map((team) => <li key={team.id || team.name}><em>{team.seed}</em><TeamTag name={team.name} size="is-small" /><span><TeamLink name={team.name} /></span></li>)}</ol>
    </details>
  );
}

// Who has a place in an event that is still to be played.
export function Places({ event }) {
  const taken = takenSlots(event), open = openPlaces(event);
  return <>
    {taken.length > 0 && <ul className="ev-seats">{taken.map((slot) => <li key={slot.id}><div><TeamTag name={slot.team.name} size="is-bare" /></div><strong><TeamLink name={slot.team.name} /></strong><small><LinkedText>{plainSource(slot.source || slot.method)}</LinkedText></small></li>)}</ul>}
    {open.length > 0 && <ul className="ev-open">{open.map(([source, count]) => <li key={source}><b>{count}</b><span><LinkedText>{plainSource(source)}</LinkedText></span></li>)}</ul>}
  </>;
}
