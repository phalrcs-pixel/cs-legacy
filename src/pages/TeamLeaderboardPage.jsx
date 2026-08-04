import { useState } from "react";

export function calculateTeamElo(matchHistory) {
const teamRatings = {};
const startingRating = 5000;
const kFactor = 250;
const minimumRating = 0;
const maximumRating = 10000;

  const getTeam = (teamName) => {
    const key = teamName.trim().toLowerCase();

    if (!teamRatings[key]) {
      teamRatings[key] = {
        name: teamName,
        elo: startingRating,
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        eloChange: 0,
      };
    }

    return teamRatings[key];
  };

[...matchHistory]
  .reverse()
  .forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch?.teams ||
      completedMatch.teams.length < 2
    ) {
      return;
    }

    const team1Name =
      completedMatch.teams[0].name;

    const team2Name =
      completedMatch.teams[1].name;

    const team1Score = Number(
      savedMatch.team1Score ??
        completedMatch.team1Score ??
        0
    );

    const team2Score = Number(
      savedMatch.team2Score ??
        completedMatch.team2Score ??
        0
    );

    const team1 = getTeam(team1Name);
    const team2 = getTeam(team2Name);

    const team1OldElo = team1.elo;
    const team2OldElo = team2.elo;

    const team1Expected =
      1 /
      (1 +
        Math.pow(
          10,
          (team2OldElo - team1OldElo) /
            400
        ));

    const team2Expected =
      1 - team1Expected;

    let team1Result;
    let team2Result;

    if (team1Score > team2Score) {
      team1Result = 1;
      team2Result = 0;

      team1.wins += 1;
      team2.losses += 1;
    } else if (team1Score < team2Score) {
      team1Result = 0;
      team2Result = 1;

      team1.losses += 1;
      team2.wins += 1;
    } else {
      team1Result = 0.5;
      team2Result = 0.5;

      team1.ties += 1;
      team2.ties += 1;
    }

    team1.matches += 1;
    team2.matches += 1;

const scoreDifference = Math.abs(
  team1Score - team2Score
);

const scoreMultiplier =
  1 +
  Math.min(scoreDifference, 10) *
    0.12;

const team1Change =
  kFactor *
  scoreMultiplier *
  (team1Result - team1Expected);

const team2Change =
  kFactor *
  scoreMultiplier *
  (team2Result - team2Expected);

const team1PreviousElo = team1.elo;
const team2PreviousElo = team2.elo;

team1.elo = Math.min(
  maximumRating,
  Math.max(
    minimumRating,
    team1.elo + team1Change
  )
);

team2.elo = Math.min(
  maximumRating,
  Math.max(
    minimumRating,
    team2.elo + team2Change
  )
);

team1.eloChange +=
  team1.elo - team1PreviousElo;

team2.eloChange +=
  team2.elo - team2PreviousElo;
  });

  return Object.values(teamRatings)
    .map((team) => ({
      ...team,
      elo: Math.round(team.elo),
      eloChange: Math.round(team.eloChange),
      winPercentage:
        team.matches === 0
          ? 0
          : (team.wins /
              team.matches) *
            100,
    }))
    .sort(
      (teamA, teamB) =>
        teamB.elo - teamA.elo
    );
}

function TeamLeaderboardPage({
  matchHistory,
  setPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
}) {
  const [sortBy, setSortBy] =
  useState("elo");

  const [searchTerm, setSearchTerm] =
    useState("");

const eloRankings =
  calculateTeamElo(matchHistory);

const eloByTeam = {};

eloRankings.forEach((team) => {
  const teamKey = team.name
    .trim()
    .toLowerCase();

  eloByTeam[teamKey] = team;
});

  const teamTotals = {};

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch.teams ||
      completedMatch.teams.length < 2
    ) {
      return;
    }

    const team1 = completedMatch.teams[0];
    const team2 = completedMatch.teams[1];

    const team1Score =
      savedMatch.team1Score ??
      completedMatch.team1Score ??
      0;

    const team2Score =
      savedMatch.team2Score ??
      completedMatch.team2Score ??
      0;

    completedMatch.teams.forEach((team) => {
      const teamKey = team.name
        .trim()
        .toLowerCase();

      if (!teamTotals[teamKey]) {
        teamTotals[teamKey] = {
          name: team.name,
          matches: 0,
          wins: 0,
          losses: 0,
          ties: 0,
          roundsWon: 0,
          roundsLost: 0,
        };
      }
    });

    const team1Key = team1.name
      .trim()
      .toLowerCase();

    const team2Key = team2.name
      .trim()
      .toLowerCase();

    teamTotals[team1Key].matches += 1;
    teamTotals[team2Key].matches += 1;

    teamTotals[team1Key].roundsWon +=
      team1Score;

    teamTotals[team1Key].roundsLost +=
      team2Score;

    teamTotals[team2Key].roundsWon +=
      team2Score;

    teamTotals[team2Key].roundsLost +=
      team1Score;

    if (team1Score > team2Score) {
      teamTotals[team1Key].wins += 1;
      teamTotals[team2Key].losses += 1;
    } else if (team2Score > team1Score) {
      teamTotals[team2Key].wins += 1;
      teamTotals[team1Key].losses += 1;
    } else {
      teamTotals[team1Key].ties += 1;
      teamTotals[team2Key].ties += 1;
    }
  });

  const teams = Object.values(teamTotals)
    .map((team) => {
      const winPercentage =
        team.matches === 0
          ? 0
          : (team.wins / team.matches) * 100;

      const roundDifference =
        team.roundsWon - team.roundsLost;

const teamKey = team.name
  .trim()
  .toLowerCase();

const eloStats = eloByTeam[teamKey];

return {
  ...team,
  winPercentage,
  roundDifference,
  elo: eloStats?.elo ?? 5000,
  eloChange: eloStats?.eloChange ?? 0,
};
    })
    .sort((teamA, teamB) => {
     if (sortBy === "elo") {
  return teamB.elo - teamA.elo;
}

      if (sortBy === "wins") {
        return teamB.wins - teamA.wins;
      }

      if (sortBy === "matches") {
        return teamB.matches - teamA.matches;
      }

      if (sortBy === "roundDifference") {
        return (
          teamB.roundDifference -
          teamA.roundDifference
        );
      }

      return (
        teamB.winPercentage -
        teamA.winPercentage
      );
    });

  const filteredTeams = teams.filter(
    (team) =>
      team.name
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
  );

return (
  <section className="team-leaderboard-page">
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

      <h1>Team Leaderboard</h1>

      <p>
        Elo rankings, records, and team
        performance across your match history.
      </p>
    </header>

    <div className="leaderboard-filter-card">
      <div className="leaderboard-control-group">
        <label htmlFor="team-sort">
          Sort by
        </label>

        <select
          id="team-sort"
          className="leaderboard-sort"
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value)
          }
        >
          <option value="elo">
            Elo Rating
          </option>

          <option value="winPercentage">
            Win Percentage
          </option>

          <option value="wins">
            Wins
          </option>

          <option value="matches">
            Matches Played
          </option>

          <option value="roundDifference">
            Round Difference
          </option>
        </select>
      </div>

      <div className="leaderboard-control-group">
        <label htmlFor="team-search">
          Search team
        </label>

        <input
          id="team-search"
          className="leaderboard-search-input"
          type="text"
          placeholder="Search by team name..."
          value={searchTerm}
          onChange={(event) =>
            setSearchTerm(event.target.value)
          }
        />
      </div>
    </div>

    {teams.length === 0 ? (
      <div className="leaderboard-empty">
        <strong>
          No team leaderboard yet
        </strong>

        <p>
          Complete some matches to begin
          ranking teams.
        </p>
      </div>
    ) : filteredTeams.length === 0 ? (
      <div className="leaderboard-empty">
        No teams match your search.
      </div>
    ) : (
      <>
        {searchTerm === "" &&
          filteredTeams.length > 0 && (
            <section className="leaderboard-podium-section">
              <div className="leaderboard-section-heading">
                <span>TOP TEAMS</span>
                <h2>Elo Podium</h2>
              </div>

              <div className="leaderboard-podium">
                {filteredTeams
                  .slice(0, 3)
                  .map((team, index) => (
                    <button
                      type="button"
                      className={`leaderboard-podium-card team-rank-${index + 1}`}
                      key={team.name}
                      onClick={() => {
                        setSelectedTeamName(
                          team.name
                        );

                        setTeamProfileBackPage(
                          "team-leaderboard"
                        );

                        setPage(
                          "team-profile"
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
                        {team.name}
                      </strong>

                      <span className="team-podium-elo">
                        {team.elo}
                      </span>

                      <span className="leaderboard-podium-label">
                        Elo
                      </span>

                      <div className="leaderboard-podium-stats">
                        <div>
                          <strong>
                            {team.wins}
                          </strong>
                          <span>W</span>
                        </div>

                        <div>
                          <strong>
                            {team.winPercentage.toFixed(
                              1
                            )}
                            %
                          </strong>
                          <span>Win%</span>
                        </div>

                        <div>
                          <strong
                            className={
                              team.eloChange > 0
                                ? "positive-elo"
                                : team.eloChange < 0
                                  ? "negative-elo"
                                  : ""
                            }
                          >
                            {team.eloChange > 0
                              ? "+"
                              : ""}
                            {team.eloChange}
                          </strong>
                          <span>Δ Elo</span>
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            </section>
          )}

        <section className="leaderboard-ranking-section">
          <div className="leaderboard-section-heading">
            <span>RANKINGS</span>

            <h2>
              {searchTerm
                ? "Search Results"
                : "All Teams"}
            </h2>
          </div>

          <div className="team-ranking-list">
            {filteredTeams.map(
              (team, index) => (
                <button
                  type="button"
                  className="team-ranking-card"
                  key={team.name}
                  onClick={() => {
                    setSelectedTeamName(
                      team.name
                    );

                    setTeamProfileBackPage(
                      "team-leaderboard"
                    );

                    setPage(
                      "team-profile"
                    );
                  }}
                >
                  <div className="player-ranking-position">
                    {index + 1}
                  </div>

                  <div className="team-ranking-main">
                    <strong>
                      {team.name}
                    </strong>

                    <span>
                      {team.wins}-
                      {team.losses}
                      {team.ties > 0 &&
                        `-${team.ties}`}
                      {" • "}
                      {team.matches} matches
                    </span>
                  </div>

                  <div className="team-ranking-elo">
                    <strong>
                      {team.elo}
                    </strong>

                    <span>Elo</span>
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
            <table className="summary-table leaderboard-table team-leaderboard-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Team</th>
                  <th>Elo</th>
                  <th>Δ Elo</th>
                  <th>Matches</th>
                  <th>W</th>
                  <th>L</th>
                  <th>T</th>
                  <th>Win %</th>
                  <th>Rounds Won</th>
                  <th>Rounds Lost</th>
                  <th>Round Diff.</th>
                </tr>
              </thead>

              <tbody>
                {filteredTeams.map(
                  (team, index) => (
                    <tr key={team.name}>
                      <td>
                        {index + 1}
                      </td>

                      <td>
                        <button
                          type="button"
                          className="team-link"
                          onClick={() => {
                            setSelectedTeamName(
                              team.name
                            );

                            setTeamProfileBackPage(
                              "team-leaderboard"
                            );

                            setPage(
                              "team-profile"
                            );
                          }}
                        >
                          {team.name}
                        </button>
                      </td>

                      <td>
                        <strong>
                          {team.elo}
                        </strong>
                      </td>

                      <td
                        className={
                          team.eloChange > 0
                            ? "positive-elo"
                            : team.eloChange < 0
                              ? "negative-elo"
                              : ""
                        }
                      >
                        {team.eloChange > 0
                          ? "+"
                          : ""}
                        {team.eloChange}
                      </td>

                      <td>
                        {team.matches}
                      </td>

                      <td>
                        {team.wins}
                      </td>

                      <td>
                        {team.losses}
                      </td>

                      <td>
                        {team.ties}
                      </td>

                      <td>
                        {team.winPercentage.toFixed(
                          1
                        )}
                        %
                      </td>

                      <td>
                        {team.roundsWon}
                      </td>

                      <td>
                        {team.roundsLost}
                      </td>

                      <td>
                        {team.roundDifference > 0
                          ? "+"
                          : ""}
                        {team.roundDifference}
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

export default TeamLeaderboardPage;