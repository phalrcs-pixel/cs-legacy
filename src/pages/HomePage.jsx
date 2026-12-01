import { useMemo, useState } from "react";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { buildMatchHistoryEntries } from "../utils/seriesHistory.js";

function HomePage({
  setPage,
  hasSavedMatch,
  loadMatch,
  teamDatabase,
  playerDatabase,
  setSelectedPlayerName,
  setSelectedTeamName,
  setPlayerProfileBackPage,
  setTeamProfileBackPage,
  onStartNewMatch,
  matchHistory = [],
  tournament = null,
  seasonStore = null,
  backendSync = null,
  readOnly = false,
}) {

const [searchTerm, setSearchTerm] =
  useState("");

const filteredTeams = teamDatabase.filter(
  (team) =>
    team.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
);

const filteredPlayers =
  playerDatabase.filter((player) => {
    if (player.active === false) return false;
    return [player.name, getPlayerDisplayName(player), getPlayerVersionLabel(player)]
      .join(" ")
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
  });

const recentSeries = useMemo(() => buildMatchHistoryEntries(matchHistory)
  .sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0))
  .slice(0, 3), [matchHistory]);
const activeSeason = (seasonStore?.seasons || []).find((season) => season.id === seasonStore?.activeSeasonId);
const pendingTournamentSeries = [
  ...(tournament?.groupStage?.groups || []).flatMap((group) => group.matches || []),
  ...(tournament?.rounds || []).flatMap((round) => round.matches || []),
].filter((series) => series.team1 && series.team2 && series.status !== "Completed");
const nextSeries = pendingTournamentSeries[0];

return (
  <section className="home-page">
    <header className="home-hero">
      <div className="home-brand">
        <span className="home-brand-kicker">
          COUNTER-STRIKE UNIVERSE · V24
        </span>

        <h1>CS LEGACY</h1>

        <p>
          Build the history. Track the legends.
        </p>
      </div>
      <div className="home-search home-search-top-v26">
      <input
        className="home-search-input"
        type="text"
        placeholder="Search players or teams..."
        value={searchTerm}
        onChange={(event) =>
          setSearchTerm(event.target.value)
        }
      />

      {searchTerm && (
        <div className="home-search-results">
          {filteredTeams.map((team) => (
            <button
              type="button"
              className="home-search-result"
              key={team.id}
              onClick={() => {
                setSelectedTeamName(team.name);
                setTeamProfileBackPage("home");
                setPage("team-profile");
              }}
            >
              <div>
                <strong>{team.name}</strong>
                <span>Team</span>
              </div>
            </button>
          ))}

          {filteredPlayers.map((player) => {
            const team = teamDatabase.find(
              (team) =>
                team.id === player.teamId
            );

            return (
              <button
                type="button"
                className="home-search-result"
                key={player.id}
                onClick={() => {
                  setSelectedPlayerName(
                    player.name
                  );

                  setPlayerProfileBackPage(
                    "home"
                  );

                  setPage("player-profile");
                }}
              >
                <div>
                  <strong>
                    {getPlayerDisplayName(player)}
                  </strong>

                  <span>
                    {getPlayerVersionLabel(player, team?.name) || "Player"}
                  </span>
                </div>
              </button>
            );
          })}

          {filteredTeams.length === 0 &&
            filteredPlayers.length === 0 && (
              <div className="home-search-empty">
                No teams or players found.
              </div>
            )}
        </div>
      )}
      </div>
    </header>

    {!readOnly && (
      <section className="admin-command-center-v25">
        <div className="admin-command-center-heading-v25">
          <div><span>COMPETITION DESK</span><h2>{tournament?.name || "Ready for the next event"}</h2></div>
          <button type="button" onClick={() => setPage(tournament ? "tournament" : "new-match")}>{tournament ? "Open tournament" : "Create match"} ›</button>
        </div>
        <div className="admin-command-grid-v25">
          <article><span>NEXT SERIES</span><strong>{nextSeries ? `${nextSeries.team1.name} vs ${nextSeries.team2.name}` : "No playable series"}</strong><small>{nextSeries ? `BO${nextSeries.bestOf || 3}` : "Tournament bracket is caught up"}</small></article>
          <article><span>ACTIVE SEASON</span><strong>{activeSeason?.name || "No active season"}</strong><small>{activeSeason?.status || "Create a season to track the race"}</small></article>
          <article><span>RECENT RESULTS</span><strong>{recentSeries.length} shown</strong><small>{recentSeries[0] ? `${recentSeries[0].winnerName || "Result"}: ${recentSeries[0].team1Name || ""} vs ${recentSeries[0].team2Name || ""}` : "No completed results"}</small></article>
          <article><span>DATA STATUS</span><strong>{backendSync?.enabled ? (backendSync.status?.state || "Sync checking") : "Local storage"}</strong><small>{teamDatabase.length} teams · {playerDatabase.filter((player) => player.active !== false).length} active players</small></article>
        </div>
      </section>
    )}

    {!readOnly && (
      <section className="home-primary-actions">
        {hasSavedMatch ? (
          <button
            type="button"
            className="home-resume-match"
            onClick={loadMatch}
          >
            <span className="home-action-icon">▶</span>
            <div>
              <strong>Resume Match</strong>
              <small>Continue your saved game</small>
            </div>
          </button>
        ) : (
          <button
            type="button"
            className="home-new-match"
            onClick={() => onStartNewMatch ? onStartNewMatch() : setPage("new-match")}
          >
            <span className="home-action-icon">＋</span>
            <div><strong>New Match</strong><small>Start tracking a new game</small></div>
          </button>
        )}
      </section>
    )}

    <section className="home-section">
      <div className="home-section-header">
        <h2>Quick Access</h2>
      </div>

      <div className="home-nav-grid">
        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("leaderboard")
          }
        >
          <span>👤</span>
          <strong>Players</strong>
          <small>Stats & rankings</small>
        </button>

        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("team-leaderboard")
          }
        >
          <span>🛡️</span>
          <strong>Teams</strong>
          <small>Rating & records</small>
        </button>

        {!readOnly && (
        <button
          type="button"
          className="home-nav-card"
          onClick={() => setPage("power-rankings")}
        >
          <span>📈</span>
          <strong>Power Rankings</strong>
          <small>Tournament movement & schedules</small>
        </button>
        )}

        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("tournament")
          }
        >
          <span>🏆</span>
          <strong>Tournament</strong>
          <small>Bracket & stats</small>
        </button>

        {!readOnly && (
        <button
          type="button"
          className="home-nav-card"
          onClick={() => setPage("seasons")}
        >
          <span>🗓️</span>
          <strong>Seasons</strong>
          <small>Standings, awards & history</small>
        </button>
        )}

        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("records")
          }
        >
          <span>📊</span>
          <strong>Records</strong>
          <small>Career & match highs</small>
        </button>

        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("compare")
          }
        >
          <span>⚔️</span>
          <strong>Compare</strong>
          <small>Players, teams & matches</small>
        </button>

        <button
          type="button"
          className="home-nav-card"
          onClick={() =>
            setPage("test-lab")
          }
        >
          <span>🧪</span>
          <strong>Testing Lab</strong>
          <small>Rating-safe bot tests</small>
        </button>
      </div>
    </section>

    <section className="home-section">
      <div className="home-section-header">
        <h2>History</h2>
      </div>

      <div className="home-list-actions">
        <button
          type="button"
          className="home-list-button"
          onClick={() =>
            setPage("match-history")
          }
        >
          <span>🎮</span>

          <div>
            <strong>Match History</strong>
            <small>
              Browse completed matches
            </small>
          </div>

          <span className="home-chevron">
            ›
          </span>
        </button>

        <button
          type="button"
          className="home-list-button"
          onClick={() =>
            setPage("tournament-history")
          }
        >
          <span>🏅</span>

          <div>
            <strong>
              Tournament History
            </strong>

            <small>
              Champions and past brackets
            </small>
          </div>

          <span className="home-chevron">
            ›
          </span>
        </button>
      </div>
    </section>

    <section className="home-section">
      <div className="home-section-header">
        <h2>More</h2>
      </div>

      <div className="home-list-actions">
        <button
          type="button"
          className="home-list-button"
          onClick={() =>
            setPage("news-feed")
          }
        >
          <span>📰</span>

          <div>
            <strong>News Feed</strong>
            <small>
              Results, records & milestones
            </small>
          </div>

          <span className="home-chevron">
            ›
          </span>
        </button>

        {!readOnly && (
          <>
            <button
              type="button"
              className="home-list-button"
              onClick={() => setPage("bulk-add")}
            >
              <span>＋</span>
              <div>
                <strong>Manage Players & Teams</strong>
                <small>Bulk add your database</small>
              </div>
              <span className="home-chevron">›</span>
            </button>

            <button
              type="button"
              className="home-list-button"
              onClick={() => setPage("data-center")}
            >
              <span>💾</span>
              <div>
                <strong>Data Center</strong>
                <small>Import, backup, restore & data checks</small>
              </div>
              <span className="home-chevron">›</span>
            </button>

            <button
              type="button"
              className="home-list-button"
              onClick={() => setPage("bot-profile-center")}
            >
              <span>🎯</span>
              <div>
                <strong>Bot Profile Center</strong>
                <small>Validate profiles and review calibration</small>
              </div>
              <span className="home-chevron">›</span>
            </button>
          </>
        )}
      </div>
    </section>
  </section>
);
}

export default HomePage;
