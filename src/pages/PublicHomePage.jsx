import { EventLink, LinkedText, LinkRow, TeamLink } from "../components/SiteLinks.jsx";
import { reconcileCompletedLiveMatch } from "../utils/stateRepairs.js";
import { buildPlayerCareerLeaderboard } from "../utils/playerCareerStats.js";
import { sortMatchesNewestFirst } from "../utils/matchOrdering.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { useEffect, useState } from "react";
import { buildV25NewsStories, selectTopHeadlines, sortNewsStories } from "../utils/newsStories.js";

function getCompletedMatch(savedMatch) {
  return savedMatch?.match || savedMatch || null;
}

function getScore(savedMatch, index) {
  const match = getCompletedMatch(savedMatch);
  return Number(
    index === 0
      ? savedMatch?.team1Score ?? match?.team1Score ?? 0
      : savedMatch?.team2Score ?? match?.team2Score ?? 0
  );
}

function formatDate(value) {
  if (!value) return "Completed match";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Completed match";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function buildNews(matchHistory, tournamentHistory) {
  const matchItems = sortMatchesNewestFirst(matchHistory).slice(0, 4).map((savedMatch, index) => {
    const match = getCompletedMatch(savedMatch);
    const team1 = match?.teams?.[0]?.name || "Team 1";
    const team2 = match?.teams?.[1]?.name || "Team 2";
    const score1 = getScore(savedMatch, 0);
    const score2 = getScore(savedMatch, 1);
    const winner = score1 === score2 ? "Draw" : score1 > score2 ? team1 : team2;
    return {
      id: savedMatch?.id || `match-news-${index}`,
      type: "result",
      eyebrow: "MATCH RESULT",
      headline: score1 === score2 ? `${team1} and ${team2} draw` : `${winner} defeats ${winner === team1 ? team2 : team1}`,
      detail: `${score1}–${score2} · ${match?.map || "Map"}`,
      date: savedMatch?.completedAt,
    };
  });

  const tournamentItems = (tournamentHistory || []).slice(0, 2).map((tournament, index) => ({
    id: tournament?.id || `tournament-news-${index}`,
    type: "championship",
    eyebrow: "TOURNAMENT",
    headline: tournament?.champion?.name
      ? `${tournament.champion.name} wins ${tournament.name || "the tournament"}`
      : `${tournament?.name || "Tournament"} completed`,
    detail: `${tournament?.teams?.length || tournament?.participants?.length || 0} teams`,
    date: tournament?.completedAt,
  }));

  const supplemental = buildV25NewsStories(matchHistory).map((item) => ({
    ...item,
    eyebrow: item.type.replaceAll("-", " ").toUpperCase(),
    detail: item.description,
  }));
  return sortNewsStories([...tournamentItems, ...supplemental, ...matchItems]);
}

export default function PublicHomePage({
  matchHistory,
  teamDatabase,
  playerDatabase,
  tournament,
  tournamentHistory,
  seasonStore,
  liveMatch,
  setPage,
  setSelectedPlayerName,
  setSelectedTeamName,
  setSelectedHistoryMatch,
  openWrapped,
  openTop20,
}) {
  const [headlineIndex, setHeadlineIndex] = useState(0);
  const recentMatches = sortMatchesNewestFirst(matchHistory).slice(0, 5);
  const topPlayers = buildPlayerCareerLeaderboard(matchHistory)
    .sort((playerA, playerB) => playerB.averageRating - playerA.averageRating)
    .slice(0, 5);
  const topTeams = calculateTeamElo(matchHistory || []).slice(0, 5);
  const news = buildNews(matchHistory, tournamentHistory);
  const topHeadlines = selectTopHeadlines(news, 5);
  const topHeadline = topHeadlines[headlineIndex % Math.max(1, topHeadlines.length)];
  liveMatch = reconcileCompletedLiveMatch(liveMatch, matchHistory);
  const activeMatch = liveMatch?.match;
  const liveFinal = liveMatch?.status === "completed" || Boolean(activeMatch?.logTracking?.gameOver);
  const team1Name = activeMatch?.teams?.[0]?.name || "Team 1";
  const team2Name = activeMatch?.teams?.[1]?.name || "Team 2";

  useEffect(() => {
    if (topHeadlines.length <= 1) return undefined;
    const timer = window.setInterval(() => setHeadlineIndex((current) => (current + 1) % topHeadlines.length), 7000);
    return () => window.clearInterval(timer);
  }, [topHeadlines.length]);

  function openMatch(savedMatch) {
    setSelectedHistoryMatch(savedMatch);
    setPage("history-summary");
  }

  return (
    <section className="public-home-v17">
      <header className="public-home-hero-v17">
        <div>
          <span>CS LEGACY STATISTICS</span>
          <h1>The history lives here.</h1>
          <p>Live matches, career rankings, team ratings, tournaments, records and every result in one public archive.</p>
        </div>
        <div className="public-home-counts-v17" aria-label="Database totals">
          <div><strong>{(matchHistory || []).length}</strong><span>Matches</span></div>
          <div><strong>{(playerDatabase || []).length}</strong><span>Players</span></div>
          <div><strong>{(teamDatabase || []).length}</strong><span>Teams</span></div>
        </div>
      </header>

      {openTop20 && (
        <button type="button" className="wrapped-home-card top20-home-card" onClick={openTop20}>
          <span><strong>Top 20 players of 2026</strong><span>The best players of the year, and why.</span></span>
          <b>Open</b>
        </button>
      )}

      {openWrapped && (
        <button type="button" className="wrapped-home-card" onClick={openWrapped}>
          <span><strong>2026 Wrapped</strong><span>The champions, the upsets and the player of the year.</span></span>
          <b>Play</b>
        </button>
      )}

      {topHeadline && (
        <section className="public-top-headline-v25">
          <LinkRow label={"Read the news"} className="public-top-headline-main-v25" onOpen={() => setPage("news-feed")}>
            <span>TOP HEADLINE</span>
            <strong><LinkedText>{topHeadline.headline}</LinkedText></strong>
            <small><LinkedText>{topHeadline.detail || topHeadline.description}</LinkedText></small>
            <b>Read story ›</b>
          </LinkRow>
          <div className="public-headline-dots-v25" aria-label="Top headlines">
            {topHeadlines.map((item, index) => <button type="button" key={item.id} className={index === headlineIndex % topHeadlines.length ? "active" : ""} onClick={() => setHeadlineIndex(index)} aria-label={`Show headline ${index + 1}`} />)}
          </div>
        </section>
      )}

      {activeMatch && (
        <section className={`public-live-feature-v17 ${liveFinal ? "final" : "live"}`}>
          <div className="public-live-feature-copy-v17">
            <span className="public-live-pill-v17">{liveFinal ? "FINAL" : "● LIVE NOW"}</span>
            <small>{activeMatch.map || "Map"}</small>
          </div>
          <div className="public-live-feature-score-v17">
            <span><TeamLink name={team1Name} /></span>
            <strong>{liveMatch.score?.team1 ?? 0}<i>:</i>{liveMatch.score?.team2 ?? 0}</strong>
            <span><TeamLink name={team2Name} /></span>
          </div>
          <a href={`/live/${encodeURIComponent(liveMatch.sessionId)}`}>
            {liveFinal ? "View match" : "Watch live"} <span>›</span>
          </a>
        </section>
      )}

      <div className="public-dashboard-grid-v17">
        <section className="public-dashboard-card-v17 public-results-v17">
          <div className="public-dashboard-title-v17">
            <div><span>RESULTS</span><h2>Latest matches</h2></div>
            <button type="button" onClick={() => setPage("match-history")}>All matches ›</button>
          </div>
          {recentMatches.length ? recentMatches.map((savedMatch, index) => {
            const match = getCompletedMatch(savedMatch);
            const score1 = getScore(savedMatch, 0);
            const score2 = getScore(savedMatch, 1);
            return (
              <LinkRow label={`Open ${match?.teams?.[0]?.name || "Team 1"} vs ${match?.teams?.[1]?.name || "Team 2"}`} className="public-result-row-v17" key={savedMatch?.id || index} onOpen={() => openMatch(savedMatch)}>
                <div>
                  <strong><TeamLink name={match?.teams?.[0]?.name || "Team 1"} /></strong>
                  <strong><TeamLink name={match?.teams?.[1]?.name || "Team 2"} /></strong>
                </div>
                <div className="public-result-score-v17">
                  <b className={score1 > score2 ? "winner" : ""}>{score1}</b>
                  <b className={score2 > score1 ? "winner" : ""}>{score2}</b>
                </div>
                <small>{match?.map || "Map"}<br />{formatDate(savedMatch?.completedAt)}</small>
              </LinkRow>
            );
          }) : <p className="public-empty-v17">Completed matches will appear here.</p>}
        </section>

        <section className="public-dashboard-card-v17">
          <div className="public-dashboard-title-v17">
            <div><span>RANKINGS</span><h2>Top players</h2></div>
            <button type="button" onClick={() => setPage("leaderboard")}>Full rankings ›</button>
          </div>
          <div className="public-ranking-list-v17">
            {topPlayers.length ? topPlayers.map((player, index) => (
              <LinkRow className="public-ranking-row" label={`Open ${getPlayerDisplayName(player)}`} key={player.name} onOpen={() => { setSelectedPlayerName(player.name); setPage("player-profile"); }}>
                <em>{index + 1}</em>
                <span><strong>{getPlayerDisplayName(player)}</strong><small><TeamLink name={player.teamName}>{getPlayerVersionLabel(player, player.teamName)}</TeamLink> · {player.matches} matches · {player.kd.toFixed(2)} K/D</small></span>
                <b>{player.rating.toFixed(2)}</b>
              </LinkRow>
            )) : <p className="public-empty-v17">Player rankings will appear after matches are completed.</p>}
          </div>
        </section>

        <section className="public-dashboard-card-v17">
          <div className="public-dashboard-title-v17">
            <div><span>RATING</span><h2>Team rankings</h2></div>
            <button type="button" onClick={() => setPage("team-leaderboard")}>All teams ›</button>
          </div>
          <div className="public-ranking-list-v17 team">
            {topTeams.length ? topTeams.map((team, index) => (
              <button type="button" key={team.name} onClick={() => { setSelectedTeamName(team.name); setPage("team-profile"); }}>
                <em>{index + 1}</em>
                <span><strong>{team.name}</strong><small>{team.wins}-{team.losses}{team.ties ? `-${team.ties}` : ""} · {team.winPercentage.toFixed(0)}% win</small></span>
                <b>{team.elo}</b>
              </button>
            )) : <p className="public-empty-v17">Team ratings will appear after matches are completed.</p>}
          </div>
        </section>

        <section className="public-dashboard-card-v17 public-tournament-card-v17">
          <div className="public-dashboard-title-v17">
            <div><span>TOURNAMENT</span><h2><EventLink name={tournament?.name || "Current tournament"} /></h2></div>
            <button type="button" onClick={() => setPage("tournament")}>View bracket ›</button>
          </div>
          {tournament ? (
            <>
              <div className="public-tournament-status-v17">
                <strong>{tournament.status || "In progress"}</strong>
                <span>{tournament.teams?.length || tournament.participants?.length || 0} teams</span>
              </div>
              <p>Follow the bracket and tournament statistics without any admin controls.</p>
              <button className="public-primary-action-v17" type="button" onClick={() => setPage("tournament-stats")}>Tournament stats</button>
            </>
          ) : (
            <p className="public-empty-v17">No tournament is active right now. Past champions are available in Tournament History.</p>
          )}
        </section>

        <section className="public-dashboard-card-v17 public-tournament-card-v17">
          <div className="public-dashboard-title-v17">
            <div><span>SEASONS</span><h2>{(seasonStore?.seasons || []).find((season) => season.id === seasonStore?.activeSeasonId)?.name || (seasonStore?.seasons || [])[0]?.name || "Season archive"}</h2></div>
            <button type="button" onClick={() => setPage("seasons")}>View seasons ›</button>
          </div>
          {(seasonStore?.seasons || []).length ? (
            <>
              <div className="public-tournament-status-v17"><strong>{(seasonStore?.seasons || []).find((season) => season.id === seasonStore?.activeSeasonId)?.status || "Archive"}</strong><span>{(seasonStore?.seasons || []).length} season{(seasonStore?.seasons || []).length === 1 ? "" : "s"}</span></div>
              <p>Season standings, scoped statistics, awards, Season Top 20, and tournament history.</p>
              <button className="public-primary-action-v17" type="button" onClick={() => setPage("seasons")}>Season center</button>
            </>
          ) : <p className="public-empty-v17">Season history will appear here when the first season is created.</p>}
        </section>
      </div>

      <section className="public-news-preview-v17">
        <div className="public-dashboard-title-v17">
          <div><span>NEWS FEED</span><h2>Recent activity</h2></div>
          <button type="button" onClick={() => setPage("news-feed")}>Open news feed ›</button>
        </div>
        <div className="public-news-grid-v17">
          {news.length ? news.slice(0, 4).map((item) => (
            <article key={item.id}>
              <span>{item.eyebrow}</span>
              <strong><LinkedText>{item.headline}</LinkedText></strong>
              <small><LinkedText>{item.detail}</LinkedText></small>
            </article>
          )) : <p className="public-empty-v17">Results, records and tournament milestones will appear here.</p>}
        </div>
      </section>
    </section>
  );
}
