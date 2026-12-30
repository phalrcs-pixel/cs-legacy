import { EventLink, LinkedText, LinkRow, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";
import { RoundStrip, SectionHead, TeamTag } from "../site/parts.jsx";
import { teamLook } from "../site/teamLook.js";
import { buildCompetitionNewsStories, buildV25NewsStories, dedupeFeaturedStories, selectTopHeadlines } from "../utils/newsStories.js";
import { buildPlayerCareerLeaderboard } from "../utils/playerCareerStats.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { buildMatchHistoryEntries } from "../utils/seriesHistory.js";
import { reconcileCompletedLiveMatch } from "../utils/stateRepairs.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { useMemo } from "react";
import "../site/home.css";

const MINIMUM_MAPS = 20;
const time = (value) => Date.parse(value) || 0;
const day = (value) => (time(value) ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const colours = (name) => { const { background, color } = teamLook(name); return { "--team": background, "--team-ink": color }; };

// A single map and a series, in the same shape.
function toResult(entry) {
  if (entry.kind === "series") return { ...entry, maps: entry.matches, teams: [entry.team1Name, entry.team2Name], score: [entry.team1Score, entry.team2Score], event: entry.tournamentName, stage: entry.tournamentRound };
  const saved = entry.savedMatch, teams = saved?.match?.teams || [];
  return {
    id: entry.id, saved, maps: [saved], completedAt: entry.completedAt, winnerName: saved.winnerName,
    teams: [saved.team1Name || teams[0]?.name || "Team 1", saved.team2Name || teams[1]?.name || "Team 2"],
    score: [Number(saved.team1Score) || 0, Number(saved.team2Score) || 0], event: saved.tournamentName, stage: saved.tournamentRound,
  };
}

function Hero({ result, champion, onOpen }) {
  const { teams, score, winnerName, event, stage } = result;
  const winner = teams.includes(winnerName) ? winnerName : teams[0];
  const loser = teams.find((name) => name !== winner);
  const ordered = winner === teams[0] ? score : [...score].reverse();
  return (
    <section className={`home-lead ${winner === teams[0] ? "wins-first" : "wins-second"}`} style={colours(winner)}>
      <div className="home-lead-top">
        <div>
          <h1><TeamLink name={winner} /></h1>
          <p className="home-lead-event">{champion ? <>Champions of <EventLink name={event} /></> : <>Beat <TeamLink name={loser} />{event && <> at <EventLink name={event} /></>}</>}</p>
        </div>
        <p className="home-lead-score" aria-label={`Won ${ordered[0]} to ${ordered[1]}`}>{ordered[0]}-{ordered[1]}</p>
      </div>
      <ol className="home-maps">{result.maps.map((saved) => {
        const flip = saved.team1Name !== winner;
        return <li key={saved.id}><p><span>{saved.map}</span><b>{flip ? saved.team2Score : saved.team1Score}-{flip ? saved.team1Score : saved.team2Score}</b></p><RoundStrip match={saved.match} /></li>;
      })}</ol>
      <div className="home-lead-foot">
        <button type="button" className="home-button" onClick={onOpen}>See the {result.maps.length > 1 ? "series" : "match"}</button>
        <p>{champion && <>{stage || "Final"} against <TeamLink name={loser} />. </>}Every block is a round, dark for the ones {winner} won.</p>
      </div>
    </section>
  );
}

function LiveHero({ liveMatch, final }) {
  const { match, score, sessionId } = liveMatch;
  return (
    <section className="home-lead is-live">
      <h1 className="home-live-score">{[0, 1].map((side) => <p key={side}><TeamLink name={match.teams?.[side]?.name || `Team ${side + 1}`} /><span>{score?.[`team${side + 1}`] ?? 0}</span></p>)}</h1>
      <div className="home-lead-foot">
        <a className="home-button" href={`/live/${encodeURIComponent(sessionId)}`}>{final ? "See the match" : "Watch live"}</a>
        <p>{final ? "Just finished" : "Live now"}{match.map && ` on ${match.map}`}</p>
      </div>
    </section>
  );
}

export default function PublicHomePage({
  matchHistory, tournamentHistory, seasonStore, powerRankingSnapshots, liveMatch, setPage,
  setSelectedPlayerName, setSelectedTeamName, setSelectedHistoryMatch, openSeries, openWrapped, openTop20,
}) {
  const { results, players, teams, events, news } = useMemo(() => {
    const played = (tournamentHistory || []).filter((event) => event.champion?.name).sort((a, b) => time(b.completedAt) - time(a.completedAt));
    const stories = [
      ...played.map((event) => ({ id: `champion-${event.id}`, type: "championship", date: event.completedAt, headline: `${event.champion.name} wins ${event.name}` })),
      ...buildV25NewsStories(matchHistory), ...buildCompetitionNewsStories(powerRankingSnapshots, seasonStore),
    ];
    return {
      results: buildMatchHistoryEntries(matchHistory).sort((a, b) => time(b.completedAt) - time(a.completedAt)).slice(0, 9).map(toResult),
      players: buildPlayerCareerLeaderboard(matchHistory).filter((player) => player.matches >= MINIMUM_MAPS).sort((a, b) => b.averageRating - a.averageRating).slice(0, 5),
      teams: calculateTeamElo(matchHistory || []).slice(0, 5),
      events: played,
      news: selectTopHeadlines(dedupeFeaturedStories(stories), 5),
    };
  }, [matchHistory, tournamentHistory, seasonStore, powerRankingSnapshots]);

  const live = reconcileCompletedLiveMatch(liveMatch, matchHistory);
  const liveFinal = live?.status === "completed" || Boolean(live?.match?.logTracking?.gameOver);
  const [latest] = results;
  const champion = latest && events.some((event) => event.name === latest.event && event.champion.name === latest.winnerName) && /^(grand )?final$/i.test(latest.stage || "");
  const upcoming = (seasonStore?.futureTournaments || []).filter((event) => !["Cancelled", "Completed"].includes(event.status) && !(tournamentHistory || []).some((played) => played.name === event.name));
  const open = (result) => {
    if (result.saved) { setSelectedHistoryMatch(result.saved); setPage("history-summary"); }
    else openSeries(result.series);
  };
  const others = live?.match ? results.slice(0, 8) : results.slice(1);

  return (
    <div className="home">
      {live?.match ? <LiveHero liveMatch={live} final={liveFinal} /> : latest ? <Hero result={latest} champion={champion} onOpen={() => open(latest)} /> : <section><h1>No matches yet</h1></section>}

      {others.length > 0 && <section>
        <SectionHead title="Latest results" action="All matches" onAction={() => setPage("match-history")} />
        <ol className="home-results">{others.map((result) => <li key={result.id}>
          <LinkRow className="home-result" label={`Open ${result.teams.join(" against ")}`} onOpen={() => open(result)}>
            {result.teams.map((name, side) => <p key={name} className={name === result.winnerName ? "is-winner" : undefined}><TeamTag name={name} /><TeamLink name={name} /><b>{result.score[side]}</b></p>)}
            <small>{[result.stage, result.event].filter(Boolean).map((part, index) => <span key={part}>{index > 0 && ", "}<LinkedText>{part}</LinkedText></span>)}{result.saved && ` on ${result.saved.map}`}</small>
          </LinkRow>
        </li>)}</ol>
      </section>}

      {events.length > 0 && <section className="home-champions">
        <SectionHead title="Every champion" action="All tournaments" onAction={() => setPage("tournament-history")} />
        <ol>{events.map((event) => <li key={event.id}><div className="home-champion" style={colours(event.champion.name)}>
          <time>{day(event.completedAt)}</time>
          <strong><TeamLink name={event.champion.name} /></strong>
          <span><EventLink name={event.name} id={event.id} /></span>
          {event.mvp?.name && <small>MVP <PlayerLink name={event.mvp.name}>{getPlayerDisplayName(event.mvp)}</PlayerLink></small>}
        </div></li>)}</ol>
      </section>}

      <section className="home-posters">
        <button type="button" className="home-poster" onClick={openTop20}><em aria-hidden="true">20</em><strong>Top 20 players of 2026</strong><span>Counted down to number one</span></button>
        <button type="button" className="home-poster is-blue" onClick={openWrapped}><em aria-hidden="true">26</em><strong>2026 Wrapped</strong><span>The whole year, then your own team</span></button>
      </section>

      <section className="home-tables">
        <div>
          <SectionHead title="Best players" action="All players" onAction={() => setPage("leaderboard")} />
          <ol>{players.map((player, index) => <li key={player.name}><LinkRow className="home-rank" label={`Open ${getPlayerDisplayName(player)}`} onOpen={() => { setSelectedPlayerName(player.name); setPage("player-profile"); }}>
            <em>{index + 1}</em><TeamTag name={player.teamName} /><span><strong>{getPlayerDisplayName(player)}</strong><small><TeamLink name={player.teamName}>{getPlayerVersionLabel(player, player.teamName)}</TeamLink></small></span><b>{player.rating.toFixed(2)}</b>
          </LinkRow></li>)}</ol>
          <p className="home-note">Career rating, at least {MINIMUM_MAPS} maps</p>
        </div>
        <div>
          <SectionHead title="Best teams" action="All teams" onAction={() => setPage("team-leaderboard")} />
          <ol>{teams.map((team, index) => <li key={team.name}><LinkRow className="home-rank" label={`Open ${team.name}`} onOpen={() => { setSelectedTeamName(team.name); setPage("team-profile"); }}>
            <em>{index + 1}</em><TeamTag name={team.name} /><span><strong>{team.name}</strong><small>{team.wins} wins, {team.losses} losses</small></span><b>{team.elo}</b>
          </LinkRow></li>)}</ol>
          <p className="home-note">Team rating</p>
        </div>
      </section>

      <section className="home-split">
        <div className="home-news">
          <SectionHead title="News" action="All news" onAction={() => setPage("news-feed")} />
          <ol>{news.map((story) => <li key={story.id}><LinkRow className="home-story" label="Read the news" onOpen={() => setPage("news-feed")}><time>{day(story.date)}</time><strong><LinkedText player={story.linkPlayers || story.playerName}>{story.headline}</LinkedText></strong></LinkRow></li>)}</ol>
        </div>
        {upcoming.length > 0 && <div className="home-next">
          <SectionHead title="Coming up" action="Season standings" onAction={() => setPage("seasons")} />
          <ol>{upcoming.map((event) => {
            const slots = event.slots || [], taken = slots.filter((slot) => slot.team?.name);
            return <li key={event.id}><strong><EventLink name={event.name} id={event.id} /></strong><p>{taken.length ? `${taken.length} of ${slots.length} teams are in` : `${slots.length || event.fieldSize} teams, none decided yet`}</p>
              {slots.length > 0 && <div className="home-seats" aria-hidden="true">{[...taken, ...slots.filter((slot) => !slot.team?.name)].map((slot) => <i key={slot.id} style={slot.team?.name ? { background: teamLook(slot.team.name).background } : undefined} />)}</div>}</li>;
          })}</ol>
        </div>}
      </section>
    </div>
  );
}
