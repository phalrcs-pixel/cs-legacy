function TeamProfilePage({
  matchHistory,
  tournamentHistory,
  selectedTeamName,
  setPage,
  backPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
}) {
  const normalizedSelectedTeam =
    selectedTeamName.trim().toLowerCase();

  const teamMatches = [];
  const roster = {};
  const mapTotals = {};
 
  let wins = 0;
  let losses = 0;
  let ties = 0;
  let roundsWon = 0;
  let roundsLost = 0;

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch ||
      !completedMatch.teams ||
      completedMatch.teams.length < 2
    ) {
      return;
    }

    const teamIndex =
      completedMatch.teams.findIndex(
        (team) =>
          team.name.trim().toLowerCase() ===
          normalizedSelectedTeam
      );

    if (teamIndex === -1) {
      return;
    }

    const opponentIndex =
      teamIndex === 0 ? 1 : 0;

    const selectedTeam =
      completedMatch.teams[teamIndex];

    const opponentTeam =
      completedMatch.teams[opponentIndex];

    const team1Score =
      Number(
        savedMatch.team1Score ??
          completedMatch.team1Score ??
          0
      );

    const team2Score =
      Number(
        savedMatch.team2Score ??
          completedMatch.team2Score ??
          0
      );

    const selectedTeamScore =
      teamIndex === 0
        ? team1Score
        : team2Score;

    const opponentScore =
      teamIndex === 0
        ? team2Score
        : team1Score;

    let result = "Tie";

    if (selectedTeamScore > opponentScore) {
      result = "Win";
      wins += 1;
    } else if (
      selectedTeamScore < opponentScore
    ) {
      result = "Loss";
      losses += 1;
    } else {
      ties += 1;
    }

    const mapName =
  completedMatch.map ||
  savedMatch.map ||
  "Unknown Map";

if (!mapTotals[mapName]) {
  mapTotals[mapName] = {
    name: mapName,
    matches: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    roundsWon: 0,
    roundsLost: 0,
  };
}

mapTotals[mapName].matches += 1;

mapTotals[mapName].roundsWon +=
  selectedTeamScore;

mapTotals[mapName].roundsLost +=
  opponentScore;

if (result === "Win") {
  mapTotals[mapName].wins += 1;
} else if (result === "Loss") {
  mapTotals[mapName].losses += 1;
} else {
  mapTotals[mapName].ties += 1;
}

    roundsWon += selectedTeamScore;
    roundsLost += opponentScore;

teamMatches.push({
  opponent: opponentTeam.name,
  teamScore: selectedTeamScore,
  opponentScore,
  result,
map: mapName,
  date:
    savedMatch.date ||
    completedMatch.date ||
    "",
  savedMatch,
  completedMatch,
});

    if (completedMatch.players) {
      completedMatch.players.forEach(
        (player) => {
          const playerTeamName =
            player.teamName ||
            player.team ||
            "";

          const belongsToTeamByName =
            typeof playerTeamName ===
              "string" &&
            playerTeamName
              .trim()
              .toLowerCase() ===
              normalizedSelectedTeam;

          const belongsToTeamById =
            selectedTeam.id !==
              undefined &&
            player.teamId === selectedTeam.id;

          const belongsToTeamByIndex =
            player.teamIndex === teamIndex;

          if (
            belongsToTeamByName ||
            belongsToTeamById ||
            belongsToTeamByIndex
          ) {
            const playerKey = player.name
              .trim()
              .toLowerCase();

            if (!roster[playerKey]) {
              roster[playerKey] = {
                name: player.name,
                matches: 0,
              };
            }

            roster[playerKey].matches += 1;
          }
        }
      );
    }
  });

  const mapStats = Object.values(mapTotals)
  .map((map) => {
    const winPercentage =
      map.matches === 0
        ? 0
        : (map.wins / map.matches) * 100;

    return {
      ...map,
      winPercentage,
    };
  })
  .sort((mapA, mapB) => {
    if (
      mapB.winPercentage !==
      mapA.winPercentage
    ) {
      return (
        mapB.winPercentage -
        mapA.winPercentage
      );
    }

    if (mapB.wins !== mapA.wins) {
      return mapB.wins - mapA.wins;
    }

    return mapB.matches - mapA.matches;
  });

const bestMap =
  mapStats.length === 0
    ? null
    : mapStats[0];

  const totalMatches = teamMatches.length;

  const winPercentage =
    totalMatches === 0
      ? 0
      : (wins / totalMatches) * 100;

  const roundDifference =
    roundsWon - roundsLost;

  const rosterPlayers = Object.values(
    roster
  ).sort(
    (playerA, playerB) =>
      playerB.matches - playerA.matches
  );

function calculateMatchStreaks() {
  const chronologicalMatches =
    [...teamMatches].reverse();

  let currentWinStreak = 0;
  let longestWinStreak = 0;
  let runningWinStreak = 0;

  chronologicalMatches.forEach(
    (teamMatch) => {
      if (teamMatch.result === "Win") {
        runningWinStreak += 1;

        if (
          runningWinStreak >
          longestWinStreak
        ) {
          longestWinStreak =
            runningWinStreak;
        }
      } else {
        runningWinStreak = 0;
      }
    }
  );

  for (
    let index =
      chronologicalMatches.length - 1;
    index >= 0;
    index -= 1
  ) {
    if (
      chronologicalMatches[index]
        .result === "Win"
    ) {
      currentWinStreak += 1;
    } else {
      break;
    }
  }

  return {
    currentWinStreak,
    longestWinStreak,
  };
}

const {
  currentWinStreak,
  longestWinStreak,
} = calculateMatchStreaks();

function calculateTournamentWinStreak() {
  const completedTournaments =
    [...tournamentHistory].reverse();

  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  completedTournaments.forEach(
    (tournament) => {
      const championName =
        tournament.champion?.name
          ?.trim()
          .toLowerCase();

      if (
        championName ===
        normalizedSelectedTeam
      ) {
        runningStreak += 1;

        if (
          runningStreak >
          longestStreak
        ) {
          longestStreak =
            runningStreak;
        }
      } else {
        runningStreak = 0;
      }
    }
  );

  for (
    let index =
      completedTournaments.length - 1;
    index >= 0;
    index -= 1
  ) {
    const championName =
      completedTournaments[
        index
      ].champion?.name
        ?.trim()
        .toLowerCase();

    if (
      championName ===
      normalizedSelectedTeam
    ) {
      currentStreak += 1;
    } else {
      break;
    }
  }

  return {
    currentTournamentWinStreak:
      currentStreak,

    longestTournamentWinStreak:
      longestStreak,
  };
}

const {
  currentTournamentWinStreak,
  longestTournamentWinStreak,
} = calculateTournamentWinStreak();

const playoffHistory =
  tournamentHistory
    .filter((tournament) =>
      tournament.teams?.some(
        (team) =>
          team.name
            .trim()
            .toLowerCase() ===
          normalizedSelectedTeam
      )
    )
    .map((tournament) => {
      const tournamentTeam =
        tournament.teams.find(
          (team) =>
            team.name
              .trim()
              .toLowerCase() ===
            normalizedSelectedTeam
        );

      let seriesWins = 0;
      let seriesLosses = 0;
      let finish = "Participant";

      tournament.rounds.forEach(
        (round) => {
          round.matches.forEach(
            (series) => {
              const teamWasInSeries =
                series.team1?.name
                  ?.trim()
                  .toLowerCase() ===
                  normalizedSelectedTeam ||
                series.team2?.name
                  ?.trim()
                  .toLowerCase() ===
                  normalizedSelectedTeam;

              if (
                !teamWasInSeries ||
                !series.winner
              ) {
                return;
              }

              const teamWon =
                series.winner.name
                  .trim()
                  .toLowerCase() ===
                normalizedSelectedTeam;

              if (teamWon) {
                seriesWins += 1;
              } else {
                seriesLosses += 1;

                if (
                  round.name === "Final"
                ) {
                  finish = "Runner-Up";
                } else if (
                  round.name ===
                  "Semifinals"
                ) {
                  finish = "Semifinal";
                } else if (
                  round.name ===
                  "Quarterfinals"
                ) {
                  finish = "Quarterfinal";
                } else {
                  finish = round.name;
                }
              }
            }
          );
        }
      );

      if (
        tournament.champion?.name
          ?.trim()
          .toLowerCase() ===
        normalizedSelectedTeam
      ) {
        finish = "Champion";
      }

      return {
        id: tournament.id,
        name: tournament.name,
        finish,
        seed: tournamentTeam?.seed,
        elo: tournamentTeam?.elo,
        seriesWins,
        seriesLosses,
        completedAt:
          tournament.completedAt,
      };
    });

return (
  <section className="team-profile-page">

    <div className="team-profile-top-bar">
      <button
        type="button"
        className="team-profile-back"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← Back
      </button>
    </div>

    <header className="team-profile-hero">
      <span className="team-profile-label">
        TEAM PROFILE
      </span>

      <h1>{selectedTeamName}</h1>

      <p>CS Legacy Team Profile</p>
    </header>

    {totalMatches === 0 ? (
      <div className="team-profile-empty">
        <strong>
          No team statistics yet
        </strong>

        <p>
          No completed matches were found
          for this team.
        </p>
      </div>
    ) : (
      <>

        <section className="team-featured-stats">
          <div>
            <strong>
              {winPercentage.toFixed(1)}%
            </strong>

            <span>Win Rate</span>
          </div>

          <div>
            <strong>
              {roundDifference > 0
                ? "+"
                : ""}
              {roundDifference}
            </strong>

            <span>Round Diff</span>
          </div>

          <div>
            <strong>
              {bestMap
                ? bestMap.name
                : "N/A"}
            </strong>

            <span>Best Map</span>
          </div>
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>CAREER</span>
            <h2>Team Record</h2>
          </div>

          <div className="team-record-grid">
            <div className="team-record-stat">
              <strong>
                {totalMatches}
              </strong>
              <span>Matches</span>
            </div>

            <div className="team-record-stat">
              <strong>{wins}</strong>
              <span>Wins</span>
            </div>

            <div className="team-record-stat">
              <strong>{losses}</strong>
              <span>Losses</span>
            </div>

            <div className="team-record-stat">
              <strong>{ties}</strong>
              <span>Ties</span>
            </div>

            <div className="team-record-stat">
              <strong>
                {roundsWon}
              </strong>
              <span>Rounds Won</span>
            </div>

            <div className="team-record-stat">
              <strong>
                {roundsLost}
              </strong>
              <span>Rounds Lost</span>
            </div>
          </div>
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>MOMENTUM</span>
            <h2>🔥 Team Streaks</h2>
          </div>

          <div className="team-streak-list">
            <div className="team-streak-row">
              <div>
                <span>🔥</span>
                <strong>
                  Current Win Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {currentWinStreak}
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>⚡</span>
                <strong>
                  Longest Win Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {longestWinStreak}
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>🏆</span>
                <strong>
                  Current Tournament Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {
                  currentTournamentWinStreak
                }
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>👑</span>
                <strong>
                  Longest Tournament Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {
                  longestTournamentWinStreak
                }
              </span>
            </div>
          </div>
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>LINEUP</span>
            <h2>👥 Roster</h2>
          </div>

          {rosterPlayers.length === 0 ? (
            <div className="team-section-empty">
              Player team information was not
              found for this roster.
            </div>
          ) : (
            <div className="team-roster-list">
              {rosterPlayers.map(
                (player) => (
                  <button
                    type="button"
                    className="team-roster-player"
                    key={player.name}
                    onClick={() => {
                      setSelectedPlayerName(
                        player.name
                      );

                      setPlayerProfileBackPage(
                        "team-profile"
                      );

                      setPage(
                        "player-profile"
                      );
                    }}
                  >
                    <div>
                      <strong>
                        {player.name}
                      </strong>

                      <span>
                        {player.matches}{" "}
                        {player.matches === 1
                          ? "match"
                          : "matches"}
                      </span>
                    </div>

                    <span className="team-roster-arrow">
                      ›
                    </span>
                  </button>
                )
              )}
            </div>
          )}
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>MAP POOL</span>
            <h2>🗺 Map Statistics</h2>
          </div>

          {mapStats.length === 0 ? (
            <div className="team-section-empty">
              No map statistics available.
            </div>
          ) : (
            <div className="team-map-list">
              {mapStats.map((map) => {
                const totalRounds =
                  map.roundsWon +
                  map.roundsLost;

                const roundWinPercentage =
                  totalRounds === 0
                    ? 0
                    : (map.roundsWon /
                        totalRounds) *
                      100;

                const mapRoundDifference =
                  map.roundsWon -
                  map.roundsLost;

                return (
                  <div
                    className="team-map-profile-card"
                    key={map.name}
                  >
                    <div className="team-map-profile-heading">
                      <div>
                        <h3>
                          {map.name}
                        </h3>

                        <span>
                          {map.matches}{" "}
                          {map.matches === 1
                            ? "match"
                            : "matches"}
                        </span>
                      </div>

                      {bestMap?.name ===
                        map.name && (
                        <span className="team-best-map-badge">
                          BEST MAP
                        </span>
                      )}
                    </div>

                    <div className="team-map-record">
                      <strong>
                        {map.wins}-
                        {map.losses}
                        {map.ties > 0 &&
                          `-${map.ties}`}
                      </strong>

                      <span>
                        {map.winPercentage.toFixed(
                          1
                        )}
                        % Win Rate
                      </span>
                    </div>

                    <div className="team-map-progress">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              0,
                              map.winPercentage
                            )
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="team-map-details">
                      <div>
                        <span>Rounds</span>
                        <strong>
                          {map.roundsWon}
                          {" - "}
                          {map.roundsLost}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Round Win %
                        </span>

                        <strong>
                          {roundWinPercentage.toFixed(
                            1
                          )}
                          %
                        </strong>
                      </div>

                      <div>
                        <span>
                          Round Diff
                        </span>

                        <strong>
                          {mapRoundDifference >
                          0
                            ? "+"
                            : ""}
                          {
                            mapRoundDifference
                          }
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>LEGACY</span>
            <h2>🏆 Playoff History</h2>
          </div>

          {playoffHistory.length === 0 ? (
            <div className="team-section-empty">
              This team has not completed a
              tournament yet.
            </div>
          ) : (
            <div className="team-playoff-list">
              {playoffHistory.map(
                (tournament) => (
                  <div
                    className={
                      tournament.finish ===
                      "Champion"
                        ? "team-playoff-card champion"
                        : "team-playoff-card"
                    }
                    key={tournament.id}
                  >
                    <div className="team-playoff-top">
                      <div>
                        <strong>
                          {tournament.name}
                        </strong>

                        {tournament.completedAt && (
                          <span>
                            {
                              tournament.completedAt
                            }
                          </span>
                        )}
                      </div>

                      <span
                        className={
                          tournament.finish ===
                          "Champion"
                            ? "team-playoff-finish champion"
                            : tournament.finish ===
                                "Runner-Up"
                              ? "team-playoff-finish runner-up"
                              : "team-playoff-finish"
                        }
                      >
                        {tournament.finish ===
                        "Champion"
                          ? "🏆 Champion"
                          : tournament.finish}
                      </span>
                    </div>

                    <div className="team-playoff-details">
                      {tournament.seed && (
                        <div>
                          <span>Seed</span>

                          <strong>
                            #
                            {
                              tournament.seed
                            }
                          </strong>
                        </div>
                      )}

                      {tournament.elo && (
                        <div>
                          <span>Elo</span>

                          <strong>
                            {tournament.elo}
                          </strong>
                        </div>
                      )}

                      <div>
                        <span>
                          Series
                        </span>

                        <strong>
                          {
                            tournament.seriesWins
                          }
                          -
                          {
                            tournament.seriesLosses
                          }
                        </strong>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>RECENT RESULTS</span>
            <h2>Match History</h2>
          </div>

          <div className="team-profile-match-list">
            {teamMatches.map(
              (teamMatch, index) => (
                <button
                  type="button"
                  className="team-profile-match-card"
                  key={`${teamMatch.opponent}-${index}`}
                  onClick={() => {
                    setSelectedHistoryMatch(
                      teamMatch.savedMatch
                    );

                    setSummaryBackPage(
                      "team-profile"
                    );

                    setPage(
                      "history-summary"
                    );
                  }}
                >
                  <span
                    className={
                      teamMatch.result ===
                      "Win"
                        ? "team-result-badge win"
                        : teamMatch.result ===
                            "Loss"
                          ? "team-result-badge loss"
                          : "team-result-badge tie"
                    }
                  >
                    {teamMatch.result ===
                    "Win"
                      ? "W"
                      : teamMatch.result ===
                          "Loss"
                        ? "L"
                        : "T"}
                  </span>

                  <div className="team-profile-match-info">
                    <strong>
                      vs.{" "}
                      {teamMatch.opponent}
                    </strong>

                    <span>
                      {teamMatch.map}
                      {teamMatch.date &&
                        ` • ${teamMatch.date}`}
                    </span>
                  </div>

                  <div className="team-profile-match-score">
                    <strong>
                      {
                        teamMatch.teamScore
                      }
                      -
                      {
                        teamMatch.opponentScore
                      }
                    </strong>

                    <span>›</span>
                  </div>
                </button>
              )
            )}
          </div>
        </section>
      </>
    )}
  </section>
);
}

export default TeamProfilePage;