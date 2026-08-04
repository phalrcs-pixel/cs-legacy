import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function PlayerProfilePage({
  playerName,
  matchHistory,
  tournamentHistory,
  setPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
  backPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
}) {

function getPlayerStats(player, match) {
  const rawStats =
    calculatePlayerStats(match, player);

  const totals =
    finalizePlayerStats(
      rawStats,
      player.adr || 0,
      1
    );

  return {
    kills: totals.totalKills,
    assists: totals.totalAssists,
    deaths: totals.totalDeaths,
    roundsPlayed: totals.roundsPlayed,
    kasPercentage: totals.kasPercentage,
    adr: Number(totals.averageAdr),
    rating: Number(totals.playerRating),
  };
}

  const normalizedPlayerName =
    (playerName || "").trim().toLowerCase();

  const matchResults = [];

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch.players ||
      !completedMatch.rounds
    ) {
      return;
    }

    const player =
      completedMatch.players.find(
        (currentPlayer) =>
          (currentPlayer.name || "")
            .trim()
            .toLowerCase() ===
          normalizedPlayerName
      );

    if (!player) {
      return;
    }

const stats = getPlayerStats(
    player,
    completedMatch
);

    if (!stats) {
      return;
    }

const playerTeam = completedMatch.teams.find(
  (team) => team.id === player.teamId
);

const playerTeamName = playerTeam
  ? playerTeam.name
  : "";

const winnerName =
  savedMatch.winnerName || "";

const didWin =
  winnerName !== "Tie" &&
  playerTeamName === winnerName;

 matchResults.push({
  id: savedMatch.id,

  matchName:
    savedMatch.matchName ||
    completedMatch.matchName ||
    "Unnamed Match",

  map:
    savedMatch.map ||
    completedMatch.map ||
    "Unknown Map",

  team1Score:
    savedMatch.team1Score ?? 0,

  team2Score:
    savedMatch.team2Score ?? 0,

  completedAt:
    savedMatch.completedAt,

  didWin,

  stats,

  fullMatch: {
    ...completedMatch,
    completedAt: savedMatch.completedAt,
  },
});
  });

const totals = matchResults.reduce(
  (currentTotals, match) => {
    currentTotals.kills +=
      match.stats.kills;

    currentTotals.assists +=
      match.stats.assists;

    currentTotals.deaths +=
      match.stats.deaths;

    currentTotals.adr +=
      match.stats.adr;

    currentTotals.rating +=
      match.stats.rating;

    currentTotals.kas +=
      Number(
        match.stats.kasPercentage
      ) || 0;

    return currentTotals;
  },
  {
    kills: 0,
    assists: 0,
    deaths: 0,
    adr: 0,
    rating: 0,
    kas: 0,
  }
);

const careerHighs = {
  kills: null,
  assists: null,
  adr: null,
  rating: null,
  multikills: null,
};

matchResults.forEach((match) => {
  if (
    !careerHighs.kills ||
    match.stats.kills >
      careerHighs.kills.stats.kills
  ) {
    careerHighs.kills = match;
  }

  if (
    !careerHighs.assists ||
    match.stats.assists >
      careerHighs.assists.stats.assists
  ) {
    careerHighs.assists = match;
  }

  if (
    !careerHighs.adr ||
    match.stats.adr >
      careerHighs.adr.stats.adr
  ) {
    careerHighs.adr = match;
  }

  if (
    !careerHighs.rating ||
    match.stats.rating >
      careerHighs.rating.stats.rating
  ) {
    careerHighs.rating = match;
  }
});

function openCareerHigh(match) {
  if (!match) {
    return;
  }

  setSelectedHistoryMatch(
    match.fullMatch
  );

  setSummaryBackPage(
    "player-profile"
  );

  setPage("history-summary");
}
  
  const matchesPlayed = matchResults.length;

  const wins = matchResults.filter(
  (match) => match.didWin
).length;

const losses = matchesPlayed - wins;

const winPercentage =
  matchesPlayed === 0
    ? 0
    : (wins / matchesPlayed) * 100;

  const careerKd =
    totals.deaths === 0
      ? totals.kills
      : totals.kills / totals.deaths;

const averageAdr =
  matchesPlayed === 0
    ? 0
    : totals.adr / matchesPlayed;

const averageKas =
  matchesPlayed === 0
    ? 0
    : totals.kas / matchesPlayed;

const averageRating =
  matchesPlayed === 0
    ? 0
    : totals.rating / matchesPlayed;

function getKasLevel(kas) {
  if (kas < 60) {
    return "bad";
  }

  if (kas < 75) {
    return "okay";
  }

  return "great";
}

function getAdrLevel(adr) {
  if (adr < 65) {
    return "bad";
  }

  if (adr < 80) {
    return "okay";
  }

  return "great";
}

function getRatingLevel(rating) {
  if (rating < 0.9) {
    return "bad";
  }

  if (rating < 1.1) {
    return "okay";
  }

  return "great";
}

  const bestMatch =
    matchResults.length === 0
      ? null
      : matchResults.reduce(
          (best, current) =>
            current.stats.rating >
            best.stats.rating
              ? current
              : best
        );

  let mvpCount = 0;

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch.players ||
      !completedMatch.rounds
    ) {
      return;
    }

    let highestRating = -Infinity;
    let mvpName = "";

    completedMatch.players.forEach(
      (player) => {
const stats = getPlayerStats(
    player,
    completedMatch
);

        if (
          stats &&
          stats.rating > highestRating
        ) {
          highestRating = stats.rating;
          mvpName = player.name;
        }
      }
    );

    if (
      (mvpName || "")
        .trim()
        .toLowerCase() ===
      normalizedPlayerName
    ) {
      mvpCount += 1;
    }
  });

const milestoneLevels = {
  kills: [
    100,
    250,
    500,
    1000,
    1500,
    2000,
    2500,
    5000,
  ],

  assists: [
    100,
    250,
    500,
    1000,
  ],

  matches: [
    10,
    25,
    50,
    100,
    250,
  ],

  mvps: [
    5,
    10,
    25,
    50,
    100,
  ],
};

function getReachedMilestones(
  value,
  milestones
) {
  return milestones.filter(
    (milestone) =>
      value >= milestone
  );
}

const reachedMilestones = {
  kills: getReachedMilestones(
    totals.kills,
    milestoneLevels.kills
  ),

  assists: getReachedMilestones(
    totals.assists,
    milestoneLevels.assists
  ),

  matches: getReachedMilestones(
    matchesPlayed,
    milestoneLevels.matches
  ),

  mvps: getReachedMilestones(
    mvpCount,
    milestoneLevels.mvps
  ),
};

const playerMilestones = [
  ...reachedMilestones.kills.map(
    (milestone) => ({
      id: `kills-${milestone}`,
      icon: "🎯",
      label:
        `${milestone.toLocaleString()} Career Kills`,
    })
  ),

  ...reachedMilestones.assists.map(
    (milestone) => ({
      id: `assists-${milestone}`,
      icon: "🤝",
      label:
        `${milestone.toLocaleString()} Career Assists`,
    })
  ),

  ...reachedMilestones.matches.map(
    (milestone) => ({
      id: `matches-${milestone}`,
      icon: "🎮",
      label:
        `${milestone} Matches Played`,
    })
  ),

  ...reachedMilestones.mvps.map(
    (milestone) => ({
      id: `mvps-${milestone}`,
      icon: "⭐",
      label:
        `${milestone} Match MVPs`,
    })
  ),
];

const tournamentMvps =
  tournamentHistory.filter(
    (tournament) =>
      tournament.mvp?.name
        ?.trim()
        .toLowerCase() ===
      normalizedPlayerName
  );

const tournamentChampionships =
  tournamentHistory.filter(
    (tournament) => {
      if (!tournament.champion) {
        return false;
      }

      return tournamentMatchesPlayerTeam(
        tournament
      );
    }
  );

function tournamentMatchesPlayerTeam(
  tournament
) {
  const tournamentMatches =
    matchHistory.filter(
      (savedMatch) =>
        savedMatch.tournamentId ===
        tournament.id
    );

  return tournamentMatches.some(
    (savedMatch) => {
      const completedMatch =
        savedMatch.match;

      if (!completedMatch) {
        return false;
      }

      const player =
        completedMatch.players.find(
          (currentPlayer) =>
            currentPlayer.name
              .trim()
              .toLowerCase() ===
            normalizedPlayerName
        );

      if (!player) {
        return false;
      }

      const playerTeam =
        completedMatch.teams.find(
          (team) =>
            team.id === player.teamId
        );

      if (!playerTeam) {
        return false;
      }

      return (
        playerTeam.name
          .trim()
          .toLowerCase() ===
        tournament.champion.name
          .trim()
          .toLowerCase()
      );
    }
  );
}

const currentTeamName =
  matchResults.length > 0
    ? (() => {
        const mostRecentMatch =
          matchHistory.find(
            (savedMatch) => {
              const completedMatch =
                savedMatch.match ||
                savedMatch;

              return completedMatch.players?.some(
                (player) =>
                  player.name
                    .trim()
                    .toLowerCase() ===
                  normalizedPlayerName
              );
            }
          );

        const completedMatch =
          mostRecentMatch?.match ||
          mostRecentMatch;

        const player =
          completedMatch?.players?.find(
            (currentPlayer) =>
              currentPlayer.name
                .trim()
                .toLowerCase() ===
              normalizedPlayerName
          );

        const team =
          completedMatch?.teams?.find(
            (currentTeam) =>
              currentTeam.id ===
              player?.teamId
          );

        return team?.name || "";
      })()
    : "";

return (
  <section className="player-profile-page">
    <div className="player-profile-top-bar">
      <button
        type="button"
        className="player-profile-back"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← Back
      </button>
    </div>

<header className="player-profile-hero">
  <span className="player-profile-label">
    PLAYER PROFILE
  </span>

  <h1>{playerName}</h1>

  {currentTeamName && (
    <button
      type="button"
      className="player-current-team"
      onClick={() => {
        setSelectedTeamName(
          currentTeamName
        );

        setTeamProfileBackPage(
          "player-profile"
        );

        setPage(
          "team-profile"
        );
      }}
    >
      {currentTeamName}
    </button>
  )}

  <p>Career Player Profile</p>
</header>

    {matchesPlayed === 0 ? (
      <div className="player-profile-empty">
        <strong>
          No career statistics yet
        </strong>

        <p>
          No completed matches were found
          for this player.
        </p>
      </div>
    ) : (
      <>
        <section className="player-featured-stats">
          <div>
            <strong>
              {averageRating.toFixed(2)}
            </strong>
            <span>Rating</span>
          </div>

          <div>
            <strong>
              {averageAdr.toFixed(1)}
            </strong>
            <span>ADR</span>
          </div>

          <div>
            <strong>
              {careerKd.toFixed(2)}
            </strong>
            <span>K/D</span>
          </div>
        </section>

<section className="player-performance-section">
  <div className="player-section-heading">
    <span>PERFORMANCE</span>
    <h2>Performance Ratings</h2>
  </div>

<div className="player-performance-card">
  <PerformanceBar
    label="KAS"
    value={`${averageKas.toFixed(1)}%`}
    numericValue={averageKas}
    maxValue={100}
    okayStart={60}
    greatStart={75}
    level={getKasLevel(
      averageKas
    )}
  />

  <PerformanceBar
    label="ADR"
    value={averageAdr.toFixed(1)}
    numericValue={averageAdr}
    maxValue={120}
    okayStart={65}
    greatStart={80}
    level={getAdrLevel(
      averageAdr
    )}
  />

  <PerformanceBar
    label="Rating"
    value={averageRating.toFixed(2)}
    numericValue={averageRating}
    maxValue={1.5}
    okayStart={0.9}
    greatStart={1.1}
    level={getRatingLevel(
      averageRating
    )}
  />
</div>
</section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>CAREER</span>
            <h2>Career Statistics</h2>
          </div>

          <div className="player-career-grid">
            <div className="player-career-stat">
              <strong>
                {matchesPlayed}
              </strong>
              <span>Matches</span>
            </div>

            <div className="player-career-stat">
              <strong>{wins}</strong>
              <span>Wins</span>
            </div>

            <div className="player-career-stat">
              <strong>{losses}</strong>
              <span>Losses</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {winPercentage.toFixed(1)}%
              </strong>
              <span>Win Rate</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.kills}
              </strong>
              <span>Kills</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.assists}
              </strong>
              <span>Assists</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.deaths}
              </strong>
              <span>Deaths</span>
            </div>
          </div>
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>AWARDS</span>
            <h2>Accolades</h2>
          </div>

          <div className="player-accolades">
            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  ⭐
                </span>

                <span>Match MVPs</span>
              </div>

              <strong>
                {mvpCount}
              </strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  🥇
                </span>

                <span>
                  Tournament MVPs
                </span>
              </div>

              <strong>
                {tournamentMvps.length}
              </strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  🏆
                </span>

                <span>
                  Tournament Titles
                </span>
              </div>

              <strong>
                {
                  tournamentChampionships.length
                }
              </strong>
            </div>
          </div>
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>PERSONAL BESTS</span>
            <h2>🔥 Career Highs</h2>
          </div>

          <div className="player-career-high-grid">
            <button
              type="button"
              className="player-career-high"
              onClick={() =>
                openCareerHigh(
                  careerHighs.kills
                )
              }
            >
              <span>Most Kills</span>

              <strong>
                {careerHighs.kills
                  ?.stats.kills ?? 0}
              </strong>

              <small>
                {careerHighs.kills
                  ?.matchName}
              </small>
            </button>

            <button
              type="button"
              className="player-career-high"
              onClick={() =>
                openCareerHigh(
                  careerHighs.assists
                )
              }
            >
              <span>Most Assists</span>

              <strong>
                {careerHighs.assists
                  ?.stats.assists ?? 0}
              </strong>

              <small>
                {careerHighs.assists
                  ?.matchName}
              </small>
            </button>

            <button
              type="button"
              className="player-career-high"
              onClick={() =>
                openCareerHigh(
                  careerHighs.adr
                )
              }
            >
              <span>Highest ADR</span>

              <strong>
                {careerHighs.adr
                  ? careerHighs.adr.stats.adr.toFixed(
                      1
                    )
                  : "0.0"}
              </strong>

              <small>
                {careerHighs.adr
                  ?.matchName}
              </small>
            </button>

            <button
              type="button"
              className="player-career-high"
              onClick={() =>
                openCareerHigh(
                  careerHighs.rating
                )
              }
            >
              <span>
                Highest Rating
              </span>

              <strong>
                {careerHighs.rating
                  ? careerHighs.rating.stats.rating.toFixed(
                      2
                    )
                  : "0.00"}
              </strong>

              <small>
                {careerHighs.rating
                  ?.matchName}
              </small>
            </button>
          </div>
        </section>

        {bestMatch && (
          <section className="player-profile-section">
            <div className="player-section-heading">
              <span>
                TOP PERFORMANCE
              </span>
              <h2>Best Match</h2>
            </div>

            <button
              type="button"
              className="player-best-match"
              onClick={() =>
                openCareerHigh(bestMatch)
              }
            >
              <div className="player-best-match-top">
                <div>
                  <strong>
                    {bestMatch.matchName}
                  </strong>

                  <span>
                    {bestMatch.map}
                  </span>
                </div>

                <div className="player-best-rating">
                  <strong>
                    {bestMatch.stats.rating.toFixed(
                      2
                    )}
                  </strong>

                  <span>Rating</span>
                </div>
              </div>

              <div className="player-best-match-stats">
                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .kills
                    }
                  </strong>
                  <span>K</span>
                </div>

                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .assists
                    }
                  </strong>
                  <span>A</span>
                </div>

                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .deaths
                    }
                  </strong>
                  <span>D</span>
                </div>

                <div>
                  <strong>
                    {bestMatch.stats.adr.toFixed(
                      1
                    )}
                  </strong>
                  <span>ADR</span>
                </div>
              </div>
            </button>
          </section>
        )}

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>LEGACY</span>
            <h2>
              🏆 Tournament Achievements
            </h2>
          </div>

          {tournamentMvps.length === 0 &&
          tournamentChampionships.length ===
            0 ? (
            <div className="player-section-empty">
              No tournament achievements
              yet.
            </div>
          ) : (
            <div className="player-achievement-list">
              {tournamentMvps.map(
                (tournament) => (
                  <div
                    className="player-achievement-card"
                    key={`mvp-${tournament.id}`}
                  >
                    <div className="player-achievement-icon">
                      ⭐
                    </div>

                    <div className="player-achievement-info">
                      <strong>
                        Tournament MVP
                      </strong>

                      <span>
                        {tournament.name}
                      </span>

                      {tournament.mvp && (
                        <small>
                          {
                            tournament.mvp
                              .rating
                          }{" "}
                          Rating •{" "}
                          {
                            tournament.mvp
                              .kills
                          }{" "}
                          Kills
                        </small>
                      )}
                    </div>
                  </div>
                )
              )}

              {tournamentChampionships.map(
                (tournament) => (
                  <div
                    className="player-achievement-card champion"
                    key={`title-${tournament.id}`}
                  >
                    <div className="player-achievement-icon">
                      🏆
                    </div>

                    <div className="player-achievement-info">
                      <strong>
                        Tournament Champion
                      </strong>

                      <span>
                        {tournament.name}
                      </span>

                      <small>
                        {
                          tournament
                            .champion?.name
                        }
                      </small>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>PROGRESS</span>
            <h2>🏅 Career Milestones</h2>
          </div>

          {playerMilestones.length === 0 ? (
            <div className="player-section-empty">
              No milestones reached yet.
            </div>
          ) : (
            <div className="player-milestone-list">
              {playerMilestones.map(
                (milestone) => (
                  <div
                    className="player-milestone-item"
                    key={milestone.id}
                  >
                    <span>
                      {milestone.icon}
                    </span>

                    <strong>
                      {milestone.label}
                    </strong>

                    <span className="player-milestone-check">
                      ✓
                    </span>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>
              RECENT RESULTS
            </span>

            <h2>Match History</h2>
          </div>

          <div className="player-match-list">
            {matchResults.map(
              (match) => (
                <button
                  type="button"
                  className="player-match-card"
                  key={match.id}
                  onClick={() => {
                    setSelectedHistoryMatch(
                      match.fullMatch
                    );

                    setSummaryBackPage(
                      "player-profile"
                    );

                    setPage(
                      "history-summary"
                    );
                  }}
                >
                  <div className="player-match-result">
                    <span
                      className={
                        match.didWin
                          ? "player-result-badge win"
                          : "player-result-badge loss"
                      }
                    >
                      {match.didWin
                        ? "W"
                        : "L"}
                    </span>
                  </div>

                  <div className="player-match-info">
                    <strong>
                      {match.matchName}
                    </strong>

                    <span>
                      {match.map}
                    </span>
                  </div>

                  <div className="player-match-score">
                    <strong>
                      {match.team1Score}
                      {" - "}
                      {match.team2Score}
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

function PerformanceBar({
  label,
  value,
  numericValue,
  maxValue,
  okayStart,
  greatStart,
  level,
}) {
  const safeValue = Math.min(
    maxValue,
    Math.max(0, numericValue)
  );

  const rawMarkerPosition =
    (safeValue / maxValue) * 100;

  // Keeps the circle fully inside the bar.
  const markerPosition = Math.min(
    99,
    Math.max(1, rawMarkerPosition)
  );

  const okayPosition =
    (okayStart / maxValue) * 100;

  const greatPosition =
    (greatStart / maxValue) * 100;

  const badLabelPosition =
    okayPosition / 2;

  const okayLabelPosition =
    okayPosition +
    (greatPosition - okayPosition) / 2;

  const greatLabelPosition =
    greatPosition +
    (100 - greatPosition) / 2;

  const barBackground = `
    linear-gradient(
      90deg,
      #e26666 0%,
      #e26666 ${okayPosition}%,
      #e0b54a ${okayPosition}%,
      #e0b54a ${greatPosition}%,
      #55c97a ${greatPosition}%,
      #55c97a 100%
    )
  `;

  return (
    <div className="performance-stat">
      <div className="performance-stat-top">
        <span>{label}</span>

        <strong>{value}</strong>
      </div>

      <div
        className="performance-bar"
        style={{
          background: barBackground,
        }}
      >
        <div
          className="performance-marker"
          style={{
            left: `${markerPosition}%`,
          }}
        />
      </div>

      <div className="performance-labels">
        <span
          className="bad"
          style={{
            left: `${badLabelPosition}%`,
          }}
        >
          Bad
        </span>

        <span
          className="okay"
          style={{
            left: `${okayLabelPosition}%`,
          }}
        >
          Okay
        </span>

        <span
          className="great"
          style={{
            left: `${greatLabelPosition}%`,
          }}
        >
          Great
        </span>
      </div>

      <div
        className={`performance-result ${level}`}
      >
        {level === "bad"
          ? "Bad"
          : level === "okay"
            ? "Okay"
            : "Great"}
      </div>
    </div>
  );
}

export default PlayerProfilePage;
