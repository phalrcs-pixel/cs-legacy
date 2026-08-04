import { useState } from "react";

import {
  calculatePlayerStats,
} from "../utils/playerStats";

import {
  calculateTeamElo,
} from "./TeamLeaderboardPage";

function SelectedGameStats({
  completedMatch,
}) {
  const match = completedMatch?.match;

  if (!match) {
    return (
      <div className="selected-game-stats">
        <p>Map statistics unavailable.</p>
      </div>
    );
  }

  const playerStats = match.players.map(
    (player) => {
const totals = calculatePlayerStats(match, player);

const kills = totals.totalKills;
const assists = totals.totalAssists;
const deaths = totals.totalDeaths;

      const teamName =
        match.teams.find(
          (team) =>
            team.id === player.teamId
        )?.name || "";

      const kd =
        deaths === 0
          ? kills.toFixed(2)
          : (kills / deaths).toFixed(2);

      return {
        id: player.id,
        name: player.name,
        teamName,
        kills,
        assists,
        deaths,
        adr: Number(player.adr) || 0,
        kd,
      };
    }
  );

  playerStats.sort(
    (playerA, playerB) =>
      playerB.kills - playerA.kills
  );

  const mvp = playerStats[0];

  return (
    <div className="selected-game-stats">
      <div className="selected-map-header">
        <div>
          <h3>
            {completedMatch.map || "Map"}
          </h3>

          <p>
            {completedMatch.team1Name}{" "}
            {completedMatch.team1Score}
            {" - "}
            {completedMatch.team2Score}{" "}
            {completedMatch.team2Name}
          </p>
        </div>

        <div className="selected-map-winner">
          <span>Winner</span>
          <strong>
            {completedMatch.winnerName}
          </strong>
        </div>
      </div>

      {mvp && (
        <div className="selected-map-mvp">
          <span>Map MVP</span>

          <strong>{mvp.name}</strong>

          <p>
            {mvp.kills} Kills • {mvp.assists}{" "}
            Assists • {mvp.deaths} Deaths
          </p>
        </div>
      )}

      <div className="selected-map-table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Team</th>
              <th>K</th>
              <th>A</th>
              <th>D</th>
              <th>K/D</th>
              <th>ADR</th>
            </tr>
          </thead>

          <tbody>
            {playerStats.map((player) => (
              <tr key={player.id}>
                <td>
                  <strong>
                    {player.name}
                  </strong>
                </td>

                <td>{player.teamName}</td>
                <td>{player.kills}</td>
                <td>{player.assists}</td>
                <td>{player.deaths}</td>
                <td>{player.kd}</td>
                <td>{player.adr}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SeriesStats({
  seriesStats,
}) {
  if (seriesStats.length === 0) {
    return null;
  }

  const seriesMvp = seriesStats[0];

  const teamTotals = {};

  seriesStats.forEach((player) => {
    if (!teamTotals[player.teamName]) {
      teamTotals[player.teamName] = {
        teamName: player.teamName,
        kills: 0,
        assists: 0,
        deaths: 0,
      };
    }

    teamTotals[player.teamName].kills +=
      player.kills;

    teamTotals[player.teamName].assists +=
      player.assists;

    teamTotals[player.teamName].deaths +=
      player.deaths;
  });

  return (
    <div className="combined-series-stats">
      <h3>Combined Series Stats</h3>

      <div className="series-mvp-card">
        <span>Series MVP</span>

        <strong>{seriesMvp.name}</strong>

        <p>{seriesMvp.teamName}</p>

        <p>
          {seriesMvp.kills} Kills •{" "}
          {seriesMvp.assists} Assists •{" "}
          {seriesMvp.deaths} Deaths
        </p>
      </div>

      <div className="series-team-totals">
        {Object.values(teamTotals).map(
          (team) => (
            <div
              className="series-team-total-card"
              key={team.teamName}
            >
              <h4>{team.teamName}</h4>

              <p>
                <strong>{team.kills}</strong>{" "}
                Kills
              </p>

              <p>
                <strong>{team.assists}</strong>{" "}
                Assists
              </p>

              <p>
                <strong>{team.deaths}</strong>{" "}
                Deaths
              </p>
            </div>
          )
        )}
      </div>

      <div className="selected-map-table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Team</th>
              <th>Kills</th>
              <th>Assists</th>
              <th>Deaths</th>
              <th>K/D</th>
            </tr>
          </thead>

          <tbody>
            {seriesStats.map((player) => {
              const kd =
                player.deaths === 0
                  ? player.kills.toFixed(2)
                  : (
                      player.kills /
                      player.deaths
                    ).toFixed(2);

              return (
                <tr
                  key={`${player.teamName}-${player.name}`}
                >
                  <td>
                    <strong>
                      {player.name}
                    </strong>
                  </td>

                  <td>{player.teamName}</td>
                  <td>{player.kills}</td>
                  <td>{player.assists}</td>
                  <td>{player.deaths}</td>
                  <td>{kd}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TournamentPage({
  tournament,
  setTournament,
  resetTournament,
  matchHistory,
  teamDatabase,
  setPage,
  backPage,
  startTournamentMatch,
  setSelectedSeries,
  setSeriesDetailsBackPage,
}) {
  const [tournamentName, setTournamentName] =
    useState("");

  const [teamCount, setTeamCount] =
    useState(4);

  const [selectedTeams, setSelectedTeams] =
    useState([]);

const [selectedRoundIndex, setSelectedRoundIndex] =
  useState(null);

const availableTeams = [...teamDatabase].sort(
  (teamA, teamB) =>
    teamA.name.localeCompare(teamB.name)
);
function toggleTeam(team) {
  const isSelected = selectedTeams.some(
    (selectedTeam) =>
      selectedTeam.id === team.id
  );

  if (isSelected) {
    setSelectedTeams(
      selectedTeams.filter(
        (selectedTeam) =>
          selectedTeam.id !== team.id
      )
    );

    return;
  }

  if (selectedTeams.length >= teamCount) {
    return;
  }

  setSelectedTeams([
    ...selectedTeams,
    team,
  ]);
}

function getCompletedMatch(completedMatchId) {
  return matchHistory.find(
    (savedMatch) =>
      savedMatch.id === completedMatchId
  );
}

function calculateSeriesStats(series) {
  const playerTotals = {};

  (series.games || []).forEach((game) => {
    const savedMatch = getCompletedMatch(
      game.completedMatchId
    );

    const completedMatch =
      savedMatch?.match;

    if (!completedMatch) {
      return;
    }

    completedMatch.players.forEach(
      (player) => {
        if (!playerTotals[player.name]) {
          playerTotals[player.name] = {
            name: player.name,
            teamName:
              completedMatch.teams.find(
                (team) =>
                  team.id === player.teamId
              )?.name || "",
            kills: 0,
            assists: 0,
            deaths: 0,
          };
        }

const totals = calculatePlayerStats(
  completedMatch,
  player
);

playerTotals[player.name].kills +=
  totals.totalKills;

playerTotals[player.name].assists +=
  totals.totalAssists;

playerTotals[player.name].deaths +=
  totals.totalDeaths;
      }
    );
  });

  return Object.values(playerTotals).sort(
    (playerA, playerB) =>
      playerB.kills - playerA.kills
  );
}


  function createTournament() {
    if (!tournamentName.trim()) {
      return;
    }

    if (selectedTeams.length !== teamCount) {
      return;
    }

const eloRankings =
  calculateTeamElo(matchHistory);

const eloByTeam = {};

eloRankings.forEach((team) => {
  const teamKey = team.name
    .trim()
    .toLowerCase();

  eloByTeam[teamKey] = team.elo;
});

const seededTeams = selectedTeams
  .map((team) => {
    const teamKey = team.name
      .trim()
      .toLowerCase();

    return {
      ...team,
      elo: eloByTeam[teamKey] ?? 5000,
    };
  })
  .sort(
    (teamA, teamB) =>
      teamB.elo - teamA.elo
  )
  .map((team, index) => ({
    ...team,
    seed: index + 1,
  }));

const firstRoundMatches = [];

const seedMatchups =
  teamCount === 4
    ? [
        [1, 4],
        [2, 3],
      ]
    : [
        [1, 8],
        [4, 5],
        [2, 7],
        [3, 6],
      ];

seedMatchups.forEach(
  ([team1Seed, team2Seed], index) => {
    const team1 = seededTeams.find(
      (team) =>
        team.seed === team1Seed
    );

    const team2 = seededTeams.find(
      (team) =>
        team.seed === team2Seed
    );

    firstRoundMatches.push({
      id: `round-1-match-${index}`,
      team1,
      team2,
      winner: null,
      team1SeriesWins: 0,
      team2SeriesWins: 0,
      games: [],
      status: "Pending",
    });
  }
);

    const rounds = [
      {
        name:
          teamCount === 4
            ? "Semifinals"
            : "Quarterfinals",
        matches: firstRoundMatches,
      },
    ];

    let matchesInNextRound =
      firstRoundMatches.length / 2;

    let roundNumber = 2;

    while (matchesInNextRound >= 1) {
      const matches = [];

      for (
        let index = 0;
        index < matchesInNextRound;
        index += 1
      ) {
        matches.push({
          id: `round-${roundNumber}-match-${index}`,
          team1: null,
          team2: null,
          winner: null,
          team1SeriesWins: 0,
  team2SeriesWins: 0,
  games: [],
  status: "Pending",
        });
      }

      let roundName = `Round ${roundNumber}`;

      if (matchesInNextRound === 1) {
        roundName = "Final";
      } else if (matchesInNextRound === 2) {
        roundName = "Semifinals";
      }

      rounds.push({
        name: roundName,
        matches,
      });

      matchesInNextRound /= 2;
      roundNumber += 1;
    }

setTournament({
  id: crypto.randomUUID(),
  name: tournamentName.trim(),
  teamCount,
  teams: seededTeams,
  rounds,
  champion: null,
  status: "In Progress",
  createdAt: new Date().toLocaleString(),
});
  }
  
if (!tournament) {
  return (
    <section className="tournament-page tournament-create-page">
      <div className="tournament-top-bar">
        <button
          type="button"
          className="tournament-back-button"
          onClick={() =>
            setPage(backPage)
          }
        >
          ← Home
        </button>
      </div>

      <header className="tournament-create-hero">
        <span className="tournament-page-label">
          CS LEGACY
        </span>

        <h1>Create Tournament</h1>

        <p>
          Build a seeded bracket using your
          current team Elo rankings.
        </p>
      </header>

      <section className="tournament-create-card">
        <div className="tournament-create-field">
          <label htmlFor="tournament-name">
            Tournament Name
          </label>

          <input
            id="tournament-name"
            type="text"
            value={tournamentName}
            placeholder="Summer Championship"
            onChange={(event) =>
              setTournamentName(
                event.target.value
              )
            }
          />
        </div>

        <div className="tournament-create-field">
          <label htmlFor="team-count">
            Number of Teams
          </label>

          <select
            id="team-count"
            value={teamCount}
            onChange={(event) => {
              const newTeamCount = Number(
                event.target.value
              );

              setTeamCount(newTeamCount);

              setSelectedTeams(
                selectedTeams.slice(
                  0,
                  newTeamCount
                )
              );
            }}
          >
            <option value={4}>
              4 Teams
            </option>

            <option value={8}>
              8 Teams
            </option>
          </select>
        </div>
      </section>

      <section className="tournament-team-picker-section">
        <div className="tournament-section-heading">
          <span>PARTICIPANTS</span>

          <h2>Select Teams</h2>

          <p>
            {selectedTeams.length} of{" "}
            {teamCount} selected
          </p>
        </div>

        {availableTeams.length === 0 ? (
          <div className="tournament-empty-state">
            Add teams on the Bulk Add page
            before creating a tournament.
          </div>
        ) : (
          <div className="tournament-team-picker">
            {availableTeams.map((team) => {
              const isSelected =
                selectedTeams.some(
                  (selectedTeam) =>
                    selectedTeam.id ===
                    team.id
                );

              const selectionIsFull =
                selectedTeams.length >=
                  teamCount &&
                !isSelected;

              return (
                <button
                  type="button"
                  key={team.id}
                  className={
                    isSelected
                      ? "tournament-team-option selected"
                      : "tournament-team-option"
                  }
                  disabled={selectionIsFull}
                  onClick={() =>
                    toggleTeam(team)
                  }
                >
                  <span>
                    {team.name}
                  </span>

                  <span>
                    {isSelected
                      ? "✓"
                      : "+"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <button
        type="button"
        className="tournament-generate-button"
        disabled={
          !tournamentName.trim() ||
          selectedTeams.length !== teamCount
        }
        onClick={createTournament}
      >
        Generate Bracket
        <span>›</span>
      </button>
    </section>
  );
}

const unfinishedRoundIndex =
  tournament.rounds.findIndex(
    (round) =>
      round.matches.some(
        (match) =>
          match.status !== "Completed"
      )
  );

const currentRoundIndex =
  unfinishedRoundIndex === -1
    ? tournament.rounds.length - 1
    : unfinishedRoundIndex;

const activeRoundIndex =
  selectedRoundIndex === null
    ? currentRoundIndex
    : selectedRoundIndex;

return (
  <section className="tournament-page tournament-active-page">
    <div className="tournament-top-bar">
      <button
        type="button"
        className="tournament-back-button"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← Home
      </button>

      <button
        type="button"
        className="tournament-stats-button"
        onClick={() =>
          setPage("tournament-stats")
        }
      >
        Stats
      </button>
    </div>

    <header className="tournament-active-hero">
      <span className="tournament-page-label">
        TOURNAMENT
      </span>

      <h1>{tournament.name}</h1>

      <div className="tournament-status-row">
        <span
          className={
            tournament.status ===
            "Completed"
              ? "tournament-status completed"
              : "tournament-status active"
          }
        >
          {tournament.status}
        </span>

        <span>
          {tournament.teamCount} Teams
        </span>
      </div>
    </header>

    {tournament.champion && (
      <section className="tournament-champion-card">
        <span>🏆 CHAMPION</span>

        <strong>
          {tournament.champion?.name}
        </strong>

        <small>
          {tournament.name}
        </small>
      </section>
    )}

    <section className="tournament-bracket-section">
      <div className="tournament-section-heading">
        <span>BRACKET</span>
        <h2>Playoffs</h2>
      </div>

<div className="tournament-round-tabs">
  {tournament.rounds.map(
    (round, index) => {
      const roundCompleted =
        round.matches.every(
          (match) =>
            match.status === "Completed"
        );

      return (
        <button
          type="button"
          key={round.name}
          className={
            index === activeRoundIndex
              ? "tournament-round-tab active"
              : "tournament-round-tab"
          }
          onClick={() =>
            setSelectedRoundIndex(index)
          }
        >
          <span>{round.name}</span>

          {roundCompleted && (
            <small>✓</small>
          )}
        </button>
      );
    }
  )}
</div>

      <div className="tournament-bracket">
        {tournament.rounds.map(
  (round, roundIndex) => {
    if (
      roundIndex !== activeRoundIndex
    ) {
      return null;
    }

    return (
            <div
              className="tournament-round"
              key={round.name}
            >
              <div className="tournament-round-heading">
                <span>
                  ROUND {roundIndex + 1}
                </span>

                <h2>{round.name}</h2>
              </div>

              <div className="round-matches">
                {round.matches.map(
                  (match, matchIndex) => (
<div
  className={`tournament-series-card ${
    match.status === "In Progress"
      ? "current-series"
      : ""
  }`}
  key={match.id}
>
                      <div className="tournament-series-top">
                        <span>
                          Match {matchIndex + 1}
                        </span>

                        <span
                          className={
                            match.status ===
                            "Completed"
                              ? "series-status-badge completed"
                              : match.status ===
                                  "In Progress"
                                ? "series-status-badge active"
                                : "series-status-badge"
                          }
                        >
                          {match.status}
                        </span>
                      </div>

                      <div
                        className={
                          match.winner?.id ===
                          match.team1?.id
                            ? "tournament-team-row winner"
                            : "tournament-team-row"
                        }
                      >
                        <div>
                          {match.team1 ? (
                            <>
                              <span className="tournament-seed">
                                #
                                {match.team1.seed}
                              </span>

                              <strong>
                                {
                                  match.team1
                                    .name
                                }
                              </strong>
                            </>
                          ) : (
                            <span className="tournament-tbd">
                              To Be Determined
                            </span>
                          )}
                        </div>

                        <strong className="tournament-series-score">
                          {
                            match.team1SeriesWins ??
                            0
                          }
                        </strong>
                      </div>

                      <div className="tournament-series-divider">
                        <span>BO3</span>
                      </div>

                      <div
                        className={
                          match.winner?.id ===
                          match.team2?.id
                            ? "tournament-team-row winner"
                            : "tournament-team-row"
                        }
                      >
                        <div>
                          {match.team2 ? (
                            <>
                              <span className="tournament-seed">
                                #
                                {match.team2.seed}
                              </span>

                              <strong>
                                {
                                  match.team2
                                    .name
                                }
                              </strong>
                            </>
                          ) : (
                            <span className="tournament-tbd">
                              To Be Determined
                            </span>
                          )}
                        </div>

                        <strong className="tournament-series-score">
                          {
                            match.team2SeriesWins ??
                            0
                          }
                        </strong>
                      </div>

                      {(match.games || [])
                        .length > 0 && (
                        <div className="tournament-map-results">
                          {(match.games || []).map(
                            (game) => (
                              <div
                                className="tournament-map-result"
                                key={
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

                                <span>
                                  {
                                    game.team1Score
                                  }
                                  -
                                  {
                                    game.team2Score
                                  }
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {!match.team1 ||
                      !match.team2 ? (
                        <div className="tournament-series-waiting">
                          Waiting for previous
                          series
                        </div>
                      ) : match.status ===
                        "Completed" ? (
                        <div className="tournament-series-completed">
                          <div className="tournament-series-final">
                            <span>
                              SERIES WINNER
                            </span>

                            <strong>
                              {
                                match.winner
                                  ?.name
                              }
                            </strong>
                          </div>

                          <button
                            type="button"
                            className="view-series-button"
                            onClick={() => {
                              setSelectedSeries({
                                ...match,
                                roundName:
                                  round.name,
                                matchNumber:
                                  matchIndex + 1,
                              });

                              setSeriesDetailsBackPage(
                                "tournament"
                              );

                              setPage(
                                "series-details"
                              );
                            }}
                          >
                            View Series Details
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="play-tournament-match"
                          disabled={
                            Boolean(
                              match.winner
                            ) ||
                            (match.games || [])
                              .length >= 3
                          }
                          onClick={(event) => {
                            event.stopPropagation();

                            startTournamentMatch(
                              roundIndex,
                              matchIndex
                            );
                          }}
                        >
{(match.games || []).length === 0
  ? "Start Series"
  : `Play Map ${
      (match.games || []).length + 1
    }`}
                        </button>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          );
        }
      )}
      </div>
<div className="tournament-round-navigation">
  <button
    type="button"
    disabled={activeRoundIndex === 0}
    onClick={() =>
      setSelectedRoundIndex(
        activeRoundIndex - 1
      )
    }
  >
    ← Previous
  </button>

  <span>
    {activeRoundIndex + 1}
    {" / "}
    {tournament.rounds.length}
  </span>

  <button
    type="button"
    disabled={
      activeRoundIndex ===
      tournament.rounds.length - 1
    }
    onClick={() =>
      setSelectedRoundIndex(
        activeRoundIndex + 1
      )
    }
  >
    Next →
  </button>
</div>
    </section>

    <button
      type="button"
      className="tournament-new-button"
      onClick={() => {
        const confirmed =
          window.confirm(
            "Create a new tournament? The current bracket will be deleted."
          );

        if (confirmed) {
          resetTournament();
        }
      }}
    >
      Create New Tournament
    </button>
  </section>
);
}

export default TournamentPage;