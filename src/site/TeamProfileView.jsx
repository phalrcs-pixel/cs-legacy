import { EventLink, LinkedText, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import ProfileWrapped from "../wrapped/ProfileWrapped.jsx";
import { isCurrentTeam } from "../data/eraRosterCatalog.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { formatEventTime } from "../utils/tournamentProgress.js";
import { playerPicture } from "./art.js";
import { MapPhoto, PhotoFrom, PlayerFace, SectionHead, TeamTag } from "./parts.jsx";
import { teamTone, usePageTone } from "./tones.js";
import { Figures, MapTile, MatchItem, Sections, StatTable, teamOfVersion, TrophyCard, useSection } from "./profileParts.jsx";

const SECTIONS = [["overview", "Overview"], ["stats", "Stats"], ["maps", "Maps"], ["opponents", "Opponents"], ["events", "Events"], ["matches", "Matches"]];
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const signed = (value) => `${value > 0 ? "+" : ""}${value}`;
const percent = (part, whole) => `${(whole ? (part / whole) * 100 : 0).toFixed(1)}%`;

function RatingLine({ values, name }) {
  if (values.length < 2) return null;
  const top = Math.max(...values), low = Math.min(...values), range = top - low || 1;
  const line = values.map((value, index) => `${index ? "L" : "M"}${(100 * index) / (values.length - 1)} ${(40 * (top - value)) / range}`).join("");
  return <svg className="lead-chart prof-line" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`The rating of ${name} went from ${values[0]} to ${values.at(-1)}, between ${low} and ${top}`}><path className="area" d={`${line}V40H0Z`} /><path className="line" d={line} /></svg>;
}

export default function TeamProfileView(props) {
  const {
    name, onBack, openWrapped, matches, record, bestMap, rating, recentRating, titles, honors, qualifications, advanced, streaks,
    roster, openSpots = 0, maps, opponents, events, onOpenPlayer, onOpenMatch,
  } = props;
  usePageTone(teamTone(name));
  const nav = useSection(name);
  const { section } = nav;
  const row = (match, long) => ({
    opponent: match.opponent, result: match.result, score: [match.teamScore, match.opponentScore], map: match.map,
    event: match.savedMatch.tournamentName ? { name: match.savedMatch.tournamentName, id: match.savedMatch.tournamentId } : null,
    when: long && match.date ? formatEventTime(match.date) : "",
  });
  const trophies = events.filter((event) => event.finish === "Champion");
  const history = rating?.ratingHistory || [];

  const rosterList = (
    <section>
      <SectionHead title="Roster" />
      {roster.length === 0 ? <p className="prof-empty">No players on record</p> : <ul className="prof-roster">{roster.map((player) => {
        const face = playerPicture(player, name), label = teamOfVersion(getPlayerVersionLabel(player, name));
        return <li key={player.name}><button type="button" className={face ? "has-face" : undefined} onClick={() => onOpenPlayer(player.name)}>
          {face ? <><PlayerFace player={player} team={name} /><PhotoFrom from={face.from} /></> : <TeamTag name={name} size="is-small" />}
          <span><span className="prof-roster-rating">{player.rating !== null ? <><b>{player.rating.toFixed(2)}</b> rating</> : <b>New</b>}</span><strong>{getPlayerDisplayName(player)}</strong><small>{label !== name && `${label}, `}{player.matches ? plural(player.matches, "match", "matches") : "No matches yet"}</small>{player.rosterStatus && <small title={`Roster status as of ${player.rosterStatusAsOf || "latest update"}`}>{player.rosterStatus}</small>}</span>
        </button></li>;
      })}{Array.from({ length: openSpots }, (_, index) => <li key={`empty-${index}`}><div className="prof-roster-empty"><strong>Empty spot</strong><small>Can't play until it is filled</small></div></li>)}</ul>}
    </section>
  );

  return (
    <div className="site-page prof">
      <button type="button" className="site-back" onClick={onBack}>Back</button>
      {openWrapped && <ProfileWrapped type="team" name={name} onOpen={openWrapped} />}

      <header className="prof-hero is-team on-photo">
        <MapPhoto map={bestMap?.name} small={false} />
        <div className="prof-who"><h1>{name}</h1>{isCurrentTeam(name) && <p>Current team</p>}</div>
        <div className="prof-art"><TeamTag name={name} size="is-bare" /></div>
        {rating && <p className="prof-rating"><strong>{rating.elo}</strong><span>{rating.ratingBand}{rating.provisional && ", provisional"}</span></p>}
        {matches.length > 0 && <Figures items={[["Win rate", `${record.winRate.toFixed(1)}%`], ["Round difference", signed(record.roundDifference)], ["Best map", bestMap ? bestMap.name : "None"]]} />}
      </header>

      {matches.length === 0 ? <><p className="prof-empty">No matches yet</p>{rosterList}</> : <>
        <div className="prof-bar"><Sections items={SECTIONS} nav={nav} /></div>

        {section === "overview" && <>
          {rosterList}

          <section>
            <SectionHead title="Latest matches" action="All matches" onAction={() => nav.open("matches", { jump: true })} />
            <ol className="prof-tiles">{matches.slice(0, 6).map((match, index) => <li key={`${match.opponent}-${index}`}><MatchItem photo match={row(match)} onOpen={() => onOpenMatch(match)} /></li>)}</ol>
          </section>

          {trophies.length > 0 && <section>
            <SectionHead title={trophies.length > 1 ? "Trophies" : "Trophy"} action="All events" onAction={() => nav.open("events", { jump: true })} />
            <ul className="prof-trophies">{trophies.map((event) => <TrophyCard key={event.id} team={name} event={event}>{event.tier}, won {event.seriesWins} of {event.seriesWins + event.seriesLosses} series</TrophyCard>)}</ul>
          </section>}

          {qualifications.length > 0 && <section>
            <SectionHead title="Coming up" />
            <ul className="prof-lines">{qualifications.map((item) => <li key={`${item.eventId}-${item.source || item.method}`}><span><strong><EventLink name={item.eventName} id={item.eventId} /></strong><small>{item.eventTier}-Tier, {item.eventType}. <LinkedText>{item.source || item.method}</LinkedText>{item.rankingPosition ? `, #${item.rankingPosition}` : ""}</small></span><b>{item.status}</b></li>)}</ul>
          </section>}

          {honors.length > 0 && <section>
            <SectionHead title="Season honors" />
            <ul className="prof-lines">{honors.map((honor, index) => honor.team ? <li key={`${honor.seasonId}-team`}><TeamTag name={name} /><span><strong>{honor.label}</strong><small>{honor.seasonName}, {honor.team.points} points</small></span></li> : <li key={`${honor.seasonId}-${honor.label}-${honor.player?.name}-${index}`}><PlayerFace player={honor.player} team={honor.player?.teamName || name} /><span><strong><PlayerLink name={honor.player?.name}>{getPlayerDisplayName(honor.player)}</PlayerLink></strong><small>{honor.label}, {honor.seasonName}</small></span></li>)}</ul>
          </section>}
        </>}

        {section === "stats" && <>
          {rating && <section>
            <SectionHead title="Rating" />
            <RatingLine name={name} values={history.map((event) => event.after)} />
            <Figures className="is-wide" items={[["Now", rating.elo], ["Peak", rating.peakElo], ["Low", rating.lowestElo], ["Rated results", rating.ratingEvents], ["Titles", titles]]} />
            {recentRating.length > 0 && <ul className="prof-lines">{recentRating.map((event, index) => <li key={`${event.date}-${event.opponent}-${index}`}><TeamTag name={event.opponent} /><span><strong><TeamLink name={event.opponent} /></strong><small>{event.stage}{event.isChampionship && ", championship 1.50×"}{event.seriesMultiplier < 1 && ", best of one 0.50×"}</small></span><b>{signed(event.change)}<small>{event.before} to {event.after}</small></b></li>)}</ul>}
          </section>}

          <section>
            <SectionHead title="Record" />
            <Figures className="is-wide" items={[["Matches", matches.length], ["Wins", record.wins], ["Losses", record.losses], ["Ties", record.ties], ["Rounds won", record.roundsWon], ["Rounds lost", record.roundsLost]]} />
          </section>

          {advanced && <section>
            <SectionHead title="How they play" />
            <Figures className="is-wide" items={advanced.figures} />
            <StatTable columns={["Side", "Rounds won", "Kills", "Assists", "Deaths", "ADR", "KAST"]} lead={1} rows={advanced.sides.map((side) => ({ key: side.label, cells: [<strong>{side.label} side</strong>, `${side.won.toFixed(1)}%`, side.kills, side.assists, side.deaths, (side.rounds ? side.damage / side.rounds : 0).toFixed(1), percent(side.kastRounds, side.rounds)] }))} />
          </section>}

          <section>
            <SectionHead title="Streaks" />
            <Figures className="is-wide" items={[["Wins in a row now", streaks.currentWinStreak], ["Most wins in a row", streaks.longestWinStreak], ["Titles in a row now", streaks.currentTournamentWinStreak], ["Most titles in a row", streaks.longestTournamentWinStreak]]} />
          </section>
        </>}

        {section === "maps" && <section>
          <ul className="prof-maps">{maps.map((map) => <MapTile key={map.name} name={map.name} value={map.mapRating} best={bestMap?.name === map.name} share={map.winPercentage} note={`${map.wins}-${map.losses}${map.ties > 0 ? `-${map.ties}` : ""} in ${plural(map.matches, "match", "matches")}`} stats={[
            ["Grade", map.mapGrade], ["Rated maps", map.mapRatingProvisional ? "Provisional" : map.mapRatingEvents], ["Win rate", `${map.winPercentage.toFixed(1)}%`], ["Rounds", `${map.roundsWon}-${map.roundsLost}`], ["Rounds won", percent(map.roundsWon, map.roundsWon + map.roundsLost)], ["Difference", signed(map.roundsWon - map.roundsLost)],
            ...(map.advancedTrackedMatches > 0 ? [["ADR", map.adr.toFixed(1)], ["KAST", `${map.kast.toFixed(1)}%`], ["Opening", `${map.openingKills}-${map.openingDeaths}`], ["Trades", map.tradeKills], ["Clutches", map.clutchesWon], ["Aces", map.aces], ["Post-plant", map.postPlantRounds === 0 ? "N/A" : percent(map.postPlantWins, map.postPlantRounds)], ["Pistols", `${map.pistolWins}/${map.pistolRounds}`]] : []),
          ]} />)}</ul>
          <p className="prof-note">Map rating. The bar is the win rate.</p>
        </section>}

        {section === "opponents" && <section>
          {opponents.length === 0 ? <p className="prof-empty">No opponents yet</p> : <ul className="prof-lines is-split">{opponents.map((opponent) => <li key={opponent.name}><TeamTag name={opponent.name} /><span><strong><TeamLink name={opponent.name} /></strong><small>{plural(opponent.matches, "meeting")}</small></span><b>{opponent.wins}-{opponent.losses}{opponent.ties ? `-${opponent.ties}` : ""}<small>{opponent.roundsWon}-{opponent.roundsLost} rounds</small></b></li>)}</ul>}
        </section>}

        {section === "events" && <section>
          {events.length === 0 ? <p className="prof-empty">No finished tournaments yet</p> : <ul className="prof-lines">{events.map((event) => <li key={event.id}><span><strong><EventLink name={event.name} id={event.id} /></strong><small>{[event.tier, event.completedAt && formatEventTime(event.completedAt), event.seed && `seed #${event.seed}`, event.elo && Number(event.elo) <= 100 && `seeding rating ${event.elo}`].filter(Boolean).join(", ")}</small></span><b className={event.finish === "Champion" ? "is-best" : undefined}>{event.finish}<small>{event.seriesWins}-{event.seriesLosses} in series</small></b></li>)}</ul>}
        </section>}

        {section === "matches" && <section><ol className="prof-rows">{matches.map((match, index) => <li key={`${match.opponent}-${index}`}><MatchItem match={row(match, true)} onOpen={() => onOpenMatch(match)} /></li>)}</ol></section>}
      </>}
    </div>
  );
}
