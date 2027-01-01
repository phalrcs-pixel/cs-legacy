import { calculateTournamentSummary } from "../utils/seasonEngine.js";
import { tournamentTierLabel } from "../utils/tournamentTier.js";
import { getGroupStandings, tournamentFormatLabel } from "../utils/tournamentEngine.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { useContext, useState } from "react";
import { LinkRow, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { Bracket, EventHero, Groups, Seeds } from "../site/eventParts.jsx";
import "../site/tournaments.css";

function TournamentReplayPage({
  tournament: storedTournament,
  matchHistory = [],
  setPage,
  setSelectedSeries,
  setSeriesDetailsBackPage,
  backPage,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [showGroups, setShowGroups] = useState(false);
  const tournament = storedTournament ? { ...storedTournament, ...calculateTournamentSummary(storedTournament, matchHistory) } : null;
  if (!tournament) {
    return (
      <section className="tournament-replay-page">
        <button
          type="button"
          onClick={() =>
            setPage(
  backPage || "tournament-history"
)
          }
        >
          Back
        </button>

        <p>Tournament could not be found.</p>
      </section>
    );
  }

  const openSeries = (match, round, matchIndex, sourceRef = { stageType: "bracket", matchId: match.id, tournamentId: tournament.id }) => {
    setSelectedSeries({
      ...match,
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      roundName: round.name,
      matchNumber: matchIndex + 1,
      sourceRef,
    });
    setSeriesDetailsBackPage("tournament-replay");
    setPage("series-details");
  };

  if (publicSite) return (
    <div className="site-page events">
      <button type="button" className="site-back" onClick={() => setPage(backPage || "tournament-history")}>Back</button>
      <EventHero event={tournament} mvp={tournament.mvp} matchHistory={matchHistory} onOpenFinal={openSeries} />
      <Bracket event={tournament} onOpen={openSeries} />
      <Groups event={tournament} onOpen={(series, group, index) => openSeries(series, group, index, { stageType: "group", groupId: group.id, matchId: series.id, tournamentId: tournament.id })} />
      <Seeds event={tournament} />
    </div>
  );

return (
  <section className="tournament-replay-page">
    <div className="tournament-replay-top-bar">
      <button
        type="button"
        className="tournament-replay-back"
        onClick={() =>
          setPage(
            backPage ||
              "tournament-history"
          )
        }
      >
        ← Back
      </button>
    </div>

    <header className="tournament-replay-hero">
      <span className="tournament-replay-label">
        TOURNAMENT REPLAY
      </span>

      <h1>{tournament.name}</h1>

      <p>
        {tournamentTierLabel(tournament, true)} · {tournamentFormatLabel(tournament.format)} · Completed{" "}
        {tournament.completedAt || ""}
      </p>
    </header>

    <section className="tournament-replay-champion">
      <span>🏆 CHAMPION</span>

      <strong>
        <TeamLink name={tournament.champion?.name || "Unknown"} />
      </strong>

      <small>
        {tournament.name}
      </small>
    </section>

    {tournament.mvp && (
      <section className="tournament-replay-mvp">
        <div className="tournament-replay-mvp-icon">
          ⭐
        </div>

        <div className="tournament-replay-mvp-info">
          <span>
            TOURNAMENT MVP
          </span>

          <strong>
            <PlayerLink name={tournament.mvp.name}>{getPlayerDisplayName(tournament.mvp)}</PlayerLink>
          </strong>

          <small>
            <TeamLink name={tournament.mvp.teamName}>{getPlayerVersionLabel(tournament.mvp, tournament.mvp.teamName)}</TeamLink>
          </small>
        </div>

        <div className="tournament-replay-mvp-rating">
          <strong>
            {Number.isFinite(Number(tournament.mvp.rating))
              ? Number(tournament.mvp.rating).toFixed(2)
              : ""}
          </strong>

          {tournament.mvp.rating && (
            <span>Rating</span>
          )}
        </div>
      </section>
    )}

    {tournament.groupStage && (
      <button type="button" className="tournament-public-section-toggle-v27" onClick={() => setShowGroups((value) => !value)}>
        <span><b>Group stage</b><small>{tournament.groupStage.groups?.length || 0} groups · final standings</small></span>
        <strong>{showGroups ? "Hide" : "View"}</strong>
      </button>
    )}

    {tournament.groupStage && showGroups && (
      <section className="tournament-replay-groups-v18">
        <div className="tournament-replay-section-heading">
          <span>GROUP STAGE</span>
          <h2>Final Standings</h2>
        </div>
        <div className="tournament-replay-group-grid-v18">
          {(tournament.groupStage.groups || []).map((group) => {
            const standings = getGroupStandings(group);
            const advance = tournament.groupStage.advancePerGroup || 2;
            return (
              <article className="tournament-replay-group-v18" key={group.id}>
                <div><strong>{group.name}</strong><span>{["GSL", "Swiss"].includes(tournament.groupStage.format) ? tournament.groupStage.format : `BO${tournament.groupStage.bestOf || 1}`}</span></div>
                {standings.map((row) => (
                  <p key={row.team.id} className={row.rank <= advance ? "qualified" : ""}>
                    <span>{row.rank}. <TeamLink name={row.team.name} /></span>
                    <strong>{row.wins}-{row.losses}</strong>
                  </p>
                ))}
              </article>
            );
          })}
        </div>
      </section>
    )}

    <section className="tournament-replay-bracket-section">
      <div className="tournament-replay-section-heading">
        <span>{tournament.format === "double-elimination" || tournament.settings?.playoffFormat === "double-elimination" ? "DOUBLE ELIMINATION" : "PLAYOFFS"}</span>
        <h2>Final Bracket</h2>
      </div>

      {(() => {
        const isDouble = tournament.format === "double-elimination" || tournament.settings?.playoffFormat === "double-elimination";
        const compactCard = (match, round, matchIndex, connector = false) => (
          <div className="hltv-series-wrap-v267" key={match.id || `${round.id || round.name}-${matchIndex}`}>
            <LinkRow
              className="tournament-series-card compact-bracket-card-v29 compact-clickable-v266 historical-bracket-card-v271"
              label={`Open ${match.team1?.name || "TBD"} vs ${match.team2?.name || "TBD"}, ${round.name}`}
              onOpen={() => openSeries(match, round, matchIndex)}
            >
              <div className={match.winner?.id === match.team1?.id ? "tournament-team-row winner" : "tournament-team-row"}>
                <div><strong><TeamLink name={match.team1?.name || "TBD"} /></strong></div>
                <strong className="tournament-series-score">{match.team1SeriesWins ?? 0}</strong>
              </div>
              <div className="tournament-series-divider"><span>FT{Math.floor((match.bestOf || 3) / 2) + 1}</span></div>
              <div className={match.winner?.id === match.team2?.id ? "tournament-team-row winner" : "tournament-team-row"}>
                <div><strong><TeamLink name={match.team2?.name || "TBD"} /></strong></div>
                <strong className="tournament-series-score">{match.team2SeriesWins ?? 0}</strong>
              </div>
            </LinkRow>
            {connector && <span className="hltv-connector-v267" aria-hidden="true" />}
          </div>
        );

        if (isDouble) {
          const sections = [
            { key: "upper", label: "Upper Bracket", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Winners") },
            { key: "lower", label: "Lower Bracket", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Losers") },
            { key: "final", label: "Final", rounds: (tournament.rounds || []).filter((round) => round.bracket === "Grand Final") },
          ].filter((section) => section.rounds.length);
          return <div className="hltv-bracket-v267 tournament-replay-hltv-v271">
            {sections.map((section) => <div className={`hltv-bracket-section-v267 ${section.key}`} key={section.key}>
              <h3>{section.label}</h3>
              <div className="hltv-bracket-lane-v267" style={{ "--hltv-rounds": section.rounds.length }}>
                {section.rounds.map((round, roundIndex) => <div className="hltv-round-v267" key={round.id || round.name}>
                  <h4>{round.name}</h4>
                  <div className="hltv-round-matches-v267">
                    {(round.matches || []).map((match, matchIndex) => compactCard(match, round, matchIndex, roundIndex < section.rounds.length - 1))}
                  </div>
                </div>)}
              </div>
            </div>)}
          </div>;
        }

        return <div className="tournament-replay-bracket public-full-bracket-v28" style={{ "--bracket-rounds": Math.max(1, (tournament.rounds || []).length) }}>
          {(tournament.rounds || []).map((round, roundIndex) => <div className="tournament-replay-round" key={round.id || `${round.name}-${roundIndex}`}>
            <div className="tournament-replay-round-heading"><h2>{round.name}</h2></div>
            <div className="tournament-replay-round-matches">
              {(round.matches || []).map((match, matchIndex) => compactCard(match, round, matchIndex, roundIndex < (tournament.rounds || []).length - 1))}
            </div>
          </div>)}
        </div>;
      })()}
    </section>
  </section>
);
}

export default TournamentReplayPage;
