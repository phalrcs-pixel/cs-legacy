import { useState } from "react";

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
  playerDatabase.filter(
    (player) =>
      player.name
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
  );

return (
  <section className="home-page">
    <header className="home-hero">
      <div className="home-brand">
        <span className="home-brand-kicker">
          COUNTER-STRIKE UNIVERSE
        </span>

        <h1>CS LEGACY</h1>

        <p>
          Build the history. Track the legends.
        </p>
      </div>
    </header>

    <div className="home-search">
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
                    {player.name}
                  </strong>

                  <span>
                    Player
                    {team
                      ? ` • ${team.name}`
                      : ""}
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

    <section className="home-primary-actions">
      <button
        type="button"
        className="home-new-match"
        onClick={() =>
          setPage("new-match")
        }
      >
        <span className="home-action-icon">
          ＋
        </span>

        <div>
          <strong>New Match</strong>
          <small>
            Start tracking a new game
          </small>
        </div>
      </button>

      {hasSavedMatch && (
        <button
          type="button"
          className="home-resume-match"
          onClick={loadMatch}
        >
          <span className="home-action-icon">
            ▶
          </span>

          <div>
            <strong>
              Resume Match
            </strong>

            <small>
              Continue your saved game
            </small>
          </div>
        </button>
      )}
    </section>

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
          <small>Elo & records</small>
        </button>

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

        <button
          type="button"
          className="home-list-button"
          onClick={() =>
            setPage("bulk-add")
          }
        >
          <span>＋</span>

          <div>
            <strong>
              Manage Players & Teams
            </strong>

            <small>
              Bulk add your database
            </small>
          </div>

          <span className="home-chevron">
            ›
          </span>
        </button>
      </div>
    </section>
  </section>
);
}

export default HomePage;