import { Fragment, useState } from "react";

import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function TeamStatsTable({
  teamName,
  players,
  openPlayerId,
  togglePlayerDetails,
  getPlayerTotals,
  getRatingClass,
  mvpPlayerId,
  readOnly,
  updatePlayerAdr,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  playerProfileBackPage,
  setPage,
  viewTeamProfile,
}) {
  return (
    <>

      <div className="table-container">
        <table className="summary-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>K</th>
              <th>A</th>
              <th>D</th>
              <th>ADR</th>
              <th>KAS</th>
              <th>Rating</th>
              <th>Details</th>
            </tr>
          </thead>

          <tbody>
            {players.map((player) => {
              const totals = getPlayerTotals(
                player.id,
                player.adr
              );

              const isOpen =
                openPlayerId === player.id;

              return (
                <Fragment key={player.id}>
                  <tr>
                    <td>
                      <button
                        type="button"
                        className="player-link"
                        onClick={() => {
                          setSelectedPlayerName(
                            player.name
                          );

                          setPlayerProfileBackPage(
                            playerProfileBackPage
                          );

                          setPage("player-profile");
                        }}
                      >
                        {player.name}
                      </button>

                      {player.id === mvpPlayerId && (
                        <span className="mvp-badge">
                          MVP
                        </span>
                      )}
                    </td>

                    <td>{totals.totalKills}</td>
                    <td>{totals.totalAssists}</td>
                    <td>{totals.totalDeaths}</td>

                    <td>
                      {readOnly ? (
                        player.adr || 0
                      ) : (
                        <input
                          className="adr-input"
                          type="number"
                          min="0"
                          max="300"
                          step="1.0"
                          value={player.adr || ""}
                          onChange={(event) => {
                            const newAdr = Number(
                              event.target.value
                            );

                            updatePlayerAdr(
                              player.id,
                              Math.min(
                                300,
                                Math.max(0, newAdr)
                              )
                            );
                          }}
                        />
                      )}
                    </td>

                    <td>
                      {totals.kasPercentage}%
                    </td>

                    <td
                      className={getRatingClass(
                        totals.playerRating
                      )}
                    >
                      {totals.playerRating}
                    </td>

                    <td>
                      <button
                        type="button"
                        className="details-button"
                        onClick={() =>
                          togglePlayerDetails(
                            player.id
                          )
                        }
                      >
                        {isOpen
                          ? "Hide ▲"
                          : "View ▼"}
                      </button>
                    </td>
                  </tr>

                  {isOpen && (
                    <tr className="details-row">
                      <td colSpan="8">
                        <div className="details-grid">
                          <span>
                            K/D Ratio:{" "}
                            {totals.kdRatio}
                          </span>

                          <span>
                            KAS Rounds:{" "}
                            {totals.kasRounds}/
                            {totals.roundsPlayed}
                          </span>

                          <span>
                            2K Rounds:{" "}
                            {totals.twoKillRounds}
                          </span>

                          <span>
                            3K Rounds:{" "}
                            {totals.threeKillRounds}
                          </span>

                          <span>
                            4K Rounds:{" "}
                            {totals.fourKillRounds}
                          </span>

                          <span>
                            5K Rounds:{" "}
                            {totals.fiveKillRounds}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SummaryPage({
  match,
  setMatch,
  setPage,
  readOnly,
  updatePlayerAdr,
  resetMatch,
  backPage,
  returnToTournament,
  playerProfileBackPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
  teamProfileBackPage,
}) {

  const [openPlayerId, setOpenPlayerId] = useState(null);

function viewTeamProfile(teamName) {
  setSelectedTeamName(teamName);
  setTeamProfileBackPage(teamProfileBackPage);
  setPage("team-profile");
}

function togglePlayerDetails(playerId) {
  setOpenPlayerId((previousId) =>
    previousId === playerId ? null : playerId
  );
}
  
  const team1Score = match.rounds.filter(
  (round) => round.winnerTeamId === "team-1"
).length;

const team2Score = match.rounds.filter(
  (round) => round.winnerTeamId === "team-2"
).length;

let winnerMessage = "The match is tied";

if (team1Score > team2Score) {
  winnerMessage = `${match.teams[0].name} wins`;
} else if (team2Score > team1Score) {
  winnerMessage = `${match.teams[1].name} wins`;
}

function getPlayerTotals(playerId, playerAdr) {
  const player = match.players.find(
    (currentPlayer) =>
      currentPlayer.id === playerId
  );

  if (!player) {
    return finalizePlayerStats(
      {
        totalKills: 0,
        totalAssists: 0,
        totalDeaths: 0,
        kasRounds: 0,
        twoKillRounds: 0,
        threeKillRounds: 0,
        fourKillRounds: 0,
        fiveKillRounds: 0,
        roundsPlayed: 0,
      },
      0,
      0
    );
  }

  const rawStats =
    calculatePlayerStats(match, player);

  return finalizePlayerStats(
    rawStats,
    Number(playerAdr) || 0,
    1
  );
}

const team1Players = match.players.filter(
  (player) => player.teamId === "team-1"
);

const team2Players = match.players.filter(
  (player) => player.teamId === "team-2"
);

const sortedTeam1Players = sortPlayersByRating(team1Players);
const sortedTeam2Players = sortPlayersByRating(team2Players);

function sortPlayersByRating(players) {
  return [...players].sort((playerA, playerB) => {
    const ratingA = getPlayerTotals(
      playerA.id,
      playerA.adr
    ).playerRating;

    const ratingB = getPlayerTotals(
      playerB.id,
      playerB.adr
    ).playerRating;

    if (ratingA === "N/A") {
      return 1;
    }

    if (ratingB === "N/A") {
      return -1;
    }

    return Number(ratingB) - Number(ratingA);
  });
}  

function getRatingClass(rating) {
  if (rating === "N/A") {
    return "rating-none";
  }

  const numberRating = Number(rating);

  if (numberRating >= 1.2) {
    return "rating-high";
  }

  if (numberRating >= 1.0) {
    return "rating-average";
  }

  return "rating-low";
}

const allPlayers = [...team1Players, ...team2Players];

let mvpPlayerId = null;
let highestRating = -Infinity;

allPlayers.forEach((player) => {
  const totals = getPlayerTotals(player.id, player.adr);

  if (
    totals.playerRating !== "N/A" &&
    Number(totals.playerRating) > highestRating
  ) {
    highestRating = Number(totals.playerRating);
    mvpPlayerId = player.id;
  }
});

const mvpPlayer =
  allPlayers.find(
    (player) =>
      player.id === mvpPlayerId
  ) || null;

const mvpTotals =
  mvpPlayer
    ? getPlayerTotals(
        mvpPlayer.id,
        mvpPlayer.adr
      )
    : null;

const winningTeamName =
  team1Score > team2Score
    ? match.teams[0].name
    : team2Score > team1Score
      ? match.teams[1].name
      : "Tie";

return (
  <section className="summary-page">
    <div className="summary-top-bar">
      <button
        type="button"
        className="summary-back-button"
        onClick={() => {
          if (backPage === "tournament") {
            returnToTournament();
          } else {
            setPage(backPage);
          }
        }}
      >
        ←{" "}
        {backPage === "tournament"
          ? "Tournament"
          : "Back"}
      </button>
    </div>

    <header className="summary-hero">
      <span className="summary-label">
        {readOnly
          ? "MATCH RESULTS"
          : "MATCH COMPLETE"}
      </span>

      <h1>
        {match.matchName ||
          "Untitled Match"}
      </h1>

      <p>
        {match.map ||
          "Map not selected"}
      </p>
    </header>

    <div className="summary-score-card">
      <button
        type="button"
        className="summary-team-button"
        onClick={() =>
          viewTeamProfile(
            match.teams[0].name
          )
        }
      >
        {match.teams[0].name}
      </button>

      <div className="summary-final-score">
        <strong>{team1Score}</strong>

        <span>-</span>

        <strong>{team2Score}</strong>
      </div>

      <button
        type="button"
        className="summary-team-button"
        onClick={() =>
          viewTeamProfile(
            match.teams[1].name
          )
        }
      >
        {match.teams[1].name}
      </button>
    </div>

    <div
      className={
        winningTeamName === "Tie"
          ? "summary-winner-card tie"
          : "summary-winner-card"
      }
    >
      <span>
        {winningTeamName === "Tie"
          ? "FINAL RESULT"
          : "WINNER"}
      </span>

      <strong>
        {winningTeamName === "Tie"
          ? "Match Tied"
          : winningTeamName}
      </strong>

      <small>
        {match.rounds.length} rounds
        recorded
      </small>
    </div>

    {mvpPlayer && mvpTotals && (
      <section className="summary-mvp-card">
        <span className="summary-mvp-label">
          ⭐ MATCH MVP
        </span>

        <button
          type="button"
          className="summary-mvp-player"
          onClick={() => {
            setSelectedPlayerName(
              mvpPlayer.name
            );

            setPlayerProfileBackPage(
              playerProfileBackPage
            );

            setPage("player-profile");
          }}
        >
          {mvpPlayer.name}
        </button>

        <div className="summary-mvp-stats">
          <div>
            <strong>
              {mvpTotals.playerRating}
            </strong>
            <span>Rating</span>
          </div>

          <div>
            <strong>
              {mvpTotals.totalKills}
            </strong>
            <span>Kills</span>
          </div>

          <div>
            <strong>
              {mvpPlayer.adr || 0}
            </strong>
            <span>ADR</span>
          </div>
        </div>
      </section>
    )}

    <section className="summary-section">
      <div className="summary-section-header">
        <div>
          <span>ROUND BY ROUND</span>
          <h2>Round History</h2>
        </div>

        <small>
          {match.rounds.length} rounds
        </small>
      </div>

      <div className="summary-round-grid">
        {match.rounds.map((round) => {
          let winnerName =
            "No winner";

          let winnerClass =
            "none";

          if (
            round.winnerTeamId ===
            "team-1"
          ) {
            winnerName =
              match.teams[0].name;

            winnerClass =
              "team-one";
          } else if (
            round.winnerTeamId ===
            "team-2"
          ) {
            winnerName =
              match.teams[1].name;

            winnerClass =
              "team-two";
          }

          return (
            <div
              className={`summary-round-card ${winnerClass}`}
              key={round.number}
            >
              <span>
                R{round.number}
              </span>

              <strong>
                {winnerName}
              </strong>
            </div>
          );
        })}
      </div>
    </section>

    <section className="summary-section">
      <div className="summary-section-header">
        <div>
          <span>PLAYER STATS</span>
<h2>
  <button
    type="button"
    className="summary-section-team"
    onClick={() =>
      viewTeamProfile(
        match.teams[0].name
      )
    }
  >
    {match.teams[0].name}
  </button>
</h2>
        </div>
      </div>

      <TeamStatsTable
        teamName={
          match.teams[0].name
        }
        players={
          sortedTeam1Players
        }
        openPlayerId={
          openPlayerId
        }
        togglePlayerDetails={
          togglePlayerDetails
        }
        getPlayerTotals={
          getPlayerTotals
        }
        getRatingClass={
          getRatingClass
        }
        mvpPlayerId={
          mvpPlayerId
        }
        readOnly={readOnly}
        updatePlayerAdr={
          updatePlayerAdr
        }
        setSelectedPlayerName={
          setSelectedPlayerName
        }
        setPlayerProfileBackPage={
          setPlayerProfileBackPage
        }
        playerProfileBackPage={
          playerProfileBackPage
        }
        setPage={setPage}
        viewTeamProfile={
          viewTeamProfile
        }
      />
    </section>

    <section className="summary-section">
      <div className="summary-section-header">
        <div>
          <span>PLAYER STATS</span>
<h2>
  <button
    type="button"
    className="summary-section-team"
    onClick={() =>
      viewTeamProfile(
        match.teams[1].name
      )
    }
  >
    {match.teams[1].name}
  </button>
</h2>
        </div>
      </div>

      <TeamStatsTable
        teamName={
          match.teams[1].name
        }
        players={
          sortedTeam2Players
        }
        openPlayerId={
          openPlayerId
        }
        togglePlayerDetails={
          togglePlayerDetails
        }
        getPlayerTotals={
          getPlayerTotals
        }
        getRatingClass={
          getRatingClass
        }
        mvpPlayerId={
          mvpPlayerId
        }
        readOnly={readOnly}
        updatePlayerAdr={
          updatePlayerAdr
        }
        setSelectedPlayerName={
          setSelectedPlayerName
        }
        setPlayerProfileBackPage={
          setPlayerProfileBackPage
        }
        playerProfileBackPage={
          playerProfileBackPage
        }
        setPage={setPage}
        viewTeamProfile={
          viewTeamProfile
        }
      />
    </section>

    {!readOnly && (
      <button
        type="button"
        className="summary-new-match-button"
        onClick={resetMatch}
      >
        ＋ Start New Match
      </button>
    )}
  </section>
);
}

export default SummaryPage;