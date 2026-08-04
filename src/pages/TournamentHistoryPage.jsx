function TournamentHistoryPage({
  tournamentHistory,
  setPage,
  deleteTournament,
  clearTournamentHistory,
  viewTournamentReplay,
}) {
return (
  <section className="tournament-history-page">
    <div className="tournament-history-top-bar">
      <button
        type="button"
        className="tournament-history-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>

      {tournamentHistory.length > 0 && (
        <button
          type="button"
          className="tournament-history-clear"
          onClick={clearTournamentHistory}
        >
          Clear
        </button>
      )}
    </div>

    <header className="tournament-history-hero">
      <span className="tournament-history-label">
        CS LEGACY
      </span>

      <h1>Tournament History</h1>

      <p>
        Champions, MVPs, and past playoff
        brackets.
      </p>
    </header>

    {tournamentHistory.length === 0 ? (
      <div className="tournament-history-empty">
        <strong>
          No completed tournaments yet
        </strong>

        <p>
          Complete a tournament to build your
          championship history.
        </p>
      </div>
    ) : (
      <div className="tournament-history-list">
        {tournamentHistory.map(
          (savedTournament) => (
            <article
              className="tournament-history-card"
              key={savedTournament.id}
            >
              <div className="tournament-history-card-top">
                <div>
                  <span>
                    COMPLETED TOURNAMENT
                  </span>

                  <h2>
                    {savedTournament.name}
                  </h2>
                </div>

                <span className="tournament-history-team-count">
                  {savedTournament.teamCount} Teams
                </span>
              </div>

              <div className="tournament-history-champion">
                <span>
                  🏆 CHAMPION
                </span>

                <strong>
                  {savedTournament.champion?.name ||
                    "Unknown"}
                </strong>
              </div>

              {savedTournament.mvp && (
                <div className="tournament-history-mvp">
                  <div className="tournament-history-mvp-icon">
                    ⭐
                  </div>

                  <div className="tournament-history-mvp-info">
                    <span>
                      TOURNAMENT MVP
                    </span>

                    <strong>
                      {savedTournament.mvp.name}
                    </strong>

                    <small>
                      {savedTournament.mvp.teamName}
                    </small>
                  </div>

                  <div className="tournament-history-mvp-rating">
                    <strong>
                      {savedTournament.mvp.rating}
                    </strong>

                    <span>Rating</span>
                  </div>
                </div>
              )}

              {savedTournament.allStarTeam?.length >
                0 && (
                <div className="tournament-history-all-stars">
                  <span className="tournament-history-small-label">
                    ALL-STAR TEAM
                  </span>

                  <div className="tournament-history-all-star-list">
                    {savedTournament.allStarTeam.map(
                      (player, index) => (
                        <div
                          className="tournament-history-all-star"
                          key={
                            player.id ||
                            `${player.name}-${index}`
                          }
                        >
                          <span>
                            #{index + 1}
                          </span>

                          <strong>
                            {player.name}
                          </strong>

                          <small>
                            {player.rating}
                          </small>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              <div className="tournament-history-meta">
                <div>
                  <span>Completed</span>

                  <strong>
                    {savedTournament.completedAt ||
                      "Unknown"}
                  </strong>
                </div>

                {savedTournament.mvp && (
                  <div>
                    <span>MVP Kills</span>

                    <strong>
                      {savedTournament.mvp.kills}
                    </strong>
                  </div>
                )}
              </div>

              <div className="tournament-history-actions">
                <button
                  type="button"
                  className="tournament-history-view"
                  onClick={() =>
                    viewTournamentReplay(
                      savedTournament
                    )
                  }
                >
                  View Bracket
                  <span>›</span>
                </button>

                <button
                  type="button"
                  className="tournament-history-delete"
                  onClick={() =>
                    deleteTournament(
                      savedTournament.id
                    )
                  }
                >
                  Delete
                </button>
              </div>
            </article>
          )
        )}
      </div>
    )}
  </section>
);
}

export default TournamentHistoryPage;