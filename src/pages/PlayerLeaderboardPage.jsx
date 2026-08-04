import { useState } from "react";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function PlayerLeaderboardPage({
  matchHistory,
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
}) {

const [sortBy, setSortBy] = useState("rating");

const [searchTerm, setSearchTerm] = useState("");

  const playerTotals = {};

  matchHistory.forEach((savedMatch) => {
    const completedMatch = savedMatch.match;

    if (
      !completedMatch ||
      !completedMatch.players ||
      !completedMatch.rounds
    ) {
      return;
    }

    let matchMvpId = null;
    let highestMatchRating = -Infinity;

completedMatch.players.forEach((player) => {
  const rawStats = calculatePlayerStats(
    completedMatch,
    player
  );

  const finalStats = finalizePlayerStats(
    rawStats,
    Number(player.adr) || 0,
    1
  );

  const rating =
    finalStats.playerRating === "N/A"
      ? null
      : Number(finalStats.playerRating);

  if (
    rating !== null &&
    rating > highestMatchRating
  ) {
    highestMatchRating = rating;
    matchMvpId = player.id;
  }
});

    completedMatch.players.forEach((player) => {
      const playerKey =
        player.name.trim().toLowerCase();

      if (!playerTotals[playerKey]) {
        playerTotals[playerKey] = {
          name: player.name,
          matches: 0,
          kills: 0,
          assists: 0,
          deaths: 0,
          adrTotal: 0,
          adrMatches: 0,
          ratingTotal: 0,
          ratingMatches: 0,
          mvps: 0,
        };
      }

      const totals = playerTotals[playerKey];

      totals.matches += 1;

const rawStats = calculatePlayerStats(
  completedMatch,
  player
);

totals.kills += rawStats.totalKills;
totals.assists += rawStats.totalAssists;
totals.deaths += rawStats.totalDeaths;

      if (
        player.adr !== "" &&
        player.adr !== null &&
        player.adr !== undefined
      ) {
        totals.adrTotal +=
          Number(player.adr) || 0;

        totals.adrMatches += 1;
      }

const finalStats = finalizePlayerStats(
  rawStats,
  Number(player.adr) || 0,
  1
);

if (finalStats.playerRating !== "N/A") {
  totals.ratingTotal += Number(
    finalStats.playerRating
  );

  totals.ratingMatches += 1;
}

      if (player.id === matchMvpId) {
        totals.mvps += 1;
      }
    });
  });

  const leaderboard = Object.values(
    playerTotals
  )
    .map((player) => {
      let kdRatio = 0;

      if (player.deaths === 0) {
        kdRatio = player.kills;
      } else {
        kdRatio =
          player.kills / player.deaths;
      }

      const averageAdr =
        player.adrMatches === 0
          ? 0
          : player.adrTotal /
            player.adrMatches;

      const averageRating =
        player.ratingMatches === 0
          ? 0
          : player.ratingTotal /
            player.ratingMatches;

      return {
        ...player,
        kdRatio,
        averageAdr,
        averageRating,
      };
    })
.sort((playerA, playerB) => {
  if (sortBy === "kills") {
    return playerB.kills - playerA.kills;
  }

  if (sortBy === "assists") {
    return playerB.assists - playerA.assists;
  }

  if (sortBy === "deaths") {
    return playerA.deaths - playerB.deaths;
  }

  if (sortBy === "kd") {
    return playerB.kdRatio - playerA.kdRatio;
  }

  if (sortBy === "adr") {
    return playerB.averageAdr - playerA.averageAdr;
  }

  if (sortBy === "matches") {
    return playerB.matches - playerA.matches;
  }

  if (sortBy === "mvps") {
    return playerB.mvps - playerA.mvps;
  }

  return (
    playerB.averageRating -
    playerA.averageRating
  );
});

const filteredLeaderboard = leaderboard.filter(
  (player) =>
    player.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
);


return (
  <section className="player-leaderboard-page">
    <div className="leaderboard-top-bar">
      <button
        type="button"
        className="leaderboard-back-button"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>
    </div>

    <header className="leaderboard-hero">
      <span className="leaderboard-label">
        CS LEGACY
      </span>

      <h1>Player Leaderboard</h1>

      <p>
        Compare the best performers across
        your match history.
      </p>
    </header>

    <div className="leaderboard-filter-card">
      <div className="leaderboard-control-group">
        <label
          htmlFor="leaderboard-sort"
        >
          Sort by
        </label>

        <select
          id="leaderboard-sort"
          className="leaderboard-sort"
          value={sortBy}
          onChange={(event) =>
            setSortBy(
              event.target.value
            )
          }
        >
          <option value="rating">
            Average Rating
          </option>

          <option value="kills">
            Kills
          </option>

          <option value="assists">
            Assists
          </option>

          <option value="deaths">
            Fewest Deaths
          </option>

          <option value="kd">
            K/D Ratio
          </option>

          <option value="adr">
            Average ADR
          </option>

          <option value="matches">
            Matches Played
          </option>

          <option value="mvps">
            MVPs
          </option>
        </select>
      </div>

      <div className="leaderboard-control-group">
        <label
          htmlFor="player-search"
        >
          Search player
        </label>

        <input
          id="player-search"
          className="leaderboard-search-input"
          type="text"
          placeholder="Search by player name..."
          value={searchTerm}
          onChange={(event) =>
            setSearchTerm(
              event.target.value
            )
          }
        />
      </div>
    </div>

    {leaderboard.length === 0 ? (
      <div className="leaderboard-empty">
        <strong>
          No leaderboard yet
        </strong>

        <p>
          Complete some matches to begin
          ranking players.
        </p>
      </div>
    ) : filteredLeaderboard.length === 0 ? (
      <div className="leaderboard-empty">
        No players match your search.
      </div>
    ) : (
      <>
        {searchTerm === "" &&
          filteredLeaderboard.length >
            0 && (
            <section className="leaderboard-podium-section">
              <div className="leaderboard-section-heading">
                <span>TOP PERFORMERS</span>
                <h2>Leaderboard Podium</h2>
              </div>

              <div className="leaderboard-podium">
                {filteredLeaderboard
                  .slice(0, 3)
                  .map(
                    (player, index) => (
                      <button
                        type="button"
                        className={`leaderboard-podium-card rank-${index + 1}`}
                        key={
                          player.name
                        }
                        onClick={() => {
                          setSelectedPlayerName(
                            player.name
                          );

                          setPlayerProfileBackPage(
                            "leaderboard"
                          );

                          setPage(
                            "player-profile"
                          );
                        }}
                      >
                        <span className="leaderboard-podium-rank">
                          {index === 0
                            ? "🥇"
                            : index === 1
                              ? "🥈"
                              : "🥉"}
                        </span>

                        <strong className="leaderboard-podium-name">
                          {player.name}
                        </strong>

                        <span className="leaderboard-podium-rating">
                          {player.averageRating.toFixed(
                            2
                          )}
                        </span>

                        <span className="leaderboard-podium-label">
                          Rating
                        </span>

                        <div className="leaderboard-podium-stats">
                          <div>
                            <strong>
                              {
                                player.kills
                              }
                            </strong>
                            <span>K</span>
                          </div>

                          <div>
                            <strong>
                              {player.kdRatio.toFixed(
                                2
                              )}
                            </strong>
                            <span>K/D</span>
                          </div>

                          <div>
                            <strong>
                              {player.averageAdr.toFixed(
                                1
                              )}
                            </strong>
                            <span>ADR</span>
                          </div>
                        </div>
                      </button>
                    )
                  )}
              </div>
            </section>
          )}

        <section className="leaderboard-ranking-section">
          <div className="leaderboard-section-heading">
            <span>RANKINGS</span>

            <h2>
              {searchTerm
                ? "Search Results"
                : "All Players"}
            </h2>
          </div>

          <div className="player-ranking-list">
            {filteredLeaderboard.map(
              (player, index) => (
                <button
                  type="button"
                  className="player-ranking-card"
                  key={player.name}
                  onClick={() => {
                    setSelectedPlayerName(
                      player.name
                    );

                    setPlayerProfileBackPage(
                      "leaderboard"
                    );

                    setPage(
                      "player-profile"
                    );
                  }}
                >
                  <div className="player-ranking-position">
                    {index + 1}
                  </div>

                  <div className="player-ranking-main">
                    <strong>
                      {player.name}
                    </strong>

                    <span>
                      {player.matches} matches
                      {" • "}
                      {player.mvps} MVP
                      {player.mvps === 1
                        ? ""
                        : "s"}
                    </span>
                  </div>

                  <div className="player-ranking-rating">
                    <strong>
                      {player.averageRating.toFixed(
                        2
                      )}
                    </strong>

                    <span>Rating</span>
                  </div>

                  <span className="player-ranking-arrow">
                    ›
                  </span>
                </button>
              )
            )}
          </div>
        </section>

        <section className="leaderboard-full-stats">
          <div className="leaderboard-section-heading">
            <span>FULL STATS</span>
            <h2>Detailed Statistics</h2>
          </div>

          <div className="table-container">
            <table className="summary-table leaderboard-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Matches</th>
                  <th>K</th>
                  <th>A</th>
                  <th>D</th>
                  <th>K/D</th>
                  <th>ADR</th>
                  <th>Rating</th>
                  <th>MVPs</th>
                </tr>
              </thead>

              <tbody>
                {filteredLeaderboard.map(
                  (player, index) => (
                    <tr
                      key={
                        player.name
                      }
                    >
                      <td>
                        {index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => {
                            setSelectedPlayerName(
                              player.name
                            );

                            setPlayerProfileBackPage(
                              "leaderboard"
                            );

                            setPage(
                              "player-profile"
                            );
                          }}
                        >
                          {player.name}
                        </button>
                      </td>

                      <td>
                        {
                          player.matches
                        }
                      </td>

                      <td>
                        {player.kills}
                      </td>

                      <td>
                        {
                          player.assists
                        }
                      </td>

                      <td>
                        {
                          player.deaths
                        }
                      </td>

                      <td>
                        {player.kdRatio.toFixed(
                          2
                        )}
                      </td>

                      <td>
                        {player.averageAdr.toFixed(
                          1
                        )}
                      </td>

                      <td>
                        {player.averageRating.toFixed(
                          2
                        )}
                      </td>

                      <td>
                        {player.mvps}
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

export default PlayerLeaderboardPage;