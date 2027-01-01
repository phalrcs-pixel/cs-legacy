import TeamOption from "../components/TeamOption.jsx";
import { isTeamPlayable, teamRoster } from "../utils/rosterCompleteness.js";
import BotConsoleCommands from "../components/BotConsoleCommands.jsx";
import { createGameLaunch } from "../utils/automaticMatches.js";
import { AdminHead } from "../site/adminParts.jsx";
import { useMemo, useState } from "react";
import { buildTestLabPlayerStats } from "../utils/testLabStats.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";

const csMaps = [
  "Ancient",
  "Anubis",
  "Cache",
  "Cobblestone",
  "Dust II",
  "Inferno",
  "Mirage",
  "Nuke",
  "Overpass",
  "Train",
  "Vertigo",
];

function seriesScore(series) {
  const matches = series?.matches || [];
  const team1Wins = matches.filter(
    (match) => match.winnerName === series?.team1Name
  ).length;
  const team2Wins = matches.filter(
    (match) => match.winnerName === series?.team2Name
  ).length;
  return { team1Wins, team2Wins };
}

function TestSeriesResults({ series, viewTestStats }) {
  const [sideFilter, setSideFilter] = useState("all");
  if (!series) return null;
  const matches = series.matches || [];
  const { team1Wins, team2Wins } = seriesScore(series);
  const playerAverages = buildTestLabPlayerStats(matches, sideFilter);

  return (
    <>
      <section className="test-lab-score-card">
        <div>
          <span>TEAM 1</span>
          <strong>{series.team1Name}</strong>
        </div>
        <div className="test-lab-series-score">
          <strong>{team1Wins}</strong>
          <span>-</span>
          <strong>{team2Wins}</strong>
        </div>
        <div>
          <span>TEAM 2</span>
          <strong>{series.team2Name}</strong>
        </div>
      </section>

      <section className="test-lab-section">
        <div className="test-lab-section-heading">
          <span>TEST RESULTS</span>
          <h2>
            {matches.length} / {series.totalGames} matches completed
          </h2>
        </div>

        {matches.length === 0 ? (
          <div className="test-lab-empty">
            No test matches completed yet.
          </div>
        ) : (
          <div className="test-lab-result-list">
            {matches.map((savedMatch, index) => (
              <article
                className="test-lab-result-card"
                key={savedMatch.id}
              >
                <div className="test-lab-result-main">
                  <div>
                    <span>
                      GAME {savedMatch.testGameNumber || index + 1}
                    </span>
                    <strong>{savedMatch.map || "Unknown map"}</strong>
                    <small>
                      {savedMatch.mvpName
                        ? `MVP: ${getPlayerDisplayName({ name: savedMatch.mvpName })}`
                        : "MVP unavailable"}
                    </small>
                  </div>
                  <div className="test-lab-result-score">
                    <strong>{savedMatch.team1Score}</strong>
                    <span>-</span>
                    <strong>{savedMatch.team2Score}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => viewTestStats(savedMatch)}
                >
                  View Stats
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {playerAverages.length > 0 && (
        <section className="test-lab-section">
          <div className="test-lab-section-heading">
            <span>BOT PROFILE CHECK</span>
            <h2>Detailed Series Player Stats</h2>
            <p className="test-lab-stats-note">
              Totals are combined across every completed test map. ADR and
              Rating are series averages; KAST and OP % are calculated across
              the selected side rounds.
            </p>
          </div>

          <div className="side-filter-toggle test-lab-side-toggle" role="group" aria-label="Testing Lab player side stats">
            {[
              ["all", "Both"],
              ["ct", "CT"],
              ["t", "T"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={sideFilter === value ? "active" : ""}
                onClick={() => setSideFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="test-lab-player-table-wrap">
            <table className="test-lab-player-table test-lab-player-table-detailed">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Team</th>
                  <th>Maps</th>
                  <th>K</th>
                  <th>A</th>
                  <th>D</th>
                  <th>K/D</th>
                  <th>ADR</th>
                  <th>KAST</th>
                  <th title="Opening kills - opening deaths">OP K-D</th>
                  <th title="Opening duel success percentage">OP %</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                {playerAverages.map((player) => (
                  <tr key={player.key}>
                    <td>
                      <strong>{getPlayerDisplayName(player)}</strong>
                    </td>
                    <td>{player.teamName || "—"}</td>
                    <td>{player.maps}</td>
                    <td>{player.kills}</td>
                    <td>{player.assists}</td>
                    <td>{player.deaths}</td>
                    <td>{player.kd.toFixed(2)}</td>
                    <td>{player.averageAdr.toFixed(1)}</td>
                    <td>{player.kastPercentage.toFixed(1)}%</td>
                    <td>
                      {player.openingKills}-{player.openingDeaths}
                    </td>
                    <td>{player.openingSuccessPercentage.toFixed(1)}%</td>
                    <td className="test-lab-rating-cell">
                      {player.averageRating.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function TestLabPage({
  testLab,
  defaultSpeed = 1,
  teamDatabase,
  playerDatabase,
  setPage,
  startTestSeries,
  startNextTestMatch,
  archiveActiveTestSeries,
  clearTestLab,
  viewTestStats,
}) {
  const alphabeticalTeams = useMemo(() => [...(teamDatabase || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })), [teamDatabase]);
  const [team1Id, setTeam1Id] = useState("");
  const [team2Id, setTeam2Id] = useState("");
  const [totalGames, setTotalGames] = useState(5);
  const [nextMap, setNextMap] = useState("Mirage");

  const activeSeries = testLab?.activeSeries || null;
  const completedCount = activeSeries?.matches?.length || 0;
  const seriesComplete = Boolean(
    activeSeries && completedCount >= Number(activeSeries.totalGames || 0)
  );

  const [speedChoice, setSpeedChoice] = useState(0);
  const [teamOneSide, setTeamOneSide] = useState("ct");
  const hostTimescale = speedChoice || Number(activeSeries?.matches?.at(-1)?.match?.hostTimescale) || defaultSpeed;
  // The same lineups the test match will load, for the commands below.
  const nextTest = useMemo(() => {
    const teams = [activeSeries?.team1Id, activeSeries?.team2Id].map((id) => (teamDatabase || []).find((team) => team.id === id));
    if (teams.some((team) => !team || !isTeamPlayable(team, playerDatabase))) return null;
    return {
      hostTimescale,
      map: nextMap,
      teams: teams.map((team, index) => ({ id: `team-${index + 1}`, name: team.name })),
      players: teams.flatMap((team, index) => teamRoster(team, playerDatabase).map((player) => ({ name: player.name, teamId: `team-${index + 1}` }))),
    };
  }, [activeSeries?.team1Id, activeSeries?.team2Id, teamDatabase, playerDatabase, hostTimescale, nextMap]);

  const selectedTeam1 = useMemo(
    () => teamDatabase.find((team) => team.id === team1Id),
    [teamDatabase, team1Id]
  );
  const selectedTeam2 = useMemo(
    () => teamDatabase.find((team) => team.id === team2Id),
    [teamDatabase, team2Id]
  );

  const team1PlayerCount = selectedTeam1
    ? teamRoster(selectedTeam1, playerDatabase).length
    : 0;
  const team2PlayerCount = selectedTeam2
    ? teamRoster(selectedTeam2, playerDatabase).length
    : 0;

  const setupReady = Boolean(
    team1Id &&
      team2Id &&
      team1Id !== team2Id &&
      isTeamPlayable(selectedTeam1, playerDatabase) &&
      isTeamPlayable(selectedTeam2, playerDatabase)
  );

  return (
    <section className="new-match-page test-lab-page">
      <AdminHead map="Nuke" title="Testing Lab" onBack={() => setPage("home")}>Test matches never count in ratings, records or tournaments.</AdminHead>

      <div className="test-lab-protection-banner">
        <strong>🧪 Test matches are isolated.</strong>
        <span>
          You still get the normal live tracker, match summary, round data,
          player ratings, ADR, K/D, KAST, weapons, clutches, and exports.
        </span>
      </div>

      {!activeSeries ? (
        <section className="test-lab-section">
          <div className="test-lab-section-heading">
            <span>NEW TEST SERIES</span>
            <h2>Choose the teams</h2>
          </div>

          <div className="test-lab-setup-card">
            <label className="new-match-field">
              <span>Team 1</span>
              <select
                value={team1Id}
                onChange={(event) => setTeam1Id(event.target.value)}
              >
                <option value="">Select saved team</option>
                {alphabeticalTeams.map((team) => (
                  <TeamOption key={team.id} team={team} players={playerDatabase} />
                ))}
              </select>
              {selectedTeam1 && (
                <small>{team1PlayerCount} saved players</small>
              )}
            </label>

            <div className="test-lab-vs">VS</div>

            <label className="new-match-field">
              <span>Team 2</span>
              <select
                value={team2Id}
                onChange={(event) => setTeam2Id(event.target.value)}
              >
                <option value="">Select saved team</option>
                {alphabeticalTeams.map((team) => (
                  <TeamOption key={team.id} team={team} players={playerDatabase} />
                ))}
              </select>
              {selectedTeam2 && (
                <small>{team2PlayerCount} saved players</small>
              )}
            </label>

            <label className="new-match-field test-lab-game-count">
              <span>Matches in Test Series</span>
              <select
                value={totalGames}
                onChange={(event) =>
                  setTotalGames(Number(event.target.value))
                }
              >
                {[1, 3, 5, 7, 9].map((count) => (
                  <option key={count} value={count}>
                    {count} match{count === 1 ? "" : "es"}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="new-match-start test-lab-create-button"
              disabled={!setupReady}
              onClick={() =>
                startTestSeries({ team1Id, team2Id, totalGames })
              }
            >
              <span>Create Rating-Safe Series</span>
              <span>›</span>
            </button>

            {!setupReady && (team1Id || team2Id) && (
              <p className="new-match-start-hint">
                Pick two different saved teams that both have five players.
              </p>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className="test-lab-series-header">
            <div>
              <span>ACTIVE TEST SERIES</span>
              <h2>
                {activeSeries.team1Name} vs {activeSeries.team2Name}
              </h2>
              <p>
                The roster is reloaded from your Player Database each time you
                start a test match, so changes to a bot profile can be tested
                in the very next game.
              </p>
            </div>
            <div className="test-lab-progress-badge">
              {completedCount}/{activeSeries.totalGames}
            </div>
          </section>

          {!seriesComplete && (
            <section className="test-lab-next-card">
              <div>
                <span>NEXT TEST</span>
                <h3>Game {completedCount + 1}</h3>
              </div>
              <label className="new-match-field">
                <span>Map</span>
                <select
                  value={nextMap}
                  onChange={(event) => setNextMap(event.target.value)}
                >
                  {csMaps.map((mapName) => (
                    <option key={mapName} value={mapName}>
                      {mapName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="new-match-field">
                <span>Simulation Speed</span>
                <select value={hostTimescale} onChange={(event) => setSpeedChoice(Number(event.target.value))}>
                  <option value={1}>1× Regular</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                </select>
              </label>
              {nextTest && <BotConsoleCommands match={nextTest} teamOneSide={teamOneSide} setTeamOneSide={setTeamOneSide} />}
              <button
                type="button"
                className="new-match-start"
                onClick={() => startNextTestMatch(nextMap, hostTimescale)}
              >
                <span>Start Test Match {completedCount + 1}</span>
                <span>›</span>
              </button>
              <button type="button" className="auto-match-launch" onClick={() => startNextTestMatch(nextMap, hostTimescale, createGameLaunch(teamOneSide))}>
                Start and load it in the game
              </button>
            </section>
          )}

          {seriesComplete && (
            <div className="test-lab-complete-banner">
              <strong>✓ Test series complete</strong>
              <span>
                All {activeSeries.totalGames} matches were kept out of the
                permanent competitive statistics.
              </span>
            </div>
          )}

          <TestSeriesResults
            series={activeSeries}
            viewTestStats={viewTestStats}
          />

          <div className="test-lab-actions">
            <button
              type="button"
              onClick={archiveActiveTestSeries}
            >
              {seriesComplete ? "Start New Test Series" : "Archive & Start Over"}
            </button>
            <button
              type="button"
              className="danger"
              onClick={clearTestLab}
            >
              Clear Test Lab Data
            </button>
          </div>
        </>
      )}

      {(testLab?.seriesHistory || []).length > 0 && (
        <section className="test-lab-section test-lab-history-section">
          <div className="test-lab-section-heading">
            <span>RECENT TESTS</span>
            <h2>Archived Test Series</h2>
          </div>
          <p className="test-lab-history-note">
            The lab keeps the 3 most recent archived test series in your full
            backup. They remain isolated from competitive statistics.
          </p>
          {(testLab.seriesHistory || []).map((series) => (
            <details className="test-lab-history-card" key={series.id}>
              <summary>
                <strong>
                  {series.team1Name} vs {series.team2Name}
                </strong>
                <span>
                  {(series.matches || []).length}/{series.totalGames} matches
                </span>
              </summary>
              <TestSeriesResults
                series={series}
                viewTestStats={viewTestStats}
              />
            </details>
          ))}
        </section>
      )}
    </section>
  );
}

export default TestLabPage;
