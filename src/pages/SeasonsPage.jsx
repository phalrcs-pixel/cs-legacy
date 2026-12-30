import { useMemo, useState } from "react";
import {
  activateSeasonInStore,
  analyzeSeasonReadiness,
  assignTournamentToSeason,
  buildSeasonSnapshot,
  completeSeasonInStore,
  createFinalSeasonAwards,
  createSeason,
  getTournamentSeasonOwner,
  SEASON_STATUSES,
  unassignTournamentFromSeason,
} from "../utils/seasonEngine.js";
import { tournamentTierLabel } from "../utils/tournamentTier.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { buildPlayerCareerLeaderboard } from "../utils/playerCareerStats.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { LinkRow, PlayerLink, TeamLink } from "../components/SiteLinks.jsx";

// "2021 · NAVI" beside a player opens that player's team.
function VersionTeam({ player }) {
  const label = getPlayerVersionLabel(player, player.teamName);
  return label ? <TeamLink name={player.teamName}>{label}</TeamLink> : null;
}

const fmt = (value, digits = 2) => Number(value || 0).toFixed(digits);

function awardMetricLine(player, awardType) {
  const rounds = Math.max(1, Number(player.roundsPlayed || 0));
  if (awardType === "improved") {
    const ratingGain = Number(player.ratingGain || 0);
    const adrGain = Number(player.adrGain || 0);
    return `${player.previousMaps} → ${player.maps} Maps · ${fmt(player.previousRating)} → ${fmt(player.comparisonRating ?? player.rating)} Rating (${ratingGain >= 0 ? "+" : ""}${fmt(ratingGain)}) · ${fmt(player.previousAdr, 1)} → ${fmt(player.adr, 1)} ADR (${adrGain >= 0 ? "+" : ""}${fmt(adrGain, 1)})`;
  }
  if (awardType === "rifler") {
    return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${fmt(player.adr, 1)} ADR · ${fmt(player.kast, 1)}% KAST · ${fmt((player.rifleKills || 0) / rounds, 2)} Rifle K/R`;
  }
  if (awardType === "awper") {
    return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${fmt(player.adr, 1)} ADR · ${fmt(player.kast, 1)}% KAST · ${fmt((player.awpKills || 0) / rounds, 2)} AWP K/R`;
  }
  if (awardType === "entry") {
    return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${player.openingKills}-${player.openingDeaths} Opening · ${fmt(player.openingSuccess, 1)}% Success · ${fmt((player.openingKills || 0) / rounds, 2)} OP K/R`;
  }
  if (awardType === "clutcher") {
    return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${player.clutchesWon}/${player.clutchAttempts} Clutches · ${fmt(player.clutchSuccess, 1)}% Success · ${fmt((player.clutchDifficultyPoints || 0) / Math.max(1, player.maps), 2)} Difficulty/Map`;
  }
  if (awardType === "impact") {
    return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${Number(player.roundSwing || 0) >= 0 ? "+" : ""}${fmt(player.roundSwing, 1)}% average Round Swing`;
  }
  return `${player.maps} Maps · ${fmt(player.rating)} Rating · ${player.tournamentMvps || 0} MVP · ${player.evps || 0} EVP · ${player.allStarSelections || 0} All-Star · ${player.titles || 0} Championships`;
}

function ScoreComponent({ label, weight, value }) {
  return (
    <div className="season-score-component">
      <span>{label}<small>{weight}</small></span>
      <div className="season-score-track" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, Number(value || 0)))}%` }} /></div>
      <b>{fmt(value, 1)}</b>
    </div>
  );
}

function PlayerMini({ player, scoreLabel = "Score", awardType = "overall" }) {
  if (!player) return <span className="season-empty-inline">Not enough qualified data</span>;
  const score = player.awardScore ?? player.seasonScore;
  const breakdown = player.awardBreakdown || player.seasonScoreBreakdown || null;
  const isSeason = Boolean(player.seasonScoreBreakdown);
  const isImproved = awardType === "improved";
  const isImpact = awardType === "impact";
  return (
    <div className="season-award-player season-award-player-detailed">
      <div className="season-award-player-main">
        <div>
          <strong><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink></strong>
          <span><VersionTeam player={player} /> · {player.maps} maps · {fmt(player.rating)} RTG</span>
        </div>
        <div className="season-score-badge"><small>{scoreLabel}</small><b>{score != null ? fmt(score, 1) : fmt(player.rating)}</b></div>
      </div>
      {breakdown && (
        <div className="season-award-breakdown">
          <div className="season-score-components">
            {isImproved ? (
              <>
                <ScoreComponent label="Rating improvement" weight="60%" value={breakdown.ratingImprovement} />
                <ScoreComponent label="ADR improvement" weight="20%" value={breakdown.adrImprovement} />
                <ScoreComponent label="K/D improvement" weight="10%" value={breakdown.kdImprovement} />
                <ScoreComponent label="KAST improvement" weight="10%" value={breakdown.kastImprovement} />
              </>
            ) : isImpact ? (
              <>
                <ScoreComponent label="Round Swing rank" weight="80%" value={breakdown.roundSwing} />
                <ScoreComponent label="Rating rank" weight="20%" value={breakdown.rating} />
              </>
            ) : isSeason ? (
              <>
                <ScoreComponent label="Performance" weight="60%" value={breakdown.performance} />
                <ScoreComponent label="Longevity" weight="10%" value={breakdown.longevity} />
                <ScoreComponent label="Tournament résumé" weight="15%" value={breakdown.resume} />
                <ScoreComponent label="Playoff / high-stakes" weight="10%" value={breakdown.playoff} />
                <ScoreComponent label="Opponent strength" weight="5%" value={breakdown.schedule} />
              </>
            ) : breakdown.components?.length ? (
              <>{breakdown.components.map((component) => <ScoreComponent key={component.label} label={component.label} weight={`${Math.round(component.weight * 100)}%`} value={component.value} />)}</>
            ) : (
              <>
                <ScoreComponent label="Performance" weight="60%" value={breakdown.performance} />
                <ScoreComponent label="Volume / consistency" weight="20%" value={breakdown.volumeConsistency} />
                <ScoreComponent label="Tournament résumé" weight="20%" value={breakdown.accomplishments} />
              </>
            )}
          </div>
          <small className="season-award-metrics">{awardMetricLine(player, awardType)}</small>
        </div>
      )}
    </div>
  );
}

function comparisonMetric(player, awardType) {
  if (awardType === "awper") return `${fmt((player.awpKills || 0) / Math.max(1, player.roundsPlayed), 2)} AWP K/R`;
  if (awardType === "rifler") return `${fmt((player.rifleKills || 0) / Math.max(1, player.roundsPlayed), 2)} Rifle K/R`;
  if (awardType === "entry") return `${fmt(player.openingSuccess, 1)}% OP`;
  if (awardType === "clutcher") return `${player.clutchesWon}/${player.clutchAttempts}`;
  if (awardType === "impact") return `${Number(player.roundSwing || 0) >= 0 ? "+" : ""}${fmt(player.roundSwing, 1)}%`;
  if (awardType === "improved") return `${Number(player.ratingGain || 0) >= 0 ? "+" : ""}${fmt(player.ratingGain)}`;
  return `${fmt(player.rating)} RTG`;
}

function AwardCard({ icon, label, player, calculatedPlayer, race = [], scoreLabel, awardType, expanded, onToggle, onPlayer, limit, onToggleLimit, provisional, canOverride, onOverride }) {
  return (
    <article className={`season-award-card ${expanded ? "expanded" : ""}`}>
      <button type="button" className="season-award-toggle" onClick={onToggle} aria-expanded={expanded}>
        <span>{icon} {label}{provisional && <em className="season-provisional-badge">Provisional</em>}</span><b>{expanded ? "▴" : "▾"}</b>
      </button>
      <PlayerMini player={player} scoreLabel={scoreLabel} awardType={awardType} />
      {calculatedPlayer && calculatedPlayer.name !== player?.name && <small className="season-calculated-note">Calculated recommendation: <PlayerLink name={calculatedPlayer.name}>{getPlayerDisplayName(calculatedPlayer)}</PlayerLink></small>}
      {expanded && (
        <div className="season-award-race-list">
          <div className="season-award-race-heading"><strong>Top {Math.min(limit, race.length)} comparison</strong><small>{canOverride ? "Select a finalized winner or open a profile" : "Live calculated race"}</small></div>
          <div className="season-award-comparison-head"><span>#</span><span>Player</span><span>Maps</span><span>Rating</span><span>Role metric</span><span>Résumé</span><span>Score</span><span /></div>
          {race.slice(0, limit).map((candidate, index) => (
            <div className={`season-award-race-row ${candidate.name === player?.name ? "selected" : ""}`} key={`${awardType}-${candidate.id || candidate.name}`}>
              <span className="season-award-rank">{index + 1}</span>
              <LinkRow className="season-award-race-player" label={`Open ${getPlayerDisplayName(candidate)}'s profile`} onOpen={() => onPlayer(candidate)}><strong>{getPlayerDisplayName(candidate)}</strong><small><VersionTeam player={candidate} /></small></LinkRow>
              <span>{candidate.maps}</span><span>{fmt(candidate.rating)}</span><span>{comparisonMetric(candidate, awardType)}</span><span>{candidate.titles || candidate.tournamentMvps ? `${candidate.titles || 0}T · ${candidate.tournamentMvps || 0}MVP` : "—"}</span>
              <b>{fmt(candidate.awardScore ?? candidate.seasonScore, 1)}</b>
              {canOverride ? <button type="button" className="season-award-override" disabled={candidate.name === player?.name} onClick={() => onOverride(candidate)}>{candidate.name === player?.name ? "Winner" : "Select"}</button> : <span />}
            </div>
          ))}
          {race.length > 5 && (
            <button type="button" className="season-award-race-more" onClick={onToggleLimit}>{limit === 5 ? "View Top 10" : "Show Top 5"}</button>
          )}
        </div>
      )}
    </article>
  );
}

export default function SeasonsPage({
  seasonStore,
  setSeasonStore,
  tournamentHistory,
  tournament = null,
  matchHistory,
  teamDatabase = [],
  playerDatabase = [],
  backendSync = null,
  setPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
  viewTournamentReplay,
  readOnly = false,
}) {
  const seasons = seasonStore?.seasons || [];
  const [selectedId, setSelectedId] = useState(seasonStore?.activeSeasonId || seasons[0]?.id || "");
  const [draftName, setDraftName] = useState(`Season ${seasons.length + 1}`);
  const [expandedAward, setExpandedAward] = useState("");
  const [awardRaceLimit, setAwardRaceLimit] = useState(5);
  const selectedSeason = seasons.find((season) => season.id === selectedId) || seasons[0] || null;
  const snapshot = useMemo(
    () => selectedSeason ? buildSeasonSnapshot(selectedSeason, tournamentHistory, matchHistory, seasonStore, tournament) : null,
    [selectedSeason, tournamentHistory, matchHistory, seasonStore, tournament]
  );
  const displayedAwards = selectedSeason?.status === "Completed" && selectedSeason?.finalAwards
    ? selectedSeason.finalAwards
    : snapshot?.awards;
  const isCompleted = selectedSeason?.status === SEASON_STATUSES.completed;
  const frozenSnapshot = isCompleted ? selectedSeason?.finalSnapshot : null;
  const displayedPlayers = frozenSnapshot?.players || snapshot?.players || [];
  const displayedTeams = frozenSnapshot?.teams || snapshot?.teams || [];
  const displayedTournaments = frozenSnapshot?.tournaments || snapshot?.tournaments || [];
  const summaryCounts = {
    tournaments: frozenSnapshot?.tournamentCount ?? displayedTournaments.length,
    matches: frozenSnapshot?.matchCount ?? snapshot?.matches?.length ?? 0,
    players: frozenSnapshot?.playerCount ?? displayedPlayers.length,
  };
  const readiness = useMemo(() => analyzeSeasonReadiness({
    seasonStore,
    seasonId: selectedSeason?.id,
    tournamentHistory,
    activeTournament: tournament,
    teamDatabase,
    playerDatabase,
  }), [seasonStore, selectedSeason?.id, tournamentHistory, tournament, teamDatabase, playerDatabase]);

  const awardFieldByType = {
    overall: "playerOfSeason",
    awper: "bestAWPer",
    rifler: "bestRifler",
    entry: "bestEntry",
    clutcher: "bestClutcher",
    improved: "mostImproved",
    impact: "impactPlayer",
    breakthrough: "breakthroughPlayer",
  };

  function overrideFinalAward(type, candidate) {
    const field = awardFieldByType[type];
    if (!field || !candidate || !isCompleted || readOnly) return;
    const calculated = selectedSeason.finalAwards?.manualOverrides?.[type]?.calculatedWinner || selectedSeason.finalAwards?.races?.[type]?.[0] || selectedSeason.finalAwards?.[field];
    if (!window.confirm(`Set ${getPlayerDisplayName(candidate)} as the finalized ${field.replace(/([A-Z])/g, " $1").toLowerCase()}? The calculated recommendation will remain visible.`)) return;
    setSeasonStore((previous) => ({
      ...previous,
      seasons: (previous.seasons || []).map((season) => season.id === selectedSeason.id ? {
        ...season,
        finalAwards: {
          ...season.finalAwards,
          [field]: { ...candidate },
          manualOverrides: {
            ...(season.finalAwards?.manualOverrides || {}),
            [type]: { calculatedWinner: { ...calculated }, selectedWinner: { ...candidate }, changedAt: new Date().toISOString() },
          },
        },
      } : season),
    }));
  }

  function createNewSeason() {
    const hasActiveSeason = seasons.some((season) => season.status === SEASON_STATUSES.active);
    const season = createSeason(
      draftName,
      seasons.length + 1,
      hasActiveSeason ? SEASON_STATUSES.planned : SEASON_STATUSES.active
    );
    setSeasonStore((previous) => ({
      ...previous,
      activeSeasonId: hasActiveSeason ? previous.activeSeasonId : season.id,
      seasons: [season, ...(previous.seasons || [])],
    }));
    setSelectedId(season.id);
    setDraftName(`Season ${seasons.length + 2}`);
  }

  function toggleTournament(tournamentId) {
    if (!selectedSeason || isCompleted) {
      window.alert("Reopen this season before changing its tournaments.");
      return;
    }
    const isAssignedHere = (selectedSeason.tournamentIds || []).includes(tournamentId);
    const owner = getTournamentSeasonOwner(seasonStore, tournamentId);
    if (!isAssignedHere && owner?.id !== selectedSeason.id) {
      if (owner?.status === SEASON_STATUSES.completed) {
        window.alert(`${owner.name} is completed. Reopen it before moving this tournament.`);
        return;
      }
      if (owner && !window.confirm(`Move this tournament from ${owner.name} to ${selectedSeason.name}?`)) return;
    }
    try {
      setSeasonStore((previous) => isAssignedHere
        ? unassignTournamentFromSeason(previous, selectedSeason.id, tournamentId)
        : assignTournamentToSeason(previous, selectedSeason.id, tournamentId));
    } catch (error) {
      window.alert(error.message || "That tournament assignment could not be changed.");
    }
  }

  function completeSeason() {
    if (!snapshot?.tournaments?.length) {
      window.alert("Assign at least one completed tournament before completing this season.");
      return;
    }
    if ((snapshot?.tournaments || []).some((item) => item?.status !== "Completed")) {
      window.alert("Finish the active tournament before completing this season.");
      return;
    }
    const qualificationWarning = snapshot?.awards?.eligibleCount
      ? ""
      : " No players currently meet the award qualification requirement.";
    if (!window.confirm(`Complete ${selectedSeason.name}? Standings, player statistics, awards, and tournament history will be frozen.${qualificationWarning}`)) return;
    const finalAwards = createFinalSeasonAwards(snapshot?.awards);
    const eloByTeam = new Map(calculateTeamElo(matchHistory).map((team) => [String(team.name || "").trim().toLowerCase(), team]));
    const finalSnapshot = {
      frozenAt: new Date().toISOString(),
      rulesVersion: 23,
      tournamentCount: snapshot?.tournaments?.length || 0,
      matchCount: snapshot?.matches?.length || 0,
      playerCount: snapshot?.players?.length || 0,
      players: (snapshot?.players || []).map((player) => ({ ...player })),
      playerLeaderboard: buildPlayerCareerLeaderboard(snapshot?.matches || []).map((player) => ({ ...player })),
      teams: (snapshot?.teams || []).map((team) => ({
        ...team,
        endRating: eloByTeam.get(String(team.name || "").trim().toLowerCase())?.rating ?? null,
      })),
      tournaments: structuredClone(snapshot?.tournaments || []),
    };
    setSeasonStore((previous) => completeSeasonInStore(previous, selectedSeason.id, { finalAwards, finalSnapshot }));
  }

  function activateSeason() {
    const reopening = selectedSeason.status === SEASON_STATUSES.completed;
    const currentActive = seasons.find((season) => season.status === SEASON_STATUSES.active && season.id !== selectedSeason.id);
    if (reopening && !window.confirm(`Reopen ${selectedSeason.name}? Its frozen archive will be cleared and recalculated from current data.`)) return;
    if (!reopening && !readiness.ready && !window.confirm("Some readiness checks need attention. Activate this season anyway?")) return;
    if (currentActive && !window.confirm(`${currentActive.name} is currently active. Make it Planned and activate ${selectedSeason.name}?`)) return;
    try {
      setSeasonStore((previous) => activateSeasonInStore(previous, selectedSeason.id, { reopen: reopening }));
    } catch (error) {
      window.alert(error.message || "That season could not be activated.");
    }
  }

  const seasonTournamentIds = new Set(selectedSeason?.tournamentIds || []);
  const availableTournaments = tournament?.id && !(tournamentHistory || []).some((item) => item.id === tournament.id)
    ? [tournament, ...(tournamentHistory || [])]
    : tournamentHistory || [];

  return (
    <section className="seasons-page">
      <div className="season-topbar">
        <button type="button" onClick={() => setPage("home")}>← Home</button>
        <div className="season-tabs">
          {seasons.map((season) => (
            <button key={season.id} className={season.id === selectedSeason?.id ? "active" : ""} onClick={() => setSelectedId(season.id)}>
              {season.name}<small>{season.status}</small>
            </button>
          ))}
        </div>
      </div>

      <header className="season-hero">
        <span>V22 · SEASONS & LEGACY</span>
        <h1>{selectedSeason?.name || "Seasons"}</h1>
        <p>Connect tournaments into one competitive season with points, scoped stats, awards, and a permanent archive.</p>
      </header>

      {!selectedSeason ? (
        <div className="season-empty-card">
          <h2>Start your first season</h2>
          <p>Completed tournaments can be assigned without changing their existing stats or history.</p>
          {!readOnly && <div className="season-create-row"><input value={draftName} onChange={(e) => setDraftName(e.target.value)} /><button onClick={createNewSeason}>Create Season</button></div>}
        </div>
      ) : (
        <>
          <div className="season-summary-grid">
            <div><span>Status</span><strong>{selectedSeason.status}</strong></div>
            <div><span>Tournaments</span><strong>{summaryCounts.tournaments}</strong></div>
            <div><span>Maps</span><strong>{summaryCounts.matches}</strong></div>
            <div><span>Players</span><strong>{summaryCounts.players}</strong></div>
          </div>

          {isCompleted && frozenSnapshot?.frozenAt && (
            <div className="season-frozen-notice">
              <strong>🔒 Historical snapshot locked</strong>
              <span>Frozen {new Date(frozenSnapshot.frozenAt).toLocaleString()}. Reopen the season before making changes.</span>
            </div>
          )}

          {!readOnly && !isCompleted && (
            <section className="season-panel season-readiness">
              <div className="season-panel-heading">
                <div><span>PRESEASON CHECK</span><h2>Season Readiness</h2></div>
                <strong className={readiness.ready ? "ready" : "attention"}>{readiness.ready ? "Ready" : "Needs attention"}</strong>
              </div>
              <div className="season-readiness-grid">
                {readiness.checks.map((check) => (
                  <div className={check.ok ? "pass" : "fail"} key={check.id}>
                    <b>{check.ok ? "✓" : "!"}</b>
                    <span><strong>{check.label}</strong><small>{check.detail}</small></span>
                  </div>
                ))}
                <div className={backendSync?.enabled && !["offline", "conflict"].includes(backendSync?.status?.state) ? "pass" : "warn"}>
                  <b>{backendSync?.enabled && !["offline", "conflict"].includes(backendSync?.status?.state) ? "✓" : "!"}</b>
                  <span><strong>Database protection</strong><small>{backendSync?.enabled ? `Automatic sync: ${backendSync.status?.state || "checking"}.` : "Automatic database sync is paused."}</small></span>
                </div>
              </div>
              <small className="season-formula">An empty tournament list is allowed before the season begins. New tournaments are assigned to the Active season when they are created, so completed maps update season statistics immediately.</small>
            </section>
          )}

          {!readOnly && (
            <section className="season-panel season-management">
              <div className="season-panel-heading"><div><span>SEASON CONTROL</span><h2>Tournaments</h2></div><div className="season-control-actions">
                {selectedSeason.status === SEASON_STATUSES.completed && <button onClick={activateSeason}>Reopen</button>}
                {selectedSeason.status === SEASON_STATUSES.planned && <button onClick={activateSeason}>Activate Season</button>}
                {selectedSeason.status === SEASON_STATUSES.active && <button onClick={completeSeason}>Complete Season</button>}
              </div></div>
              <p className="season-note">Each tournament can belong to only one season. Completed seasons are locked until reopened.</p>
              <div className="season-tournament-picker">
                {availableTournaments.map((listedTournament) => {
                  const owner = getTournamentSeasonOwner(seasonStore, listedTournament.id);
                  const lockedElsewhere = owner?.id !== selectedSeason.id && owner?.status === SEASON_STATUSES.completed;
                  return (
                    <label className={lockedElsewhere ? "locked" : ""} key={listedTournament.id}>
                      <input
                        type="checkbox"
                        checked={seasonTournamentIds.has(listedTournament.id)}
                        disabled={isCompleted || lockedElsewhere}
                        onChange={() => toggleTournament(listedTournament.id)}
                      />
                      <span>
                        <strong>{listedTournament.name}</strong>
                        <small>{listedTournament.status === "Completed" ? listedTournament.champion?.name || "Completed" : "In progress"}{owner?.id !== selectedSeason.id ? ` · ${owner ? `Assigned to ${owner.name}` : "Unassigned"}` : " · Assigned here"}</small>
                      </span>
                    </label>
                  );
                })}
                {!availableTournaments.length && <p className="season-note">No tournaments are available yet.</p>}
              </div>
            </section>
          )}

          <section className="season-panel season-leader-summary-v26">
            <div><span>SEASON STANDINGS</span><h2>{displayedTeams[0] ? <><TeamLink name={displayedTeams[0].name} /> leads with {displayedTeams[0].points} PTS</> : "No standings yet"}</h2><p>Placement awards, series wins, and map wins are combined in the shared Season Points ledger.</p></div>
            <button type="button" onClick={() => { sessionStorage.setItem("csLegacyStandingsSeason", selectedSeason.id); setPage("power-rankings"); }}>View full standings →</button>
          </section>

          <section className="season-panel">
            <div className="season-panel-heading"><div><span>SEASON AWARDS</span><h2>Awards Race</h2></div><small>{!isCompleted && <b className="season-provisional-heading">PROVISIONAL · </b>}{displayedAwards.minimumMaps}+ maps required · {displayedAwards.eligibleCount} qualified</small></div>
            <div className="season-awards-grid">
              {[
                ["overall", "👑", "PLAYER OF THE SEASON", displayedAwards.playerOfSeason, displayedAwards.races?.overall || [], "Season Score"],
                ["awper", "🎯", "BEST AWPER", displayedAwards.bestAWPer, displayedAwards.races?.awper || [], "Award Score"],
                ["rifler", "🔫", "BEST RIFLER", displayedAwards.bestRifler, displayedAwards.races?.rifler || [], "Award Score"],
                ["entry", "⚡", "BEST ENTRY", displayedAwards.bestEntry, displayedAwards.races?.entry || [], "Award Score"],
                ["clutcher", "🧊", "BEST CLUTCHER", displayedAwards.bestClutcher, displayedAwards.races?.clutcher || [], "Award Score"],
                ["improved", "📈", "MOST IMPROVED", displayedAwards.mostImproved, displayedAwards.races?.improved || [], "Improvement Score"],
                ["impact", "💥", "IMPACT PLAYER", displayedAwards.impactPlayer, displayedAwards.races?.impact || [], "Impact Score"],
                ["breakthrough", "🌟", "BREAKTHROUGH PLAYER", displayedAwards.breakthroughPlayer, displayedAwards.races?.breakthrough || [], "Season Score"],
              ].map(([type, icon, label, player, race, scoreLabel]) => (
                <AwardCard
                  key={type}
                  icon={icon}
                  label={label}
                  player={player}
                  calculatedPlayer={displayedAwards.manualOverrides?.[type]?.calculatedWinner || race[0] || player}
                  race={race}
                  scoreLabel={scoreLabel}
                  awardType={type}
                  expanded={expandedAward === type}
                  onToggle={() => { setExpandedAward((current) => current === type ? "" : type); setAwardRaceLimit(5); }}
                  limit={awardRaceLimit}
                  onToggleLimit={() => setAwardRaceLimit((current) => current === 5 ? 10 : 5)}
                  onPlayer={(candidate) => { setSelectedPlayerName(candidate.name); setPlayerProfileBackPage("seasons"); setPage("player-profile"); }}
                  provisional={!isCompleted}
                  canOverride={isCompleted && !readOnly}
                  onOverride={(candidate) => overrideFinalAward(type, candidate)}
                />
              ))}
            </div>
            <small className="season-formula">Role awards prioritize actual role impact and require meaningful role activity. Impact Player is 80% average Round Swing rank and 20% Rating rank. Breakthrough requires a qualified season without a qualified appearance in the previous completed season. Most Improved compares the same player across consecutive seasons. Eligibility requires at least 50% of the map leader's total, with a 5-map minimum.</small>
            <details className="season-eligibility-v25">
              <summary>View individual eligibility</summary>
              <div>{(displayedAwards.eligibility || []).map((row) => <LinkRow className="season-eligibility-row" label={`Open ${getPlayerDisplayName(row)}'s profile`} key={row.id || row.name} onOpen={() => { setSelectedPlayerName(row.name); setPlayerProfileBackPage("seasons"); setPage("player-profile"); }}><span><strong>{getPlayerDisplayName(row)}</strong><small><TeamLink name={row.teamName} /> · {row.maps} maps</small></span><b className={row.eligible ? "qualified" : "excluded"}>{row.reason}</b></LinkRow>)}</div>
            </details>
          </section>

          <section className="season-panel season-lineup-v25">
            <div className="season-panel-heading"><div><span>SEASON FEATURE</span><h2>Team of the Season Lineup</h2></div><small>Editorial lineup · not an award</small></div>
            <p className="season-note">A balanced five-player lineup selected from the season race: one AWPer, one entry, two riflers, and one flex/impact player. A player can occupy only one slot.</p>
            <div className="season-lineup-grid-v25">{(displayedAwards.seasonLineup || []).map((slot, index) => <LinkRow className="season-lineup-card" label={`Open ${getPlayerDisplayName(slot.player)}'s profile`} key={`${slot.label}-${slot.player?.id || slot.player?.name || index}`} onOpen={() => { setSelectedPlayerName(slot.player.name); setPlayerProfileBackPage("seasons"); setPage("player-profile"); }}><span>{slot.label}</span><strong>{getPlayerDisplayName(slot.player)}</strong><small><VersionTeam player={slot.player} /> · {fmt(slot.player.rating)} RTG</small></LinkRow>)}</div>
          </section>

          <section className="season-panel">
            <div className="season-panel-heading"><div><span>SEASON HONORS</span><h2>Season Top 20</h2></div><small>No role quotas</small></div>
            <div className="season-top20-list">
              {(displayedAwards.top20 || displayedAwards.ranked || []).slice(0, 20).map((player, index) => <LinkRow key={player.id || player.name} className="season-team-player" label={`Open ${getPlayerDisplayName(player)}'s profile`} onOpen={() => { setSelectedPlayerName(player.name); setPlayerProfileBackPage("seasons"); setPage("player-profile"); }}><span>#{index + 1}</span><strong>{getPlayerDisplayName(player)}</strong><small><VersionTeam player={player} /> · {player.role} · {player.maps} maps · {fmt(player.rating)} RTG</small><b title="Season Score">{fmt(player.seasonScore, 1)}</b></LinkRow>)}
              {!(displayedAwards.top20 || displayedAwards.ranked || []).length && <p>No qualified player data yet.</p>}
            </div>
            <small className="season-formula">Season Top 20 uses the Player of the Season score: 60% individual performance · 10% longevity · 15% tier-weighted tournament résumé · 10% playoff/high-stakes performance · 5% opponent strength. There are no AWPer or rifler limits.</small>
          </section>

          <section className="season-panel">
            <div className="season-panel-heading"><div><span>SEASON PLAYER STATS</span><h2>Leaderboard</h2></div></div>
            <div className="season-table-wrap"><table className="season-table"><thead><tr><th>#</th><th>Player</th><th>Team</th><th>Maps</th><th>Rating</th><th>ADR</th><th>K/D</th><th>KAST</th><th>OP</th><th>Clutches</th></tr></thead><tbody>
              {displayedPlayers.slice(0, 40).map((player, index) => <tr key={player.id}><td>{index + 1}</td><td><button className="season-link" onClick={() => { setSelectedPlayerName(player.name); setPlayerProfileBackPage("seasons"); setPage("player-profile"); }}>{getPlayerDisplayName(player)}</button></td><td><VersionTeam player={player} /></td><td>{player.maps}</td><td><strong>{fmt(player.rating)}</strong></td><td>{fmt(player.adr, 1)}</td><td>{fmt(player.kd)}</td><td>{fmt(player.kast, 1)}%</td><td>{player.openingKills}-{player.openingDeaths}</td><td>{player.clutchesWon}</td></tr>)}
            </tbody></table></div>
          </section>

          <section className="season-panel">
            <div className="season-panel-heading"><div><span>SEASON ARCHIVE</span><h2>Tournaments</h2></div></div>
            <div className="season-archive-grid">
              {displayedTournaments.map((tournament) => <LinkRow className="season-archive-card" label={`Open ${tournament.name}`} key={tournament.id} onOpen={() => viewTournamentReplay(tournament)}><span>{tournament.status === "Completed" ? <>🏆 {tournament.champion?.name ? <TeamLink name={tournament.champion.name} /> : "Unknown"}</> : "In progress"}</span><strong>{tournament.name}</strong><small>{tournament.teamCount} teams · {tournamentTierLabel(tournament, true)} · {tournament.status === "Completed" ? tournament.completedAt || "Completed" : "Not finished"}</small></LinkRow>)}
              {!displayedTournaments.length && <p>No tournaments assigned.</p>}
            </div>
          </section>

          {!readOnly && <div className="season-bottom-create"><input value={draftName} onChange={(e) => setDraftName(e.target.value)} /><button onClick={createNewSeason}>＋ New Season</button></div>}
        </>
      )}
    </section>
  );
}
