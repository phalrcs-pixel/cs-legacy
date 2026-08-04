function TournamentReplayPage({
  tournament,
  setPage,
  setSelectedSeries,
  setSeriesDetailsBackPage,
  backPage,
}) {
  if (!tournament) {
    return (
      <section className="tournament-replay-page">
        <button
          type="button"
          onClick={() =>
            setPage(
  backPage || "tournament-history"
)
          }
        >
          Back
        </button>

        <p>Tournament could not be found.</p>
      </section>
    );
  }

return (
  <section className="tournament-replay-page">
    <div className="tournament-replay-top-bar">
      <button
        type="button"
        className="tournament-replay-back"
        onClick={() =>
          setPage(
            backPage ||
              "tournament-history"
          )
        }
      >
        ← Back
      </button>
    </div>

    <header className="tournament-replay-hero">
      <span className="tournament-replay-label">
        TOURNAMENT REPLAY
      </span>

      <h1>{tournament.name}</h1>

      <p>
        Completed{" "}
        {tournament.completedAt ||
          ""}
      </p>
    </header>

    <section className="tournament-replay-champion">
      <span>🏆 CHAMPION</span>

      <strong>
        {tournament.champion?.name ||
          "Unknown"}
      </strong>

      <small>
        {tournament.name}
      </small>
    </section>

    {tournament.mvp && (
      <section className="tournament-replay-mvp">
        <div className="tournament-replay-mvp-icon">
          ⭐
        </div>

        <div className="tournament-replay-mvp-info">
          <span>
            TOURNAMENT MVP
          </span>

          <strong>
            {tournament.mvp.name}
          </strong>

          <small>
            {tournament.mvp.teamName ||
              ""}
          </small>
        </div>

        <div className="tournament-replay-mvp-rating">
          <strong>
            {tournament.mvp.rating ||
              ""}
          </strong>

          {tournament.mvp.rating && (
            <span>Rating</span>
          )}
        </div>
      </section>
    )}

    <section className="tournament-replay-bracket-section">
      <div className="tournament-replay-section-heading">
        <span>PLAYOFFS</span>
        <h2>Final Bracket</h2>
      </div>

      <div className="tournament-replay-bracket">
        {tournament.rounds.map(
          (round, roundIndex) => (
            <div
              className="tournament-replay-round"
              key={`${round.name}-${roundIndex}`}
            >
              <div className="tournament-replay-round-heading">
                <span>
                  ROUND {roundIndex + 1}
                </span>

                <h2>{round.name}</h2>
              </div>

              <div className="tournament-replay-round-matches">
                {round.matches.map(
                  (match, matchIndex) => (
                    <article
                      className="tournament-replay-series-card"
                      key={
                        match.id ||
                        `${roundIndex}-${matchIndex}`
                      }
                    >
                      <div className="tournament-replay-series-top">
                        <span>
                          Match {matchIndex + 1}
                        </span>

                        <span className="tournament-replay-status">
                          {match.status}
                        </span>
                      </div>

                      <div
                        className={
                          match.winner?.id ===
                          match.team1?.id
                            ? "tournament-replay-team winner"
                            : "tournament-replay-team"
                        }
                      >
                        <div>
                          {match.team1?.seed && (
                            <span className="tournament-replay-seed">
                              #
                              {
                                match.team1
                                  .seed
                              }
                            </span>
                          )}

                          <strong>
                            {match.team1?.name ||
                              "To Be Determined"}
                          </strong>
                        </div>

                        <strong className="tournament-replay-series-score">
                          {match.team1SeriesWins ??
                            0}
                        </strong>
                      </div>

                      <div className="tournament-replay-vs">
                        BO3
                      </div>

                      <div
                        className={
                          match.winner?.id ===
                          match.team2?.id
                            ? "tournament-replay-team winner"
                            : "tournament-replay-team"
                        }
                      >
                        <div>
                          {match.team2?.seed && (
                            <span className="tournament-replay-seed">
                              #
                              {
                                match.team2
                                  .seed
                              }
                            </span>
                          )}

                          <strong>
                            {match.team2?.name ||
                              "To Be Determined"}
                          </strong>
                        </div>

                        <strong className="tournament-replay-series-score">
                          {match.team2SeriesWins ??
                            0}
                        </strong>
                      </div>

                      {(match.games || [])
                        .length > 0 && (
                        <div className="tournament-replay-maps">
                          {(match.games || []).map(
                            (game) => (
                              <div
                                className="tournament-replay-map"
                                key={
                                  game.completedMatchId ||
                                  game.gameNumber
                                }
                              >
                                <div>
                                  <strong>
                                    Map{" "}
                                    {
                                      game.gameNumber
                                    }
                                  </strong>

                                  <span>
                                    {game.map ||
                                      "Map"}
                                  </span>
                                </div>

                                <div className="tournament-replay-map-score">
                                  <strong>
                                    {
                                      game.team1Score
                                    }
                                    -
                                    {
                                      game.team2Score
                                    }
                                  </strong>

                                  <span>
                                    {game.winner}
                                  </span>
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {match.status ===
                        "Completed" && (
                        <div className="tournament-replay-series-footer">
                          <div>
                            <span>
                              SERIES WINNER
                            </span>

                            <strong>
                              {match.winner?.name}
                            </strong>
                          </div>

                          <button
                            type="button"
                            className="tournament-replay-details-button"
                            onClick={() => {
                              setSelectedSeries({
                                ...match,
                                roundName:
                                  round.name,
                                matchNumber:
                                  matchIndex +
                                  1,
                              });

                              setSeriesDetailsBackPage(
                                "tournament-replay"
                              );

                              setPage(
                                "series-details"
                              );
                            }}
                          >
                            View Series Details
                            <span>›</span>
                          </button>
                        </div>
                      )}
                    </article>
                  )
                )}
              </div>
            </div>
          )
        )}
      </div>
    </section>
  </section>
);
}

export default TournamentReplayPage;