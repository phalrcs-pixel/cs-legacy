import {
  calculatePlayerStats,
} from "../utils/playerStats";

const PLAYER_MILESTONES = {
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

function NewsFeedPage({
  matchHistory,
  tournamentHistory,
  setPage,

  setSelectedPlayerName,
  setPlayerProfileBackPage,

  setSelectedTeamName,
  setTeamProfileBackPage,

  setSelectedHistoryMatch,
  setSummaryBackPage,

  setSelectedTournament,
  setTournamentReplayBackPage,
}) {
  const newsItems = [];

const chronologicalMatches =
  [...matchHistory].reverse();

const playerCareerTotals = {};

chronologicalMatches.forEach(
  (savedMatch) => {
    const completedMatch =
      savedMatch.match;

    if (!completedMatch?.players) {
      return;
    }

    completedMatch.players.forEach(
      (player) => {
        const playerKey =
          player.masterPlayerId ||
          player.name
            .trim()
            .toLowerCase();

        if (!playerCareerTotals[playerKey]) {
          playerCareerTotals[playerKey] = {
            name: player.name,
            kills: 0,
            assists: 0,
            matches: 0,
            mvps: 0,
          };
        }

        const career =
          playerCareerTotals[playerKey];

        const previousKills =
          career.kills;

        const previousAssists =
          career.assists;

        const previousMatches =
          career.matches;

        const previousMvps =
          career.mvps;

        const stats =
          calculatePlayerStats(
            completedMatch,
            player
          );

        career.kills +=
          stats.totalKills;

        career.assists +=
          stats.totalAssists;

        career.matches += 1;

        if (
          savedMatch.mvpName
            ?.trim()
            .toLowerCase() ===
          player.name
            .trim()
            .toLowerCase()
        ) {
          career.mvps += 1;
        }

        PLAYER_MILESTONES.kills.forEach(
          (milestone) => {
            if (
              previousKills < milestone &&
              career.kills >= milestone
            ) {
              newsItems.push({
                id:
                  `kills-${playerKey}-` +
                  `${milestone}`,

                type: "milestone",

                date:
                  savedMatch.completedAt,

                headline:
                  `${player.name} reaches ` +
                  `${milestone.toLocaleString()} ` +
                  `career kills!`,

                description:
                  `${savedMatch.matchName} • ` +
                  `${stats.totalKills} kills in the match`,

                  target: "player",
playerName: player.name,
              });
            }
          }
        );

        PLAYER_MILESTONES.assists.forEach(
          (milestone) => {
            if (
              previousAssists < milestone &&
              career.assists >= milestone
            ) {
              newsItems.push({
                id:
                  `assists-${playerKey}-` +
                  `${milestone}`,

                type: "milestone",

                date:
                  savedMatch.completedAt,

                headline:
                  `${player.name} reaches ` +
                  `${milestone.toLocaleString()} ` +
                  `career assists!`,

                description:
                  savedMatch.matchName,

                  target: "player",
playerName: player.name,
              });
            }
          }
        );

        PLAYER_MILESTONES.matches.forEach(
          (milestone) => {
            if (
              previousMatches < milestone &&
              career.matches >= milestone
            ) {
              newsItems.push({
                id:
                  `matches-${playerKey}-` +
                  `${milestone}`,

                type: "milestone",

                date:
                  savedMatch.completedAt,

                headline:
                  `${player.name} plays ` +
                  `career match #${milestone}`,

                description:
                  savedMatch.matchName,

                  target: "player",
playerName: player.name,
              });
            }
          }
        );

        PLAYER_MILESTONES.mvps.forEach(
          (milestone) => {
            if (
              previousMvps < milestone &&
              career.mvps >= milestone
            ) {
              newsItems.push({
                id:
                  `mvps-${playerKey}-` +
                  `${milestone}`,

                type: "milestone",

                date:
                  savedMatch.completedAt,

                headline:
                  `${player.name} earns ` +
                  `career MVP #${milestone}!`,

                description:
                  savedMatch.matchName,

                  target: "player",
playerName: player.name,
              });
            }
          }
        );
      }
    );
  }
);
  
const teamWinStreaks = {};

chronologicalMatches.forEach(
  (savedMatch) => {
    const completedMatch =
      savedMatch.match;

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

    const winnerName =
      savedMatch.winnerName;

    if (!winnerName || winnerName === "Tie") {
      return;
    }

    [team1Name, team2Name].forEach(
      (teamName) => {
        const teamKey =
          teamName
            .trim()
            .toLowerCase();

        if (
          teamWinStreaks[teamKey] ===
          undefined
        ) {
          teamWinStreaks[teamKey] = 0;
        }

        const teamWon =
          teamName === winnerName;

        if (teamWon) {
          teamWinStreaks[teamKey] += 1;

          const streak =
            teamWinStreaks[teamKey];

          if (
            streak === 3 ||
            streak === 5 ||
            streak === 10 ||
            streak % 5 === 0
          ) {
            newsItems.push({
              id:
                `streak-${savedMatch.id}-` +
                `${teamKey}-${streak}`,

              type: "streak",

              date:
                savedMatch.completedAt,

              headline:
                `${teamName} extends its ` +
                `winning streak to ${streak} maps!`,

              description:
                `${team1Name} ` +
                `${savedMatch.team1Score} - ` +
                `${savedMatch.team2Score} ` +
                `${team2Name}`,

                target: "team",
teamName,
            });
          }
        } else {
          const endedStreak =
            teamWinStreaks[teamKey];

          if (endedStreak >= 5) {
            newsItems.push({
              id:
                `streak-ended-` +
                `${savedMatch.id}-${teamKey}`,

              type: "streak-ended",

              date:
                savedMatch.completedAt,

              headline:
                `${teamName}'s ` +
                `${endedStreak}-map winning ` +
                `streak comes to an end`,

              description:
                `${winnerName} hands them ` +
                `their first loss in ` +
                `${endedStreak + 1} maps.`,

                target: "team",
teamName,
            });
          }

          teamWinStreaks[teamKey] = 0;
        }
      }
    );
  }
);

  matchHistory.forEach((savedMatch) => {
    if (savedMatch.isUpset) {
      newsItems.push({
        id: `upset-${savedMatch.id}`,
        type: "upset",
        date: savedMatch.completedAt,
        headline:
          `${savedMatch.winnerName} pulls off a ` +
          `${savedMatch.upsetLevel?.toLowerCase()} ` +
          `over ${
            savedMatch.winnerName ===
            savedMatch.team1Name
              ? savedMatch.team2Name
              : savedMatch.team1Name
          }`,
        description:
          `${savedMatch.eloDifference} Elo difference • ` +
          `${savedMatch.team1Score}-${savedMatch.team2Score}`,

          target: "match",
savedMatch,
      });
    }

    if (savedMatch.mvpName) {
      newsItems.push({
        id: `mvp-${savedMatch.id}`,
        type: "mvp",
        date: savedMatch.completedAt,
        headline:
          `${savedMatch.mvpName} earns Match MVP`,
        description:
          `${savedMatch.matchName || "Match"} • ` +
          `${savedMatch.map || "Unknown Map"}`,

target: "player",
playerName: savedMatch.mvpName,
      });
    }
  });

const chronologicalTournaments =
  [...tournamentHistory].reverse();

const tournamentWinStreaks = {};

chronologicalTournaments.forEach(
  (tournament) => {
    const championName =
      tournament.champion?.name;

    if (!championName) {
      return;
    }

    const participatingTeams =
      tournament.teams || [];

    participatingTeams.forEach(
      (team) => {
        const teamKey =
          team.name
            .trim()
            .toLowerCase();

        if (
          tournamentWinStreaks[teamKey] ===
          undefined
        ) {
          tournamentWinStreaks[teamKey] = 0;
        }

        const wonTournament =
          team.name === championName;

        if (wonTournament) {
          tournamentWinStreaks[
            teamKey
          ] += 1;

          const streak =
            tournamentWinStreaks[
              teamKey
            ];

          if (streak >= 2) {
            newsItems.push({
              id:
                `tournament-streak-` +
                `${tournament.id}-` +
                `${teamKey}`,

              type:
                "tournament-streak",

              date:
                tournament.completedAt,

              headline:
                `${team.name} wins ` +
                `${streak} straight tournaments!`,

              description:
                `Latest title: ` +
                `${tournament.name}`,

target: "team",
teamName: team.name,
            });
          }
        } else {
          tournamentWinStreaks[
            teamKey
          ] = 0;
        }
      }
    );
  }
);

  tournamentHistory.forEach(
    (tournament) => {
      if (tournament.champion?.name) {
        newsItems.push({
          id: `champion-${tournament.id}`,
          type: "championship",
          date: tournament.completedAt,
          headline:
            `${tournament.champion.name} wins ` +
            `${tournament.name}`,
          description:
            `${tournament.teamCount}-team tournament`,
target: "tournament",
tournament,
        });
      }

      if (tournament.mvp?.name) {
        newsItems.push({
          id: `tournament-mvp-${tournament.id}`,
          type: "tournament-mvp",
          date: tournament.completedAt,
          headline:
            `${tournament.mvp.name} named MVP of ` +
            `${tournament.name}`,
          description:
            `${tournament.mvp.rating} Rating • ` +
            `${tournament.mvp.kills} Kills`,
target: "tournament",
tournament,
        });
      }

      if (
        tournament.allStarTeam?.length > 0
      ) {
        const names =
          tournament.allStarTeam
            .map((player) => player.name)
            .join(", ");

        newsItems.push({
          id: `all-stars-${tournament.id}`,
          type: "all-stars",
          date: tournament.completedAt,
          headline:
            `${tournament.name} All-Star Team announced`,
          description: names,
target: "tournament",
tournament,
        });
      }
    }
  );

  const sortedNews = newsItems.sort(
    (itemA, itemB) =>
      new Date(itemB.date || 0) -
      new Date(itemA.date || 0)
  );

function getNewsIcon(type) {
  if (type === "championship") {
    return "🏆";
  }

  if (type === "tournament-mvp") {
    return "⭐";
  }

  if (type === "all-stars") {
    return "🌟";
  }

  if (type === "upset") {
    return "😱";
  }

  if (type === "mvp") {
    return "🔥";
  }

  if (type === "milestone") {
    return "🎯";
  }

  if (type === "streak") {
    return "🔥";
  }

  if (type === "streak-ended") {
    return "💔";
  }

  if (type === "tournament-streak") {
    return "🏆";
  }

  return "📰";
}

function openNewsItem(news) {
  if (news.target === "player") {
    setSelectedPlayerName(
      news.playerName
    );

    setPlayerProfileBackPage(
      "news-feed"
    );

    setPage("player-profile");
    return;
  }

  if (
    news.target === "match" &&
    news.savedMatch
  ) {
    setSelectedHistoryMatch(
      news.savedMatch
    );

    setSummaryBackPage(
      "news-feed"
    );

    setPage("history-summary");
    return;
  }

  if (
    news.target === "team" &&
    news.teamName
  ) {
    setSelectedTeamName(
      news.teamName
    );

    setTeamProfileBackPage(
      "news-feed"
    );

    setPage("team-profile");
    return;
  }

if (
  news.target === "tournament" &&
  news.tournament
) {
  setSelectedTournament(
    structuredClone(
      news.tournament
    )
  );

  setTournamentReplayBackPage(
    "news-feed"
  );

  setPage(
    "tournament-replay"
  );
}
}

return (
  <section className="news-feed-page">
    <div className="news-feed-top-bar">
      <button
        type="button"
        className="news-feed-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>
    </div>

    <header className="news-feed-hero">
      <span className="news-feed-label">
        CS LEGACY
      </span>

      <h1>📰 News Feed</h1>

      <p>
        Latest results, records, milestones,
        awards, and tournament stories.
      </p>
    </header>

    {sortedNews.length === 0 ? (
      <div className="news-feed-empty">
        <strong>
          No stories yet
        </strong>

        <p>
          Complete matches and tournaments
          to start building your news feed.
        </p>
      </div>
    ) : (
      <>
        <section className="news-feed-featured-section">
          <div className="news-feed-section-heading">
            <span>LATEST STORY</span>
            <h2>Top Headline</h2>
          </div>

          <button
            type="button"
            className={`news-featured-card news-${sortedNews[0].type}`}
            onClick={() =>
              openNewsItem(
                sortedNews[0]
              )
            }
          >
            <div className="news-featured-icon">
              {getNewsIcon(
                sortedNews[0].type
              )}
            </div>

            <div className="news-featured-content">
              <span className="news-featured-type">
                {sortedNews[0].type
                  .replaceAll("-", " ")
                  .toUpperCase()}
              </span>

              <h2>
                {
                  sortedNews[0]
                    .headline
                }
              </h2>

              <p>
                {
                  sortedNews[0]
                    .description
                }
              </p>

              {sortedNews[0].date && (
                <small>
                  {
                    sortedNews[0]
                      .date
                  }
                </small>
              )}
            </div>

            <span className="news-featured-arrow">
              ›
            </span>
          </button>
        </section>

        {sortedNews.length > 1 && (
          <section className="news-feed-all-section">
            <div className="news-feed-section-heading">
              <span>RECENT STORIES</span>
              <h2>Latest News</h2>
            </div>

            <div className="news-feed-list">
              {sortedNews
                .slice(1)
                .map((news) => (
                  <button
                    type="button"
                    className={`news-card news-${news.type}`}
                    key={news.id}
                    onClick={() =>
                      openNewsItem(
                        news
                      )
                    }
                  >
                    <div className="news-card-icon">
                      {getNewsIcon(
                        news.type
                      )}
                    </div>

                    <div className="news-card-main">
                      <span className="news-card-type">
                        {news.type
                          .replaceAll(
                            "-",
                            " "
                          )
                          .toUpperCase()}
                      </span>

                      <h2>
                        {news.headline}
                      </h2>

                      <p>
                        {
                          news.description
                        }
                      </p>

                      {news.date && (
                        <small>
                          {news.date}
                        </small>
                      )}
                    </div>

                    <span className="news-card-arrow">
                      ›
                    </span>
                  </button>
                ))}
            </div>
          </section>
        )}
      </>
    )}
  </section>
);
}

export default NewsFeedPage;