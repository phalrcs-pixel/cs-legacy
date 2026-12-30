import { AdminHead, AdminTools } from "../site/adminParts.jsx";
import { TOURNAMENT_TIERS, tournamentTierLabel } from "../utils/tournamentTier.js";
import { Fragment, useContext, useMemo, useState } from "react";
import { EventLink, LinkedText, LinkRow, MatchLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { calculateTeamElo } from "../utils/teamElo.js";
import { defaultTournamentRewards, normalizeTournamentRewards, tournamentPlacementAwards } from "../utils/tournamentRewards.js";
import { QUALIFICATION_SCOPES, qualificationHistory, reserveTournamentSourceSlots } from "../utils/qualificationEngine.js";
import FutureTournamentManager from "../components/FutureTournamentManager.jsx";
import { Bracket, eventFacts, EventHero, Groups } from "../site/eventParts.jsx";
import { plainSource } from "../site/events.js";
import { MapPhoto, SectionHead, TeamTag } from "../site/parts.jsx";
import "../site/tournaments.css";
import {
  createTournamentStructure,
  getGroupStandings,
  seedTeams,
  tournamentFormatLabel,
  winsNeeded,
} from "../utils/tournamentEngine.js";

const BEST_OF_OPTIONS = [1, 3, 5];
const TEAM_COUNT_OPTIONS = [4, 8, 16, 32, 64];

const TOURNAMENT_PRESETS = [
  { id: "custom", label: "Custom Tournament" },
  { id: "c-tier-open-cup", label: "8-Team C-Tier Open Cup" },
  { id: "b-tier-challenger", label: "16-Team B-Tier Challenger" },
  { id: "season-opening-major", label: "64-Team Season Opening Major" },
  { id: "large-championship", label: "32-Team Large Championship" },
  { id: "classic-major", label: "16-Team Classic Major" },
  { id: "knockout-cup", label: "32-Team Knockout Cup" },
];

function isPowerOfTwo(value) {
  return value >= 2 && (value & (value - 1)) === 0;
}

function getTournamentPlan(teamCount, format, settings) {
  if (format !== "groups-playoffs") {
    const series = format === "double-elimination" ? teamCount * 2 - 2 : teamCount - 1;
    return {
      valid: isPowerOfTwo(teamCount),
      summary: `${teamCount} teams · ${format === "double-elimination" ? "double" : "single"} elimination`,
      series,
    };
  }

  const groupSize = settings.groupFormat === "gsl" ? 4 : Number(settings.groupSize) || 4;
  const groupCount = teamCount / groupSize;
  const advancePerGroup = settings.groupFormat === "gsl" ? 2 : Number(settings.advancePerGroup) || 2;
  const playoffTeams = groupCount * advancePerGroup;
  const groupSeriesPerGroup = settings.groupFormat === "gsl"
    ? 5
    : (groupSize * (groupSize - 1)) / 2;
  const groupSeries = groupCount * groupSeriesPerGroup;
  const playoffSeries = settings.playoffFormat === "double-elimination"
    ? playoffTeams * 2 - 2
    : playoffTeams - 1;
  const valid = Number.isInteger(groupCount) && isPowerOfTwo(playoffTeams);

  return {
    valid,
    groupSize,
    groupCount,
    advancePerGroup,
    playoffTeams,
    groupSeries,
    playoffSeries,
    series: groupSeries + playoffSeries,
    summary: `${teamCount} teams → ${groupCount} groups of ${groupSize} → ${advancePerGroup} advance → ${playoffTeams}-team ${settings.playoffFormat === "double-elimination" ? "double" : "single"}-elimination playoff`,
  };
}

function BestOfField({ label, value, onChange }) {
  return (
    <div className="tournament-create-field">
      <label>{label}</label>
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {BEST_OF_OPTIONS.map((bestOf) => (
          <option value={bestOf} key={bestOf}>BO{bestOf}</option>
        ))}
      </select>
    </div>
  );
}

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
function TournamentControls({ tournament, startTournamentMatch, resetTournament, saved = false }) {
  const [showAll, setShowAll] = useState(false);
  // Asked on the page: some phone browsers block window.confirm, and the button then did nothing.
  const [asking, setAsking] = useState(false);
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
          <span><strong><TeamLink name={series.team1.name} /> against <TeamLink name={series.team2.name} /></strong><small>{stage}, best of {series.bestOf || 3}{played > 0 && `, ${series.team1SeriesWins || 0}-${series.team2SeriesWins || 0}`}</small></span>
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
  const [tournamentName, setTournamentName] = useState("");
  const [teamCount, setTeamCount] = useState(8);
  const [tournamentTier, setTournamentTier] = useState("B");
  const [selectedTeams, setSelectedTeams] = useState([]);
  const [manualDrawOrder, setManualDrawOrder] = useState([]);
  const [draggedTeamId, setDraggedTeamId] = useState("");
  const [format, setFormat] = useState("single-elimination");
  const [seedingMode, setSeedingMode] = useState("elo");
  const [preset, setPreset] = useState("custom");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [settings, setSettings] = useState({
    earlyBestOf: 3,
    quarterfinalBestOf: 3,
    semifinalBestOf: 3,
    finalBestOf: 5,
    losersBestOf: 3,
    grandFinalBestOf: 5,
    groupBestOf: 1,
    groupOpeningBestOf: 1,
    groupWinnersBestOf: 1,
    groupEliminationBestOf: 3,
    groupDeciderBestOf: 3,
    groupFormat: "round-robin",
    playoffFormat: "single-elimination",
    groupSize: 4,
    advancePerGroup: 2,
  });
  const [selectedBracket, setSelectedBracket] = useState("");
  const [showGroups, setShowGroups] = useState(false);
  const [rewardDefinition, setRewardDefinition] = useState(() => defaultTournamentRewards("B"));
  const [futureEventId, setFutureEventId] = useState("");
  const [qualificationTargetId, setQualificationTargetId] = useState("");
  const [qualificationScope, setQualificationScope] = useState("champion");
  const [qualificationPassDown, setQualificationPassDown] = useState(true);

  const availableTeams = useMemo(
    () => [...teamDatabase].sort((a, b) => a.name.localeCompare(b.name)),
    [teamDatabase]
  );
  const tournamentPlan = useMemo(
    () => getTournamentPlan(teamCount, format, settings),
    [teamCount, format, settings]
  );

  function updateSetting(key, value) {
    setPreset("custom");
    setSettings((previous) => ({ ...previous, [key]: value }));
  }

  function choosePreset(presetId) {
    setPreset(presetId);
    if (presetId === "custom") return;

    const shared = {
      earlyBestOf: 3,
      quarterfinalBestOf: 3,
      semifinalBestOf: 3,
      finalBestOf: 5,
      losersBestOf: 3,
      grandFinalBestOf: 5,
      groupBestOf: 1,
      groupOpeningBestOf: 1,
      groupWinnersBestOf: 1,
      groupEliminationBestOf: 3,
      groupDeciderBestOf: 3,
      groupFormat: "round-robin",
      playoffFormat: "single-elimination",
      groupSize: 4,
      advancePerGroup: 2,
    };

    let nextCount = 32;
    if (presetId === "c-tier-open-cup") {
      nextCount = 8;
      setTeamCount(nextCount);
      setTournamentTier("C");
      setFormat("single-elimination");
      setSeedingMode("elo");
      setSettings(shared);
    } else if (presetId === "b-tier-challenger") {
      nextCount = 16;
      setTeamCount(nextCount);
      setTournamentTier("B");
      setFormat("groups-playoffs");
      setSeedingMode("rating-pots");
      setSettings({ ...shared, groupFormat: "gsl" });
    } else if (presetId === "season-opening-major") {
      nextCount = 64;
      setTeamCount(64);
      setTournamentTier("S");
      setFormat("groups-playoffs");
      setSeedingMode("rating-pots");
      setSettings({ ...shared, groupFormat: "gsl" });
      setAdvancedOpen(true);
    } else if (presetId === "large-championship") {
      setTeamCount(32);
      setTournamentTier("A");
      setFormat("groups-playoffs");
      setSeedingMode("rating-pots");
      setSettings(shared);
    } else if (presetId === "classic-major") {
      nextCount = 16;
      setTeamCount(16);
      setTournamentTier("S");
      setFormat("double-elimination");
      setSeedingMode("elo");
      setSettings(shared);
    } else if (presetId === "knockout-cup") {
      setTeamCount(32);
      setTournamentTier("A");
      setFormat("single-elimination");
      setSeedingMode("elo");
      setSettings(shared);
    }

    setSelectedTeams((previous) => {
      const next = previous.slice(0, nextCount);
      setManualDrawOrder(next.map((team) => team.id));
      return next;
    });
  }

  function toggleTeam(team) {
    const isSelected = selectedTeams.some((selectedTeam) => selectedTeam.id === team.id);
    if (isSelected) {
      const next = selectedTeams.filter((selectedTeam) => selectedTeam.id !== team.id);
      setSelectedTeams(next);
      setManualDrawOrder((previous) => previous.filter((id) => id !== team.id));
      return;
    }
    if (selectedTeams.length >= teamCount) return;
    setSelectedTeams([...selectedTeams, team]);
    setManualDrawOrder((previous) => [...previous, team.id]);
  }

  function moveSelectedTeam(index, direction) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= selectedTeams.length) return;
    const next = [...selectedTeams];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    setSelectedTeams(next);
  }

  function normalizedManualDrawOrder() {
    const selectedIds = new Set(selectedTeams.map((team) => team.id));
    const saved = manualDrawOrder.filter((id) => selectedIds.has(id));
    const savedIds = new Set(saved);
    return [...saved, ...selectedTeams.filter((team) => !savedIds.has(team.id)).map((team) => team.id)];
  }

  function swapManualDrawSlots(firstId, secondId) {
    if (!firstId || !secondId || firstId === secondId) return;
    const next = normalizedManualDrawOrder();
    const firstIndex = next.indexOf(firstId);
    const secondIndex = next.indexOf(secondId);
    if (firstIndex < 0 || secondIndex < 0) return;
    [next[firstIndex], next[secondIndex]] = [next[secondIndex], next[firstIndex]];
    setManualDrawOrder(next);
  }

  function moveManualDrawSlot(teamId, direction) {
    const order = normalizedManualDrawOrder();
    const index = order.indexOf(teamId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return;
    swapManualDrawSlots(order[index], order[nextIndex]);
  }

  function createTournament() {
    const tierDef = TOURNAMENT_TIERS.find((tier) => tier.id === tournamentTier);
    if (!tournamentName.trim() || selectedTeams.length !== teamCount || teamCount < (tierDef?.minimumTeams || 4) || !tournamentPlan.valid) return;

    const eloByTeam = {};
    calculateTeamElo(matchHistory).forEach((team) => {
      eloByTeam[team.name.trim().toLowerCase()] = team.elo;
    });

    const seeded = seedTeams(
      selectedTeams,
      seedingMode === "manual-groups" ? "manual" : seedingMode,
      eloByTeam
    );
    const drawOrder = normalizedManualDrawOrder();
    const manualGroupIds = seedingMode === "manual-groups" && format === "groups-playoffs"
      ? Array.from({ length: tournamentPlan.groupCount }, (_, groupIndex) =>
          drawOrder.slice(
            groupIndex * tournamentPlan.groupSize,
            (groupIndex + 1) * tournamentPlan.groupSize
          )
        )
      : null;
    const created = createTournamentStructure({
      id: crypto.randomUUID(),
      name: tournamentName.trim(),
      seededTeams: seeded,
      format,
      seedingMode,
      settings: {
        ...settings,
        groupSize: tournamentPlan.groupSize || settings.groupSize,
        advancePerGroup: tournamentPlan.advancePerGroup || settings.advancePerGroup,
        manualGroupIds,
      },
      tier: tournamentTier,
      createdAt: new Date().toLocaleString(),
      rewardDefinition: normalizeTournamentRewards(rewardDefinition, tournamentTier),
    });

    const futureEvent = (seasonStore?.futureTournaments || []).find((event) => event.id === futureEventId);
    if (futureEvent) {
      created.qualificationHistory = qualificationHistory(futureEvent);
      created.futureEventId = futureEvent.id;
      created.seasonId = futureEvent.seasonId || null;

      // A future target may already have a qualification route pointing at this announced event.
      // In that case the route itself is the source of truth, so the user does not need to
      // configure the same relationship again in Tournament Builder.
      const linkedTarget = (seasonStore?.futureTournaments || []).find((candidate) =>
        candidate.id !== futureEvent.id && (candidate.slots || []).some((slot) => slot.sourceFutureEventId === futureEvent.id)
      );
      if (linkedTarget) {
        const linkedSlots = (linkedTarget.slots || []).filter((slot) => slot.sourceFutureEventId === futureEvent.id);
        const placementLabel = linkedSlots[0]?.sourcePlacement || "Champion";
        const linkedScope = QUALIFICATION_SCOPES.find((item) => item.label === placementLabel) || QUALIFICATION_SCOPES.find((item) => item.slots === linkedSlots.length) || QUALIFICATION_SCOPES[0];
        created.qualificationReward = { targetTournamentId: linkedTarget.id, targetTournamentName: linkedTarget.name, scope: linkedScope.id, placement: linkedScope.label, slotsAwarded: linkedSlots.length || linkedScope.slots, allowPassDown: true };
      }
    }
    if (qualificationTargetId) {
      const target = (seasonStore?.futureTournaments || []).find((event) => event.id === qualificationTargetId);
      const scopeDefinition = QUALIFICATION_SCOPES.find((item) => item.id === qualificationScope) || QUALIFICATION_SCOPES[0];
      created.qualificationReward = { targetTournamentId: qualificationTargetId, targetTournamentName: target?.name || "Future tournament", scope: scopeDefinition.id, placement: scopeDefinition.label, slotsAwarded: scopeDefinition.slots, allowPassDown: qualificationPassDown };
    }

    setTournament(created);
    if (setSeasonStore && (futureEvent || qualificationTargetId || created.qualificationReward?.targetTournamentId)) setSeasonStore((current) => {
      let futureTournaments = current.futureTournaments || [];
      const rewardTargetId = created.qualificationReward?.targetTournamentId || qualificationTargetId;
      if (rewardTargetId && created.qualificationReward) {
        futureTournaments = futureTournaments.map((event) => event.id === rewardTargetId
          ? reserveTournamentSourceSlots(event, created, created.qualificationReward.slotsAwarded || 1, `${created.name} · ${created.qualificationReward.placement || "Champion"}`)
          : event);
      }
      if (futureEvent) futureTournaments = futureTournaments.filter((event) => event.id !== futureEvent.id);
      return { ...current, futureTournaments };
    });
  }

  function configureFutureEvent(event) {
    const qualifiedTeams = event.slots.map((slot) => teamDatabase.find((team) => team.id === slot.team?.id) || teamDatabase.find((team) => team.name === slot.team?.name)).filter(Boolean);
    if (qualifiedTeams.length !== event.fieldSize) return;
    setFutureEventId(event.id); setTournamentName(event.name); setTournamentTier(event.tier); setTeamCount(event.fieldSize);
    setFormat(event.plannedFormat || "single-elimination"); setPreset("custom");
    setRewardDefinition(defaultTournamentRewards(event.tier)); setSelectedTeams(qualifiedTeams); setManualDrawOrder(qualifiedTeams.map((team) => team.id));
    setSeasonStore((current) => ({ ...current, futureTournaments: (current.futureTournaments || []).map((candidate) => candidate.id === event.id ? { ...candidate, status: "Field Locked" } : candidate) }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (publicSite && !tournament && readOnly) return (
    <div className="site-page events">
      <button type="button" className="site-back" onClick={() => setPage(backPage)}>Home</button>
      <h1 className="site-title">No event right now</h1>
      <button type="button" className="site-button" onClick={() => setPage("tournament-history")}>See past tournaments</button>
    </div>
  );
  if (publicSite && tournament) return <PublicTournament {...{ tournament, matchHistory, setPage, backPage, onOpenStats, seasonStore }} controls={readOnly ? null : <TournamentControls saved={tournament.status === "Completed" && tournamentHistory.some((event) => event.id === tournament.id)} tournament={tournament} startTournamentMatch={startTournamentMatch} resetTournament={resetTournament} />} openSeries={(series, roundName, matchIndex, sourceRef) => {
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

  if (!tournament) {
    const groupsAllowed = teamCount >= 8;
    return (
      <section className="tournament-page tournament-create-page">
        <AdminHead map="Overpass" title="Create Tournament" onBack={() => setPage(backPage)}>4 to 64 teams, with presets, groups and custom playoffs.</AdminHead>

        <FutureTournamentManager seasonStore={seasonStore} setSeasonStore={setSeasonStore} teamDatabase={teamDatabase} matchHistory={matchHistory} tournamentHistory={tournamentHistory} powerRankingSnapshots={powerRankingSnapshots} activeTournament={tournament} onConfigure={configureFutureEvent} />

        <section className="tournament-create-card tournament-create-grid-v18">
          <div className="tournament-create-field tournament-create-span-v18">
            <label htmlFor="tournament-preset">Tournament Preset</label>
            <select id="tournament-preset" value={preset} onChange={(event) => choosePreset(event.target.value)}>
              {TOURNAMENT_PRESETS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
            </select>
          </div>

          <div className="tournament-create-field tournament-create-span-v18">
            <label htmlFor="tournament-name">Tournament Name</label>
            <input id="tournament-name" type="text" value={tournamentName} placeholder="Summer Championship" onChange={(event) => setTournamentName(event.target.value)} />
          </div>

          <div className="tournament-create-field">
            <label htmlFor="tournament-tier">Tournament Tier</label>
            <select id="tournament-tier" value={tournamentTier} onChange={(event) => {
              const nextTier = event.target.value;
              setPreset("custom");
              setTournamentTier(nextTier);
              setRewardDefinition(defaultTournamentRewards(nextTier));
              const def = TOURNAMENT_TIERS.find((tier) => tier.id === nextTier);
              if (def?.minimumTeams >= 16 && teamCount < 16) {
                setTeamCount(16);
              }
            }}>
              {TOURNAMENT_TIERS.map((tier) => <option value={tier.id} key={tier.id}>{tier.label} — {tier.subtitle}</option>)}
            </select>
            <small className="tournament-tier-help">S/A events require at least 16 teams and carry more season résumé value.</small>
          </div>

          <div className="tournament-create-field">
            <label htmlFor="team-count">Number of Teams</label>
            <select id="team-count" value={teamCount} onChange={(event) => {
              const count = Number(event.target.value);
              setPreset("custom");
              setTeamCount(count);
              const nextTeams = selectedTeams.slice(0, count);
              setSelectedTeams(nextTeams);
              setManualDrawOrder(nextTeams.map((team) => team.id));
              if (count < 8 && format === "groups-playoffs") setFormat("single-elimination");
            }}>
              {TEAM_COUNT_OPTIONS.map((count) => { const minTeams = TOURNAMENT_TIERS.find((tier) => tier.id === tournamentTier)?.minimumTeams || 4; return <option value={count} key={count} disabled={count < minTeams}>{count} Teams</option>; })}
            </select>
          </div>

          <div className="tournament-create-field">
            <label htmlFor="tournament-format">Format</label>
            <select id="tournament-format" value={format} onChange={(event) => {
              setPreset("custom");
              const nextFormat = event.target.value;
              setFormat(nextFormat);
              if (nextFormat !== "groups-playoffs" && seedingMode === "manual-groups") {
                setSeedingMode("manual");
              }
            }}>
              <option value="single-elimination">Single Elimination</option>
              <option value="double-elimination">Double Elimination</option>
              <option value="groups-playoffs" disabled={!groupsAllowed}>Groups + Playoffs</option>
            </select>
          </div>

          <div className="tournament-create-field">
            <label htmlFor="seeding-mode">Seeding</label>
            <select id="seeding-mode" value={seedingMode} onChange={(event) => {
              setPreset("custom");
              const nextMode = event.target.value;
              setSeedingMode(nextMode);
              if (nextMode === "manual-groups") {
                setManualDrawOrder(selectedTeams.map((team) => team.id));
              }
            }}>
              <option value="elo">Rating Seeding</option>
              <option value="rating-pots">Rating Pots</option>
              <option value="manual">Manual Seeding</option>
              {format === "groups-playoffs" && <option value="manual-groups">Manual Group Draw</option>}
              <option value="random">Random Draw</option>
            </select>
          </div>

          {format === "groups-playoffs" && (
            <>
              <div className="tournament-create-field">
                <label>Group Format</label>
                <select value={settings.groupFormat} onChange={(event) => {
                  const nextFormat = event.target.value;
                  setPreset("custom");
                  setSettings((previous) => ({
                    ...previous,
                    groupFormat: nextFormat,
                    groupSize: nextFormat === "gsl" ? 4 : previous.groupSize,
                    advancePerGroup: nextFormat === "gsl" ? 2 : previous.advancePerGroup,
                  }));
                }}>
                  <option value="round-robin">Round Robin</option>
                  <option value="gsl">GSL Double Elimination</option>
                </select>
              </div>
              <div className="tournament-create-field">
                <label>Group Size</label>
                <select value={settings.groupFormat === "gsl" ? 4 : settings.groupSize} disabled={settings.groupFormat === "gsl"} onChange={(event) => updateSetting("groupSize", Number(event.target.value))}>
                  <option value={4}>4 Teams per Group</option>
                  {teamCount >= 16 && <option value={8}>8 Teams per Group</option>}
                </select>
              </div>
              <div className="tournament-create-field">
                <label>Advance From Each Group</label>
                <select value={settings.groupFormat === "gsl" ? 2 : settings.advancePerGroup} disabled={settings.groupFormat === "gsl"} onChange={(event) => updateSetting("advancePerGroup", Number(event.target.value))}>
                  <option value={1}>Top 1</option>
                  <option value={2}>Top 2</option>
                  {settings.groupSize === 8 && <option value={4}>Top 4</option>}
                </select>
              </div>
            </>
          )}
        </section>

        <details className="tournament-rewards-editor-v26">
          <summary><span><b>Season Points & Tournament Awards</b><small>Preset for {tournamentTier}-Tier · saved permanently with this event</small></span><strong>Customize</strong></summary>
          <div className="tournament-reward-grid-v26">
            {[["champion","Champion"],["runnerUp","Runner-up"],["semifinal","Top 4"],["quarterfinal","Top 8"],["participation","9th–16th / participation"]].map(([key,label]) => (
              <label key={key}><span>{label}</span><input type="number" min="0" value={rewardDefinition.placementPoints[key]} onChange={(event) => setRewardDefinition((current) => ({ ...current, placementPoints: { ...current.placementPoints, [key]: Number(event.target.value) || 0 } }))} /></label>
            ))}
            <label><span>Series win</span><input type="number" min="0" value={rewardDefinition.seriesWin} onChange={(event) => setRewardDefinition((current) => ({ ...current, seriesWin: Number(event.target.value) || 0 }))} /></label>
            <label><span>Map win</span><input type="number" min="0" value={rewardDefinition.mapWin} onChange={(event) => setRewardDefinition((current) => ({ ...current, mapWin: Number(event.target.value) || 0 }))} /></label>
          </div>
          {(seasonStore?.futureTournaments || []).filter((event) => event.id !== futureEventId && event.status !== "Cancelled" && event.status !== "Field Locked").length > 0 && <div className="qualification-reward-v261 qualification-reward-v262">
          <div className="qualification-reward-heading-v262"><span>QUALIFICATION REWARD</span><b>Feed this tournament into a future event</b></div>
          <label><span>Target tournament</span><select value={qualificationTargetId} onChange={(event) => setQualificationTargetId(event.target.value)}><option value="">No qualification reward</option>{seasonStore.futureTournaments.filter((event) => event.id !== futureEventId && event.status !== "Cancelled" && event.status !== "Field Locked").map((event) => <option key={event.id} value={event.id}>{event.name} · {event.fieldSize} teams</option>)}</select></label>
          {qualificationTargetId && <>
            <label><span>Qualifying places</span><select value={qualificationScope} onChange={(event) => setQualificationScope(event.target.value)}>{QUALIFICATION_SCOPES.map((scope) => <option key={scope.id} value={scope.id}>{scope.label} · {scope.slots} slot{scope.slots === 1 ? "" : "s"}</option>)}</select></label>
            <label className="qualification-passdown-v262"><span>Duplicate qualification</span><input type="checkbox" checked={qualificationPassDown} onChange={(event) => setQualificationPassDown(event.target.checked)} /><b>Pass the slot to the next eligible finisher</b></label>
          </>}
          <small>{qualificationPassDown ? "If a qualifying team is already in the target field, the next eligible finisher receives the slot." : "If a qualifying team is already in the target field, that slot stays open for manual reassignment."}</small>
        </div>}
        </details>

        <button type="button" className="tournament-advanced-toggle-v22" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((open) => !open)}>
          <span><strong>Advanced Settings</strong><small>Series lengths and playoff structure</small></span>
          <span>{advancedOpen ? "−" : "+"}</span>
        </button>

        {advancedOpen && (
          <section className="tournament-format-card-v18 tournament-advanced-card-v22">
            {format === "groups-playoffs" && (
              <>
                <div className="tournament-section-heading"><span>GROUP STAGE</span><h2>Group Match Lengths</h2></div>
                <div className="tournament-bestof-grid-v18">
                  {settings.groupFormat === "gsl" ? (
                    <>
                      <BestOfField label="Opening Matches" value={settings.groupOpeningBestOf} onChange={(value) => updateSetting("groupOpeningBestOf", value)} />
                      <BestOfField label="Winners Match" value={settings.groupWinnersBestOf} onChange={(value) => updateSetting("groupWinnersBestOf", value)} />
                      <BestOfField label="Elimination Match" value={settings.groupEliminationBestOf} onChange={(value) => updateSetting("groupEliminationBestOf", value)} />
                      <BestOfField label="Decider Match" value={settings.groupDeciderBestOf} onChange={(value) => updateSetting("groupDeciderBestOf", value)} />
                    </>
                  ) : (
                    <BestOfField label="All Group Matches" value={settings.groupBestOf} onChange={(value) => updateSetting("groupBestOf", value)} />
                  )}
                </div>

                <div className="tournament-advanced-divider-v22" />
                <div className="tournament-create-field tournament-playoff-format-v22">
                  <label>Playoff Format</label>
                  <select value={settings.playoffFormat} onChange={(event) => updateSetting("playoffFormat", event.target.value)}>
                    <option value="single-elimination">Single Elimination</option>
                    <option value="double-elimination">Double Elimination</option>
                  </select>
                </div>
              </>
            )}

            <div className="tournament-section-heading"><span>PLAYOFFS</span><h2>Best-of Customization</h2><p>BO1 results receive half rating weight. BO3 and BO5 results receive full weight.</p></div>
            <div className="tournament-bestof-grid-v18">
              <BestOfField label="Early Rounds" value={settings.earlyBestOf} onChange={(value) => updateSetting("earlyBestOf", value)} />
              <BestOfField label="Quarterfinals" value={settings.quarterfinalBestOf} onChange={(value) => updateSetting("quarterfinalBestOf", value)} />
              <BestOfField label="Semifinals" value={settings.semifinalBestOf} onChange={(value) => updateSetting("semifinalBestOf", value)} />
              {(format === "double-elimination" || (format === "groups-playoffs" && settings.playoffFormat === "double-elimination")) && <BestOfField label="Losers Bracket" value={settings.losersBestOf} onChange={(value) => updateSetting("losersBestOf", value)} />}
              <BestOfField
                label={format === "double-elimination" || (format === "groups-playoffs" && settings.playoffFormat === "double-elimination") ? "Grand Final" : "Final"}
                value={format === "double-elimination" || (format === "groups-playoffs" && settings.playoffFormat === "double-elimination") ? settings.grandFinalBestOf : settings.finalBestOf}
                onChange={(value) => updateSetting(format === "double-elimination" || (format === "groups-playoffs" && settings.playoffFormat === "double-elimination") ? "grandFinalBestOf" : "finalBestOf", value)}
              />
            </div>
          </section>
        )}

        <section className="tournament-plan-v22" aria-live="polite">
          <div><span>TOURNAMENT PREVIEW</span><strong>{tournamentPlan.summary}</strong></div>
          <div><strong>{tournamentPlan.series}</strong><span>Total Series</span></div>
          <div><strong>50%</strong><span>BO1 Rating Weight</span></div>
        </section>

        <section className="tournament-team-picker-section">
          <div className="tournament-team-picker-heading-v22">
            <div className="tournament-section-heading"><span>PARTICIPANTS</span><h2>Select Teams</h2><p>{selectedTeams.length} of {teamCount} selected</p></div>
            <div>
              <button type="button" onClick={() => {
                const selectedIds = new Set(selectedTeams.map((team) => team.id));
                const remaining = availableTeams.filter((team) => !selectedIds.has(team.id));
                const next = [...selectedTeams, ...remaining].slice(0, teamCount);
                setSelectedTeams(next);
                setManualDrawOrder(next.map((team) => team.id));
              }}>{teamCount === availableTeams.length ? "Select All Teams" : "Fill Remaining"}</button>
              <button type="button" onClick={() => {
                setSelectedTeams([]);
                setManualDrawOrder([]);
              }} disabled={!selectedTeams.length}>Clear</button>
            </div>
          </div>
          {availableTeams.length < teamCount && (
            <div className="tournament-warning-v18">You currently have {availableTeams.length} saved teams. A {teamCount}-team tournament needs at least {teamCount}.</div>
          )}
          <div className="tournament-team-picker tournament-team-picker-v18">
            {availableTeams.map((team) => {
              const isSelected = selectedTeams.some((selectedTeam) => selectedTeam.id === team.id);
              const selectionIsFull = selectedTeams.length >= teamCount && !isSelected;
              return (
                <button type="button" key={team.id} className={isSelected ? "tournament-team-option selected" : "tournament-team-option"} disabled={selectionIsFull} onClick={() => toggleTeam(team)}>
                  <span className="ctl-team"><TeamTag name={team.name} />{team.name}</span><span>{isSelected ? "✓" : "+"}</span>
                </button>
              );
            })}
          </div>
        </section>

        {seedingMode === "manual" && selectedTeams.length > 0 && (
          <section className="tournament-manual-seeding-v18">
            <div className="tournament-section-heading"><span>MANUAL SEEDING</span><h2>Seed Order</h2><p>Seed #1 is at the top.</p></div>
            <div className="tournament-seed-list-v18">
              {selectedTeams.map((team, index) => (
                <div key={team.id}>
                  <span>#{index + 1}</span><strong className="ctl-team"><TeamTag name={team.name} />{team.name}</strong>
                  <div><button type="button" disabled={index === 0} onClick={() => moveSelectedTeam(index, -1)}>↑</button><button type="button" disabled={index === selectedTeams.length - 1} onClick={() => moveSelectedTeam(index, 1)}>↓</button></div>
                </div>
              ))}
            </div>
          </section>
        )}

        {seedingMode === "manual-groups" && format === "groups-playoffs" && selectedTeams.length > 0 && (
          <section className="tournament-manual-draw-v24">
            <div className="tournament-section-heading">
              <span>MANUAL DRAW</span>
              <h2>Place Teams Into Groups</h2>
              <p>Drag one team onto another to swap their slots. Arrow buttons provide the same control without dragging.</p>
            </div>
            <div className="tournament-draw-groups-v24">
              {Array.from({ length: tournamentPlan.groupCount || 0 }, (_, groupIndex) => {
                const order = normalizedManualDrawOrder();
                const groupTeams = order
                  .slice(groupIndex * tournamentPlan.groupSize, (groupIndex + 1) * tournamentPlan.groupSize)
                  .map((id) => selectedTeams.find((team) => team.id === id))
                  .filter(Boolean);
                return (
                  <article key={groupIndex} className="tournament-draw-group-v24">
                    <header><strong>Group {String.fromCharCode(65 + groupIndex)}</strong><span>{groupTeams.length}/{tournamentPlan.groupSize}</span></header>
                    {groupTeams.map((team, slotIndex) => (
                      <div
                        key={team.id}
                        className={draggedTeamId === team.id ? "dragging" : ""}
                        draggable
                        onDragStart={() => setDraggedTeamId(team.id)}
                        onDragEnd={() => setDraggedTeamId("")}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={() => {
                          swapManualDrawSlots(draggedTeamId, team.id);
                          setDraggedTeamId("");
                        }}
                      >
                        <span>{slotIndex + 1}</span><strong className="ctl-team"><TeamTag name={team.name} />{team.name}</strong>
                        <div>
                          <button type="button" aria-label={`Move ${team.name} one slot earlier`} onClick={() => moveManualDrawSlot(team.id, -1)}>←</button>
                          <button type="button" aria-label={`Move ${team.name} one slot later`} onClick={() => moveManualDrawSlot(team.id, 1)}>→</button>
                        </div>
                      </div>
                    ))}
                  </article>
                );
              })}
            </div>
            {selectedTeams.length !== teamCount && <p className="tournament-draw-note-v24">Select all {teamCount} teams to complete every group.</p>}
          </section>
        )}

        {!tournamentPlan.valid && <div className="tournament-warning-v18">This setup cannot produce a complete playoff bracket. Adjust the group size or number advancing.</div>}
        <button type="button" className="tournament-generate-button" disabled={!tournamentName.trim() || selectedTeams.length !== teamCount || teamCount < (TOURNAMENT_TIERS.find((tier) => tier.id === tournamentTier)?.minimumTeams || 4) || !tournamentPlan.valid} onClick={createTournament}>
          Generate {teamCount}-Team Tournament <span>›</span>
        </button>
      </section>
    );
  }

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
