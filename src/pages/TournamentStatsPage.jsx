import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function TournamentStatsPage({
  tournament,
  matchHistory,
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
}) {
  const tournamentMatches =
    matchHistory.filter(
      (savedMatch) =>
        savedMatch.tournamentId ===
        tournament.id
    );

  const playerTotals = {};

  tournamentMatches.forEach(
    (savedMatch) => {
      const match = savedMatch.match;

      if (!match) {
        return;
      }

      match.players.forEach((player) => {
        const playerKey =
          player.masterPlayerId ||
          player.name.toLowerCase();

        const teamName =
          match.teams.find(
            (team) =>
              team.id === player.teamId
          )?.name || "";

        if (!playerTotals[playerKey]) {
          playerTotals[playerKey] = {
            id: playerKey,
            name: player.name,
            teamName,
            maps: 0,
            kills: 0,
            assists: 0,
            deaths: 0,
            totalAdr: 0,
            totalRating: 0,
          };
        }

        const rawStats =
          calculatePlayerStats(
            match,
            player
          );

        const finalStats =
          finalizePlayerStats(
            rawStats,
            Number(player.adr) || 0,
            1
          );

        const rating =
          finalStats.playerRating === "N/A"
            ? 0
            : Number(
                finalStats.playerRating
              );

        playerTotals[playerKey].maps += 1;

        playerTotals[playerKey].kills +=
          rawStats.totalKills;

        playerTotals[playerKey].assists +=
          rawStats.totalAssists;

        playerTotals[playerKey].deaths +=
          rawStats.totalDeaths;

        playerTotals[playerKey].totalAdr +=
          Number(player.adr) || 0;

        playerTotals[playerKey].totalRating +=
          rating;
      });
    }
  );

  const players =
    Object.values(playerTotals)
      .map((player) => {
        const averageRating =
          player.maps === 0
            ? 0
            : player.totalRating /
              player.maps;

        const averageAdr =
          player.maps === 0
            ? 0
            : player.totalAdr /
              player.maps;

        const kd =
          player.deaths === 0
            ? player.kills
            : player.kills /
              player.deaths;

        return {
          ...player,
          rating:
            averageRating.toFixed(2),
          adr:
            averageAdr.toFixed(1),
          kd: kd.toFixed(2),
        };
      })
      .sort((playerA, playerB) => {
        if (
          Number(playerB.rating) !==
          Number(playerA.rating)
        ) {
          return (
            Number(playerB.rating) -
            Number(playerA.rating)
          );
        }

        return (
          playerB.kills -
          playerA.kills
        );
      });

  const tournamentMvp =
    players[0] || null;

  const allStarTeam =
    players.slice(0, 5);

  function openPlayer(player) {
    setSelectedPlayerName(
      player.name
    );

    setPlayerProfileBackPage(
      "tournament-stats"
    );

    setPage("player-profile");
  }

return (
  <section className="tournament-stats-page">
    <div className="tournament-stats-top-bar">
      <button
        type="button"
        className="tournament-stats-back"
        onClick={() =>
          setPage("tournament")
        }
      >
        ← Tournament
      </button>
    </div>

    <header className="tournament-stats-hero">
      <span className="tournament-stats-label">
        TOURNAMENT STATISTICS
      </span>

      <h1>{tournament.name}</h1>

      <p>
        Player performance, awards, and
        tournament leaders.
      </p>
    </header>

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
              {tournamentMvp.name}
            </button>

            <span className="tournament-stats-mvp-team">
              {tournamentMvp.teamName}
            </span>

            <div className="tournament-stats-mvp-rating">
              {tournamentMvp.rating}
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
          </div>

          <div className="tournament-all-star-list">
            {allStarTeam.map(
              (player, index) => (
                <button
                  type="button"
                  className={
                    index === 0
                      ? "tournament-all-star-card first"
                      : "tournament-all-star-card"
                  }
                  key={player.id}
                  onClick={() =>
                    openPlayer(player)
                  }
                >
                  <div className="tournament-all-star-rank">
                    {index + 1}
                  </div>

                  <div className="tournament-all-star-info">
                    <strong>
                      {player.name}
                    </strong>

                    <span>
                      {player.teamName}
                    </span>
                  </div>

                  <div className="tournament-all-star-rating">
                    <strong>
                      {player.rating}
                    </strong>

                    <span>Rating</span>
                  </div>

                  <span className="tournament-all-star-arrow">
                    ›
                  </span>
                </button>
              )
            )}
          </div>
        </section>

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>RANKINGS</span>
            <h2>Player Statistics</h2>
          </div>

          <div className="tournament-player-ranking-list">
            {players.map(
              (player, index) => (
                <button
                  type="button"
                  className="tournament-player-ranking-card"
                  key={player.id}
                  onClick={() =>
                    openPlayer(player)
                  }
                >
                  <div className="tournament-player-rank">
                    {index + 1}
                  </div>

                  <div className="tournament-player-main">
                    <strong>
                      {player.name}
                    </strong>

                    <span>
                      {player.teamName}
                      {" • "}
                      {player.maps} maps
                    </span>
                  </div>

                  <div className="tournament-player-rating">
                    <strong>
                      {player.rating}
                    </strong>

                    <span>Rating</span>
                  </div>

                  <span className="tournament-player-arrow">
                    ›
                  </span>
                </button>
              )
            )}
          </div>
        </section>

        <section className="tournament-stats-section">
          <div className="tournament-stats-section-heading">
            <span>FULL STATS</span>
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
                          {player.name}
                        </button>
                      </td>

                      <td>
                        {player.teamName}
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

                      <td>
                        {player.adr}
                      </td>

                      <td>
                        <strong>
                          {player.rating}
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