import { useContext, useMemo, useState } from "react";
import {
  calculatePlayerScheduleStats,
  calculateScheduleStrength,
} from "../utils/competitiveBalance.js";
import StatGlossary from "../components/StatGlossary.jsx";
import { buildSeasonSnapshot } from "../utils/seasonEngine.js";
import { EventLink, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { PlayerFace, SectionHead, TeamTag } from "../site/parts.jsx";
import { Empty, More, mostPlayedMap, PageHead, Podium, RankList, StatTable } from "../site/rankings.jsx";
import { sortMatchesChronologically } from "../utils/matchOrdering.js";

function movementLabel(value) {
  if (value === "NEW") return "NEW";
  if (Number(value) > 0) return `▲${value}`;
  if (Number(value) < 0) return `▼${Math.abs(value)}`;
  return "—";
}

function movementWords(value) {
  if (value === "NEW") return "New";
  const places = Math.abs(Number(value) || 0);
  return Number(value) > 0 ? `Up ${places}` : Number(value) < 0 ? `Down ${places}` : "Same place";
}
const signed = (value, digits) => `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;

const SCHEDULE_COLUMNS = [
  ["Opponent rating", (team) => team.opponentAverage.toFixed(1)], ["Maps", (team) => team.matches],
  ["Expected", (team) => `${team.expectedWins.toFixed(1)}-${Math.max(0, team.matches - team.expectedWins).toFixed(1)}`], ["Actual", (team) => `${team.wins}-${team.losses}`],
  ["Difference", (team) => signed(team.performanceVsExpected, 1)],
  ["Strongest opponent", (team) => (team.strongestOpponent ? <span className="rk-cell"><TeamTag name={team.strongestOpponent.name} size="is-small" /><span><TeamLink name={team.strongestOpponent.name} /><small>Rating {team.strongestOpponent.rating}</small></span></span> : "None"), true],
];
const ADJUSTED_COLUMNS = [
  ["Adjusted", (player) => <b>{player.adjustedRating.toFixed(2)}</b>], ["Rating", (player) => player.rating.toFixed(2)], ["Change", (player) => signed(player.adjustedRating - player.rating, 2)],
  ["Opponent rating", (player) => player.opponentAverage.toFixed(1)], ["Maps", (player) => player.maps],
];

function PowerRankingsPage({
  setPage,
  matchHistory,
  teamDatabase,
  playerDatabase,
  snapshots,
  setSelectedTeamName,
  setTeamProfileBackPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  seasonStore = null,
  tournamentHistory = [],
  tournament = null,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [tab, setTab] = useState("rankings");
  const orderedSnapshots = useMemo(
    () => [...(snapshots || [])].sort((a, b) => (Date.parse(b.completedAt || "") || 0) - (Date.parse(a.completedAt || "") || 0)),
    [snapshots]
  );
  const [selectedSnapshotId, setSelectedSnapshotId] = useState("");
  const seasons = seasonStore?.seasons || [];
  const [selectedSeasonId, setSelectedSeasonId] = useState(() => sessionStorage.getItem("csLegacyStandingsSeason") || seasonStore?.activeSeasonId || seasons[0]?.id || "");
  const selectedSeason = seasons.find((season) => season.id === selectedSeasonId) || seasons[0] || null;
  const seasonSnapshot = useMemo(() => selectedSeason ? (selectedSeason.status === "Completed" && selectedSeason.finalSnapshot ? selectedSeason.finalSnapshot : buildSeasonSnapshot(selectedSeason, tournamentHistory, matchHistory, seasonStore, tournament)) : null, [selectedSeason, tournamentHistory, matchHistory, seasonStore, tournament]);
  const selectedSnapshot = orderedSnapshots.find((snapshot) => snapshot.id === selectedSnapshotId) || orderedSnapshots[0] || null;
  const scheduleRows = useMemo(
    () => calculateScheduleStrength(matchHistory, teamDatabase)
      .filter((row) => row.matches > 0)
      .sort((a, b) => (a.scheduleRank || 999) - (b.scheduleRank || 999)),
    [matchHistory, teamDatabase]
  );
  const playerRows = useMemo(
    () => calculatePlayerScheduleStats(matchHistory, playerDatabase)
      .filter((row) => row.maps > 0)
      .sort((a, b) => b.adjustedRating - a.adjustedRating),
    [matchHistory, playerDatabase]
  );

  const openTeam = (name) => {
    setSelectedTeamName(name);
    setTeamProfileBackPage("power-rankings");
    setPage("team-profile");
  };
  const openPlayer = (name) => {
    setSelectedPlayerName(name);
    setPlayerProfileBackPage("power-rankings");
    setPage("player-profile");
  };

  if (publicSite) {
    // The team each player had in their latest map, and the last map of the event the ranking follows.
    const ordered = sortMatchesChronologically(matchHistory || []);
    const playerTeams = new Map(ordered.flatMap(({ match }) => (match?.players || []).map((player) => [player.name, match.teams?.find((team) => team.id === player.teamId)?.name])));
    const eventMap = selectedSnapshot && ordered.findLast((saved) => saved.tournamentId === selectedSnapshot.tournamentId)?.map;
    const teamRow = (team, number, line, move) => ({ id: team.name, label: team.name, art: (size) => <TeamTag name={team.name} size={size} />, line, move, number, onOpen: () => openTeam(team.name) });
    const ranked = (selectedSnapshot?.rankings || []).slice(0, 20).map((team) => teamRow(team, team.powerScore.toFixed(1), `Rating ${team.teamRating.toFixed(1)}, form ${team.recentForm.toFixed(1)}`, movementWords(team.movement)));
    const hardest = scheduleRows.slice(0, 3).map((team) => teamRow(team, team.opponentAverage.toFixed(1), `${team.wins} wins, ${team.losses} losses`));
    const adjusted = playerRows.slice(0, 3).map((player) => {
      const team = playerTeams.get(player.internalName);
      return { id: player.internalName, label: player.displayName, art: (size) => <PlayerFace player={player.displayName} team={team} size={size} />, line: <><TeamLink name={team}>{team || player.versionLabel}</TeamLink>, {player.maps} maps</>, number: player.adjustedRating.toFixed(2), onOpen: () => openPlayer(player.internalName) };
    });
    const playedMost = (test) => mostPlayedMap(matchHistory, test);
    const seasonTeams = (seasonSnapshot?.teams || []).slice(0, 20);
    return (
      <div className="site-page rk">
        <PageHead title="Power rankings" onBack={() => setPage("home")} />
        <nav className="site-tabs" aria-label="Power ranking views">
          {[["rankings", "Rankings"], ["schedules", "Schedules"], ["players", "Players"]].map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </nav>

        {tab === "rankings" && <>
          {!ranked.length ? <Empty>The first rankings come out when a tournament finishes.</Empty> : <>
            <div className="rk-scope"><p>After <EventLink id={selectedSnapshot.tournamentId} name={selectedSnapshot.tournamentName} /></p>
              <label className="site-field"><span className="rk-sr">Rankings after</span><select value={selectedSnapshot.id} onChange={(event) => setSelectedSnapshotId(event.target.value)}>
                {orderedSnapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{snapshot.tournamentName}, {String(snapshot.completedAt).split(",")[0]}</option>)}
              </select></label></div>
            <Podium rows={ranked} map={eventMap} unit="power score" />
          </>}
          <div className="rk-split">
            {ranked.length > 3 && <section><SectionHead title="Rest of the top 20" /><RankList rows={ranked.slice(3)} from={4} /></section>}
            <section>
              <SectionHead title="Season points" />
              {seasons.length > 0 && <label className="site-field"><span className="rk-sr">Season</span><select value={selectedSeason?.id || ""} onChange={(event) => { setSelectedSeasonId(event.target.value); sessionStorage.setItem("csLegacyStandingsSeason", event.target.value); }}>{seasons.map((season) => <option value={season.id} key={season.id}>{season.name}</option>)}</select></label>}
              {!seasonTeams.length ? <Empty>No season points yet.</Empty> : <ol className="rk-season">{seasonTeams.map((team, index) => <li key={team.id || team.name}><details>
                <summary className="rk-row"><em>{index + 1}</em><TeamTag name={team.name} /><span className="rk-name"><strong><TeamLink name={team.name} /></strong><small>{team.titles} {team.titles === 1 ? "title" : "titles"}, {team.seriesWins}-{team.seriesLosses} in series</small></span><b>{team.points}</b></summary>
                {team.pointLedger?.length ? <ul>{team.pointLedger.map((entry, ledgerIndex) => <li key={`${entry.tournamentId || entry.tournamentName}-${entry.type}-${ledgerIndex}`}><span>{entry.tournamentName ? <EventLink id={entry.tournamentId} name={entry.tournamentName} /> : "Season event"}<small>{entry.label}</small></span><b>+{entry.points}</b></li>)}</ul> : <Empty>No points yet.</Empty>}
              </details></li>)}</ol>}
            </section>
          </div>
        </>}

        {tab === "schedules" && <>
          <Podium rows={hardest} map={hardest[0] && playedMost((match) => match.teams?.some((team) => team.name === hardest[0].id))} unit="average opponent" />
          <StatTable rows={scheduleRows} columns={SCHEDULE_COLUMNS} nameLabel="Hardest schedule first" id={(team) => team.name} onOpen={(team) => openTeam(team.name)} name={(team) => <><TeamTag name={team.name} size="is-small" /><TeamLink name={team.name} /></>} />
        </>}

        {tab === "players" && <>
          <Podium rows={adjusted} map={adjusted[0] && playedMost((match) => match.players?.some((player) => player.name === adjusted[0].id))} unit="adjusted rating" />
          <StatTable rows={playerRows} columns={ADJUSTED_COLUMNS} nameLabel="Player" id={(player) => player.internalName} onOpen={(player) => openPlayer(player.internalName)}
            name={(player) => <><PlayerFace player={player.displayName} team={playerTeams.get(player.internalName)} size="is-small" /><span><PlayerLink name={player.internalName}>{player.displayName}</PlayerLink><small><TeamLink name={playerTeams.get(player.internalName)}>{playerTeams.get(player.internalName) || player.versionLabel}</TeamLink></small></span></>} />
        </>}
        <StatGlossary terms={["Adjusted Rating", "Strength of Schedule", "Power Score"]} />
      </div>
    );
  }

  return (
    <section className="v24-page power-rankings-page">
      <div className="v24-top-bar"><button type="button" onClick={() => setPage("home")}>← Home</button></div>
      <header className="v24-hero">
        <span>V24 · COMPETITIVE BALANCE</span>
        <h1>Power Rankings</h1>
        <p>Official ranking movement is recorded when each tournament finishes. Current rankings combine team rating, opponent-adjusted form over the last 20 series, and schedule strength. Event importance and pre-event field strength determine rating and form contributions. Frozen season snapshots retain their original model.</p>
      </header>
      <StatGlossary terms={["Adjusted Rating", "Strength of Schedule", "Power Score"]} />

      <nav className="v24-tabs" aria-label="Power ranking views">
        <button type="button" className={tab === "rankings" ? "active" : ""} onClick={() => setTab("rankings")}>Power Rankings</button>
        <button type="button" className={tab === "schedules" ? "active" : ""} onClick={() => setTab("schedules")}>Team Schedules</button>
        <button type="button" className={tab === "players" ? "active" : ""} onClick={() => setTab("players")}>Adjusted Players</button>
      </nav>

      {tab === "rankings" && (
        <section className="v24-table-section v26-rankings-comparison">
          <div className="v26-ranking-column">
          <div className="v24-section-heading">
            <div><span>TOURNAMENT SNAPSHOT</span><h2>{selectedSnapshot?.tournamentName ? <EventLink id={selectedSnapshot.tournamentId} name={selectedSnapshot.tournamentName} /> : "No completed tournament"}</h2></div>
            {orderedSnapshots.length > 0 && (
              <select value={selectedSnapshot?.id || ""} onChange={(event) => setSelectedSnapshotId(event.target.value)} aria-label="Choose power ranking snapshot">
                {orderedSnapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{snapshot.tournamentName} · {snapshot.completedAt}</option>)}
              </select>
            )}
          </div>
          {!selectedSnapshot ? (
            <div className="v24-empty-state"><strong>Complete a tournament to publish the first rankings</strong><p>The first snapshot will establish the baseline; movement begins with the next tournament.</p></div>
          ) : (
            <div className="v24-ranking-grid">
              {selectedSnapshot.rankings.slice(0, 20).map((team) => (
                <button type="button" key={team.name} className={`v24-power-card rank-${team.rank}`} onClick={() => openTeam(team.name)}>
                  <span className="v24-power-rank">{team.rank}</span>
                  <div><strong>{team.name}</strong><small>Rating {team.teamRating} · Form {team.recentForm.toFixed(1)}</small></div>
                  <strong className="v24-power-score">{team.powerScore}</strong>
                  <span className={Number(team.movement) > 0 ? "v24-positive" : Number(team.movement) < 0 ? "v24-negative" : ""}>{movementLabel(team.movement)}</span>
                </button>
              ))}
            </div>
          )}
          </div>
          <div className="v26-ranking-column season-standings-v26">
            <div className="v24-section-heading"><div><span>SEASON STANDINGS</span><h2>{selectedSeason?.name || "No season"}</h2></div>{seasons.length > 0 && <select value={selectedSeason?.id || ""} onChange={(event) => { setSelectedSeasonId(event.target.value); sessionStorage.setItem("csLegacyStandingsSeason", event.target.value); }}>{seasons.map((season) => <option value={season.id} key={season.id}>{season.name}{season.status === "Completed" ? "" : " · Active"}</option>)}</select>}</div>
            {!seasonSnapshot?.teams?.length ? <div className="v24-empty-state"><strong>No season standings yet</strong><p>Assign tournaments to a season to begin the race.</p></div> : <div className="v24-ranking-grid">{seasonSnapshot.teams.slice(0,20).map((team,index) => <details className="season-standing-row-v26" key={team.id || team.name}><summary className="v24-power-card"><span className="v24-power-rank">{index + 1}</span><div><strong><TeamLink name={team.name} /></strong><small>{team.titles} titles · {team.seriesWins}-{team.seriesLosses} series</small></div><strong className="v24-power-score">{team.points} PTS</strong><span>⌄</span></summary><div className="season-ledger-v26">{(team.pointLedger || []).length ? (team.pointLedger || []).map((entry, ledgerIndex) => <div key={`${entry.tournamentId || entry.tournamentName}-${entry.type}-${ledgerIndex}`}><span><b>{entry.tournamentName ? <EventLink id={entry.tournamentId} name={entry.tournamentName} /> : "Season event"}</b><small>{entry.label}</small></span><strong>+{entry.points}</strong></div>) : <small>No point transactions yet.</small>}<button type="button" onClick={() => openTeam(team.name)}>Open team profile →</button></div></details>)}</div>}
          </div>
        </section>
      )}

      {tab === "schedules" && (
        <section className="v24-table-section">
          <div className="v24-section-heading"><div><span>STRENGTH OF SCHEDULE</span><h2>Team schedules</h2></div><p>Ranked by average opponent rating.</p></div>
          <div className="v24-table-wrap"><table className="v24-table">
            <thead><tr><th>#</th><th>Team</th><th>Maps</th><th>Opponent avg.</th><th>Expected record</th><th>Actual record</th><th>Vs expected</th><th>Strongest opponent</th></tr></thead>
            <tbody>{scheduleRows.map((team) => (
              <tr key={team.name} className="v24-clickable-row" onClick={() => openTeam(team.name)}>
                <td>{team.scheduleRank}</td><td><strong><TeamLink name={team.name} /></strong></td><td>{team.matches}</td><td>{team.opponentAverage.toFixed(1)}</td>
                <td>{team.expectedWins.toFixed(1)}–{Math.max(0, team.matches - team.expectedWins).toFixed(1)}</td><td>{team.wins}–{team.losses}</td>
                <td className={team.performanceVsExpected > 0 ? "v24-positive" : team.performanceVsExpected < 0 ? "v24-negative" : ""}>{team.performanceVsExpected > 0 ? "+" : ""}{team.performanceVsExpected.toFixed(1)}</td>
                <td>{team.strongestOpponent ? <TeamLink name={team.strongestOpponent.name} /> : "—"}<small>{team.strongestOpponent ? `Rating ${team.strongestOpponent.rating}` : ""}</small></td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {tab === "players" && (
        <section className="v24-table-section">
          <div className="v24-section-heading"><div><span>OPPONENT ADJUSTMENT</span><h2>Player performance</h2></div><p>Normal Rating remains untouched. Adjusted Rating only adds schedule context.</p></div>
          <div className="v24-table-wrap"><table className="v24-table">
            <thead><tr><th>#</th><th>Player</th><th>Maps</th><th>Rating</th><th>Opponent avg.</th><th>Adjusted Rating</th><th>Adjustment</th></tr></thead>
            <tbody>{playerRows.map((player, index) => {
              const adjustment = player.adjustedRating - player.rating;
              return <tr key={player.internalName} className="v24-clickable-row" onClick={() => openPlayer(player.internalName)}>
                <td>{index + 1}</td><td><strong><PlayerLink name={player.internalName}>{player.displayName}</PlayerLink></strong><small>{player.versionLabel}</small></td><td>{player.maps}</td><td>{player.rating.toFixed(2)}</td><td>{player.opponentAverage.toFixed(1)}</td><td><strong>{player.adjustedRating.toFixed(2)}</strong></td><td className={adjustment > 0 ? "v24-positive" : adjustment < 0 ? "v24-negative" : ""}>{adjustment > 0 ? "+" : ""}{adjustment.toFixed(2)}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </section>
      )}
    </section>
  );
}

export default PowerRankingsPage;
