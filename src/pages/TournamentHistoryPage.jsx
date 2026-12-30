import { tournamentFormatLabel } from "../utils/tournamentEngine.js";
import { calculateTournamentSummary } from "../utils/seasonEngine.js";
import { tournamentTierLabel } from "../utils/tournamentTier.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { EventLink, MatchLink, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";

// "2021 · NAVI" beside a player opens that player's team.
function VersionTeam({ player }) {
  const label = getPlayerVersionLabel(player, player.teamName);
  return label ? <TeamLink name={player.teamName}>{label}</TeamLink> : null;
}

function tournamentExtras(tournament, matchHistory) {
  const matches = (matchHistory || []).filter((match) => match.tournamentId === tournament.id || (!match.tournamentId && match.tournamentName === tournament.name));
  const biggestUpset = matches.filter((match) => match.isUpset).sort((a, b) => Number(b.eloDifference || 0) - Number(a.eloDifference || 0))[0] || null;
  const series = [...(tournament?.rounds || [])].flatMap((round) => (round.matches || []).map((match) => ({ ...match, roundName: round.name }))).filter((match) => match.status === "Completed" && match.winner);
  const final = [...series].reverse()[0] || null;
  const finalist = final ? (final.winner?.id === final.team1?.id ? final.team2 : final.team1) : null;
  const semifinal = series.filter((match) => /semi/i.test(match.roundName || ""));
  const semifinalists = semifinal.map((match) => match.winner?.id === match.team1?.id ? match.team2 : match.team1).filter(Boolean);
  // Losers-bracket rounds decide third and below in double elimination.
  const losersBracket = tournament.format === "double-elimination"
    ? series.filter((match) => /loser/i.test(`${match.bracket || ""} ${match.roundName || ""}`)).reverse()
        .map((match) => match.winner?.id === match.team1?.id ? match.team2 : match.team1).filter(Boolean).slice(0, 2)
    : null;
  const finalStandings = [tournament.champion, finalist, ...(losersBracket || semifinalists)].filter((team, index, rows) => team?.name && rows.findIndex((candidate) => candidate?.name === team.name) === index);
  const bestSeries = [...series].sort((a, b) => {
    const aMaps = a.games?.length || 0; const bMaps = b.games?.length || 0;
    const aMargin = (a.games || []).reduce((sum, game) => sum + Math.abs(Number(game.team1Score || 0) - Number(game.team2Score || 0)), 0) / Math.max(1, aMaps);
    const bMargin = (b.games || []).reduce((sum, game) => sum + Math.abs(Number(game.team1Score || 0) - Number(game.team2Score || 0)), 0) / Math.max(1, bMaps);
    return bMaps - aMaps || aMargin - bMargin;
  })[0] || null;
  return { biggestUpset, bestSeries, finalStandings };
}

function TournamentHistoryPage({
  tournamentHistory,
  setPage,
  deleteTournament,
  clearTournamentHistory,
  viewTournamentReplay,
  viewTournamentStats,
  matchHistory = [],
  readOnly = false,
}) {
return (
  <section className="tournament-history-page">
    <div className="tournament-history-top-bar">
      <button
        type="button"
        className="tournament-history-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>

      {!readOnly && tournamentHistory.length > 0 && (
        <button
          type="button"
          className="tournament-history-clear"
          onClick={clearTournamentHistory}
        >
          Clear
        </button>
      )}
    </div>

    <header className="tournament-history-hero">
      <span className="tournament-history-label">
        CS LEGACY
      </span>

      <h1>Tournament History</h1>

      <p>
        Champions, MVPs, and past playoff
        brackets.
      </p>
    </header>

    {tournamentHistory.length === 0 ? (
      <div className="tournament-history-empty">
        <strong>
          No completed tournaments yet
        </strong>

        <p>
          Complete a tournament to build your
          championship history.
        </p>
      </div>
    ) : (
      <div className="tournament-history-list">
        {[...tournamentHistory].sort((a, b) => {
          const aTime = Date.parse(a.completedAt || a.updatedAt || a.createdAt || "") || 0;
          const bTime = Date.parse(b.completedAt || b.updatedAt || b.createdAt || "") || 0;
          return bTime - aTime;
        }).map(
          (savedTournament) => {
            const derived = calculateTournamentSummary(savedTournament, matchHistory);
            const mvp = derived.mvp;
            const allStarTeam = derived.allStarTeam;
            const evps = derived.evps;
            const recap = derived.recap;
            const extras = {
              ...tournamentExtras(savedTournament, matchHistory),
              impactPlayer: [...(derived.players || [])].sort((a, b) => Number(b.roundSwing || 0) - Number(a.roundSwing || 0))[0] || null,
            };
            return (
            <article
              className="tournament-history-card"
              key={savedTournament.id}
            >
              <div className="tournament-history-card-top">
                <div>
                  <span>
                    COMPLETED TOURNAMENT
                  </span>

                  <h2>
                    <EventLink id={savedTournament.id} name={savedTournament.name} />
                  </h2>
                </div>

                <span className="tournament-history-team-count">
                  {savedTournament.teamCount} Teams · {tournamentFormatLabel(savedTournament.format)} · {tournamentTierLabel(savedTournament, true)}
                </span>
              </div>

              <div className="tournament-history-champion">
                <span>
                  🏆 CHAMPION
                </span>

                <strong>
                  {savedTournament.champion?.name
                    ? <TeamLink name={savedTournament.champion.name} />
                    : "Unknown"}
                </strong>
              </div>

              {mvp && (
                <div className="tournament-history-mvp">
                  <div className="tournament-history-mvp-icon">
                    ⭐
                  </div>

                  <div className="tournament-history-mvp-info">
                    <span>
                      TOURNAMENT MVP
                    </span>

                    <strong>
                      <PlayerLink name={mvp.name}>{getPlayerDisplayName(mvp)}</PlayerLink>
                    </strong>

                    <small>
                      <VersionTeam player={mvp} />
                    </small>
                  </div>

                  <div className="tournament-history-mvp-rating">
                    <strong>
                      {Number(mvp.rating || 0).toFixed(2)}
                    </strong>

                    <span>Rating</span>
                  </div>
                </div>
              )}

              {allStarTeam?.length > 0 && (
                <div className="tournament-history-all-stars">
                  <span className="tournament-history-small-label">
                    ALL-STAR TEAM
                  </span>

                  <div className="tournament-history-all-star-list">
                    {allStarTeam.map(
                      (player, index) => (
                        <div
                          className="tournament-history-all-star"
                          key={
                            player.id ||
                            `${player.name}-${index}`
                          }
                        >
                          <span>
                            #{index + 1}
                          </span>

                          <strong>
                            <PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink>
                          </strong>

                          <small>
                            <VersionTeam player={player} /> · {Number(player.rating || 0).toFixed(2)}
                          </small>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {savedTournament.awardsLocked && <p className="season-note">Awards frozen with the completed season.</p>}
              {derived.awardPolicy && <p className="season-note">{derived.awardPolicy.description} Minimum for this event: {derived.awardPolicy.minimumMaps} maps.</p>}
              {evps?.length > 0 && (
                <div className="tournament-history-evps">
                  <span className="tournament-history-small-label">EVPs</span>
                  <div>{evps.map((player) => <span key={player.id || player.name}><strong><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink></strong> <VersionTeam player={player} /> · {Number(player.rating || 0).toFixed(2)}</span>)}</div>
                </div>
              )}

              {recap?.mapsPlayed > 0 && (
                <div className="tournament-history-recap">
                  <span className="tournament-history-small-label">TOURNAMENT RECAP</span>
                  <div className="tournament-history-recap-grid">
                    <div><span>Maps</span><strong>{recap.mapsPlayed}</strong></div>
                    <div><span>Highest Rating</span><strong>{recap.highestRated ? <PlayerLink name={recap.highestRated.name}>{getPlayerDisplayName(recap.highestRated)}</PlayerLink> : "—"} {recap.highestRated ? Number(recap.highestRated.rating).toFixed(2) : ""}</strong></div>
                    <div><span>Kill Leader</span><strong>{recap.killLeader ? <PlayerLink name={recap.killLeader.name}>{getPlayerDisplayName(recap.killLeader)}</PlayerLink> : "—"} {recap.killLeader?.kills || ""}</strong></div>
                    <div><span>Clutch Leader</span><strong>{recap.clutchLeader ? <PlayerLink name={recap.clutchLeader.name}>{getPlayerDisplayName(recap.clutchLeader)}</PlayerLink> : "—"} {recap.clutchLeader?.clutchesWon || 0}</strong></div>
                    <div><span>Biggest Blowout</span><strong>{recap.biggestBlowout ? <><TeamLink name={recap.biggestBlowout.team1Name || recap.biggestBlowout.match?.teams?.[0]?.name || ""} /> <MatchLink id={recap.biggestBlowout.id}>{recap.biggestBlowout.team1Score}-{recap.biggestBlowout.team2Score}</MatchLink> <TeamLink name={recap.biggestBlowout.team2Name || recap.biggestBlowout.match?.teams?.[1]?.name || ""} /></> : "—"}</strong></div>
                    <div><span>Closest Map</span><strong>{recap.closestMatch ? <MatchLink id={recap.closestMatch.id}>{recap.closestMatch.team1Score}-{recap.closestMatch.team2Score}</MatchLink> : "—"}</strong></div>
                  </div>
                </div>
              )}

              <div className="tournament-history-extras-v25">
                {extras.finalStandings.length > 0 && <section><span className="tournament-history-small-label">FINAL PLACINGS</span><ol>{extras.finalStandings.map((team, index) => <li key={team.id || team.name}><b>{index + 1}</b><strong><TeamLink name={team.name} /></strong></li>)}</ol></section>}
                {extras.biggestUpset && <section><span className="tournament-history-small-label">BIGGEST UPSET</span><strong><TeamLink name={extras.biggestUpset.winnerName} /></strong><small><TeamLink name={extras.biggestUpset.team1Name} /> <MatchLink id={extras.biggestUpset.id}>{extras.biggestUpset.team1Score}-{extras.biggestUpset.team2Score}</MatchLink> <TeamLink name={extras.biggestUpset.team2Name} /></small></section>}
                {extras.bestSeries && <section><span className="tournament-history-small-label">FEATURED SERIES</span><strong><TeamLink name={extras.bestSeries.team1?.name} /> vs <TeamLink name={extras.bestSeries.team2?.name} /></strong><small><MatchLink id={extras.bestSeries.games?.at(-1)?.completedMatchId}>{extras.bestSeries.roundName} · BO{extras.bestSeries.bestOf || 3}</MatchLink></small></section>}
                {derived.players?.some((player) => Number.isFinite(Number(player.roundSwing))) && <section><span className="tournament-history-small-label">IMPACT PLAYER</span><strong><PlayerLink name={extras.impactPlayer.name}>{getPlayerDisplayName(extras.impactPlayer)}</PlayerLink></strong><small>{Number(extras.impactPlayer.roundSwing || 0).toFixed(1)}% Round Swing</small></section>}
              </div>

              <div className="tournament-history-meta">
                <div>
                  <span>Completed</span>

                  <strong>
                    {savedTournament.completedAt ||
                      "Unknown"}
                  </strong>
                </div>

                {mvp && (
                  <div>
                    <span>MVP Kills</span>

                    <strong>
                      {mvp.kills}
                    </strong>
                  </div>
                )}
              </div>

              <div className="tournament-history-actions">
                <button
                  type="button"
                  className="tournament-history-view"
                  onClick={() =>
                    viewTournamentReplay(
                      savedTournament
                    )
                  }
                >
                  View Bracket
                  <span>›</span>
                </button>

                {viewTournamentStats && (
                  <button
                    type="button"
                    className="tournament-history-view"
                    onClick={() => viewTournamentStats(savedTournament)}
                  >
                    Tournament Statistics
                    <span>›</span>
                  </button>
                )}

                {!readOnly && (
                  <button
                    type="button"
                    className="tournament-history-delete"
                    onClick={() => deleteTournament(savedTournament.id)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </article>
            );
          }
        )}
      </div>
    )}
  </section>
);
}

export default TournamentHistoryPage;
