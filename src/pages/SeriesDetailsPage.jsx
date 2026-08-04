import {
  Fragment,
  useState,
} from "react";

import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function TeamStatsTable({
  teamName,
  players,
  openPlayerName,
  togglePlayerDetails,
  getPlayerTotals,
  getPlayerMapStats,
  getRatingClass,
  mvpPlayerName,
}) {
return (
  <section className="series-team-section">
    <div className="series-section-heading">
      <span>TEAM PERFORMANCE</span>
      <h2>{teamName}</h2>
    </div>

    <div className="series-team-card">
      {players.map((player, index) => {
        const totals =
          getPlayerTotals(player.name);

        const mapStats =
          getPlayerMapStats(player.name);

        const isOpen =
          openPlayerName === player.name;

        const isMvp =
          player.name === mvpPlayerName;

        return (
          <div
            className={`series-player ${
              isMvp ? "series-player-mvp" : ""
            }`}
            key={player.name}
          >
            <button
              type="button"
              className="series-player-main"
              onClick={() =>
                togglePlayerDetails(
                  player.name
                )
              }
            >
              <div className="series-player-rank">
                {index + 1}
              </div>

              <div className="series-player-info">
                <div className="series-player-name">
                  <strong>
                    {player.name}
                  </strong>

                  {isMvp && (
                    <span className="series-mvp-badge">
                      MVP
                    </span>
                  )}
                </div>

                <span>
                  {totals.totalKills} K
                  {" • "}
                  {totals.totalAssists} A
                  {" • "}
                  {totals.totalDeaths} D
                </span>
              </div>

              <div className="series-player-rating">
                <strong
                  className={getRatingClass(
                    totals.playerRating
                  )}
                >
                  {totals.playerRating}
                </strong>

                <span>Rating</span>
              </div>

              <span className="series-player-arrow">
                {isOpen ? "⌃" : "⌄"}
              </span>
            </button>

            {isOpen && (
              <div className="series-player-details">
                <div className="series-detail-grid">
                  <div>
                    <strong>
                      {totals.averageAdr}
                    </strong>
                    <span>ADR</span>
                  </div>

                  <div>
                    <strong>
                      {totals.kdRatio}
                    </strong>
                    <span>K/D</span>
                  </div>

                  <div>
                    <strong>
                      {totals.kasPercentage}%
                    </strong>
                    <span>KAS</span>
                  </div>

                  <div>
                    <strong>
                      {totals.mapsPlayed}
                    </strong>
                    <span>Maps</span>
                  </div>
                </div>

                <div className="series-multikill-section">
                  <span className="series-detail-label">
                    MULTI-KILL ROUNDS
                  </span>

                  <div className="series-multikills">
                    <div>
                      <strong>
                        {totals.twoKillRounds}
                      </strong>
                      <span>2K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.threeKillRounds}
                      </strong>
                      <span>3K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.fourKillRounds}
                      </strong>
                      <span>4K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.fiveKillRounds}
                      </strong>
                      <span>5K</span>
                    </div>
                  </div>
                </div>

                <div className="series-map-performance">
                  <span className="series-detail-label">
                    MAP PERFORMANCE
                  </span>

                  {mapStats.map((map) => (
                    <div
                      className="series-player-map"
                      key={map.matchId}
                    >
                      <div className="series-player-map-name">
                        <strong>
                          Map {map.gameNumber}
                        </strong>

                        <span>
                          {map.mapName}
                        </span>
                      </div>

                      <div>
                        <strong>
                          {map.totalKills}
                        </strong>
                        <span>K</span>
                      </div>

                      <div>
                        <strong>
                          {map.adr}
                        </strong>
                        <span>ADR</span>
                      </div>

                      <div>
                        <strong
                          className={getRatingClass(
                            map.playerRating
                          )}
                        >
                          {map.playerRating}
                        </strong>
                        <span>RTG</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  </section>
);
}

function SeriesDetailsPage({
  selectedSeries,
  matchHistory,
  setPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
  backPage,
}) {
  const [
    openPlayerName,
    setOpenPlayerName,
  ] = useState(null);

  function togglePlayerDetails(playerName) {
    setOpenPlayerName((previousName) =>
      previousName === playerName
        ? null
        : playerName
    );
  }

function viewMapSummary(game) {
  const savedMatch = matchHistory.find(
    (historyMatch) =>
      historyMatch.id ===
      game.completedMatchId
  );

  if (!savedMatch) {
    window.alert(
      "The match summary for this map could not be found."
    );

    return;
  }

  setSelectedHistoryMatch({
    ...savedMatch.match,
    completedAt: savedMatch.completedAt,
  });

  setSummaryBackPage("series-details");
  setPage("history-summary");
}

  if (!selectedSeries) {
    return (
      <section>
        <button
          type="button"
          onClick={() =>
  setPage(backPage || "tournament")
}
        >
          Back to Tournament
        </button>

        <h1>Series Details</h1>
        <p>No series was selected.</p>
      </section>
    );
  }

  const seriesGames =
    selectedSeries.games || [];

  const seriesMatches = seriesGames
    .map((game) =>
      matchHistory.find(
        (savedMatch) =>
          savedMatch.id ===
          game.completedMatchId
      )
    )
    .filter(Boolean);

  if (seriesMatches.length === 0) {
    return (
      <section>
        <button
          type="button"
          onClick={() =>
  setPage(backPage || "tournament")
}
        >
          Back to Tournament
        </button>

        <h1>Series Details</h1>

        <p>
          Match statistics are not available
          for this series.
        </p>
      </section>
    );
  }

  const firstMatch =
    seriesMatches[0].match;

const team1Name =
  selectedSeries.team1?.name ||
  firstMatch.teams[0].name;

const team2Name =
  selectedSeries.team2?.name ||
  firstMatch.teams[1].name;

  function getSeriesPlayers(teamName) {
    const playerNames = new Set();

    seriesMatches.forEach((savedMatch) => {
      const currentMatch =
        savedMatch.match;

      const matchingTeam =
        currentMatch.teams.find(
          (team) =>
            team.name === teamName
        );

      if (!matchingTeam) {
        return;
      }

      currentMatch.players.forEach(
        (player) => {
          if (
            player.teamId === matchingTeam.id
          ) {
            playerNames.add(player.name);
          }
        }
      );
    });

    return Array.from(playerNames).map(
      (playerName) => ({
        name: playerName,
        teamName,
      })
    );
  }

  const team1Players =
    getSeriesPlayers(team1Name);

  const team2Players =
    getSeriesPlayers(team2Name);

function getPlayerTotals(playerName) {
  const combinedStats = {
    totalKills: 0,
    totalAssists: 0,
    totalDeaths: 0,
    kasRounds: 0,
    twoKillRounds: 0,
    threeKillRounds: 0,
    fourKillRounds: 0,
    fiveKillRounds: 0,
    roundsPlayed: 0,
  };

  let totalAdr = 0;
  let mapsPlayed = 0;

  seriesMatches.forEach(
    (savedMatch) => {
      const currentMatch =
        savedMatch.match;

      const player =
        currentMatch.players.find(
          (currentPlayer) =>
            currentPlayer.name ===
            playerName
        );

      if (!player) {
        return;
      }

      const mapStats =
        calculatePlayerStats(
          currentMatch,
          player
        );

      combinedStats.totalKills +=
        mapStats.totalKills;

      combinedStats.totalAssists +=
        mapStats.totalAssists;

      combinedStats.totalDeaths +=
        mapStats.totalDeaths;

      combinedStats.kasRounds +=
        mapStats.kasRounds;

      combinedStats.twoKillRounds +=
        mapStats.twoKillRounds;

      combinedStats.threeKillRounds +=
        mapStats.threeKillRounds;

      combinedStats.fourKillRounds +=
        mapStats.fourKillRounds;

      combinedStats.fiveKillRounds +=
        mapStats.fiveKillRounds;

      combinedStats.roundsPlayed +=
        mapStats.roundsPlayed;

      totalAdr +=
        Number(player.adr) || 0;

      mapsPlayed += 1;
    }
  );

  const averageAdr =
    mapsPlayed === 0
      ? "0.0"
      : (
          totalAdr / mapsPlayed
        ).toFixed(1);

  return finalizePlayerStats(
    combinedStats,
    averageAdr,
    mapsPlayed
  );
}

function getPlayerMapStats(playerName) {
  return seriesMatches
    .map((savedMatch, index) => {
      const currentMatch =
        savedMatch.match;

      const player =
        currentMatch.players.find(
          (currentPlayer) =>
            currentPlayer.name ===
            playerName
        );

      if (!player) {
        return null;
      }

      const game = seriesGames.find(
        (seriesGame) =>
          seriesGame.completedMatchId ===
          savedMatch.id
      );

      const adr =
        Number(player.adr) || 0;

      const rawStats =
        calculatePlayerStats(
          currentMatch,
          player
        );

      const finalizedStats =
        finalizePlayerStats(
          rawStats,
          adr.toFixed(1),
          1
        );

      return {
        matchId: savedMatch.id,

        mapName:
          game?.map ||
          currentMatch.map ||
          `Map ${index + 1}`,

        gameNumber:
          game?.gameNumber ||
          index + 1,

        totalKills:
          finalizedStats.totalKills,

        totalAssists:
          finalizedStats.totalAssists,

        totalDeaths:
          finalizedStats.totalDeaths,

        adr:
          finalizedStats.averageAdr,

        kasPercentage:
          finalizedStats.kasPercentage,

        playerRating:
          finalizedStats.playerRating,
      };
    })
    .filter(Boolean);
}

  function sortPlayersByRating(players) {
    return [...players].sort(
      (playerA, playerB) => {
        const ratingA =
          getPlayerTotals(
            playerA.name
          ).playerRating;

        const ratingB =
          getPlayerTotals(
            playerB.name
          ).playerRating;

        if (ratingA === "N/A") {
          return 1;
        }

        if (ratingB === "N/A") {
          return -1;
        }

        return (
          Number(ratingB) -
          Number(ratingA)
        );
      }
    );
  }

  function getRatingClass(rating) {
    if (rating === "N/A") {
      return "rating-none";
    }

    const numberRating =
      Number(rating);

    if (numberRating >= 1.2) {
      return "rating-high";
    }

    if (numberRating >= 1.0) {
      return "rating-average";
    }

    return "rating-low";
  }

  const sortedTeam1Players =
    sortPlayersByRating(team1Players);

  const sortedTeam2Players =
    sortPlayersByRating(team2Players);

  const allPlayers = [
    ...team1Players,
    ...team2Players,
  ];

  let mvpPlayerName = null;
  let highestRating = -Infinity;

  allPlayers.forEach((player) => {
    const totals =
      getPlayerTotals(player.name);

    if (
      totals.playerRating !== "N/A" &&
      Number(totals.playerRating) >
        highestRating
    ) {
      highestRating = Number(
        totals.playerRating
      );

      mvpPlayerName = player.name;
    }
  });

return (
  <section className="series-details-page">
    <div className="series-details-top-bar">
      <button
        type="button"
        className="series-details-back"
        onClick={() =>
          setPage(
            backPage || "tournament"
          )
        }
      >
        ← Back
      </button>
    </div>

    <header className="series-details-hero">
      <span className="series-details-label">
        CS LEGACY
      </span>

      <h1>Series Details</h1>

      <p>
        {selectedSeries.roundName ||
          "Tournament Series"}

        {selectedSeries.matchNumber
          ? ` • Match ${selectedSeries.matchNumber}`
          : ""}
      </p>
    </header>

    <section className="series-score-card">
      <span className="series-score-label">
        FINAL SERIES SCORE
      </span>

      <div className="series-scoreboard">
        <div className="series-score-team">
          <strong>{team1Name}</strong>

          <span>
            {selectedSeries.team1SeriesWins ||
              0}
          </span>
        </div>

        <div className="series-score-divider">
          <span>BO3</span>
        </div>

        <div className="series-score-team">
          <span>
            {selectedSeries.team2SeriesWins ||
              0}
          </span>

          <strong>{team2Name}</strong>
        </div>
      </div>

      {selectedSeries.winner && (
        <div className="series-winner-banner">
          <span>🏆</span>

          <strong>
            {selectedSeries.winner.name}
          </strong>

          <span>wins the series</span>
        </div>
      )}

      <div className="series-score-footer">
        {seriesMatches.length} maps played
      </div>
    </section>

    <section className="series-maps-section">
      <div className="series-section-heading">
        <span>MAP RESULTS</span>
        <h2>Series Breakdown</h2>
      </div>

      <div className="series-map-list">
        {seriesGames.map(
          (game, index) => (
            <button
              type="button"
              className="series-map-card"
              key={
                game.completedMatchId ||
                index
              }
              onClick={() =>
                viewMapSummary(game)
              }
            >
              <div className="series-map-number">
                {game.gameNumber}
              </div>

              <div className="series-map-main">
                <div className="series-map-heading">
                  <strong>
                    {game.map ||
                      "Unknown Map"}
                  </strong>

                  <span>
                    {game.winner}
                  </span>
                </div>

                <div className="series-map-score">
                  <span>
                    {team1Name}
                  </span>

                  <strong>
                    {game.team1Score}
                    {" - "}
                    {game.team2Score}
                  </strong>

                  <span>
                    {team2Name}
                  </span>
                </div>
              </div>

              <span className="series-map-arrow">
                ›
              </span>
            </button>
          )
        )}
      </div>
    </section>

    {mvpPlayerName && (
      <section className="series-mvp-section">
        <div className="series-section-heading">
          <span>SERIES AWARD</span>
          <h2>Series MVP</h2>
        </div>

        <div className="series-mvp-card">
          <span className="series-mvp-icon">
            ★
          </span>

          <div>
            <strong>
              {mvpPlayerName}
            </strong>

            <span>
              Highest rated player
              across the series
            </span>
          </div>

          <strong
            className={getRatingClass(
              highestRating
            )}
          >
            {highestRating.toFixed(2)}
          </strong>
        </div>
      </section>
    )}

    <TeamStatsTable
      teamName={team1Name}
      players={sortedTeam1Players}
      openPlayerName={openPlayerName}
      togglePlayerDetails={
        togglePlayerDetails
      }
      getPlayerTotals={
        getPlayerTotals
      }
      getPlayerMapStats={
        getPlayerMapStats
      }
      getRatingClass={
        getRatingClass
      }
      mvpPlayerName={
        mvpPlayerName
      }
    />

    <TeamStatsTable
      teamName={team2Name}
      players={sortedTeam2Players}
      openPlayerName={openPlayerName}
      togglePlayerDetails={
        togglePlayerDetails
      }
      getPlayerTotals={
        getPlayerTotals
      }
      getPlayerMapStats={
        getPlayerMapStats
      }
      getRatingClass={
        getRatingClass
      }
      mvpPlayerName={
        mvpPlayerName
      }
    />
  </section>
);
}

export default SeriesDetailsPage;