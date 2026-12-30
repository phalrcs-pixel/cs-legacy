import { getTournamentAwardMatches } from "../utils/tournamentAwardRules.js";
import { useContext, useState } from "react";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";
import { getCanonicalPlayerKey } from "../utils/playerCareerStats.js";
import { calculateTournamentSummary } from "../utils/seasonEngine.js";
import {
  getPlayerDisplayName,
  getPlayerIdentityFields,
  getPlayerVersionLabel,
} from "../utils/playerIdentity.js";
import { matchMatchesStageScope } from "../utils/statScopes.js";
import { EventLink, LinkRow, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { finalOf } from "../site/events.js";
import { MapPhoto, PlayerFace, SectionHead } from "../site/parts.jsx";
import "../site/tournaments.css";

// "2021 · NAVI" beside a player opens that player's team.
function VersionTeam({ player }) {
  const label = getPlayerVersionLabel(player, player.teamName);
  return label ? <TeamLink name={player.teamName}>{label}</TeamLink> : null;
}

function buildTournamentPlayers(matches = []) {
  const playerTotals = {};

  matches.forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    if (!match?.players || !match?.rounds) return;

    match.players.forEach((player) => {
      const playerKey = getCanonicalPlayerKey(player);
      if (!playerKey) return;
      const teamName = match.teams?.find((team) => team.id === player.teamId)?.name || "";

      if (!playerTotals[playerKey]) {
        playerTotals[playerKey] = {
          id: playerKey,
          name: player.name,
          ...getPlayerIdentityFields(player),
          teamName,
          maps: 0, kills: 0, assists: 0, deaths: 0, totalAdr: 0, totalRating: 0,
          totalDamage: 0, roundsPlayed: 0, kastRounds: 0, trackedMaps: 0,
          openingKills: 0, openingDeaths: 0, tradeKills: 0, tradedDeaths: 0,
          clutchesWon: 0, clutchAttempts: 0, threeKillRounds: 0, fourKillRounds: 0,
          aces: 0, bombPlants: 0, bombDefuses: 0,
        };
      }

      const totals = playerTotals[playerKey];
      totals.teamName = teamName || totals.teamName;
      const rawStats = calculatePlayerStats(match, player);
      const finalStats = finalizePlayerStats(rawStats, Number(player.adr) || 0, 1);
      const rating = finalStats.playerRating === "N/A" ? 0 : Number(finalStats.playerRating) || 0;

      totals.maps += 1;
      totals.kills += Number(rawStats.totalKills) || 0;
      totals.assists += Number(rawStats.totalAssists) || 0;
      totals.deaths += Number(rawStats.totalDeaths) || 0;
      totals.totalAdr += Number(player.adr) || 0;
      totals.totalRating += rating;
      totals.roundsPlayed += Number(rawStats.roundsPlayed) || 0;
      totals.kastRounds += Number(rawStats.kasRounds) || 0;

      if (finalStats.isLogTracked) {
        totals.trackedMaps += 1;
        totals.totalDamage += Number(player.advancedStats?.totalDamage) || 0;
        totals.openingKills += finalStats.openingKills || 0;
        totals.openingDeaths += finalStats.openingDeaths || 0;
        totals.tradeKills += finalStats.tradeKills || 0;
        totals.tradedDeaths += finalStats.tradedDeaths || 0;
        totals.clutchesWon += finalStats.clutchesWon || 0;
        totals.clutchAttempts += finalStats.clutchAttempts || 0;
        totals.threeKillRounds += finalStats.threeKillRounds || 0;
        totals.fourKillRounds += finalStats.fourKillRounds || 0;
        totals.aces += finalStats.fiveKillRounds || 0;
        totals.bombPlants += finalStats.bombPlants || 0;
        totals.bombDefuses += finalStats.bombDefuses || 0;
      }
    });
  });

  return Object.values(playerTotals)
    .map((player) => {
      const averageRating = player.maps ? player.totalRating / player.maps : 0;
      const averageAdr = player.trackedMaps === player.maps && player.roundsPlayed > 0
        ? player.totalDamage / player.roundsPlayed
        : player.maps ? player.totalAdr / player.maps : 0;
      const kast = player.roundsPlayed ? (player.kastRounds / player.roundsPlayed) * 100 : 0;
      const openingDuels = player.openingKills + player.openingDeaths;
      const openingSuccess = openingDuels ? (player.openingKills / openingDuels) * 100 : 0;
      const kd = player.deaths ? player.kills / player.deaths : player.kills;
      return {
        ...player,
        rating: averageRating.toFixed(2),
        adr: averageAdr.toFixed(1),
        kd: kd.toFixed(2),
        kast,
        openingSuccess,
      };
    })
    .sort((a, b) => Number(b.rating) - Number(a.rating) || b.kills - a.kills);
}

function TournamentStatsPage({
  tournament,
  matchHistory,
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  backPage = "tournament",
  profileBackPage = "tournament-stats",
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [showAll, setShowAll] = useState(false);
  const [stageScope, setStageScope] = useState("overall");
  const [mapFilter, setMapFilter] = useState("all");
  const [minimumMaps, setMinimumMaps] = useState(1);

  const tournamentMatches = getTournamentAwardMatches(tournament, matchHistory);
  const mapOptions = [...new Set(
    tournamentMatches
      .map((savedMatch) => savedMatch?.map || savedMatch?.match?.map || "")
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));
  const filteredTournamentMatches = tournamentMatches.filter((savedMatch) =>
    matchMatchesStageScope(savedMatch, stageScope) &&
    (mapFilter === "all" || (savedMatch?.map || savedMatch?.match?.map) === mapFilter)
  );

  const overallPlayers = buildTournamentPlayers(tournamentMatches);
  const players = buildTournamentPlayers(filteredTournamentMatches)
    .filter((player) => player.maps >= minimumMaps);

  // Use the shared award policy independently of leaderboard filters.
  const derivedTournamentSummary = calculateTournamentSummary(
    tournament,
    matchHistory
  );
  const officialMvp = derivedTournamentSummary.mvp || null;
  const officialMvpPlayer = officialMvp
    ? overallPlayers.find((player) =>
        (officialMvp.id && (player.id === officialMvp.id || player.masterPlayerId === officialMvp.id)) ||
        (officialMvp.masterPlayerId && (player.id === officialMvp.masterPlayerId || player.masterPlayerId === officialMvp.masterPlayerId)) ||
        String(player.name || "").trim().toLowerCase() === String(officialMvp.name || "").trim().toLowerCase()
      )
    : null;

  const tournamentMvp = officialMvp
    ? (tournament?.awardsLocked ? officialMvp : { ...officialMvp, ...(officialMvpPlayer || {}) })
    : null;

  const allStarTeam =
    derivedTournamentSummary.allStarTeam;

  const advancedLeaders = {
    openings: [...players].sort((a, b) => b.openingKills - a.openingKills)[0] || null,
    trades: [...players].sort((a, b) => b.tradeKills - a.tradeKills)[0] || null,
    clutches: [...players].sort((a, b) => b.clutchesWon - a.clutchesWon)[0] || null,
    aces: [...players].sort((a, b) => b.aces - a.aces)[0] || null,
  };

  function openPlayer(player) {
    setSelectedPlayerName(
      player.name
    );

    setPlayerProfileBackPage(
      profileBackPage
    );

    setPage("player-profile");
  }

  if (publicSite) {
    const leaders = [["Opening kills", advancedLeaders.openings, "openingKills"], ["Trade kills", advancedLeaders.trades, "tradeKills"], ["Clutches", advancedLeaders.clutches, "clutchesWon"], ["Aces", advancedLeaders.aces, "aces"]];
    const shown = showAll ? players : players.slice(0, 25);
    return (
      <div className="site-page events">
        <button type="button" className="site-back" onClick={() => setPage(backPage)}>{backPage === "tournament-history" ? "Tournaments" : "Tournament"}</button>
        <header className="ev-hero is-stats on-photo">
          <MapPhoto map={finalOf(tournament)?.maps.at(-1)?.map} small={false} />
          {tournamentMvp && <div className="ev-portrait"><PlayerFace player={tournamentMvp} team={tournamentMvp.teamName} size="is-bare" /></div>}
          <div>
            <h1>{tournamentMvp ? <button type="button" className="ev-name" onClick={() => openPlayer(tournamentMvp)}>{getPlayerDisplayName(tournamentMvp)}</button> : "Player stats"}</h1>
            <p className="ev-hero-against">{tournamentMvp && "MVP of "}<EventLink id={tournament.id} name={tournament.name} /></p>
            {tournamentMvp && <p><VersionTeam player={tournamentMvp} /></p>}
            {tournamentMvp && <dl className="ev-numbers">{[["Rating", Number.isFinite(Number(tournamentMvp.rating)) ? Number(tournamentMvp.rating).toFixed(2) : "-"], ["Kills", tournamentMvp.kills], ["Assists", tournamentMvp.assists], ["Deaths", tournamentMvp.deaths], ["ADR", Number.isFinite(Number(tournamentMvp.adr)) ? Number(tournamentMvp.adr).toFixed(1) : undefined]].filter(([, value]) => value !== undefined).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          </div>
        </header>
        {!tournamentMatches.length ? <p className="ev-empty">No maps have been played yet.</p> : <>
          {allStarTeam?.length > 0 && <section className="ev-section">
            <SectionHead title="All-star team" />
            <ol className="ev-stars">{allStarTeam.map((player) => <li key={player.id || player.name}><LinkRow className="ev-star" label={`Open ${getPlayerDisplayName(player)}'s profile`} onOpen={() => openPlayer(player)}>
              <div><PlayerFace player={player} team={player.teamName} size="is-bare" /></div><strong>{getPlayerDisplayName(player)}</strong><small><VersionTeam player={player} /></small><b>{Number(player.rating || 0).toFixed(2)}</b>
            </LinkRow></li>)}</ol>
            {derivedTournamentSummary.awardPolicy?.description && <details className="ev-how"><summary>How awards are decided</summary><p>{derivedTournamentSummary.awardPolicy.description}</p></details>}
          </section>}
          <section className="ev-section">
            <SectionHead title="All players" />
            <div className="ev-filters">
              <label className="site-field">Stage<select value={stageScope} onChange={(event) => setStageScope(event.target.value)}><option value="overall">Whole event</option><option value="groups">Group stage</option><option value="playoffs">Playoffs</option></select></label>
              <label className="site-field">Map<select value={mapFilter} onChange={(event) => setMapFilter(event.target.value)}><option value="all">All maps</option>{mapOptions.map((mapName) => <option key={mapName} value={mapName}>{mapName}</option>)}</select></label>
              <label className="site-field">Minimum maps<select value={minimumMaps} onChange={(event) => setMinimumMaps(Number(event.target.value) || 1)}>{[1, 3, 5, 10].map((count) => <option value={count} key={count}>{count} or more</option>)}</select></label>
            </div>
            <p className="ev-note">{players.length} players, {filteredTournamentMatches.length} maps</p>
            {!players.length ? <p className="ev-empty">No players match these filters.</p> : <>
              <ol className="ev-rows is-wide">{leaders.filter(([, player]) => player).map(([label, player, key]) => <li key={label}><LinkRow className="ev-row" label={`Open ${getPlayerDisplayName(player)}'s profile`} onOpen={() => openPlayer(player)}><PlayerFace player={player} team={player.teamName} /><span><strong>{getPlayerDisplayName(player)}</strong><small>{label}</small></span><b>{player[key]}</b></LinkRow></li>)}</ol>
              <div className="site-scroll ev-stats"><table className="site-table">
                <thead><tr><th scope="col">Player</th>{["Rating", "Maps", "Kills", "Assists", "Deaths", "K/D", "ADR", "KAST", "Openings", "Won", "Trades", "Clutches", "4K", "Aces"].map((label) => <th key={label} scope="col" className="num">{label}</th>)}</tr></thead>
                <tbody>{shown.map((player, index) => <tr key={player.id}>
                  <td><span className="ev-who"><em>{index + 1}</em><PlayerFace player={player} team={player.teamName} size="is-small" /><span><button type="button" className="ev-name" onClick={() => openPlayer(player)}>{getPlayerDisplayName(player)}</button><small><VersionTeam player={player} /></small></span></span></td>
                  {[<strong key="rating">{player.rating}</strong>, player.maps, player.kills, player.assists, player.deaths, player.kd, player.adr, `${player.kast.toFixed(1)}%`, `${player.openingKills}-${player.openingDeaths}`, `${player.openingSuccess.toFixed(1)}%`, player.tradeKills, player.clutchesWon, player.fourKillRounds, player.aces].map((value, cell) => <td key={cell} className="num">{value}</td>)}
                </tr>)}</tbody>
              </table></div>
              {players.length > 25 && <button type="button" className="site-button is-quiet" onClick={() => setShowAll(!showAll)}>{showAll ? "Show the first 25" : `Show all ${players.length} players`}</button>}
            </>}
          </section>
        </>}
      </div>
    );
  }

return (
  <section className="tournament-stats-page">
    <div className="tournament-stats-top-bar">
      <button
        type="button"
        className="tournament-stats-back"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← {backPage === "tournament-history" ? "Tournament History" : "Tournament"}
      </button>
    </div>

    <header className="tournament-stats-hero">
      <span className="tournament-stats-label">
        TOURNAMENT STATISTICS
      </span>

      <h1><EventLink id={tournament.id} name={tournament.name} /></h1>

      <p>
        Player performance, awards, and
        tournament leaders.
      </p>
    </header>

    {tournamentMatches.length > 0 && (
      <section className="tournament-stats-filter-card v2610-tournament-filters">
        <div className="leaderboard-control-group">
          <label htmlFor="tournament-stage-filter">Stage</label>
          <select id="tournament-stage-filter" className="leaderboard-sort" value={stageScope} onChange={(event) => setStageScope(event.target.value)}>
            <option value="overall">Overall</option>
            <option value="groups">Group Stage</option>
            <option value="playoffs">Playoffs</option>
          </select>
        </div>
        <div className="leaderboard-control-group">
          <label htmlFor="tournament-map-filter">Map</label>
          <select id="tournament-map-filter" className="leaderboard-sort" value={mapFilter} onChange={(event) => setMapFilter(event.target.value)}>
            <option value="all">All maps</option>
            {mapOptions.map((mapName) => <option key={mapName} value={mapName}>{mapName}</option>)}
          </select>
        </div>
        <div className="leaderboard-control-group">
          <label htmlFor="tournament-minimum-maps">Minimum maps</label>
          <select id="tournament-minimum-maps" className="leaderboard-sort" value={minimumMaps} onChange={(event) => setMinimumMaps(Number(event.target.value) || 1)}>
            {[1, 3, 5, 10].map((count) => <option value={count} key={count}>{count}+</option>)}
          </select>
        </div>
        <div className="v2610-filter-summary">
          <strong>{filteredTournamentMatches.length}</strong>
          <span>maps in scope</span>
        </div>
      </section>
    )}

    {tournamentMatches.length === 0 ? (
      <div className="tournament-stats-empty">
        <strong>
          No tournament statistics yet
        </strong>

        <p>
          Complete a tournament map to
          generate statistics.
        </p>
      </div>
    ) : (
      <>
        {tournamentMvp && (
          <section className="tournament-stats-mvp">
            <span className="tournament-stats-mvp-label">
              🏆 TOURNAMENT MVP
            </span>

            <button
              type="button"
              className="tournament-stats-mvp-player"
              onClick={() =>
                openPlayer(tournamentMvp)
              }
            >
              {getPlayerDisplayName(tournamentMvp)}
            </button>

            <span className="tournament-stats-mvp-team">
              <VersionTeam player={tournamentMvp} />
            </span>

            <div className="tournament-stats-mvp-rating">
              {Number.isFinite(Number(tournamentMvp.rating)) ? Number(tournamentMvp.rating).toFixed(2) : "—"}
            </div>

            <span className="tournament-stats-mvp-rating-label">
              Rating
            </span>

            <div className="tournament-stats-mvp-grid">
              <div>
                <strong>
                  {tournamentMvp.kills}
                </strong>
                <span>Kills</span>
              </div>

              <div>
                <strong>
                  {tournamentMvp.assists}
                </strong>
                <span>Assists</span>
              </div>

              <div>
                <strong>
                  {tournamentMvp.deaths}
                </strong>
                <span>Deaths</span>
              </div>

              <div>
                <strong>
                  {tournamentMvp.adr}
                </strong>
                <span>ADR</span>
              </div>
            </div>
          </section>
        )}

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>ALL-STAR SELECTION</span>
            <h2>⭐ Tournament All-Star Team</h2>
            <p className="season-note">{derivedTournamentSummary.awardPolicy?.description}</p>
          </div>

          <div className="tournament-all-star-list">
            {allStarTeam.map(
              (player, index) => (
                <LinkRow
                  label={`Open ${getPlayerDisplayName(player)}'s profile`}
                  className={
                    index === 0
                      ? "tournament-all-star-card first"
                      : "tournament-all-star-card"
                  }
                  key={player.id}
                  onOpen={() =>
                    openPlayer(player)
                  }
                >
                  <div className="tournament-all-star-rank">
                    {index + 1}
                  </div>

                  <div className="tournament-all-star-info">
                    <strong>
                      {getPlayerDisplayName(player)}
                    </strong>

                    <span>
                      <VersionTeam player={player} />
                    </span>
                  </div>

                  <div className="tournament-all-star-rating">
                    <strong>
                      {Number(player.rating || 0).toFixed(2)}
                    </strong>

                    <span>Rating</span>
                  </div>

                  <span className="tournament-all-star-arrow">
                    ›
                  </span>
                </LinkRow>
              )
            )}
          </div>
        </section>

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>ADVANCED LEADERS</span>
            <h2>Impact Leaders</h2>
          </div>

          <div className="tournament-advanced-leaders">
            {[
              ["Opening Kills", advancedLeaders.openings, "openingKills"],
              ["Trade Kills", advancedLeaders.trades, "tradeKills"],
              ["Clutches", advancedLeaders.clutches, "clutchesWon"],
              ["Aces", advancedLeaders.aces, "aces"],
            ].map(([label, player, key]) => (
              <button
                type="button"
                className="tournament-advanced-leader-card"
                key={label}
                onClick={() => player && openPlayer(player)}
                disabled={!player}
              >
                <span>{label}</span>
                <strong>{player ? player[key] : 0}</strong>
                <small>{player ? getPlayerDisplayName(player) : "N/A"}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>RANKINGS · FILTERED</span>
            <h2>Player Statistics</h2>
          </div>

          <div className="tournament-player-ranking-list">
            {players.length === 0 ? (
              <div className="tournament-stats-empty v2610-inline-empty">No players meet the selected stage, map, and minimum-map filters.</div>
            ) : players.map(
              (player, index) => (
                <LinkRow
                  label={`Open ${getPlayerDisplayName(player)}'s profile`}
                  className="tournament-player-ranking-card"
                  key={player.id}
                  onOpen={() =>
                    openPlayer(player)
                  }
                >
                  <div className="tournament-player-rank">
                    {index + 1}
                  </div>

                  <div className="tournament-player-main">
                    <strong>
                      {getPlayerDisplayName(player)}
                    </strong>

                    <span>
                      <VersionTeam player={player} />
                      {" • "}
                      {player.maps} maps
                    </span>
                  </div>

                  <div className="tournament-player-rating">
                    <strong>
                      {Number(player.rating || 0).toFixed(2)}
                    </strong>

                    <span>Rating</span>
                  </div>

                  <span className="tournament-player-arrow">
                    ›
                  </span>
                </LinkRow>
              )
            )}
          </div>
        </section>

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>FULL STATS · FILTERED</span>
            <h2>Detailed Statistics</h2>
          </div>

          <div className="table-container">
            <table className="summary-table tournament-stats-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Team</th>
                  <th>Maps</th>
                  <th>K</th>
                  <th>A</th>
                  <th>D</th>
                  <th>K/D</th>
                  <th>ADR</th>
                  <th>KAST</th>
                  <th>OP K-D</th>
                  <th>OP %</th>
                  <th>Trades</th>
                  <th>Clutches</th>
                  <th>4K</th>
                  <th>Aces</th>
                  <th>Rating</th>
                </tr>
              </thead>

              <tbody>
                {players.map(
                  (player, index) => (
                    <tr key={player.id}>
                      <td>
                        {index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="player-link"
                          onClick={() =>
                            openPlayer(player)
                          }
                        >
                          {getPlayerDisplayName(player)}
                        </button>
                      </td>

                      <td>
                        <VersionTeam player={player} />
                      </td>

                      <td>
                        {player.maps}
                      </td>

                      <td>
                        {player.kills}
                      </td>

                      <td>
                        {player.assists}
                      </td>

                      <td>
                        {player.deaths}
                      </td>

                      <td>
                        {player.kd}
                      </td>

                      <td>{player.adr}</td>
                      <td>{player.kast.toFixed(1)}%</td>
                      <td>{player.openingKills}-{player.openingDeaths}</td>
                      <td>{player.openingSuccess.toFixed(1)}%</td>
                      <td>{player.tradeKills}</td>
                      <td>{player.clutchesWon}</td>
                      <td>{player.fourKillRounds}</td>
                      <td>{player.aces}</td>

                      <td>
                        <strong>
                          {Number(player.rating || 0).toFixed(2)}
                        </strong>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>
      </>
    )}
  </section>
);
}

export default TournamentStatsPage;
