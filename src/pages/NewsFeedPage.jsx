import { LinkedText, LinkRow, SiteLinksContext } from "../components/SiteLinks.jsx";
import { MapPhoto, PlayerFace, TeamTag } from "../site/parts.jsx";
import { Empty, PageHead } from "../site/rankings.jsx";
import { rankingTimestamp } from "../utils/rankingTime.js";
import { formatEventTime, getSavedMatchMvpName } from "../utils/tournamentProgress.js";
import { calculateTournamentSummary } from "../utils/seasonEngine.js";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "../utils/playerStats";
import { getCanonicalPlayerKey } from "../utils/playerCareerStats.js";
import { sortMatchesChronologically } from "../utils/matchOrdering.js";
import { getMatchHighlights } from "../utils/v19Insights.js";
import { getPlayerDisplayName, getPlayerIdentityFields, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { useContext, useEffect, useState } from "react";
import {
  buildV25NewsStories,
  buildCompetitionNewsStories,
  NEWS_CATEGORIES,
  dedupeFeaturedStories,
  newsCategory,
  selectTopHeadlines,
  sortNewsStories,
} from "../utils/newsStories.js";

function newsPlayerLabel(player) {
  const displayName = getPlayerDisplayName(player);
  const versionLabel = getPlayerVersionLabel(player, player?.teamName);
  return versionLabel ? `${displayName} (${versionLabel})` : displayName;
}

function formatNewsRating(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "N/A";
}

function formatNewsCount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number).toLocaleString() : "0";
}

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

// Whose picture goes with a story, and the map it was decided on when there is one.
function storyPicture(news, { teams, matches, byDate }, forLead = false) {
  const player = news.playerName || news.linkPlayers?.[0];
  const saved = news.savedMatch || (["milestone", "mvp", "career-leader", "streak", "streak-ended"].includes(news.type) ? byDate.get(news.date) : null);
  const inMatch = player && saved?.match?.players?.find((item) => item.name === player);
  const team = inMatch ? saved.match.teams?.find((item) => item.id === inMatch.teamId)?.name : teams.get(player);
  const eventId = news.tournament?.id, date = rankingTimestamp(news.date);
  // A story about a team alone, such as a climb in the rankings, stands on the last map they had played by then.
  const lastPlayed = forLead && news.teamName && matches.findLast((item) => item.match?.teams?.some((side) => side.name === news.teamName) && rankingTimestamp(item.completedAt) <= date);
  return {
    map: saved?.map || lastPlayed?.map || news.series?.games?.findLast((game) => game.winner)?.map || (eventId && matches.findLast((match) => match.tournamentId === eventId)?.map),
    player, team: player ? team : news.teamName || saved?.winnerName || news.series?.winner?.name || news.tournament?.champion?.name,
  };
}
// "s1mple (2021 · NAVI)" reads "s1mple (NAVI 2021)", which also makes the team a link. Other dots become commas.
const plainNews = (text) => String(text || "").replace(/\((\d{4}) · ([^)]+)\)/g, "($2 $1)").replace(/ [•·] /g, ", ");
const newsDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" });
const NewsDate = ({ value }) => { const at = rankingTimestamp(value); return <time title={formatEventTime(value)}>{Number.isFinite(at) ? newsDay.format(at) : ""}</time>; };
const StoryFace = ({ player, team, size }) => (player ? <PlayerFace player={player} team={team} size={size} /> : <TeamTag name={team} size={size} />);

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
  setSelectedSeries,
  setSeriesDetailsBackPage,
  powerRankingSnapshots = [],
  seasonStore = null,
  publicView = false,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const newsItems = [];
  const [category, setCategory] = useState("all");
  const [headlineIndex, setHeadlineIndex] = useState(0);
  const [showAllStories, setShowAllStories] = useState(false);
  const [pinnedIds, setPinnedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem("csLegacyPinnedNews") || "[]"); }
    catch { return []; }
  });

const chronologicalMatches =
  sortMatchesChronologically(matchHistory);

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
          getCanonicalPlayerKey(player);

        if (!playerCareerTotals[playerKey]) {
          playerCareerTotals[playerKey] = {
            name: player.name,
            ...getPlayerIdentityFields(player),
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
          getSavedMatchMvpName(savedMatch)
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
                  `${newsPlayerLabel(player)} reaches ` +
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
                  `${newsPlayerLabel(player)} reaches ` +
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
                  `${newsPlayerLabel(player)} plays ` +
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
                  `${newsPlayerLabel(player)} earns ` +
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
    const completedMatch = savedMatch.match || savedMatch;
    const team1Name = savedMatch.team1Name || completedMatch?.teams?.[0]?.name || "Team 1";
    const team2Name = savedMatch.team2Name || completedMatch?.teams?.[1]?.name || "Team 2";

    if (savedMatch.winnerName && savedMatch.winnerName !== "Tie" && Number(savedMatch.seriesBestOf || savedMatch.tournamentMatch?.seriesBestOf || 1) <= 1) {
      newsItems.push({
        id: `result-${savedMatch.id}`,
        type: "result",
        date: savedMatch.completedAt,
        headline: `${savedMatch.winnerName} defeats ${
          savedMatch.winnerName === team1Name ? team2Name : team1Name
        }`,
        description:
          `${savedMatch.team1Score ?? 0}-${savedMatch.team2Score ?? 0} • ` +
          `${savedMatch.map || completedMatch?.map || "Unknown Map"}` +
          `${savedMatch.tournamentName ? ` • ${savedMatch.tournamentName}` : ""}`,
        target: "match",
        savedMatch,
      });
    }

    const notableHighlights = getMatchHighlights(completedMatch)
      .filter((highlight) =>
        highlight.type === "ace" ||
        highlight.type === "clutch" ||
        highlight.type === "comeback" ||
        (highlight.type === "multikill" && highlight.badge === "4K")
      )
      .slice(0, 2);

    notableHighlights.forEach((highlight) => {
      newsItems.push({
        id: `highlight-${savedMatch.id}-${highlight.id}`,
        type: highlight.type,
        date: savedMatch.completedAt,
        headline: highlight.title,
        linkPlayers: highlight.playerName ? [highlight.playerName] : [],
        description:
          `${savedMatch.matchName || "Match"} • ${highlight.detail}` +
          `${savedMatch.map ? ` • ${savedMatch.map}` : ""}`,
        target: "match",
        savedMatch,
      });
    });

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
          // Season 1 used an older rating scale, so its gap has no meaning today.
          `${Number(savedMatch.eloDifference) > 0 && Number(savedMatch.eloDifference) <= 100 ? `${Number(savedMatch.eloDifference).toFixed(1)} rating difference • ` : ""}` +
          `${savedMatch.team1Score}-${savedMatch.team2Score}`,

          target: "match",
savedMatch,
      });
    }

    const mvpName = getSavedMatchMvpName(savedMatch);
    if (mvpName) {
      const mvpPlayer = completedMatch?.players?.find(
        (player) => player.name?.trim().toLowerCase() === mvpName.trim().toLowerCase()
      );
      let mvpDescription =
        `${savedMatch.matchName || "Match"} • ${savedMatch.map || "Unknown Map"}`;

      if (mvpPlayer) {
        const raw = calculatePlayerStats(completedMatch, mvpPlayer);
        const finalStats = finalizePlayerStats(raw, Number(mvpPlayer.adr) || 0, 1);
        const rating = finalStats.playerRating === "N/A" ? "N/A" : Number(finalStats.playerRating).toFixed(2);
        mvpDescription =
          `${rating} rating • ${finalStats.totalKills} K • ` +
          `${Number(finalStats.averageAdr || mvpPlayer.adr || 0).toFixed(1)} ADR`;
      }

      newsItems.push({
        id: `mvp-${savedMatch.id}`,
        type: "mvp",
        date: savedMatch.completedAt,
        headline: `${getPlayerDisplayName(mvpPlayer) || getPlayerDisplayName({ name: mvpName })} earns Match MVP`,
        description: mvpDescription,
        target: "player",
        playerName: mvpName,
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
    (storedTournament) => {
      const tournament = { ...storedTournament, ...calculateTournamentSummary(storedTournament, matchHistory) };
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
            `${newsPlayerLabel(tournament.mvp)} named MVP of ` +
            `${tournament.name}`,
          linkPlayers: [tournament.mvp.name],
          description:
            `${formatNewsRating(tournament.mvp.rating)} Rating • ` +
            `${formatNewsCount(tournament.mvp.kills)} Kills`,
target: "tournament",
tournament,
        });
      }

      if (
        tournament.allStarTeam?.length > 0
      ) {
        const names =
          tournament.allStarTeam
            .map((player) => newsPlayerLabel(player))
            .join(", ");

        newsItems.push({
          id: `all-stars-${tournament.id}`,
          type: "all-stars",
          date: tournament.completedAt,
          headline:
            `${tournament.name} All-Star Team announced`,
          description: names,
          linkPlayers: tournament.allStarTeam.map((player) => player.name),
target: "tournament",
tournament,
        });
      }
    }
  );

  buildV25NewsStories(matchHistory).forEach((story) => {
    if (!newsItems.some((item) => item.id === story.id)) newsItems.push(story);
  });
  let rosterStories = [];
  try { rosterStories = JSON.parse(localStorage.getItem("csLegacyRosterNews") || "[]"); } catch { rosterStories = []; }
  buildCompetitionNewsStories(powerRankingSnapshots, seasonStore, rosterStories).forEach((story) => {
    if (!newsItems.some((item) => item.id === story.id)) newsItems.push(story);
  });

  const sortedNews = sortNewsStories(newsItems);
  const filteredNews = category === "all"
    ? sortedNews
    : sortedNews.filter((item) => newsCategory(item) === category);
  const featuredNews = dedupeFeaturedStories(sortedNews);
  const pinnedHeadlines = featuredNews.filter((item) => pinnedIds.includes(item.id));
  const topHeadlines = [...pinnedHeadlines, ...selectTopHeadlines(featuredNews.filter((item) => !pinnedIds.includes(item.id)), 5)]
    .filter((item, index, rows) => rows.findIndex((candidate) => candidate.id === item.id) === index)
    .slice(0, 5);
  const topHeadline = topHeadlines[headlineIndex % Math.max(1, topHeadlines.length)] || sortedNews[0];

  useEffect(() => {
    // With thousands of stories open below, each turn would redraw them all, so the public page holds still.
    if (topHeadlines.length <= 1 || (publicSite && showAllStories)) return undefined;
    const timer = window.setInterval(() => setHeadlineIndex((current) => (current + 1) % topHeadlines.length), 7000);
    return () => window.clearInterval(timer);
  }, [topHeadlines.length, publicSite, showAllStories]);

  function togglePinned(id) {
    setPinnedIds((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      localStorage.setItem("csLegacyPinnedNews", JSON.stringify(next));
      return next;
    });
  }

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

  if (type === "record-breaker" || type === "career-leader") return "📚";
  if (type === "series-result" || type === "series-mvp") return "🏅";
  if (type === "qualification") return "🎟️";
  if (type === "ranking-change") return "📈";
  if (type === "roster-change") return "👥";
  if (type === "season-award") return "👑";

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

  if (type === "result") {
    return "⚔️";
  }

  if (type === "ace") {
    return "5️⃣";
  }

  if (type === "clutch") {
    return "🧠";
  }

  if (type === "comeback") {
    return "📈";
  }

  if (type === "multikill") {
    return "🔥";
  }

  return "📰";
}

function openNewsItem(news) {
  if (news.target === "series" && news.series) {
    setSelectedSeries?.(structuredClone(news.series));
    setSeriesDetailsBackPage?.("news-feed");
    setPage("series-details");
    return;
  }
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

if (publicSite) {
  const sources = {
    matches: chronologicalMatches,
    byDate: new Map(chronologicalMatches.map((match) => [match.completedAt, match])),
    teams: new Map(chronologicalMatches.flatMap(({ match }) => (match?.players || []).map((player) => [player.name, match.teams?.find((team) => team.id === player.teamId)?.name]))),
  };
  const lead = topHeadline && storyPicture(topHeadline, sources, true);
  const listed = topHeadline ? filteredNews.filter((news) => news.id !== topHeadline.id) : [];
  return (
    <div className="site-page rk">
      <PageHead title="News" onBack={() => setPage("home")} />
      {!topHeadline ? <Empty>No news yet.</Empty> : <>
        <LinkRow className="rk-first rk-hero rk-lead on-photo" label={topHeadline.headline} onOpen={() => openNewsItem(topHeadline)}>
          <MapPhoto map={lead.map} small={false} /><div className="rk-art"><StoryFace {...lead} size="is-bare" /></div>
          <div className="rk-words"><p><NewsDate value={topHeadline.date} /></p><h2><LinkedText player={topHeadline.linkPlayers || topHeadline.playerName}>{plainNews(topHeadline.headline)}</LinkedText></h2><p><LinkedText player={topHeadline.linkPlayers}>{plainNews(topHeadline.description)}</LinkedText></p></div>
        </LinkRow>
        <div className="rk-turn" role="group" aria-label="Top headlines">
          {topHeadlines.map((item, index) => <button type="button" className="rk-dot" aria-pressed={index === headlineIndex % topHeadlines.length} onClick={() => setHeadlineIndex(index)} key={item.id} aria-label={`Headline ${index + 1}`} />)}
          <button type="button" className="site-more" onClick={() => togglePinned(topHeadline.id)}>{pinnedIds.includes(topHeadline.id) ? "Unpin" : "Pin"}</button>
        </div>
        <nav className="site-tabs" aria-label="News categories">{NEWS_CATEGORIES.map(([value, label]) => <button type="button" aria-pressed={category === value} onClick={() => setCategory(value)} key={value}>{label}</button>)}</nav>
        {!listed.length ? <Empty>Nothing here yet.</Empty> : <ol className="rk-news">{listed.slice(0, showAllStories ? undefined : 12).map((news) => <li key={news.id}><LinkRow className="rk-story" label={news.headline} onOpen={() => openNewsItem(news)}>
          <NewsDate value={news.date} /><StoryFace {...storyPicture(news, sources)} />
          <span className="rk-name"><strong><LinkedText player={news.linkPlayers || news.playerName}>{plainNews(news.headline)}</LinkedText></strong><small><LinkedText player={news.linkPlayers}>{plainNews(news.description)}</LinkedText></small></span>
        </LinkRow></li>)}</ol>}
        {listed.length > 12 && <button type="button" className="site-button is-quiet" onClick={() => setShowAllStories((shown) => !shown)}>{showAllStories ? "Show the latest 12" : `Show all ${listed.length.toLocaleString()} stories`}</button>}
      </>}
    </div>
  );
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
        Latest results, standout performances, clutches, aces,
        records, milestones, awards, and tournament stories.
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
            <span>FEATURED STORIES</span>
            <h2>Top Headlines</h2>
          </div>

          <LinkRow
            label={topHeadline.headline}
            className={`news-featured-card news-${topHeadline.type}`}
            onOpen={() => openNewsItem(topHeadline)}
          >
            <div className="news-featured-icon">
              {getNewsIcon(
                topHeadline.type
              )}
            </div>

            <div className="news-featured-content">
              <span className="news-featured-type">
                {topHeadline.type
                  .replaceAll("-", " ")
                  .toUpperCase()}
              </span>

              <h2>
                <LinkedText player={topHeadline.linkPlayers || topHeadline.playerName}>{topHeadline.headline}</LinkedText>
              </h2>

              <p>
                <LinkedText player={topHeadline.linkPlayers}>{topHeadline.description}</LinkedText>
              </p>

              {topHeadline.date && (
                <small>
                  {
                    topHeadline
                      .date
                  }
                </small>
              )}
            </div>

            <span className="news-featured-arrow">
              ›
            </span>
          </LinkRow>
          <div className="news-headline-controls-v25" aria-label="Top headline controls">
            {topHeadlines.map((item, index) => (
              <button type="button" className={index === headlineIndex % topHeadlines.length ? "active" : ""} onClick={() => setHeadlineIndex(index)} key={item.id} aria-label={`Show headline ${index + 1}`} />
            ))}
            <button type="button" className="news-pin-v25" onClick={() => togglePinned(topHeadline.id)}>
              {pinnedIds.includes(topHeadline.id) ? "Unpin headline" : "Pin headline"}
            </button>
          </div>
        </section>

        <nav className="news-category-filters-v25" aria-label="News categories">
          {NEWS_CATEGORIES.map(([value, label]) => (
            <button type="button" className={category === value ? "active" : ""} onClick={() => setCategory(value)} key={value}>{label}</button>
          ))}
        </nav>

        {filteredNews.length > 0 && (
          <section className="news-feed-all-section">
            <div className="news-feed-section-heading">
              <span>RECENT STORIES</span>
              <h2>Latest News</h2>
            </div>

            <div className="news-feed-list">
              {filteredNews
                .filter((news) => news.id !== topHeadline.id)
                .slice(0, publicView && !showAllStories ? 12 : undefined)
                .map((news) => (
                  <LinkRow
                    label={news.headline}
                    className={`news-card news-${news.type}`}
                    key={news.id}
                    onOpen={() =>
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
                        <LinkedText player={news.linkPlayers || news.playerName}>{news.headline}</LinkedText>
                      </h2>

                      <p>
                        <LinkedText player={news.linkPlayers}>{news.description}</LinkedText>
                      </p>

                      {news.date && (
                        <small>
                          {formatEventTime(news.date)}
                        </small>
                      )}
                    </div>

                    <span className="news-card-arrow">
                      ›
                    </span>
                  </LinkRow>
                ))}
            </div>
            {publicView && filteredNews.filter((news) => news.id !== topHeadline.id).length > 12 && (
              <button type="button" className="public-show-all-v27" onClick={() => setShowAllStories((value) => !value)}>
                {showAllStories ? "Show latest 12" : "Show all stories"}
              </button>
            )}
          </section>
        )}
      </>
    )}
  </section>
);
}

export default NewsFeedPage;
