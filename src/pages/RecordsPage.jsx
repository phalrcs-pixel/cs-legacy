import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";

function RecordsPage({
  matchHistory,
  tournamentHistory,
  setPage,

  setSelectedPlayerName,
  setPlayerProfileBackPage,

  setSelectedTeamName,
  setTeamProfileBackPage,

  setSelectedHistoryMatch,
  setSummaryBackPage,
}) {
  const playerRecords = {};
  const teamRecords = {};

let highestMatchKills = {
  player: "",
  kills: 0,
  matchName: "",
  savedMatch: null,
};

let highestRating = {
  player: "",
  rating: 0,
  matchName: "",
  savedMatch: null,
};

  // -------------------------
  // MATCH RECORDS
  // -------------------------

  matchHistory.forEach((savedMatch) => {
    const match = savedMatch.match;

    match.players.forEach((player) => {
      if (!playerRecords[player.name]) {
        playerRecords[player.name] = {
          name: player.name,
          kills: 0,
          assists: 0,
          deaths: 0,
          mvps: 0,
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

      playerRecords[player.name].kills +=
        rawStats.totalKills;

      playerRecords[player.name].assists +=
        rawStats.totalAssists;

      playerRecords[player.name].deaths +=
        rawStats.totalDeaths;

if (
  rawStats.totalKills >
  highestMatchKills.kills
) {
  highestMatchKills = {
    player: player.name,
    kills: rawStats.totalKills,
    matchName: savedMatch.matchName,
    savedMatch,
  };
}

      const rating =
        finalStats.playerRating === "N/A"
          ? 0
          : Number(
              finalStats.playerRating
            );

if (rating > highestRating.rating) {
  highestRating = {
    player: player.name,
    rating,
    matchName: savedMatch.matchName,
    savedMatch,
  };
}
    });

    if (savedMatch.mvpName) {
      if (
        playerRecords[
          savedMatch.mvpName
        ]
      ) {
        playerRecords[
          savedMatch.mvpName
        ].mvps += 1;
      }
    }

    [
      savedMatch.team1Name,
      savedMatch.team2Name,
    ].forEach((teamName) => {
      if (!teamRecords[teamName]) {
        teamRecords[teamName] = {
          name: teamName,
          wins: 0,
          losses: 0,
          tournaments: 0,
        };
      }
    });

    if (
      savedMatch.winnerName !== "Tie"
    ) {
      const loser =
        savedMatch.winnerName ===
        savedMatch.team1Name
          ? savedMatch.team2Name
          : savedMatch.team1Name;

      teamRecords[
        savedMatch.winnerName
      ].wins += 1;

      teamRecords[loser].losses += 1;
    }
  });

  // -------------------------
  // TOURNAMENT RECORDS
  // -------------------------

  tournamentHistory.forEach(
    (tournament) => {
      const champion =
        tournament.champion?.name;

      if (champion) {
        if (!teamRecords[champion]) {
          teamRecords[champion] = {
            name: champion,
            wins: 0,
            losses: 0,
            tournaments: 0,
          };
        }

        teamRecords[
          champion
        ].tournaments += 1;
      }
    }
  );

  const players =
    Object.values(playerRecords);

  const teams =
    Object.values(teamRecords);

  const mostKills =
    [...players].sort(
      (a, b) => b.kills - a.kills
    )[0];

  const mostAssists =
    [...players].sort(
      (a, b) =>
        b.assists - a.assists
    )[0];

  const mostMvps =
    [...players].sort(
      (a, b) => b.mvps - a.mvps
    )[0];

  const mostWins =
    [...teams].sort(
      (a, b) => b.wins - a.wins
    )[0];

  const mostTournamentWins =
    [...teams].sort(
      (a, b) =>
        b.tournaments -
        a.tournaments
    )[0];

return (
  <section className="records-page">
    <div className="records-top-bar">
      <button
        type="button"
        className="records-back-button"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>
    </div>

    <header className="records-hero">
      <span className="records-label">
        CS LEGACY
      </span>

      <h1>🏆 Records</h1>

      <p>
        All-time achievements, career leaders,
        and historic performances.
      </p>
    </header>

    {players.length === 0 &&
    teams.length === 0 ? (
      <div className="records-empty">
        <strong>
          No records yet
        </strong>

        <p>
          Complete matches and tournaments to
          build the CS Legacy record book.
        </p>
      </div>
    ) : (
      <>
        <section className="records-section">
          <div className="records-section-heading">
            <span>CAREER LEADERS</span>
            <h2>Player Records</h2>
          </div>

          <div className="records-featured-grid">
            <RecordCard
              icon="🎯"
              title="Most Career Kills"
              value={
                mostKills
                  ? `${mostKills.kills.toLocaleString()} kills`
                  : "N/A"
              }
              holder={mostKills?.name}
              featured
              onClick={() => {
                if (!mostKills) {
                  return;
                }

                setSelectedPlayerName(
                  mostKills.name
                );

                setPlayerProfileBackPage(
                  "records"
                );

                setPage(
                  "player-profile"
                );
              }}
            />

            <RecordCard
              icon="🤝"
              title="Most Career Assists"
              value={
                mostAssists
                  ? `${mostAssists.assists.toLocaleString()} assists`
                  : "N/A"
              }
              holder={
                mostAssists?.name
              }
              onClick={() => {
                if (!mostAssists) {
                  return;
                }

                setSelectedPlayerName(
                  mostAssists.name
                );

                setPlayerProfileBackPage(
                  "records"
                );

                setPage(
                  "player-profile"
                );
              }}
            />

            <RecordCard
              icon="⭐"
              title="Most Match MVPs"
              value={
                mostMvps
                  ? `${mostMvps.mvps} MVPs`
                  : "N/A"
              }
              holder={mostMvps?.name}
              onClick={() => {
                if (!mostMvps) {
                  return;
                }

                setSelectedPlayerName(
                  mostMvps.name
                );

                setPlayerProfileBackPage(
                  "records"
                );

                setPage(
                  "player-profile"
                );
              }}
            />
          </div>
        </section>

        <section className="records-section">
          <div className="records-section-heading">
            <span>PEAK PERFORMANCE</span>
            <h2>Single Match Records</h2>
          </div>

          <div className="records-grid">
            <RecordCard
              icon="🔥"
              title="Most Kills in a Match"
              value={
                highestMatchKills.player
                  ? `${highestMatchKills.kills} kills`
                  : "N/A"
              }
              holder={
                highestMatchKills.player
              }
              detail={
                highestMatchKills.matchName
              }
              onClick={() => {
                if (
                  !highestMatchKills.savedMatch
                ) {
                  return;
                }

                setSelectedHistoryMatch(
                  highestMatchKills.savedMatch
                );

                setSummaryBackPage(
                  "records"
                );

                setPage(
                  "history-summary"
                );
              }}
            />

            <RecordCard
              icon="📈"
              title="Highest Match Rating"
              value={
                highestRating.player
                  ? highestRating.rating.toFixed(
                      2
                    )
                  : "N/A"
              }
              holder={
                highestRating.player
              }
              detail={
                highestRating.matchName
              }
              onClick={() => {
                if (
                  !highestRating.savedMatch
                ) {
                  return;
                }

                setSelectedHistoryMatch(
                  highestRating.savedMatch
                );

                setSummaryBackPage(
                  "records"
                );

                setPage(
                  "history-summary"
                );
              }}
            />
          </div>
        </section>

        <section className="records-section">
          <div className="records-section-heading">
            <span>TEAM LEGACY</span>
            <h2>Team Records</h2>
          </div>

          <div className="records-grid">
            <RecordCard
              icon="⚔️"
              title="Most Match Wins"
              value={
                mostWins
                  ? `${mostWins.wins} wins`
                  : "N/A"
              }
              holder={mostWins?.name}
              onClick={() => {
                if (!mostWins) {
                  return;
                }

                setSelectedTeamName(
                  mostWins.name
                );

                setTeamProfileBackPage(
                  "records"
                );

                setPage(
                  "team-profile"
                );
              }}
            />

            <RecordCard
              icon="🏆"
              title="Most Tournament Titles"
              value={
                mostTournamentWins
                  ? `${mostTournamentWins.tournaments} titles`
                  : "N/A"
              }
              holder={
                mostTournamentWins?.name
              }
              onClick={() => {
                if (
                  !mostTournamentWins
                ) {
                  return;
                }

                setSelectedTeamName(
                  mostTournamentWins.name
                );

                setTeamProfileBackPage(
                  "records"
                );

                setPage(
                  "team-profile"
                );
              }}
            />
          </div>
        </section>
      </>
    )}
  </section>
);
}

function RecordCard({
  icon,
  title,
  value,
  holder,
  detail,
  onClick,
  featured = false,
}) {
  return (
    <button
      type="button"
      className={
        featured
          ? "record-card featured"
          : "record-card"
      }
      onClick={onClick}
    >
      <div className="record-card-top">
        {icon && (
          <span className="record-icon">
            {icon}
          </span>
        )}

        <span className="record-arrow">
          ›
        </span>
      </div>

      <span className="record-title">
        {title}
      </span>

      <strong className="record-value">
        {value}
      </strong>

      {holder && (
        <span className="record-holder">
          {holder}
        </span>
      )}

      {detail && (
        <span className="record-detail">
          {detail}
        </span>
      )}
    </button>
  );
}

export default RecordsPage;