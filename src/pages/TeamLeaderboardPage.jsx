import { countTournamentTitles } from "../utils/tournamentProgress.js";
import { SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { TeamTag } from "../site/parts.jsx";
import { Empty, More, mostPlayedMap, PageHead, Podium, RankList, StatTable } from "../site/rankings.jsx";
import { useContext, useState } from "react";
import { getTeamComparison } from "../utils/matchInsights";
import { getCorrectedTeamSide } from "../utils/sideStats.js";

import { calculateTeamElo } from "../utils/teamElo.js";

// A finished map always compares the same way, so sorting and searching do not work it out again.
const comparisons = new WeakMap();
function matchComparison(match) {
  if (!comparisons.has(match)) comparisons.set(match, getTeamComparison(match));
  return comparisons.get(match);
}
export { calculateTeamElo } from "../utils/teamElo.js";

const signed = (value) => `${value > 0 ? "+" : ""}${value}`;
const share = (key) => (team) => `${team[key].toFixed(1)}%`;
// What the list is sorted by: its name in the menu, beside the number, and the number itself.
const TEAM_SORTS = {
  elo: ["Team rating", "rating", (team) => team.elo.toFixed(1)],
  winPercentage: ["Maps won, %", "maps won", share("winPercentage")],
  wins: ["Wins", "wins", (team) => team.wins],
  matches: ["Maps played", "maps", (team) => team.matches],
  roundDifference: ["Round difference", "rounds", (team) => signed(team.roundDifference)],
  kast: ["KAST", "KAST", share("kast")],
  openings: ["Opening duels won", "opening duels won", share("openingSuccess")],
  trades: ["Trade kills", "trade kills", (team) => team.tradeKills],
  clutches: ["Clutches", "clutches", (team) => team.clutchesWon],
  pistols: ["Pistol rounds won", "pistols won", share("pistolPercentage")],
  postPlant: ["Rounds won after planting", "won after planting", share("postPlantConversion")],
  ct: ["CT rounds won", "CT rounds won", share("ctWinPercentage")],
  t: ["T rounds won", "T rounds won", share("tWinPercentage")],
};
const TEAM_COLUMNS = [
  ["Rating", (team) => team.elo.toFixed(1)], ["Since start", (team) => signed(team.eloChange.toFixed(1))], ["Level", (team) => `${team.ratingBand}${team.provisional ? ", provisional" : ""}`, true], ["Rated results", (team) => team.ratingEvents],
  ["Titles", (team) => team.championshipsWon], ["Maps", (team) => team.matches], ["Wins", (team) => team.wins], ["Losses", (team) => team.losses], ["Ties", (team) => team.ties], ["Won", share("winPercentage")],
  ["Rounds won", (team) => team.roundsWon], ["Rounds lost", (team) => team.roundsLost], ["Round difference", (team) => signed(team.roundDifference)], ["ADR", (team) => team.adr.toFixed(1)], ["KAST", share("kast")],
  ["Opening won", share("openingSuccess")], ["Trades", (team) => team.tradeKills], ["Clutches", (team) => team.clutchesWon], ["Pistols won", share("pistolPercentage")], ["After planting", share("postPlantConversion")],
  ["CT won", share("ctWinPercentage")], ["T won", share("tWinPercentage")],
];

function TeamLeaderboardPage({
  matchHistory,
  tournamentHistory = [],
  setPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
  publicView = false,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [sortBy, setSortBy] =
  useState("elo");

  const [searchTerm, setSearchTerm] =
    useState("");
  const [showAll, setShowAll] = useState(false);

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
          trackedMatches: 0,
          totalDamage: 0,
          playerRounds: 0,
          kastRounds: 0,
          openingKills: 0,
          openingDeaths: 0,
          openingRoundWins: 0,
          tradeKills: 0,
          clutchesWon: 0,
          clutchAttempts: 0,
          aces: 0,
          pistolWins: 0,
          pistolRounds: 0,
          postPlantWins: 0,
          postPlantRounds: 0,
          retakeWins: 0,
          ctWins: 0,
          tWins: 0,
          ctRounds: 0,
          tRounds: 0,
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

    completedMatch.teams.forEach((team) => {
      const teamKey = team.name.trim().toLowerCase();
      const totals = teamTotals[teamKey];
      const teamPlayers = (completedMatch.players || []).filter(
        (player) => player.teamId === team.id
      );
      const trackedPlayers = teamPlayers.filter(
        (player) => player.advancedStats?.source === "csgo-log"
      );

      if (trackedPlayers.length === 0) {
        return;
      }

      totals.trackedMatches += 1;
      trackedPlayers.forEach((player) => {
        const advanced = player.advancedStats || {};
        totals.totalDamage += Number(advanced.totalDamage) || 0;
        totals.playerRounds += Number(advanced.roundsPlayed) || 0;
        totals.kastRounds += Number(advanced.kastRounds) || 0;
        totals.openingKills += Number(advanced.openingKills) || 0;
        totals.openingDeaths += Number(advanced.openingDeaths) || 0;
        totals.openingRoundWins += Number(advanced.openingRoundWins) || 0;
        totals.tradeKills += Number(advanced.tradeKills) || 0;
        totals.clutchesWon += Number(advanced.clutchesWon) || 0;
        totals.clutchAttempts += Number(advanced.clutchAttempts) || 0;
        totals.aces += Number(advanced.multiKills?.five) || 0;
      });

      const comparison = matchComparison(completedMatch).find(
        (entry) => entry.id === team.id
      );

      if (comparison) {
        totals.pistolWins += comparison.pistolWins;
        totals.pistolRounds += comparison.pistolRounds;
        totals.postPlantWins += comparison.postPlantWins;
        totals.postPlantRounds += comparison.postPlantRounds;
        totals.retakeWins += comparison.retakeWins;
        totals.ctWins += comparison.ctWins;
        totals.tWins += comparison.tWins;
      }

      (completedMatch.rounds || []).forEach((round) => {
        if (!round.winnerTeamId) return;
        const side = getCorrectedTeamSide(completedMatch, round, team.id);
        if (side === "CT") totals.ctRounds += 1;
        if (side === "TERRORIST") totals.tRounds += 1;
      });
    });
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
const adr = team.playerRounds === 0 ? 0 : team.totalDamage / team.playerRounds;
const kast = team.playerRounds === 0 ? 0 : (team.kastRounds / team.playerRounds) * 100;
const openingDuels = team.openingKills + team.openingDeaths;
const openingSuccess = openingDuels === 0 ? 0 : (team.openingKills / openingDuels) * 100;
const openingConversion = team.openingKills === 0 ? 0 : (team.openingRoundWins / team.openingKills) * 100;
const postPlantConversion = team.postPlantRounds === 0 ? 0 : (team.postPlantWins / team.postPlantRounds) * 100;
const pistolPercentage = team.pistolRounds === 0 ? 0 : (team.pistolWins / team.pistolRounds) * 100;
const ctWinPercentage = team.ctRounds === 0 ? 0 : (team.ctWins / team.ctRounds) * 100;
const tWinPercentage = team.tRounds === 0 ? 0 : (team.tWins / team.tRounds) * 100;

return {
  ...team,
  winPercentage,
  roundDifference,
  adr,
  kast,
  openingSuccess,
  openingConversion,
  postPlantConversion,
  pistolPercentage,
  ctWinPercentage,
  tWinPercentage,
  elo: eloStats?.elo ?? 50,
  eloChange: eloStats?.eloChange ?? 0,
  ratingEvents: eloStats?.ratingEvents ?? 0,
  provisional: eloStats?.provisional ?? true,
  ratingBand: eloStats?.ratingBand ?? "Average",
  peakElo: eloStats?.peakElo ?? 50,
  lowestElo: eloStats?.lowestElo ?? 50,
  championshipsWon: countTournamentTitles(tournamentHistory, team.name),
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
        return teamB.roundDifference - teamA.roundDifference;
      }

      if (sortBy === "kast") return teamB.kast - teamA.kast;
      if (sortBy === "openings") return teamB.openingSuccess - teamA.openingSuccess;
      if (sortBy === "trades") return teamB.tradeKills - teamA.tradeKills;
      if (sortBy === "clutches") return teamB.clutchesWon - teamA.clutchesWon;
      if (sortBy === "pistols") return teamB.pistolPercentage - teamA.pistolPercentage;
      if (sortBy === "postPlant") return teamB.postPlantConversion - teamA.postPlantConversion;
      if (sortBy === "ct") return teamB.ctWinPercentage - teamA.ctWinPercentage;
      if (sortBy === "t") return teamB.tWinPercentage - teamA.tWinPercentage;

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
  const displayedTeams = publicView && !searchTerm && !showAll
    ? filteredTeams.slice(0, 20)
    : filteredTeams;

if (publicSite) {
  const [, unit, value] = TEAM_SORTS[sortBy];
  const [leader] = filteredTeams;
  const leaderMap = leader && mostPlayedMap(matchHistory, (match) => match.teams?.some((team) => team.name === leader.name));
  const rows = displayedTeams.map((team, index) => ({
    id: team.name,
    label: team.name,
    art: (size) => <TeamTag name={team.name} size={size} />,
    line: `${team.wins} wins, ${team.losses} losses${team.ties > 0 ? `, ${team.ties} ties` : ""}${!index && !searchTerm && leaderMap ? `, most often on ${leaderMap}` : ""}`,
    number: value(team),
    facts: [team.matches, `${team.winPercentage.toFixed(1)}%`, team.championshipsWon, sortBy === "elo" ? signed(team.eloChange.toFixed(1)) : team.elo.toFixed(1)],
    onOpen: () => { setSelectedTeamName(team.name); setTeamProfileBackPage("team-leaderboard"); setPage("team-profile"); },
  }));
  return (
    <div className="site-page rk">
      <PageHead title="Teams" onBack={() => setPage("home")}>
        <div className="rk-filters">
          <label className="site-field">Sort by<select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
            {Object.entries(TEAM_SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label className="site-field">Search<input type="search" placeholder="Team" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} /></label>
        </div>
      </PageHead>
      {!rows.length ? <Empty>{teams.length ? "No teams match your search." : "No maps played yet."}</Empty> : <>
        {!searchTerm && <Podium rows={rows} map={leaderMap} unit={unit} />}
        <RankList rows={searchTerm ? rows : rows.slice(3)} from={searchTerm ? 1 : 4} facts={["Maps", "Won", "Titles", sortBy === "elo" ? "Since start" : "Rating"]} unit={unit} />
        {!searchTerm && filteredTeams.length > 20 && <button type="button" className="site-button is-quiet" onClick={() => setShowAll((shown) => !shown)}>{showAll ? "Show the top 20" : `Show all ${filteredTeams.length} teams`}</button>}
        <More title="All stats"><StatTable rows={displayedTeams} columns={TEAM_COLUMNS} nameLabel="Team" id={(team) => team.name} name={(team) => <><TeamTag name={team.name} size="is-small" /><TeamLink name={team.name} /></>} /></More>
        <More title="How team rating works"><p>Ratings run from 0 to 100, and every team starts at 50. The first five results move a rating faster. Finals count 1.5 times as much, and a clear win earns more than a close one.</p></More>
      </>}
    </div>
  );
}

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
        v20 team ratings, records, and team
        performance across your full match history.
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
            Team Rating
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

          <option value="roundDifference">Round Difference</option>
          <option value="kast">Team KAST</option>
          <option value="openings">Opening Success %</option>
          <option value="trades">Trade Kills</option>
          <option value="clutches">Clutches</option>
          <option value="pistols">Pistol Win %</option>
          <option value="postPlant">Post-Plant %</option>
          <option value="ct">CT Round Win %</option>
          <option value="t">T Round Win %</option>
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

    <details className="team-rating-explainer-v266">
      <summary>How these statistics work <span>⌄</span></summary>
      <div className="team-rating-system-v20 compact-v266">
        <div><span>RATING SCALE</span><strong>0–100</strong><small>Every team starts at 50</small></div>
        <div><span>PROVISIONAL</span><strong>First 5</strong><small>Ratings move faster early</small></div>
        <div><span>CHAMPIONSHIP</span><strong>1.50×</strong><small>Finals carry extra rating stakes</small></div>
        <div><span>QUALITY</span><strong>Series + rounds</strong><small>Decisive wins earn more</small></div>
      </div>
    </details>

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
                <h2>Rating Podium</h2>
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
                        {team.ratingBand}{team.provisional ? " · Provisional" : ""}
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
                          <span>Δ Rating</span>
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
            {displayedTeams.map(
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

                    <span>Rating</span>
                  </div>

                  <span className="player-ranking-arrow">
                    ›
                  </span>
                </button>
              )
            )}
          </div>
          {publicView && !searchTerm && filteredTeams.length > 20 && (
            <button type="button" className="public-show-all-v27" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "Show Top 20" : `Show all ${filteredTeams.length} teams`}
            </button>
          )}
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
                  <th>Rating</th>
                  <th>Δ Rating</th>
                  <th>Tier</th>
                  <th>Rating Events</th>
                  <th>Titles</th>
                  <th>Matches</th>
                  <th>W</th>
                  <th>L</th>
                  <th>T</th>
                  <th>Win %</th>
                  <th>Rounds Won</th>
                  <th>Rounds Lost</th>
                  <th>Round Diff.</th>
                  <th>ADR</th>
                  <th>KAST</th>
                  <th>OP %</th>
                  <th>Trades</th>
                  <th>Clutches</th>
                  <th>Pistol %</th>
                  <th>Post-Plant %</th>
                  <th>CT %</th>
                  <th>T %</th>
                </tr>
              </thead>

              <tbody>
                {displayedTeams.map(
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

                      <td>{team.ratingBand}{team.provisional ? " · Provisional" : ""}</td>
                      <td>{team.ratingEvents}</td>
                      <td>{team.championshipsWon}</td>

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
                        {team.roundDifference > 0 ? "+" : ""}{team.roundDifference}
                      </td>
                      <td>{team.adr.toFixed(1)}</td>
                      <td>{team.kast.toFixed(1)}%</td>
                      <td>{team.openingSuccess.toFixed(1)}%</td>
                      <td>{team.tradeKills}</td>
                      <td>{team.clutchesWon}</td>
                      <td>{team.pistolPercentage.toFixed(1)}%</td>
                      <td>{team.postPlantConversion.toFixed(1)}%</td>
                      <td>{team.ctWinPercentage.toFixed(1)}%</td>
                      <td>{team.tWinPercentage.toFixed(1)}%</td>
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
