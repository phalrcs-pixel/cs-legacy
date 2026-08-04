function LiveMatchPage({
  match,
  setPage,
  currentRound,
  currentRoundIndex,
  goToPreviousRound,
  goToNextRound,
  deleteCurrentRound,
  updatePlayerRoundStat,
  updateRoundWinner,
  loadMatch,
  deleteSavedMatch,
  lastSavedAt,
  finishMatch,
}) {

  const team1Score = match.rounds.filter(
  (round) => round.winnerTeamId === "team-1"
).length;

const team2Score = match.rounds.filter(
  (round) => round.winnerTeamId === "team-2"
).length;

const matchIsOver = team1Score >= 16 || team2Score >= 16;

const currentRoundHasWinner =
  currentRound.winnerTeamId !== "";

const disableWinnerButtons =
  matchIsOver && !currentRoundHasWinner;

const previousRound =
  currentRoundIndex > 0
    ? match.rounds[currentRoundIndex - 1]
    : null;

function roundStatsAreValid() {
  return match.players.every((player) => {
    const stats =
      currentRound.playerStats[player.id];

    if (!stats) {
      return false;
    }

    return (
      Number(stats.kills) >= 0 &&
      Number(stats.assists) >= 0 &&
      Number(stats.deaths) >= 0
    );
  });
}

function StatControl({
  playerId,
  statName,
  value,
  minimum,
  maximum,
}) {
  function decreaseStat() {
    const newValue = Math.max(
      minimum,
      Number(value) - 1
    );

    updatePlayerRoundStat(
      playerId,
      statName,
      newValue
    );
  }

  function increaseStat() {
    const newValue = Math.min(
      maximum,
      Number(value) + 1
    );

    updatePlayerRoundStat(
      playerId,
      statName,
      newValue
    );
  }

  return (
    <div className="stat-control">
      <button
        type="button"
        className="stat-button"
        onClick={increaseStat}
        disabled={
          Number(value) >= maximum
        }
      >
        +
      </button>

      <span className="stat-value">
        {value}
      </span>

      <button
        type="button"
        className="stat-button"
        onClick={decreaseStat}
        disabled={
          Number(value) <= minimum
        }
      >
        −
      </button>
    </div>
  );
}

function DeathToggle({
  playerId,
  value,
  previousDeaths,
}) {
  const currentDeaths =
    Number(value) || 0;

  const baseDeaths =
    Number(previousDeaths) || 0;

  const diedThisRound =
    currentDeaths > baseDeaths;

  function toggleDeath() {
    updatePlayerRoundStat(
      playerId,
      "deaths",
      diedThisRound
        ? baseDeaths
        : baseDeaths + 1
    );
  }

  return (
    <button
      type="button"
      className={
        diedThisRound
          ? "death-toggle dead"
          : "death-toggle alive"
      }
      onClick={toggleDeath}
    >
      {diedThisRound
        ? "Dead ✓"
        : "Alive"}
    </button>
  );
}

function renderTeamTable(teamId, teamName) {
  const teamPlayers = match.players.filter(
    (player) => player.teamId === teamId
  );

  return (
    <div className="live-team-card">
<div className="live-team-header">
  <h2>{teamName}</h2>

  <span>K</span>
  <span>A</span>
  <span>D</span>
</div>

      <div className="live-player-list">
        {teamPlayers.map((player) => {
          const stats =
            currentRound.playerStats[player.id];

          const previousStats =
            previousRound?.playerStats[player.id] || {
              kills: 0,
              assists: 0,
              deaths: 0,
            };

          return (
            <div
              className="live-player-row"
              key={player.id}
            >
              <strong className="live-player-name">
                {player.name}
              </strong>

                <StatControl
                  playerId={player.id}
                  statName="kills"
                  value={stats.kills}
                  minimum={
                    Number(
                      previousStats.kills
                    ) || 0
                  }
                  maximum={
                    (Number(
                      previousStats.kills
                    ) || 0) + 5
                  }
                />

                <StatControl
                  playerId={player.id}
                  statName="assists"
                  value={stats.assists}
                  minimum={
                    Number(
                      previousStats.assists
                    ) || 0
                  }
                  maximum={
                    (Number(
                      previousStats.assists
                    ) || 0) + 5
                  }
                />

                <DeathToggle
                  playerId={player.id}
                  value={stats.deaths}
                  previousDeaths={
                    previousStats.deaths
                  }
                />
              </div>
          );
        })}
      </div>
    </div>
  );
}

return (
  <section className="live-match-page">
    <div className="live-top-bar">
      <button
        type="button"
        className="live-top-button"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>

      <div className="live-top-actions">
        <button
          type="button"
          className="live-top-button"
          onClick={() =>
            setPage("new-match")
          }
        >
          Edit
        </button>

        <button
          type="button"
          className="live-top-button"
          onClick={() =>
            setPage("summary")
          }
        >
          Stats
        </button>
      </div>
    </div>

    <header className="live-match-header">
      <span className="live-label">
        LIVE MATCH
      </span>

      <h1>
        {match.matchName ||
          `${match.teams[0].name} vs ${match.teams[1].name}`}
      </h1>

      <p>
        {match.map ||
          "Map not selected"}
      </p>
    </header>

    <div className="live-scoreboard">
      <div className="live-score-team">
        <span>
          {match.teams[0].name}
        </span>

        <strong>
          {team1Score}
        </strong>
      </div>

      <span className="live-score-divider">
        -
      </span>

      <div className="live-score-team right">
        <strong>
          {team2Score}
        </strong>

        <span>
          {match.teams[1].name}
        </span>
      </div>
    </div>

    <div className="live-round-card">
      <span className="live-round-label">
        CURRENT ROUND
      </span>

      <h2>
        Round {currentRound.number}
      </h2>

      <p>Select the round winner</p>

      <div className="live-winner-buttons">
        <button
          type="button"
          disabled={
            disableWinnerButtons
          }
          className={
            currentRound.winnerTeamId ===
            "team-1"
              ? "live-winner-button active"
              : "live-winner-button"
          }
          onClick={() =>
            updateRoundWinner(
              "team-1"
            )
          }
        >
          {match.teams[0].name}
        </button>

        <button
          type="button"
          disabled={
            disableWinnerButtons
          }
          className={
            currentRound.winnerTeamId ===
            "team-2"
              ? "live-winner-button active"
              : "live-winner-button"
          }
          onClick={() =>
            updateRoundWinner(
              "team-2"
            )
          }
        >
          {match.teams[1].name}
        </button>
      </div>
    </div>

    {matchIsOver && (
      <div className="live-match-complete">
        <strong>
          Match Complete
        </strong>

        <span>
          Click End Match to view
          the final summary.
        </span>
      </div>
    )}

    <div className="live-teams-stack">
      {renderTeamTable(
        "team-1",
        match.teams[0].name
      )}

      {renderTeamTable(
        "team-2",
        match.teams[1].name
      )}
    </div>

    <button
      type="button"
      className="live-save-round"
      onClick={() => {
        if (!currentRoundHasWinner) {
          window.alert(
            "Please select the round winner before continuing."
          );
          return;
        }

        if (!roundStatsAreValid()) {
          window.alert(
            "Please enter valid player totals before continuing."
          );
          return;
        }

        goToNextRound();
      }}
      disabled={
        currentRoundIndex === 29 ||
        matchIsOver
      }
    >
      <span>
        Save Round & Continue
      </span>

      <span>›</span>
    </button>

    <div className="live-round-actions">
      <button
        type="button"
        className="live-secondary-action"
        onClick={
          goToPreviousRound
        }
        disabled={
          currentRoundIndex === 0
        }
      >
        ‹ Previous
      </button>

      <button
        type="button"
        className="live-delete-action"
        onClick={
          deleteCurrentRound
        }
        disabled={
          match.rounds.length === 1
        }
      >
        Delete Round
      </button>
    </div>

    <section className="live-match-tools">
      <h2>Match Tools</h2>

      <div className="live-tool-buttons">
        <button
          type="button"
          onClick={loadMatch}
        >
          Load Saved Match
        </button>

        <button
          type="button"
          className="live-delete-action"
          onClick={deleteSavedMatch}
        >
          Delete Saved Match
        </button>
      </div>

      {lastSavedAt && (
        <p className="live-save-status">
          Saved at {lastSavedAt}
        </p>
      )}
    </section>

    <button
      type="button"
      className="live-end-match"
      disabled={
        team1Score === 0 &&
        team2Score === 0
      }
      onClick={() => {
        const confirmed =
          window.confirm(
            `End the match at ${team1Score} - ${team2Score}?`
          );

        if (confirmed) {
          finishMatch();
        }
      }}
    >
      End Match
    </button>
  </section>
);
}

export default LiveMatchPage;