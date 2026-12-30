import { EventLink, LinkRow, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import RatingScaleNote from "../components/RatingScaleNote.jsx";
import ProfileWrapped from "../wrapped/ProfileWrapped.jsx";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { playerPicture } from "./art.js";
import { MapPhoto, PhotoFrom, PlayerFace, SectionHead, TeamTag } from "./parts.jsx";
import { playerTone, usePageTone } from "./tones.js";
import { Figures, Fold, MapTile, MatchItem, Meter, Sections, StatTable, teamOfVersion, TrophyCard, useSection } from "./profileParts.jsx";

const SECTIONS = [["overview", "Overview"], ["stats", "Stats"], ["maps", "Maps"], ["events", "Events"], ["matches", "Matches"]];
const SPLIT = ["Maps", "Record", "Rating", "K/D", "ADR", "KAST"];
const splitCells = (row) => [row.maps, ...(row.maps ? [row.record, row.rating.toFixed(2), row.kd.toFixed(2), row.adr.toFixed(1), `${row.kast.toFixed(1)}%`] : Array(5).fill(null))];
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// Every award of one event in one place: what they won, and their numbers there.
function awardsByEvent({ titles, mvps, allStars, evps }, normalizedName) {
  const events = new Map();
  const mine = (list) => (list || []).find((item) => item?.name?.trim().toLowerCase() === normalizedName);
  const add = (list, label, stats) => list.forEach((event) => {
    if (!events.has(event.id)) events.set(event.id, { event, labels: [], stats: null });
    const entry = events.get(event.id);
    entry.labels.push(label);
    entry.stats ||= stats(event);
  });
  add(titles, "Champion", () => null);
  add(mvps, "Event MVP", (event) => event.resolvedMvp);
  add(allStars, "All-star team", (event) => mine(event.resolvedAllStarTeam));
  add(evps, "EVP", (event) => mine(event.resolvedEvps));
  return [...events.values()];
}

function Form({ matches, onOpen }) {
  const top = Math.max(...matches.map((match) => match.stats.rating), 0.01);
  return (
    <ol className="prof-form">{[...matches].reverse().map((match) => <li key={match.id}>
      <button type="button" className={`is-${match.result.toLowerCase()}`} onClick={() => onOpen(match)} aria-label={`${match.result} on ${match.map}, ${match.stats.rating.toFixed(2)} rating. Open the match`}>
        <b>{match.stats.rating.toFixed(2)}</b><i style={{ height: `${(match.stats.rating / top) * 100}%` }} />
        <span>{match.result === "Win" ? "W" : match.result === "Loss" ? "L" : "T"}</span>
      </button>
    </li>)}</ol>
  );
}

export default function PlayerProfileView(props) {
  const {
    playerName, normalizedName, profile, displayName, teamName, versions, side, setSide, onBack, openWrapped, onVersion, onOpenMatch,
    matches, form, figures, levels, tracked, record, stages, opponents, unrankedMaps, events, skills, expandedSkill, setExpandedSkill,
    sides, weapons, matchups, mvpCount, awards, maps, highs, honors, milestones,
  } = props;
  const nav = useSection(playerName);
  const { section } = nav;
  const versionLabel = teamOfVersion(getPlayerVersionLabel(profile, teamName));
  const team = teamName || versionLabel;
  usePageTone(playerTone({ name: playerName, displayName }, team));
  const others = versions.filter((version) => version.name !== playerName);
  const bestMap = maps[0];
  const portrait = playerPicture({ name: playerName, displayName }, team);
  const won = awardsByEvent(awards, normalizedName);
  const awardText = ({ event, labels, stats }) => [
    ...labels, ...(labels.includes("Champion") ? [] : [event.resolvedPlacement]), event.resolvedTier,
    ...(stats ? [`${Number(stats.rating || 0).toFixed(2)} rating`, `${Number(stats.kills || 0).toLocaleString()} kills`] : []),
  ].filter(Boolean).join(", ");
  const teamAt = (id) => events.find((event) => event.tournamentId === id)?.teamName || team;
  const row = (match) => ({
    opponent: match.opponentTeamName, result: match.result, score: match.ownScore, map: match.map, rating: match.stats.rating.toFixed(2),
    event: match.tournamentName ? { name: match.tournamentName, id: match.tournamentId } : null,
  });
  const count = (result) => form.matches.filter((match) => match.result === result).length;

  return (
    <div className="site-page prof">
      <button type="button" className="site-back" onClick={onBack}>Back</button>
      {openWrapped && <ProfileWrapped type="player" name={playerName} onOpen={openWrapped} />}

      <header className="prof-hero on-photo">
        <MapPhoto map={bestMap?.name} small={false} />
        <div className="prof-who">
          <h1>{displayName}</h1>
          {team && <p><TeamLink name={team} />{teamName && versionLabel && versionLabel !== teamName && <span>{versionLabel}</span>}</p>}
        </div>
        <div className="prof-art">{portrait ? <><PlayerFace player={{ name: playerName, displayName }} team={team} /><PhotoFrom from={portrait.from} /></> : team ? <TeamTag name={team} size="is-bare" /> : null}</div>
        {matches.length > 0 && <>
          <p className="prof-rating"><strong>{figures.rating.toFixed(2)}</strong><span>Rating</span></p>
          <Figures items={[["ADR", figures.adr.toFixed(1)], ["K/D", figures.kd.toFixed(2)], ["Win rate", `${record.winRate.toFixed(1)}%`], ["Best map", bestMap.name]]} />
        </>}
      </header>

      {others.length > 0 && <nav className="prof-versions" aria-label="Other versions of this player">
        {others.map((version) => <button type="button" key={version.id || version.name} onClick={() => onVersion(version.name)}><TeamTag name={teamOfVersion(getPlayerVersionLabel(version))} size="is-small" />{teamOfVersion(getPlayerVersionLabel(version)) || version.name}</button>)}
      </nav>}

      {matches.length === 0 ? <p className="prof-empty">No matches yet</p> : <>
        <div className="prof-bar">
          <Sections items={SECTIONS} nav={nav} />
          <div className="prof-side" role="group" aria-label="Rounds counted">
            {[["all", "Both sides"], ["ct", "CT"], ["t", "T"]].map(([value, label]) => <button type="button" key={value} aria-pressed={side === value} onClick={() => setSide(value)}>{label}</button>)}
          </div>
        </div>

        {section === "overview" && <>
          <section>
            <SectionHead title={form.matches.length > 1 ? `Last ${form.matches.length} matches` : "Last match"} action="All matches" onAction={() => nav.open("matches", { jump: true })} />
            <p className="prof-note">{form.rating.toFixed(2)} rating, {form.adr.toFixed(1)} ADR, {plural(count("Win"), "win")}, {plural(count("Loss"), "loss", "losses")}{count("Tie") > 0 && `, ${plural(count("Tie"), "tie")}`}</p>
            <Form matches={form.matches} onOpen={onOpenMatch} />
            <ol className="prof-tiles">{form.matches.slice(0, 6).map((match) => <li key={match.id}><MatchItem photo match={row(match)} onOpen={() => onOpenMatch(match)} /></li>)}</ol>
          </section>

          <section>
            <SectionHead title="Trophies and awards" />
            <Figures className="is-wide" items={[["Titles", awards.titles.length], ["Event MVPs", awards.mvps.length], ["All-star teams", awards.allStars.length], ["EVPs", awards.evps.length], ["Match MVPs", mvpCount]]} />
            {won.length > 0 && <ul className="prof-trophies">{won.map((entry) => <TrophyCard key={entry.event.id} team={entry.labels.includes("Champion") ? entry.event.champion.name : teamAt(entry.event.id)} event={entry.event}>{awardText(entry)}</TrophyCard>)}</ul>}
            {honors.length > 0 && <ul className="prof-lines">{honors.map((honor, index) => <li key={`${honor.seasonId}-${honor.label}-${index}`}><span><strong>{honor.label}</strong><small>{honor.seasonName}</small></span><b>{Number(honor.player?.rating || 0).toFixed(2)}</b></li>)}</ul>}
          </section>

          <section>
            <SectionHead title="Best games" />
            <ul className="prof-tiles is-four">{[
              ["rating", "Highest rating", highs.rating?.stats.rating.toFixed(2)], ["kills", "Most kills", highs.kills?.stats.kills],
              ["adr", "Highest ADR", highs.adr?.stats.adr.toFixed(1)], ["assists", "Most assists", highs.assists?.stats.assists],
            ].map(([key, label, value]) => highs[key] && <li key={key}><LinkRow className="prof-high on-photo" label={`Open the match with the ${label.toLowerCase()}`} onOpen={() => onOpenMatch(highs[key])}>
              <MapPhoto map={highs[key].map} /><span>{label}</span><strong>{value}</strong>
              <small>Against <TeamLink name={highs[key].opponentTeamName} /> on {highs[key].map}{highs[key].tournamentName && <>, <EventLink name={highs[key].tournamentName} id={highs[key].tournamentId} /></>}{key === "rating" && `. ${highs.rating.stats.kills} kills, ${highs.rating.stats.assists} assists, ${highs.rating.stats.deaths} deaths, ${highs.rating.stats.adr.toFixed(1)} ADR`}</small>
            </LinkRow></li>)}</ul>
            {milestones.length > 0 && <Fold title={plural(milestones.length, "career milestone")}><ul className="prof-plain">{milestones.map((milestone) => <li key={milestone.id}>{milestone.label.replace("Career Kills", "career kills").replace("Career Assists", "career assists").replace("Matches Played", "matches played").replace("Match MVPs", "match MVPs")}</li>)}</ul></Fold>}
          </section>
        </>}

        {section === "stats" && <>
          <section>
            <SectionHead title="Performance" />
            <ul className="prof-levels">{levels.map((item) => <li key={item.label}><span>{item.label}</span><b>{item.value}</b><Meter value={(item.number / item.max) * 100} marks={[(item.okay / item.max) * 100, (item.great / item.max) * 100]} /><small>{item.level}</small></li>)}</ul>
          </section>

          {tracked && <section>
            <SectionHead title="Skills" />
            <ul className="prof-skills">{skills.map((skill) => {
              const open = expandedSkill === skill.id;
              return <li key={skill.id}>
                <button type="button" aria-expanded={open} onClick={() => setExpandedSkill(open ? "" : skill.id)}><span>{skill.label}</span><b>{Math.round(skill.score)}</b><Meter value={skill.score} /></button>
                {open && <ul>{skill.details.map((detail) => <li key={detail.label}><span>{detail.label}</span><b>{detail.value}</b><Meter value={detail.score} /><small aria-label={`Scores ${Math.round(detail.score)} out of 100`}>{Math.round(detail.score)}</small></li>)}</ul>}
              </li>;
            })}</ul>
            <p className="prof-note">Out of 100. Scores stay close to 50 until a player has 15 maps, and are 0 when nothing was recorded.</p>
          </section>}

          <section>
            <SectionHead title="Career" />
            <Figures className="is-wide" items={[["Matches", matches.length], ["Wins", record.wins], ["Losses", record.losses], ...(record.ties > 0 ? [["Ties", record.ties]] : []), ["Kills", record.kills], ["Assists", record.assists], ["Deaths", record.deaths]]} />
            {tracked && <Fold title="Sides, bombs and weapons">
              <StatTable columns={["Side", "Kills", "Assists", "Deaths", "ADR", "KAST"]} rows={sides.filter((item) => side === "all" || side === item.id).map((item) => ({ key: item.id, cells: [<strong>{item.id.toUpperCase()}</strong>, item.kills, item.assists, item.deaths, item.adr.toFixed(1), `${item.kast.toFixed(1)}%`] }))} />
              <Figures className="is-wide" items={[["Bomb plants", weapons.plants], ["Bomb defuses", weapons.defuses], ...weapons.kills.map(([weapon, kills]) => [`${weapon} kills`, kills])]} />
            </Fold>}
            <RatingScaleNote />
          </section>

          <section>
            <SectionHead title="By stage" />
            <StatTable columns={["Stage", ...SPLIT]} lead={3} rows={stages.map((item) => ({ key: item.label, dim: !item.maps, cells: [<strong>{item.label}</strong>, ...splitCells(item)] }))} />
          </section>

          <section>
            <SectionHead title="Against ranked teams" />
            {opponents ? <StatTable columns={["Opponent", ...SPLIT]} lead={3} rows={opponents.map((item) => ({ key: item.threshold, dim: !item.maps, cells: [<strong>Top {item.threshold}</strong>, ...splitCells(item)] }))} /> : <p className="prof-empty">No ranked opponents yet</p>}
            <p className="prof-note">Uses the ranking before each match.{unrankedMaps > 0 && ` ${plural(unrankedMaps, "map")} played before the first ranking ${unrankedMaps === 1 ? "is" : "are"} left out.`}</p>
          </section>

          {matchups.length > 0 && <section>
            <SectionHead title="Most frequent duels" />
            <StatTable columns={["Opponent", "Duels", "Kills-deaths", "Duels won", "Opening", "Headshots", "Trades", "Top weapon"]} lead={2} rows={matchups.map((item) => ({ key: item.key, cells: [
              <span className="prof-name">{item.versionLabel && <PlayerFace player={item} team={teamOfVersion(item.versionLabel)} />}<span><strong><PlayerLink name={item.name}>{getPlayerDisplayName(item)}</PlayerLink></strong><small>{item.versionLabel && `${teamOfVersion(item.versionLabel)}, `}{plural(item.matches, "match", "matches")}</small></span></span>,
              item.duels, `${item.kills}-${item.deaths}`, `${item.winRate.toFixed(1)}%`, item.openingRecord, item.headshotKills, item.tradeKills, item.topWeapon,
            ] }))} />
          </section>}
        </>}

        {section === "maps" && <section>
          <ul className="prof-maps">{maps.map((map, index) => <MapTile key={map.name} name={map.name} value={map.rating.toFixed(2)} best={index === 0} share={map.winPercentage} note={`${map.wins}-${map.losses} in ${plural(map.matches, "match", "matches")}`} stats={[
            ["ADR", map.adr.toFixed(1)], ["KAST", `${map.kast.toFixed(1)}%`], ["K/D", map.kd.toFixed(2)], ["Win rate", `${map.winPercentage.toFixed(1)}%`],
            ["Opening", `${map.openingKills}-${map.openingDeaths}`], ["Trades", map.tradeKills], ["Clutches", map.clutchesWon], ["Aces", map.aces],
          ]} />)}</ul>
          <p className="prof-note">Average rating on each map. The bar is the win rate.</p>
        </section>}

        {section === "events" && <section>
          {events.length === 0 ? <p className="prof-empty">No tournaments yet</p> : <StatTable columns={["Event", "Maps", "Rating", "K/D", "ADR", "KAST", "Groups", "Playoffs"]} lead={2} rows={events.map((event) => ({ key: event.tournamentId, cells: [
            <span className="prof-name"><TeamTag name={event.teamName || team} /><span><strong><EventLink name={event.name} id={event.tournamentId} /></strong><small>{[event.placement, event.tier.replace(/ \(.*\)$/, "")].filter(Boolean).join(", ")}</small></span></span>,
            event.overall.maps, event.overall.rating.toFixed(2), event.overall.kd.toFixed(2), event.overall.adr.toFixed(1), `${event.overall.kast.toFixed(1)}%`,
            event.groups.maps ? event.groups.rating.toFixed(2) : null, event.playoffs.maps ? event.playoffs.rating.toFixed(2) : null,
          ] }))} />}
        </section>}

        {section === "matches" && <section><ol className="prof-rows">{matches.map((match) => <li key={match.id}><MatchItem match={row(match)} onOpen={() => onOpenMatch(match)} /></li>)}</ol></section>}
      </>}
    </div>
  );
}
