import { LinkRow, TeamLink } from "../components/SiteLinks.jsx";
import RatingScaleNote from "../components/RatingScaleNote.jsx";
import { useState } from "react";
import { buildPlayerCareerLeaderboard } from "../utils/playerCareerStats.js";
import { buildSeasonSnapshot } from "../utils/seasonEngine.js";
import { filterMatchesByStageScope } from "../utils/statScopes.js";
import {
  decoratePlayerIdentity,
  getPlayerDisplayName,
  getPlayerVersionLabel,
} from "../utils/playerIdentity.js";

function PlayerLeaderboardPage({
  matchHistory,
  playerDatabase = [],
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  seasonStore,
  tournamentHistory = [],
  publicView = false,
}) {

const [sortBy, setSortBy] = useState("rating");
const [scope, setScope] = useState("all-time");
const [stageScope, setStageScope] = useState("overall");

const [searchTerm, setSearchTerm] = useState("");
const [showAll, setShowAll] = useState(false);

  const selectedSeason = (seasonStore?.seasons || []).find((season) => season.id === scope);
  const scopedMatches = selectedSeason
    ? buildSeasonSnapshot(selectedSeason, tournamentHistory, matchHistory).matches
    : matchHistory;
  const stageFilteredMatches = filterMatchesByStageScope(scopedMatches, stageScope);
  const sourceLeaderboard = stageScope === "overall" && selectedSeason?.status === "Completed" && selectedSeason.finalSnapshot?.playerLeaderboard
    ? selectedSeason.finalSnapshot.playerLeaderboard
    : buildPlayerCareerLeaderboard(stageFilteredMatches);

  const leaderboard = sourceLeaderboard
    .map((player) => decoratePlayerIdentity(player, playerDatabase, player.teamName))
    .sort((playerA, playerB) => {
      if (sortBy === "kills") return playerB.kills - playerA.kills;
      if (sortBy === "assists") return playerB.assists - playerA.assists;
      if (sortBy === "deaths") return playerA.deaths - playerB.deaths;
      if (sortBy === "kd") return playerB.kdRatio - playerA.kdRatio;
      if (sortBy === "adr") return playerB.averageAdr - playerA.averageAdr;
      if (sortBy === "matches") return playerB.matches - playerA.matches;
      if (sortBy === "mvps") return playerB.mvps - playerA.mvps;
      if (sortBy === "kast") return playerB.kast - playerA.kast;
      if (sortBy === "openings") return playerB.openingKills - playerA.openingKills;
      if (sortBy === "openingSuccess") return playerB.openingSuccess - playerA.openingSuccess;
      if (sortBy === "trades") return playerB.tradeKills - playerA.tradeKills;
      if (sortBy === "clutches") return playerB.clutchesWon - playerA.clutchesWon;
      if (sortBy === "aces") return playerB.aces - playerA.aces;
      return playerB.averageRating - playerA.averageRating;
    });

const filteredLeaderboard = leaderboard.filter(
  (player) => {
    const searchable = [
      player.name,
      getPlayerDisplayName(player),
      getPlayerVersionLabel(player, player.teamName),
      player.teamName,
    ].join(" ").toLowerCase();
    return searchable.includes(searchTerm.toLowerCase());
  }
);
const displayedLeaderboard = publicView && !searchTerm && !showAll
  ? filteredLeaderboard.slice(0, 20)
  : filteredLeaderboard;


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
        all-time history, seasons, and tournament stages.
      </p>
      {scope === "all-time" && <RatingScaleNote />}
    </header>

    <div className="leaderboard-filter-card">
      <div className="leaderboard-control-group">
        <label htmlFor="leaderboard-scope">Stats scope</label>
        <select id="leaderboard-scope" className="leaderboard-sort" value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="all-time">All-Time</option>
          {(seasonStore?.seasons || []).map((season) => <option key={season.id} value={season.id}>{season.name}{season.status === "Completed" ? "" : " (Active)"}</option>)}
        </select>
      </div>
      <div className="leaderboard-control-group">
        <label htmlFor="leaderboard-stage-scope">Tournament stage</label>
        <select id="leaderboard-stage-scope" className="leaderboard-sort" value={stageScope} onChange={(event) => setStageScope(event.target.value)}>
          <option value="overall">Overall</option>
          <option value="groups">Group Stage</option>
          <option value="playoffs">Playoffs</option>
        </select>
      </div>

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

          <option value="mvps">MVPs</option>
          <option value="kast">KAST</option>
          <option value="openings">Opening Kills</option>
          <option value="openingSuccess">Opening Success %</option>
          <option value="trades">Trade Kills</option>
          <option value="clutches">Clutches</option>
          <option value="aces">Aces</option>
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
                          {getPlayerDisplayName(player)}
                        </strong>

                        <span className="player-era-label">
                          {getPlayerVersionLabel(player, player.teamName)}
                        </span>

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
            {displayedLeaderboard.map(
              (player, index) => (
                <LinkRow
                  label={`Open ${getPlayerDisplayName(player)}`}
                  className="player-ranking-card"
                  key={player.name}
                  onOpen={() => {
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
                      {getPlayerDisplayName(player)}
                    </strong>

                    <span>
                      <TeamLink name={player.teamName}>{getPlayerVersionLabel(player, player.teamName)}</TeamLink>
                      {" • "}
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
                </LinkRow>
              )
            )}
          </div>
          {publicView && !searchTerm && filteredLeaderboard.length > 20 && (
            <button type="button" className="public-show-all-v27" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "Show Top 20" : `Show all ${filteredLeaderboard.length} players`}
            </button>
          )}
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
                  <th>KAST</th>
                  <th>OP K-D</th>
                  <th>OP %</th>
                  <th>Trades</th>
                  <th>Clutches</th>
                  <th>4K</th>
                  <th>Aces</th>
                  <th>Rating</th>
                  <th>MVPs</th>
                </tr>
              </thead>

              <tbody>
                {displayedLeaderboard.map(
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
                          <span>{getPlayerDisplayName(player)}</span>
                        </button>
                        <small className="player-link-team"><TeamLink name={player.teamName}>{getPlayerVersionLabel(player, player.teamName)}</TeamLink></small>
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

                      <td>{player.averageAdr.toFixed(1)}</td>
                      <td>{player.kast.toFixed(1)}%</td>
                      <td>{player.openingKills}-{player.openingDeaths}</td>
                      <td>{player.openingSuccess.toFixed(1)}%</td>
                      <td>{player.tradeKills}</td>
                      <td>{player.clutchesWon}</td>
                      <td>{player.fourKillRounds}</td>
                      <td>{player.aces}</td>
                      <td>{player.averageRating.toFixed(2)}</td>
                      <td>{player.mvps}</td>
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
