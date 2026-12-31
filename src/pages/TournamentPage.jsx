import { isTeamPlayable, tournamentLineup } from "../utils/rosterCompleteness.js";
import { AdminHead, AdminTools } from "../site/adminParts.jsx";
import { tournamentTierLabel } from "../utils/tournamentTier.js";
import { Fragment, useContext, useState } from "react";
import { EventLink, LinkedText, LinkRow, MatchLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { normalizeTournamentRewards, tournamentPlacementAwards } from "../utils/tournamentRewards.js";
import TournamentBuilder from "../components/TournamentBuilder.jsx";
import InviteMixes from "../components/InviteMix.jsx";
import { Bracket, eventFacts, EventHero, Groups, Seeds } from "../site/eventParts.jsx";
import { plainSource, seedsOf } from "../site/events.js";
import { MapPhoto, SectionHead, TeamTag } from "../site/parts.jsx";
import "../site/tournaments.css";
import {
  getGroupStandings,
  tournamentFormatLabel,
  winsNeeded,
} from "../utils/tournamentEngine.js";

function SeriesCard({
  series,
  label,
  readOnly,
  onStart,
  onDetails,
  compact = false,
}) {
  const requiredWins = winsNeeded(series.bestOf || 3);
  const gamesPlayed = (series.games || []).length;
  const maxGames = series.bestOf || 3;
  const Card = compact ? LinkRow : "article";
  const opens = compact
    ? { label: `Open ${series.team1?.name || "TBD"} vs ${series.team2?.name || "TBD"}, ${label}`, onOpen: () => onDetails?.() }
    : {};

  return (
    <Card
      className={`tournament-series-card ${compact ? "compact-bracket-card-v29 compact-clickable-v266" : ""} ${series.status === "In Progress" ? "current-series" : ""}`}
      {...opens}
    >
      <div className="tournament-series-top">
        <span>{label}</span>
        <div className="tournament-series-badges-v18">
          <span className="tournament-bo-badge-v18">BO{series.bestOf || 3}</span>
          <span className={
            series.status === "Completed"
              ? "series-status-badge completed"
              : series.status === "In Progress"
                ? "series-status-badge active"
                : "series-status-badge"
          }>
            {series.status || "Pending"}
          </span>
        </div>
      </div>

      <div className={series.winner?.id === series.team1?.id ? "tournament-team-row winner" : "tournament-team-row"}>
        <div>
          {series.team1?.seed && <span className="tournament-seed">#{series.team1.seed}</span>}
          <strong><TeamLink name={series.team1?.name || (compact ? "TBD" : "To Be Determined")} /></strong>
        </div>
        <strong className="tournament-series-score">{series.team1SeriesWins || 0}</strong>
      </div>

      <div className="tournament-series-divider">
        <span>{compact ? `FT${requiredWins}` : `FIRST TO ${requiredWins}`}</span>
      </div>

      <div className={series.winner?.id === series.team2?.id ? "tournament-team-row winner" : "tournament-team-row"}>
        <div>
          {series.team2?.seed && <span className="tournament-seed">#{series.team2.seed}</span>}
          <strong><TeamLink name={series.team2?.name || (compact ? "TBD" : "To Be Determined")} /></strong>
        </div>
        <strong className="tournament-series-score">{series.team2SeriesWins || 0}</strong>
      </div>

      {gamesPlayed > 0 && (
        <div className="tournament-map-results">
          {(series.games || []).map((game) => (
            <div className="tournament-map-result" key={game.completedMatchId || game.gameNumber}>
              <div>
                <strong><MatchLink id={game.completedMatchId}>Map {game.gameNumber}</MatchLink></strong>
                <span>{game.map || "Map"}</span>
              </div>
              <div>
                <strong>{game.scoreUnavailable ? "Score unavailable" : `${game.team1Score}-${game.team2Score}`}</strong>
                <span><TeamLink name={game.winner} /></span>
              </div>
            </div>
          ))}
        </div>
      )}

      {series.veto?.selectedMaps?.length > 0 && (
        <div className="tournament-veto-preview-v21">
          <span>{String(series.veto.mode || "manual").toUpperCase()} VETO</span>
          <strong>{series.veto.selectedMaps.join(" · ")}</strong>
        </div>
      )}

      {!series.team1 || !series.team2 ? (
        <div className="tournament-series-waiting">Waiting for previous results</div>
      ) : series.status === "Completed" ? (
        <div className="tournament-series-completed">
          <div className="tournament-series-final">
            <span>SERIES WINNER</span>
            <strong><TeamLink name={series.winner?.name} /></strong>
          </div>
          <button type="button" className="view-series-button" onClick={onDetails}>Open Match Center</button>
        </div>
      ) : readOnly ? (
        <div className="tournament-series-actions-v21">
          <button type="button" className="view-series-button" onClick={onDetails}>Match Center</button>
          <div className="tournament-series-waiting">Series pending</div>
        </div>
      ) : (
        <div className="tournament-series-actions-v21">
          <button type="button" className="view-series-button" onClick={onDetails}>Preview / Veto</button>
          <button
            type="button"
            className="play-tournament-match"
            disabled={Boolean(series.winner) || gamesPlayed >= maxGames}
            onClick={onStart}
          >
            {gamesPlayed === 0 ? `Start BO${series.bestOf || 3}` : `Play Map ${gamesPlayed + 1}`}
          </button>
        </div>
      )}
    </Card>
  );
}

function GroupStage({
  tournament,
  readOnly,
  startTournamentMatch,
  setSelectedSeries,
  setSeriesDetailsBackPage,
  setPage,
}) {
  const [selectedGroupId, setSelectedGroupId] = useState(
    tournament.groupStage?.groups?.[0]?.id || ""
  );
  const [showMatches, setShowMatches] = useState(false);
  const groups = tournament.groupStage?.groups || [];
  const selectedGroup = groups.find((group) => group.id === selectedGroupId) || groups[0];

  if (!selectedGroup) return null;

  const standings = getGroupStandings(selectedGroup);
  const advanceCount = tournament.groupStage?.advancePerGroup || 2;

  return (
    <section className="tournament-group-stage-v18">
      <div className="tournament-section-heading">
        <span>GROUP STAGE</span>
        <h2>{tournament.groupStage?.format === "GSL" ? "GSL Groups" : "Round Robin Groups"}</h2>
        <p>Top {advanceCount} from each group advance to the playoff bracket.</p>
      </div>

      <div className="tournament-group-tabs-v18">
        {groups.map((group) => (
          <button
            type="button"
            key={group.id}
            className={group.id === selectedGroup.id ? "active" : ""}
            onClick={() => setSelectedGroupId(group.id)}
          >
            {group.name}
          </button>
        ))}
      </div>

      <div className="tournament-group-layout-v18">
        <div className="tournament-group-standings-v18">
          <div className="tournament-group-title-v18">
            <strong>{selectedGroup.name}</strong>
            <span>{tournament.groupStage?.format === "GSL" ? "GSL" : `BO${tournament.groupStage?.bestOf || 1}`}</span>
          </div>
          <div className="tournament-table-scroll-v18">
            <table>
              <thead>
                <tr>
                  <th>#</th><th>Team</th><th>W</th><th>L</th><th>Map +/-</th><th>Round +/-</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row) => (
                  <tr key={row.team.id} className={row.rank <= advanceCount ? "qualifying" : ""}>
                    <td>{row.rank}</td>
                    <td><strong><TeamLink name={row.team.name} /></strong></td>
                    <td>{row.wins}</td>
                    <td>{row.losses}</td>
                    <td>{row.mapDiff > 0 ? "+" : ""}{row.mapDiff}</td>
                    <td>{row.roundDiff > 0 ? "+" : ""}{row.roundDiff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small className="tournament-tiebreak-v18">Tiebreakers: series wins, head-to-head, map differential, round differential, team rating.</small>
        </div>

        <div className={`tournament-group-matches-v18 ${readOnly && !showMatches ? "public-collapsed-v27" : ""}`}>
          {(selectedGroup.matches || []).map((series, matchIndex) => (
            <SeriesCard
              key={series.id}
              series={series}
              label={`${selectedGroup.name} · ${series.label || `Match ${matchIndex + 1}`}`}
              readOnly={readOnly}
              onStart={() => startTournamentMatch({
                stageType: "group",
                groupId: selectedGroup.id,
                matchId: series.id,
              })}
              onDetails={() => {
                setSelectedSeries({ ...series, tournamentId: tournament.id, tournamentName: tournament.name, roundName: selectedGroup.name, matchNumber: matchIndex + 1, sourceRef: { stageType: "group", groupId: selectedGroup.id, matchId: series.id, tournamentId: tournament.id } });
                setSeriesDetailsBackPage("tournament");
                setPage("series-details");
              }}
            />
          ))}
        </div>
        {readOnly && (
          <button type="button" className="public-show-all-v27 tournament-group-toggle-v27" onClick={() => setShowMatches((value) => !value)}>
            {showMatches ? "Hide group matches" : `Show ${selectedGroup.matches?.length || 0} group matches`}
          </button>
        )}
      </div>
    </section>
  );
}

// What only the admin can do with the current event: start the next maps, or begin a new one.
function TournamentControls({ tournament, playerDatabase, matchHistory, startTournamentMatch, resetTournament, saved = false }) {
  const [showAll, setShowAll] = useState(false);
  // Asked on the page: some phone browsers block window.confirm, and the button then did nothing.
  const [asking, setAsking] = useState(false);
  const seeds = seedsOf(tournament);
  const ready = [
    ...(tournament.groupStage?.groups || []).flatMap((group) => (group.matches || []).map((series) => ({ series, stage: group.name, ref: { stageType: "group", groupId: group.id, matchId: series.id } }))),
    ...(tournament.rounds || []).flatMap((round, roundIndex) => (round.matches || []).map((series, matchIndex) => ({ series, stage: round.name, ref: { stageType: "bracket", matchId: series.id, roundIndex, matchIndex } }))),
  ].filter(({ series }) => series.team1 && series.team2 && !series.winner && series.status !== "Completed" && (series.games || []).length < (series.bestOf || 3))
    .sort((a, b) => (b.series.status === "In Progress") - (a.series.status === "In Progress"));
  return (
    <AdminTools title={ready.length ? "Ready to play" : "Tournament controls"}>
      {ready.length > 0 && <ol className="ctl-list">{(showAll ? ready : ready.slice(0, 4)).map(({ series, stage, ref }) => {
        const played = (series.games || []).length;
        return <li key={`${stage}-${series.id}`}>
          <span className="ctl-pair"><TeamTag name={series.team1.name} /><TeamTag name={series.team2.name} /></span>
          <span><strong><TeamLink name={series.team1.name} /> against <TeamLink name={series.team2.name} /></strong><small>{stage}, best of {series.bestOf || 3}{seeds.of(series.team1) && seeds.of(series.team2) && `, seed ${seeds.of(series.team1)} against seed ${seeds.of(series.team2)}`}{played > 0 && `, ${series.team1SeriesWins || 0}-${series.team2SeriesWins || 0}`}</small>{[series.team1, series.team2].filter((team) => !isTeamPlayable(team, playerDatabase)).map((team) => <small key={team.id}>{tournamentLineup(team, playerDatabase, matchHistory, tournament.id).saved ? `${team.name} has an empty spot, so it plays with its last full five` : `${team.name} has an empty spot and can't play yet`}</small>)}</span>
          <button type="button" className="ctl-button is-main" onClick={() => startTournamentMatch(ref)}>{played ? `Play map ${played + 1}` : `Start best of ${series.bestOf || 3}`}</button>
        </li>;
      })}</ol>}
      <div className="ctl-row" style={{ marginTop: ready.length ? 14 : 0 }}>
        {ready.length > 4 && <button type="button" className="ctl-button" onClick={() => setShowAll((shown) => !shown)}>{showAll ? "Show fewer" : `Show all ${ready.length}`}</button>}
        {!asking && <button type="button" className={`ctl-button ${saved ? "is-main" : "is-danger"}`} onClick={() => setAsking(true)}>Create new tournament</button>}
      </div>
      {asking && <div role="group" aria-label="Create a new tournament">
        <p style={{ margin: "14px 0" }}>{saved ? `${tournament.name} is finished and stays in Tournaments. Start a new one?` : `${tournament.name} is not finished. Its bracket will be deleted.`}</p>
        <div className="ctl-row">
          <button type="button" className={`ctl-button ${saved ? "is-main" : "is-danger"}`} onClick={() => { resetTournament(); window.scrollTo(0, 0); }}>{saved ? "Start new tournament" : "Delete it and start new"}</button>
          <button type="button" className="ctl-button" onClick={() => setAsking(false)}>Cancel</button>
        </div>
      </div>}
    </AdminTools>
  );
}

// The current event, for visitors and admins.
function PublicTournament({ tournament, matchHistory, setPage, backPage, onOpenStats, openSeries, seasonStore, controls = null }) {
  const { champion, qualificationReward: reward } = tournament;
  const played = [...(tournament.groupStage?.groups || []), ...(tournament.rounds || [])].flatMap((stage) => (stage.matches || []).map((match, index) => ({ match, stage, index })));
  const next = champion ? null : played.find(({ match }) => match.status === "In Progress") || played.find(({ match }) => match.team1 && match.team2 && match.status !== "Completed");
  const lastMap = played.flatMap(({ match }) => match.games || []).at(-1)?.map || next?.match.veto?.selectedMaps?.[0] || "Mirage";
  const stats = <button type="button" className="ev-second" onClick={() => onOpenStats ? onOpenStats() : setPage("tournament-stats")}>Player stats</button>;
  const rewards = tournament.rewardDefinition ? normalizeTournamentRewards(tournament.rewardDefinition, tournament.tier) : null;
  const awards = rewards && tournament.status === "Completed" ? tournamentPlacementAwards(tournament) : [];
  const target = reward?.targetTournamentId && (seasonStore?.futureTournaments || []).find((event) => event.id === reward.targetTournamentId);
  const awarded = (target?.slots || []).filter((slot) => slot.sourceTournamentId === tournament.id && slot.team);
  const places = reward?.slotsAwarded || 1;
  const field = tournament.qualificationHistory || [];
  const openGroup = (series, group, index) => openSeries(series, group.name, index, { stageType: "group", groupId: group.id, matchId: series.id, tournamentId: tournament.id });
  const openBracket = (series, round, matchIndex) => openSeries(series, round.name, matchIndex, { stageType: "bracket", matchId: series.id, roundIndex: tournament.rounds.findIndex((item) => item.id === round.id), matchIndex, tournamentId: tournament.id });
  return (
    <div className="site-page events">
      <button type="button" className="site-back" onClick={() => setPage(backPage)}>Home</button>
      {champion ? <EventHero event={tournament} mvp={tournament.mvp} matchHistory={matchHistory} onOpenFinal={openBracket}>{stats}</EventHero> : (
        <header className="ev-hero on-photo"><MapPhoto map={lastMap} small={false} /><div>
          {next && <div className="ev-versus is-next"><TeamTag name={next.match.team1.name} size="is-bare" /><p>{next.match.status === "In Progress" ? <>{next.match.team1SeriesWins || 0}<span>{next.match.team2SeriesWins || 0}</span></> : <small>against</small>}</p><TeamTag name={next.match.team2.name} size="is-bare" /></div>}
          <h1>{tournament.name}</h1>
          {next && <p className="ev-hero-against">{next.match.status === "In Progress" ? "Being played" : "Up next"}: <TeamLink name={next.match.team1.name} /> against <TeamLink name={next.match.team2.name} />, {next.stage.name}</p>}
          <p>{eventFacts(tournament)}</p>
          <div className="ev-actions">{next && <button type="button" className="ev-main" onClick={() => (next.stage.teams ? openGroup : openBracket)(next.match, next.stage, next.index)}>See the series</button>}{stats}</div>
        </div></header>
      )}
      {controls}
      <Bracket event={tournament} onOpen={openBracket} />
      <Groups event={tournament} onOpen={openGroup} />
      <Seeds event={tournament} />
      {rewards && <section className="ev-section">
        <SectionHead title="Season points" />
        <ol className="ev-rows is-wide">{[["champion", "Champion"], ["runnerUp", "Runner-up"], ["semifinal", "Top 4"]].flatMap(([key, label]) => {
          const teams = awards.filter((award) => award.key === key).map((award) => award.team.name);
          return (teams.length ? teams : [""]).map((name) => <li key={`${key}-${name}`}>{name ? <TeamTag name={name} /> : <i className="ev-seat is-big" />}<span><strong>{name ? <TeamLink name={name} /> : label}</strong>{name && <small>{label}</small>}</span><b>{rewards.placementPoints[key]}</b></li>);
        })}</ol>
      </section>}
      {reward?.targetTournamentId && <section className="ev-section">
        <SectionHead title="What comes next" />
        <p>{reward.placement || "Champion"} earn{places === 1 ? "s" : ""} {places} place{places === 1 ? "" : "s"} in <EventLink id={reward.targetTournamentId} name={target?.name || reward.targetTournamentName || "the next event"} /></p>
        {awarded.length > 0 && <ol className="ev-rows is-wide">{awarded.map((slot) => <li key={slot.id}><TeamTag name={slot.team.name} /><span><strong><TeamLink name={slot.team.name} /></strong><small><LinkedText>{plainSource(slot.sourcePlacement || slot.source || "Qualified")}</LinkedText></small></span></li>)}</ol>}
      </section>}
      {field.length > 0 && <details className="ev-more"><summary><span>How each team qualified</span><small>{field.length} teams{tournament.seedingMode && `, seeded by ${{ "rating-pots": "rating pots", manual: "hand", "manual-groups": "hand", elo: "team rating" }[tournament.seedingMode] || tournament.seedingMode}`}</small></summary>
        <ul className="ev-seats">{field.map((slot) => <li key={slot.id}><div><TeamTag name={slot.team?.name} size="is-bare" /></div><strong><TeamLink name={slot.team?.name} /></strong><small><LinkedText>{plainSource(slot.source || slot.method)}</LinkedText>{slot.rankingPosition && !String(slot.source || "").includes(`#${slot.rankingPosition}`) ? ` #${slot.rankingPosition}` : ""}</small></li>)}</ul>
      </details>}
    </div>
  );
}

function TournamentPage({
  tournament,
  setTournament,
  resetTournament,
  matchHistory,
  teamDatabase,
  playerDatabase = [],
  setPage,
  backPage,
  startTournamentMatch,
  setSelectedSeries,
  setSeriesDetailsBackPage,
  onOpenStats,
  seasonStore,
  setSeasonStore,
  powerRankingSnapshots = [],
  tournamentHistory = [],
  readOnly = false,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [selectedBracket, setSelectedBracket] = useState("");
  const [showGroups, setShowGroups] = useState(false);
  if (publicSite && !tournament && readOnly) return (
    <div className="site-page events">
      <button type="button" className="site-back" onClick={() => setPage(backPage)}>Home</button>
      <h1 className="site-title">No event right now</h1>
      <button type="button" className="site-button" onClick={() => setPage("tournament-history")}>See past tournaments</button>
    </div>
  );
  if (publicSite && tournament) return <PublicTournament {...{ tournament, matchHistory, setPage, backPage, onOpenStats, seasonStore }} controls={readOnly ? null : <><TournamentControls saved={tournament.status === "Completed" && tournamentHistory.some((event) => event.id === tournament.id)} tournament={tournament} playerDatabase={playerDatabase} matchHistory={matchHistory} startTournamentMatch={startTournamentMatch} resetTournament={resetTournament} /><InviteMixes seasonStore={seasonStore} setSeasonStore={setSeasonStore} tournamentHistory={tournamentHistory} /></>} openSeries={(series, roundName, matchIndex, sourceRef) => {
    setSelectedSeries({ ...series, tournamentId: tournament.id, tournamentName: tournament.name, roundName, matchNumber: matchIndex + 1, sourceRef });
    setSeriesDetailsBackPage("tournament");
    setPage("series-details");
  }} />;

  if (!tournament && readOnly) {
    return (
      <section className="tournament-page tournament-create-page">
        <div className="tournament-top-bar"><button type="button" className="tournament-back-button" onClick={() => setPage(backPage)}>← Home</button></div>
        <header className="tournament-create-hero"><span className="tournament-page-label">CS LEGACY</span><h1>Tournament</h1><p>No tournament is currently active. Completed brackets are available in Tournament History.</p></header>
      </section>
    );
  }

  if (!tournament) return (
    <div className="site-page events">
      <AdminHead map="Overpass" title="Create a tournament" onBack={() => setPage(backPage)} />
      <TournamentBuilder {...{ seasonStore, setSeasonStore, setTournament, teamDatabase, playerDatabase, matchHistory, tournamentHistory, powerRankingSnapshots }} />
    </div>
  );

  const formatLabel = tournamentFormatLabel(tournament.format);
  const bracketNames = [...new Set((tournament.rounds || []).map((round) => round.bracket || "Playoffs"))];
  const defaultBracket = (() => {
    const playable = (tournament.rounds || []).find((round) => round.matches?.some((match) => match.team1 && match.team2 && match.status !== "Completed"));
    return playable?.bracket || bracketNames[0] || "Playoffs";
  })();
  const activeBracket = bracketNames.includes(selectedBracket) ? selectedBracket : defaultBracket;
  const bracketRounds = (tournament.rounds || []).filter((round) => (round.bracket || "Playoffs") === activeBracket);
  const isDoubleEliminationBracket = tournament.format === "double-elimination" || tournament.settings?.playoffFormat === "double-elimination";
  const hltvBracketSections = isDoubleEliminationBracket
    ? [
        { key: "upper", label: "Upper Bracket", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Winners") },
        { key: "lower", label: "Lower Bracket", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Losers") },
        { key: "final", label: "Final", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Grand Final") },
      ].filter((section) => section.rounds.length)
    : [];

  return (
    <section className="tournament-page tournament-active-page">
      <div className="tournament-top-bar">
        <button type="button" className="tournament-back-button" onClick={() => setPage(backPage)}>← Home</button>
        <button type="button" className="tournament-stats-button" onClick={() => onOpenStats ? onOpenStats() : setPage("tournament-stats")}>Stats</button>
      </div>

      <header className="tournament-active-hero">
        <span className="tournament-page-label">TOURNAMENT</span>
        <h1>{tournament.name}</h1>
        <div className="tournament-status-row">
          <span className={tournament.status === "Completed" ? "tournament-status completed" : "tournament-status active"}>{tournament.status}</span>
          <span>{tournament.teamCount} Teams</span>
          <span className="tournament-tier-badge">{tournamentTierLabel(tournament, true)}</span>
          <span>{formatLabel}</span>
          <span>{tournament.seedingMode === "rating-pots" ? "RATING POTS" : String(tournament.seedingMode || "elo").toUpperCase()} Seeded</span>
        </div>
      </header>

      {tournament.champion && (
        <section className="tournament-champion-card"><span>🏆 CHAMPION</span><strong><TeamLink name={tournament.champion.name} /></strong><small>{tournament.name}</small></section>
      )}

      {tournament.rewardDefinition && (() => {
        const rewards = normalizeTournamentRewards(tournament.rewardDefinition, tournament.tier);
        const awards = tournament.status === "Completed" ? tournamentPlacementAwards(tournament) : [];
        const named = (key, fallback) => {
          const winners = awards.filter((award) => award.key === key);
          return winners.length ? winners.map((award, index) => <Fragment key={award.team.name}>{index > 0 && ", "}<TeamLink name={award.team.name} /></Fragment>) : fallback;
        };
        return <section className="tournament-stakes-v26"><div><span>{tournament.status === "Completed" ? "REWARDS AWARDED" : "WHAT'S AT STAKE"}</span><h2>{tournament.status === "Completed" ? "Tournament awards" : "Tournament rewards"}</h2></div><div><b>{rewards.placementPoints.champion} PTS</b><small>{named("champion", "Champion")}</small></div><div><b>{rewards.placementPoints.runnerUp} PTS</b><small>{named("runnerUp", "Runner-up")}</small></div><div><b>{rewards.placementPoints.semifinal} PTS</b><small>{named("semifinal", "Top 4")}</small></div></section>;
      })()}

      {(tournament.qualificationHistory || []).length > 0 && <details className="tournament-qualification-history-v261"><summary><span><b>Qualified Field</b><small>Why each team reached this tournament</small></span><strong>{tournament.qualificationHistory.length} teams</strong></summary><div>{tournament.qualificationHistory.map((slot) => <p key={slot.id}><b>#{slot.position} <TeamLink name={slot.team?.name} /></b><span><LinkedText>{slot.source || slot.method}</LinkedText>{slot.rankingPosition && !String(slot.source || "").includes(`#${slot.rankingPosition}`) ? ` #${slot.rankingPosition}` : ""}</span></p>)}</div></details>}

      {tournament.qualificationReward?.targetTournamentId && <section className="tournament-qualifier-destination-v261"><span>QUALIFICATION EVENT</span><b>{tournament.qualificationReward.placement || "Champion"} earn{tournament.qualificationReward.slotsAwarded === 1 ? "s" : ""} {tournament.qualificationReward.slotsAwarded || 1} place{(tournament.qualificationReward.slotsAwarded || 1) === 1 ? "" : "s"} in {(seasonStore?.futureTournaments || []).find((event) => event.id === tournament.qualificationReward.targetTournamentId)?.name || tournament.qualificationReward.targetTournamentName || "the target tournament"}</b></section>}
      {tournament.qualificationReward?.targetTournamentId && (() => { const targetEvent = (seasonStore?.futureTournaments || []).find((event) => event.id === tournament.qualificationReward.targetTournamentId); const awardedSlots = (targetEvent?.slots || []).filter((slot) => slot.sourceTournamentId === tournament.id && slot.team); return awardedSlots.length ? <section className="tournament-qualified-recipients-v262"><span>QUALIFIED FROM THIS EVENT</span><div>{awardedSlots.map((slot) => <p key={slot.id}><b><TeamLink name={slot.team.name} /></b><small><LinkedText>{slot.sourcePlacement || slot.source || "Qualified"}</LinkedText></small></p>)}</div></section> : null; })()}

      {tournament.groupStage && readOnly && (
        <button type="button" className="tournament-public-section-toggle-v27" onClick={() => setShowGroups((value) => !value)}>
          <span><b>Group stage</b><small>{tournament.groupStage.groups?.length || 0} groups · final standings</small></span>
          <strong>{showGroups ? "Hide" : "View"}</strong>
        </button>
      )}
      {tournament.groupStage && (!readOnly || showGroups) && (
        <GroupStage
          tournament={tournament}
          readOnly={readOnly}
          startTournamentMatch={startTournamentMatch}
          setSelectedSeries={setSelectedSeries}
          setSeriesDetailsBackPage={setSeriesDetailsBackPage}
          setPage={setPage}
        />
      )}

      <section className="tournament-bracket-section">
        <div className="tournament-section-heading"><span>BRACKET</span><h2>{tournament.format === "double-elimination" || tournament.settings?.playoffFormat === "double-elimination" ? "Double Elimination" : "Playoffs"}</h2></div>

        {!isDoubleEliminationBracket && bracketNames.length > 1 && (
          <div className="tournament-bracket-tabs-v18">
            {bracketNames.map((bracket) => (
              <button type="button" key={bracket} className={bracket === activeBracket ? "active" : ""} onClick={() => setSelectedBracket(bracket)}>{bracket}</button>
            ))}
          </div>
        )}

        {isDoubleEliminationBracket ? (
          <div className="hltv-bracket-v267">
            {hltvBracketSections.map((section) => (
              <div className={`hltv-bracket-section-v267 ${section.key}`} key={section.key}>
                <h3>{section.label}</h3>
                <div className="hltv-bracket-lane-v267" style={{ "--hltv-rounds": section.rounds.length }}>
                  {section.rounds.map((round, bracketRoundIndex) => {
                    const roundIndex = (tournament.rounds || []).findIndex((candidate) => candidate.id === round.id);
                    return <div className="hltv-round-v267" key={round.id || round.name}>
                      <h4>{round.name}</h4>
                      <div className="hltv-round-matches-v267">
                        {(round.matches || []).map((series, matchIndex) => (
                          <div className="hltv-series-wrap-v267" key={series.id || `${round.id}-${matchIndex}`}>
                            <SeriesCard
                              series={series}
                              label={`Match ${matchIndex + 1}`}
                              readOnly={readOnly}
                              compact
                              onStart={() => startTournamentMatch({ stageType: "bracket", matchId: series.id, roundIndex, matchIndex })}
                              onDetails={() => {
                                setSelectedSeries({ ...series, tournamentId: tournament.id, tournamentName: tournament.name, roundName: round.name, matchNumber: matchIndex + 1, sourceRef: { stageType: "bracket", matchId: series.id, roundIndex, matchIndex, tournamentId: tournament.id } });
                                setSeriesDetailsBackPage("tournament");
                                setPage("series-details");
                              }}
                            />
                            {bracketRoundIndex < section.rounds.length - 1 && <span className="hltv-connector-v267" aria-hidden="true" />}
                          </div>
                        ))}
                      </div>
                    </div>;
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className={`tournament-visual-bracket-v22 ${readOnly ? "public-full-bracket-v28" : ""}`}>
            {bracketRounds.map((round, bracketRoundIndex) => {
              const roundIndex = (tournament.rounds || []).findIndex((candidate) => candidate.id === round.id);
              return (
                <div className="tournament-visual-round-v22" key={round.id || round.name}>
                  <div className="tournament-round-heading"><span>{round.bracket || "PLAYOFFS"}</span><h2>{round.name}</h2></div>
                  <div className="tournament-visual-round-matches-v22">
                    {(round.matches || []).map((series, matchIndex) => (
                      <div className="tournament-visual-series-wrap-v22" key={series.id || `${round.id}-${matchIndex}`}>
                        <SeriesCard series={series} label={`Match ${matchIndex + 1}`} readOnly={readOnly} compact
                          onStart={() => startTournamentMatch({ stageType: "bracket", matchId: series.id, roundIndex, matchIndex })}
                          onDetails={() => { setSelectedSeries({ ...series, tournamentId: tournament.id, tournamentName: tournament.name, roundName: round.name, matchNumber: matchIndex + 1, sourceRef: { stageType: "bracket", matchId: series.id, roundIndex, matchIndex, tournamentId: tournament.id } }); setSeriesDetailsBackPage("tournament"); setPage("series-details"); }} />
                        {bracketRoundIndex < bracketRounds.length - 1 && <span className="tournament-bracket-connector-v22" aria-hidden="true" />}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {!readOnly && (
        <button type="button" className="tournament-new-button" onClick={() => {
          const confirmed = window.confirm("Create a new tournament? The current tournament will be deleted.");
          if (confirmed) resetTournament();
        }}>Create New Tournament</button>
      )}
    </section>
  );
}

export default TournamentPage;
