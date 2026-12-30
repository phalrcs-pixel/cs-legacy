import { AdminTools } from "../site/adminParts.jsx";
import {formatRoundSwing} from '../utils/matchSwing.js';
import {compactSeriesMatches,loadSeriesDetails} from '../utils/seriesMatchDetails.js';
import {
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  finalizePlayerStats,
} from "../utils/playerStats";
import { formatEventTime } from "../utils/tournamentProgress.js";
import { averageMapRating, getSeriesMvp } from "../utils/seriesMvp.js";
import { buildPlayerStatsForSide } from "../utils/sideStats.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { EventLink, LinkedText, LinkRow, MatchLink, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { Facts, MapLines, Scoreboard, ScoreHero, SideTabs } from "../site/matchParts.jsx";
import { LeadChart, MapPhoto, PlayerFace, SectionHead } from "../site/parts.jsx";
import { getBotProfileCalibrationMatches } from "../utils/botProfileCenter.js";
import { calculateMatchSwing, calculatePlayerRoundSwing, summarizePlayerRoundSwingBySide } from "../utils/matchSwing.js";
import StatGlossary from "../components/StatGlossary.jsx";

import { findSeriesGameForSavedMatch, resolveSeriesGameMatch } from "../utils/seriesMatchResolver.js";
import { recoverSeriesVeto } from "../utils/seriesVetoRecovery.js";
import {
  V21_MAP_POOL,
  buildAutomaticVeto,
  buildManualVeto,
  buildSeriesPrediction,
  getPredictionHistoryForSeries,
  getSeriesUpsetScore,
} from "../utils/v21MatchIntelligence.js";
import {
  buildVetoSidePlan,
  flipDeciderSide,
  setOpponentSideChoice,
} from "../utils/vetoSideSelection.js";

const cachedSeriesRoundSwing = new WeakMap();
function getCachedSeriesRoundSwing(match, matchHistory, initialProbability) {
  const key = Number(initialProbability || 0.5).toFixed(4);
  const cached = cachedSeriesRoundSwing.get(match);
  if (cached?.key === key) return cached.value;
  const mapSwing = calculateMatchSwing({ match, matchHistory, initialTeam1Probability: initialProbability });
  const value = calculatePlayerRoundSwing(match, mapSwing);
  cachedSeriesRoundSwing.set(match, { key, value });
  return value;
}

function _TeamStatsTable({
  teamName,
  players,
  openPlayerName,
  togglePlayerDetails,
  getPlayerTotals,
  getPlayerMapStats,
  getRatingClass,
  mvpPlayerName,
}) {
return (
  <section className="series-team-section">
    <div className="series-section-heading">
      <span>TEAM PERFORMANCE</span>
      <h2>{teamName}</h2>
    </div>

    <div className="series-team-card">
      {players.map((player, index) => {
        const totals =
          getPlayerTotals(player.name);

        const mapStats =
          getPlayerMapStats(player.name);

        const isOpen =
          openPlayerName === player.name;

        const isMvp =
          player.name === mvpPlayerName;

        return (
          <div
            className={`series-player ${
              isMvp ? "series-player-mvp" : ""
            }`}
            key={player.name}
          >
            <button
              type="button"
              className="series-player-main"
              onClick={() =>
                togglePlayerDetails(
                  player.name
                )
              }
            >
              <div className="series-player-rank">
                {index + 1}
              </div>

              <div className="series-player-info">
                <div className="series-player-name">
                  <strong>
                    {getPlayerDisplayName(player)}
                  </strong>

                  {isMvp && (
                    <span className="series-mvp-badge">
                      MVP
                    </span>
                  )}
                </div>

                <span>
                  {totals.totalKills} K
                  {" • "}
                  {totals.totalAssists} A
                  {" • "}
                  {totals.totalDeaths} D
                </span>
              </div>

              <div className="series-player-rating">
                <strong
                  className={getRatingClass(
                    totals.playerRating
                  )}
                >
                  {totals.playerRating}
                </strong>

                <span>Rating</span>
              </div>

              <div className={"series-player-wpa player-wpa-v245 " + (Number(totals.totalWpa) >= 0 ? "positive" : "negative")}>
                <strong>{formatRoundSwing(totals.totalWpa)}</strong>
                <span>Round Swing</span>
              </div>

              <span className="series-player-arrow">
                {isOpen ? "⌃" : "⌄"}
              </span>
            </button>

            {isOpen && (
              <div className="series-player-details">
                <div className="series-detail-grid">
                  <div>
                    <strong>
                      {Number(totals.averageAdr || 0).toFixed(1)}
                    </strong>
                    <span>ADR</span>
                  </div>

                  <div>
                    <strong>
                      {totals.kdRatio}
                    </strong>
                    <span>K/D</span>
                  </div>

                  <div>
                    <strong>
                      {totals.kasPercentage}%
                    </strong>
                    <span>KAST</span>
                  </div>

                  <div>
                    <strong>{totals.mapsPlayed}</strong>
                    <span>Maps</span>
                  </div>

                  <div>
                    <strong className={"player-wpa-v245 " + (Number(totals.totalWpa) >= 0 ? "positive" : "negative")}>{formatRoundSwing(totals.totalWpa)}</strong>
                    <span>Round Swing</span>
                  </div>

                  <div>
                    <strong>{totals.openingKills}-{totals.openingDeaths}</strong>
                    <span>Opening</span>
                  </div>

                  <div>
                    <strong>{totals.tradeKills}</strong>
                    <span>Trades</span>
                  </div>

                  <div>
                    <strong>{totals.clutchesWon}/{totals.clutchAttempts}</strong>
                    <span>Clutches</span>
                  </div>

                  <div>
                    <strong>{totals.bombPlants}/{totals.bombDefuses}</strong>
                    <span>Plants / Defuses</span>
                  </div>
                </div>

                <div className="series-multikill-section">
                  <span className="series-detail-label">
                    MULTI-KILL ROUNDS
                  </span>

                  <div className="series-multikills">
                    <div>
                      <strong>
                        {totals.twoKillRounds}
                      </strong>
                      <span>2K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.threeKillRounds}
                      </strong>
                      <span>3K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.fourKillRounds}
                      </strong>
                      <span>4K</span>
                    </div>

                    <div>
                      <strong>
                        {totals.fiveKillRounds}
                      </strong>
                      <span>5K</span>
                    </div>
                  </div>
                </div>

                <div className="series-map-performance">
                  <span className="series-detail-label">
                    MAP PERFORMANCE
                  </span>

                  {mapStats.map((map) => (
                    <div
                      className="series-player-map"
                      key={map.matchId}
                    >
                      <div className="series-player-map-name">
                        <strong>
                          Map {map.gameNumber}
                        </strong>

                        <span>
                          {map.mapName}
                        </span>
                      </div>

                      <div>
                        <strong>
                          {map.totalKills}
                        </strong>
                        <span>K</span>
                      </div>

                      <div>
                        <strong>
                          {map.adr}
                        </strong>
                        <span>ADR</span>
                      </div>

                      <div>
                        <strong
                          className={getRatingClass(
                            map.playerRating
                          )}
                        >
                          {map.playerRating}
                        </strong>
                        <span>RTG</span>
                      </div>
                      <div>
                        <strong className={"player-wpa-v245 " + (Number(map.wpa) >= 0 ? "positive" : "negative")}>{formatRoundSwing(map.wpa)}</strong>
                        <span>Swing</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  </section>
);
}


function AlignedSeriesStatsTable({
  teamName,
  players,
  openPlayerName,
  togglePlayerDetails,
  getPlayerTotals,
  getPlayerMapStats,
  getRatingClass,
  mvpPlayerName,
}) {
  return (
    <section className="series-team-section aligned-series-stats-v246">
      <div className="series-section-heading"><span>PLAYER STATS</span><h2><TeamLink name={teamName} /></h2></div>
      <div className="table-container">
        <table className="summary-table series-summary-table-v246">
          <thead><tr><th>Player</th><th>K</th><th>A</th><th>D</th><th>ADR</th><th>KAST</th><th>Rating</th><th>Round Swing</th><th>Details</th></tr></thead>
          <tbody>
            {players.map((player) => {
              const totals = getPlayerTotals(player.name);
              const maps = getPlayerMapStats(player.name);
              const isOpen = openPlayerName === player.name;
              const wpaClass = Number(totals.totalWpa) >= 0 ? "positive" : "negative";
              return (
                <Fragment key={player.name}>
                  <tr>
                    <td><strong><PlayerLink name={player.name}>{getPlayerDisplayName(player)}</PlayerLink></strong>{player.name === mvpPlayerName && <span className="mvp-badge">MVP</span>}</td>
                    <td>{totals.totalKills}</td><td>{totals.totalAssists}</td><td>{totals.totalDeaths}</td>
                    <td>{Number(totals.averageAdr || 0).toFixed(1)}</td>
                    <td>{totals.kasPercentage}%</td>
                    <td className={getRatingClass(totals.playerRating)}><strong>{totals.playerRating}</strong></td>
                    <td><strong className={"player-wpa-v245 " + wpaClass}>{formatRoundSwing(totals.totalWpa)}</strong></td>
                    <td><button type="button" className="series-table-details-v246" onClick={() => togglePlayerDetails(player.name)}>View {isOpen ? "▲" : "▼"}</button></td>
                  </tr>
                  {isOpen && (
                    <tr className="series-table-expanded-row-v246">
                      <td colSpan="9">
                        <div className="series-detail-grid">
                          <div><strong>{totals.kdRatio}</strong><span>K/D</span></div>
                          <div><strong>{totals.openingKills}-{totals.openingDeaths}</strong><span>Opening</span></div>
                          <div><strong>{totals.tradeKills}</strong><span>Trades</span></div>
                          <div><strong>{totals.clutchesWon}/{totals.clutchAttempts}</strong><span>Clutches</span></div>
                          <div><strong>{totals.bombPlants}/{totals.bombDefuses}</strong><span>Plants / Defuses</span></div>
                          <div><strong>{totals.mapsPlayed}</strong><span>Maps</span></div>
                        </div>
                        <div className="series-map-performance">
                          <span className="series-detail-label">MAP PERFORMANCE</span>
                          {maps.map((map) => (
                            <div className="series-player-map" key={map.matchId}>
                              <div className="series-player-map-name"><strong><MatchLink id={map.matchId}>Map {map.gameNumber}</MatchLink></strong><span>{map.mapName}</span></div>
                              <div><strong>{map.totalKills}</strong><span>K</span></div>
                              <div><strong>{map.adr}</strong><span>ADR</span></div>
                              <div><strong className={getRatingClass(map.playerRating)}>{map.playerRating}</strong><span>RTG</span></div>
                              <div><strong className={"player-wpa-v245 " + (Number(map.wpa) >= 0 ? "positive" : "negative")}>{formatRoundSwing(map.wpa)}</strong><span>Swing</span></div>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MissingMapRecoveryButton({ game, selectedSeries, onRecoverMissingMap }) {
  const inputRef = useRef(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  if (!onRecoverMissingMap) return null;

  async function recover(file) {
    if (!file) return;
    setBusy(true);
    setStatus("Reading and rebuilding match stats...");

    try {
      const result = await onRecoverMissingMap(selectedSeries, game, file);
      if (result?.alreadyRecovered) {
        setStatus("Match stats are already available.");
      } else {
        setStatus(
          `Recovered ${result?.roundsCompleted || 0} rounds with ${result?.matchedPlayers || 10}/10 players.`
        );
      }
    } catch (error) {
      setStatus(error?.message || "Could not recover this map from the selected log.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="series-map-recovery">
      <input
        ref={inputRef}
        type="file"
        accept=".log,.txt,text/plain"
        className="live-hidden-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          void recover(file);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        className="series-recover-log-button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Recovering..." : "Recover Stats From Log"}
      </button>
      {status && <small>{status}</small>}
    </div>
  );
}


function CompletedMapRepairControls({
  game,
  selectedSeries,
  onRepairCompletedMap,
  onVoidGroupMap,
}) {
  const inputRef = useRef(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  if (!onRepairCompletedMap && !onVoidGroupMap) return null;

  async function repair(file) {
    if (!file || !onRepairCompletedMap) return;
    setBusy(true);
    setStatus("Reading the full log and replacing the saved result...");
    try {
      const result = await onRepairCompletedMap(selectedSeries, game, file);
      setStatus(
        `Repaired to ${result?.completedMatch?.team1Score ?? "?"}-${result?.completedMatch?.team2Score ?? "?"} with ${result?.roundsCompleted || 0} rounds.`
      );
    } catch (error) {
      setStatus(error?.message || "Could not repair this map from the selected log.");
    } finally {
      setBusy(false);
    }
  }

  async function voidForReplay() {
    if (!onVoidGroupMap) return;
    const confirmed = window.confirm(
      "Void this saved group-stage result and remove its player/team stats? The matchup will return to Pending so you can replay it."
    );
    if (!confirmed) return;
    setBusy(true);
    setStatus("Removing the incorrect result...");
    try {
      await onVoidGroupMap(selectedSeries, game);
      setStatus("Incorrect result removed. Return to the tournament page and replay the BO1.");
    } catch (error) {
      setStatus(error?.message || "Could not void this match.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="series-map-repair-tools">
      <input
        ref={inputRef}
        type="file"
        accept=".log,.txt,text/plain"
        className="live-hidden-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          void repair(file);
          event.target.value = "";
        }}
      />
      <div className="series-map-repair-actions">
        {onRepairCompletedMap && (
          <button
            type="button"
            className="series-repair-log-button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? "Working..." : "Repair From Full Log"}
          </button>
        )}
        {onVoidGroupMap && (
          <button
            type="button"
            className="series-void-map-button"
            disabled={busy}
            onClick={() => void voidForReplay()}
          >
            Void & Replay
          </button>
        )}
      </div>
      <small>
        Use Repair if the full log contains the correct finished match. Use Void & Replay if the game itself stopped early.
      </small>
      {status && <strong className="series-map-repair-status">{status}</strong>}
    </div>
  );
}

const percent = (value) => `${(value * 100).toFixed(1)}%`;

// A forecast for the series: the odds, each map, and why.
function PublicForecast({ title, forecast, teams, bestOf, from = 0, open }) {
  const side = (map, team) => <span><b>{(map[`${team}Probability`] * 100).toFixed(0)}%</b> <small>{map[`${team}MapRating`]}, {map[`${team}Grade`]}</small></span>;
  return (
    <details open={open || undefined}>
      <summary>{title}</summary>
      <ul className="mx-compare">
        <li className="mx-heads"><span><TeamLink name={teams[0]} /></span><span>Best of {bestOf}</span><span><TeamLink name={teams[1]} /></span></li>
        <li><b>{percent(forecast.team1SeriesProbability)}</b><span>Chance to win</span><b>{percent(forecast.team2SeriesProbability)}</b></li>
        <li><b>{forecast.team1Rating}</b><span>Team rating</span><b>{forecast.team2Rating}</b></li>
        {forecast.mapPredictions.slice(from).map((map, index) => <li key={`${map.map}-${index}`}>
          {side(map, "team1")}<span>{map.map}</span>{side(map, "team2")}
        </li>)}
      </ul>
      <p>Most likely score {forecast.mostLikelyScore}.</p>
      {forecast.explanations.map((reason) => <p key={reason}><LinkedText>{reason}</LinkedText></p>)}
    </details>
  );
}

function SeriesDetailsPage({
  selectedSeries,
  matchHistory: summaryHistory = [],
  loadMatchDetails,
  setPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
  backPage,
  onRecoverMissingMap,
  onReconnectSavedMatch,
  onRepairCompletedMap,
  onVoidGroupMap,
  onUpdateVeto,
  onStartSeries,
  teamDatabase = [],
  playerDatabase = [],
  botProfileStore = null,
  seasonStore = null,
  tournamentHistory = [],
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [detailEntries,setDetailEntries]=useState({});
  const [detailError,setDetailError]=useState('');
  const [detailRetry,setDetailRetry]=useState(0);
  const neededDetails=useMemo(()=>compactSeriesMatches(selectedSeries,summaryHistory),[selectedSeries,summaryHistory]);
  useEffect(()=>{
    if(!neededDetails.length || !loadMatchDetails)return;
    let active=true;setDetailError('');
    loadSeriesDetails(neededDetails,loadMatchDetails).then(result=>{
      if(!active)return;
      setDetailEntries(Object.fromEntries(result.entries.map(entry=>[entry.source.id,entry])));
      if(result.failed)setDetailError('Some detailed match stats could not be loaded. Round Swing is unavailable until they load.');
    });
    return ()=>{active=false;};
  },[neededDetails,loadMatchDetails,detailRetry]);
  const matchHistory=useMemo(()=>summaryHistory.map(saved=>{
    const entry=detailEntries[saved.id];return entry?.source===saved ? entry.value : saved;
  }),[summaryHistory,detailEntries]);
  const missingDetails=neededDetails.some(saved=>detailEntries[saved.id]?.source!==saved);
  const [
    openPlayerName,
    setOpenPlayerName,
  ] = useState(null);
  const [manualMaps, setManualMaps] = useState(
    () => [...(selectedSeries?.veto?.selectedMaps || [])]
  );
  const [seriesSideFilter, setSeriesSideFilter] = useState("all");
  const [vetoMessage, setVetoMessage] = useState("");
  const [reconnectMessage, setReconnectMessage] = useState("");
  const [reconnectBusy, setReconnectBusy] = useState(false);

  useEffect(() => {
    if (!selectedSeries?.id || !onUpdateVeto || selectedSeries?.veto?.selectedMaps?.length) return;
    const recovery = recoverSeriesVeto({ series: selectedSeries, matchHistory });
    const recoveredVeto = recovery.veto;
    if (!recoveredVeto?.selectedMaps?.length) return;

    const preSeriesHistory = getPredictionHistoryForSeries(selectedSeries, matchHistory);
    const repairedVeto = {
      ...recoveredVeto,
      sidePlan: buildVetoSidePlan({
        veto: recoveredVeto,
        team1: selectedSeries.team1,
        team2: selectedSeries.team2,
        matchHistory: preSeriesHistory,
        previousSidePlan: recoveredVeto?.sidePlan || selectedSeries?.veto?.sidePlan || [],
      }),
    };
    onUpdateVeto(selectedSeries.id, repairedVeto);
    setManualMaps(repairedVeto.selectedMaps || []);
    if (recovery.source === "automatic-recovery") {
      setVetoMessage("Recovered the original automatic veto from the exact pre-series history. Confirm the next map starting side before continuing.");
    } else if (recovery.source === "history-snapshot") {
      setVetoMessage("Recovered the saved series veto from Match History.");
    }
  }, [selectedSeries, matchHistory, onUpdateVeto]);

  function togglePlayerDetails(playerName) {
    setOpenPlayerName((previousName) =>
      previousName === playerName
        ? null
        : playerName
    );
  }

function viewMapSummary(game) {
  const savedMatch = resolveSeriesGameMatch(
    matchHistory,
    selectedSeries,
    game
  );

  if (!savedMatch) {
    window.alert(
      "The match summary for this map could not be found."
    );

    return;
  }

  setSelectedHistoryMatch({
    ...savedMatch.match,
    completedAt: savedMatch.completedAt,
  }, savedMatch);

  setSummaryBackPage("series-details");
  setPage("history-summary");
}

  if (!selectedSeries && publicSite) return (
    <div className="site-page mx">
      <button type="button" className="site-back" onClick={() => setPage(backPage || "tournament")}>Back</button>
      <h1 className="site-title">No series is open</h1>
    </div>
  );
  if (!selectedSeries) {
    return (
      <section>
        <button
          type="button"
          onClick={() =>
  setPage(backPage || "tournament")
}
        >
          Back to Tournament
        </button>

        <h1>Match Center</h1>
        <p>No series was selected.</p>
      </section>
    );
  }

  const seriesGames =
    selectedSeries.games || [];

  const resolvedSeriesMatches = seriesGames
    .map((game) =>
      resolveSeriesGameMatch(
        matchHistory,
        selectedSeries,
        game
      )
    )
    .filter(Boolean);

  const expectedTeam1 = String(selectedSeries.team1?.name || "").trim().toLowerCase();
  const expectedTeam2 = String(selectedSeries.team2?.name || "").trim().toLowerCase();
  const savedTeamsMatchSeries = (savedMatch) => {
    const candidate = savedMatch?.match || savedMatch;
    const candidateTeam1 = String(savedMatch?.team1Name || candidate?.teams?.[0]?.name || "").trim().toLowerCase();
    const candidateTeam2 = String(savedMatch?.team2Name || candidate?.teams?.[1]?.name || "").trim().toLowerCase();
    return (candidateTeam1 === expectedTeam1 && candidateTeam2 === expectedTeam2)
      || (candidateTeam1 === expectedTeam2 && candidateTeam2 === expectedTeam1);
  };
  const stableSeriesMatches = seriesGames.length > 0
    ? (matchHistory || []).filter((savedMatch) => {
        if (String(savedMatch?.tournamentMatch?.matchId || "") !== String(selectedSeries.id || "")) return false;
        if (!savedTeamsMatchSeries(savedMatch)) return false;
        if (selectedSeries.tournamentId && String(savedMatch?.tournamentId || "") !== String(selectedSeries.tournamentId)) return false;
        return true;
      })
    : [];
  const bo1FallbackMatches = Number(selectedSeries.bestOf || 3) === 1 && seriesGames.length === 1 && resolvedSeriesMatches.length === 0 && stableSeriesMatches.length === 0
    ? (matchHistory || []).filter((savedMatch) => {
        if (!savedTeamsMatchSeries(savedMatch)) return false;
        if (selectedSeries.tournamentId && String(savedMatch?.tournamentId || "") !== String(selectedSeries.tournamentId)) return false;
        const candidateMap = String(savedMatch?.map || savedMatch?.match?.map || "").trim().toLowerCase();
        const expectedMap = String(seriesGames[0]?.map || "").trim().toLowerCase();
        const expectedCompletedId = String(seriesGames[0]?.completedMatchId || "");
        return Boolean(expectedCompletedId) && String(savedMatch?.id || "") === expectedCompletedId
          && (!candidateMap || !expectedMap || candidateMap === expectedMap);
      }).slice(0, 1)
    : [];
  const seriesMatches = [...new Map(
    [...resolvedSeriesMatches, ...stableSeriesMatches, ...bo1FallbackMatches]
      .map((savedMatch) => [String(savedMatch.id || `${savedMatch.completedAt}-${savedMatch.match?.matchName}`), savedMatch])
  ).values()];

  const firstMatch =
    seriesMatches[0]?.match || null;

const team1Name =
  selectedSeries.team1?.name ||
  firstMatch?.teams?.[0]?.name ||
  "Team 1";

const team2Name =
  selectedSeries.team2?.name ||
  firstMatch?.teams?.[1]?.name ||
  "Team 2";

  const normalizeReconnectText = (value) => String(value || "").trim().toLowerCase();
  const linkedMatchIds = new Set(seriesGames.map((game) => String(game.completedMatchId || "")).filter(Boolean));
  const reconnectCandidates = onReconnectSavedMatch
    ? (matchHistory || []).filter((savedMatch) => {
        if (!savedMatch?.id || linkedMatchIds.has(String(savedMatch.id))) return false;
        const savedTeam1 = savedMatch.team1Name || savedMatch.match?.teams?.[0]?.name || "";
        const savedTeam2 = savedMatch.team2Name || savedMatch.match?.teams?.[1]?.name || "";
        const direct = normalizeReconnectText(savedTeam1) === normalizeReconnectText(team1Name) && normalizeReconnectText(savedTeam2) === normalizeReconnectText(team2Name);
        const reverse = normalizeReconnectText(savedTeam1) === normalizeReconnectText(team2Name) && normalizeReconnectText(savedTeam2) === normalizeReconnectText(team1Name);
        if (!direct && !reverse) return false;
        const tournamentIdMatches = savedMatch.tournamentId && selectedSeries ? true : false;
        const roundMatches = !selectedSeries.roundName || !savedMatch.tournamentRound || normalizeReconnectText(selectedSeries.roundName) === normalizeReconnectText(savedMatch.tournamentRound);
        return Boolean(savedMatch.tournamentName || savedMatch.tournamentId || savedMatch.tournamentMatch) && roundMatches && tournamentIdMatches;
      })
    : [];

  const predictionHistory = getPredictionHistoryForSeries(selectedSeries, matchHistory);
  const vetoRecovery = recoverSeriesVeto({ series: selectedSeries, matchHistory });
  const effectiveVeto = vetoRecovery.veto || selectedSeries.veto || null;

  const profileMatchHistory = getBotProfileCalibrationMatches(
    botProfileStore,
    seasonStore,
    tournamentHistory,
    matchHistory
  );
  const preSeriesProfileHistory = getPredictionHistoryForSeries(selectedSeries, profileMatchHistory);
  const playedSeriesMaps = seriesGames.map((game) => game.map).filter(Boolean);
  const predictionMaps = effectiveVeto?.selectedMaps?.length
    ? effectiveVeto.selectedMaps
    : Array.from({ length: Number(selectedSeries.bestOf || 3) }, (_, index) =>
        playedSeriesMaps[index] || `Map ${index + 1}`
      );
  const seriesPrediction = buildSeriesPrediction({
    matchHistory: predictionHistory,
    team1Name,
    team2Name,
    bestOf: selectedSeries.bestOf || 3,
    maps: predictionMaps,
    teamDatabase,
    playerDatabase,
    lineupProfiles: botProfileStore?.profiles || [],
    profileMatchHistory: preSeriesProfileHistory,
  });
  const currentTeam1Wins = Number(selectedSeries.team1SeriesWins) || 0;
  const currentTeam2Wins = Number(selectedSeries.team2SeriesWins) || 0;
  const completedSeriesMaps = currentTeam1Wins + currentTeam2Wins;
  const liveSeriesPrediction = completedSeriesMaps > 0 && !selectedSeries.winner
    ? buildSeriesPrediction({
        matchHistory,
        team1Name,
        team2Name,
        bestOf: selectedSeries.bestOf || 3,
        maps: predictionMaps,
        currentTeam1Wins,
        currentTeam2Wins,
        startMapIndex: completedSeriesMaps,
        teamDatabase,
        playerDatabase,
        lineupProfiles: botProfileStore?.profiles || [],
        profileMatchHistory,
      })
    : null;
  const upsetAnalysis = getSeriesUpsetScore(selectedSeries, matchHistory, seriesPrediction);
  const vetoLocked = seriesGames.length > 0;
  const manualTarget = Number(selectedSeries.bestOf || 3);
  const displayedSidePlan = effectiveVeto?.selectedMaps?.length
    ? buildVetoSidePlan({
        veto: effectiveVeto,
        team1: selectedSeries.team1,
        team2: selectedSeries.team2,
        matchHistory: predictionHistory,
        previousSidePlan: effectiveVeto?.sidePlan || [],
      })
    : [];
  // A won series has no more maps to choose sides for. The saved plan itself keeps them.
  const shownSidePlan = selectedSeries.winner
    ? displayedSidePlan.filter((entry) => Number(entry.gameNumber) <= seriesGames.length)
    : displayedSidePlan;

  function withSidePlan(veto) {
    return {
      ...veto,
      sidePlan: buildVetoSidePlan({
        veto,
        team1: selectedSeries.team1,
        team2: selectedSeries.team2,
        matchHistory: predictionHistory,
        previousSidePlan: effectiveVeto?.sidePlan || veto?.sidePlan || [],
      }),
    };
  }

  function persistVeto(veto) {
    if (!onUpdateVeto) {
      setVetoMessage("Veto editing is read-only for this series.");
      return;
    }
    const nextVeto = withSidePlan(veto);
    onUpdateVeto(selectedSeries.id, nextVeto);
    setManualMaps(nextVeto.selectedMaps || []);
    setVetoMessage(`${nextVeto.mode === "automatic" ? "Automatic" : "Manual"} veto saved. Set the starting sides below.`);
  }

  function generateAutomaticVeto() {
    if (vetoLocked) {
      setVetoMessage("The veto is locked after Map 1 has been played.");
      return;
    }
    persistVeto(buildAutomaticVeto({
      matchHistory: predictionHistory,
      team1: selectedSeries.team1,
      team2: selectedSeries.team2,
      bestOf: selectedSeries.bestOf || 3,
      seedKey: selectedSeries.id || `${selectedSeries.team1?.name || "team1"}|${selectedSeries.team2?.name || "team2"}`,
    }));
  }

  function generateAutomaticVetoAndSides() {
    if (vetoLocked) {
      setVetoMessage("The veto is locked after Map 1 has been played.");
      return;
    }
    let nextVeto = buildAutomaticVeto({
      matchHistory: predictionHistory,
      team1: selectedSeries.team1,
      team2: selectedSeries.team2,
      bestOf: selectedSeries.bestOf || 3,
      seedKey: selectedSeries.id || `${selectedSeries.team1?.name || "team1"}|${selectedSeries.team2?.name || "team2"}`,
    });
    nextVeto = {
      ...nextVeto,
      sidePlan: buildVetoSidePlan({
        veto: nextVeto,
        team1: selectedSeries.team1,
        team2: selectedSeries.team2,
        matchHistory: predictionHistory,
        previousSidePlan: [],
      }),
    };
    nextVeto.sidePlan.forEach((entry) => {
      if (entry.method === "opponent-choice") {
        nextVeto = setOpponentSideChoice(
          nextVeto,
          entry.gameNumber,
          entry.history?.recommendedSide || "CT",
          selectedSeries.team1,
          selectedSeries.team2
        );
      } else if (entry.method === "coin-flip") {
        nextVeto = flipDeciderSide(
          nextVeto,
          entry.gameNumber,
          selectedSeries.team1,
          selectedSeries.team2
        );
      }
    });
    if (!onUpdateVeto) {
      setVetoMessage("Veto editing is read-only for this series.");
      return;
    }
    onUpdateVeto(selectedSeries.id, nextVeto);
    setManualMaps(nextVeto.selectedMaps || []);
    setVetoMessage("Automatic veto saved. Picked-map sides used the historical CT/T recommendation and deciders were coin-flipped.");
  }

  function saveManualVeto() {
    if (vetoLocked) {
      setVetoMessage("The veto is locked after Map 1 has been played.");
      return;
    }
    try {
      persistVeto(buildManualVeto({
        team1: selectedSeries.team1,
        team2: selectedSeries.team2,
        bestOf: selectedSeries.bestOf || 3,
        selectedMaps: manualMaps,
      }));
    } catch (error) {
      setVetoMessage(error?.message || "Could not save the manual veto.");
    }
  }

  function chooseOpponentStartingSide(gameNumber, side) {
    if (!onUpdateVeto || Number(gameNumber) !== seriesGames.length + 1) return;
    const baseVeto = {
      ...effectiveVeto,
      sidePlan: displayedSidePlan,
    };
    const nextVeto = setOpponentSideChoice(
      baseVeto,
      gameNumber,
      side,
      selectedSeries.team1,
      selectedSeries.team2
    );
    onUpdateVeto(selectedSeries.id, nextVeto);
    const entry = nextVeto.sidePlan?.find((item) => Number(item.gameNumber) === Number(gameNumber));
    setVetoMessage(`${entry?.chooserTeamName || "Opponent"} will start ${side === "CT" ? "CT" : "T"} on Map ${gameNumber}.`);
  }

  function flipDeciderStartingSide(gameNumber) {
    if (!onUpdateVeto || Number(gameNumber) !== seriesGames.length + 1) return;
    const baseVeto = {
      ...effectiveVeto,
      sidePlan: displayedSidePlan,
    };
    const nextVeto = flipDeciderSide(
      baseVeto,
      gameNumber,
      selectedSeries.team1,
      selectedSeries.team2
    );
    onUpdateVeto(selectedSeries.id, nextVeto);
    const entry = nextVeto.sidePlan?.find((item) => Number(item.gameNumber) === Number(gameNumber));
    setVetoMessage(`Coin flip locked: ${entry?.ctStartTeamName || "Team"} starts CT on Map ${gameNumber}.`);
  }

  function getSeriesPlayers(teamName) {
    const playerNames = new Set();

    seriesMatches.forEach((savedMatch) => {
      const currentMatch =
        savedMatch.match;

      const matchingTeam =
        currentMatch.teams.find(
          (team) =>
            team.name === teamName
        );

      if (!matchingTeam) {
        return;
      }

      currentMatch.players.forEach(
        (player) => {
          if (
            player.teamId === matchingTeam.id
          ) {
            playerNames.add(player.name);
          }
        }
      );
    });

    return Array.from(playerNames).map(
      (playerName) => ({
        name: playerName,
        teamName,
      })
    );
  }

  const team1Players =
    getSeriesPlayers(team1Name);

  const team2Players =
    getSeriesPlayers(team2Name);

const playerTotalsCache = new Map();
const playerMapStatsCache = new Map();
function getPlayerTotals(playerName, sideFilter = seriesSideFilter) {
  const cacheKey = playerName + "::" + sideFilter;
  if (playerTotalsCache.has(cacheKey)) return playerTotalsCache.get(cacheKey);
  let swingAvailable=true;
  const combinedStats = {
    totalKills: 0,
    totalAssists: 0,
    totalDeaths: 0,
    kasRounds: 0,
    twoKillRounds: 0,
    threeKillRounds: 0,
    fourKillRounds: 0,
    fiveKillRounds: 0,
    roundsPlayed: 0,
    openingKills: 0,
    openingDeaths: 0,
    openingRoundWins: 0,
    tradeKills: 0,
    tradedDeaths: 0,
    clutchAttempts: 0,
    clutchesWon: 0,
    bombPlants: 0,
    bombDefuses: 0,
    weaponKills: {},
    clutchDetails: [],
    isLogTracked: false,
    totalWpa: 0,
    roundSwingTotal: 0,
    roundSwingRounds: 0,
  };

  let totalAdr = 0;
  let totalDamage = 0;
  let trackedMaps = 0;
  let mapsPlayed = 0;
  const mapRatings = [];
  let sideRatingTotal = 0;
  let usesRating3 = false;

  seriesMatches.forEach((savedMatch, matchIndex) => {
    const currentMatch = savedMatch.match;
    const player = currentMatch.players.find(
      (currentPlayer) => currentPlayer.name === playerName
    );

    if (!player) return;
    const roundSwing = getCachedSeriesRoundSwing(
      currentMatch,
      predictionHistory,
      seriesPrediction.mapPredictions?.[matchIndex]?.team1Probability || 0.5
    );
    if(roundSwing.available===false)swingAvailable=false;
    const sideSwing = summarizePlayerRoundSwingBySide(currentMatch, roundSwing, sideFilter).get(String(player.id));
    combinedStats.roundSwingTotal += Number(sideSwing?.totalSwing) || 0;
    combinedStats.roundSwingRounds += Number(sideSwing?.roundsPlayed ?? roundSwing.roundsPlayed) || 0;

    const mapStats = buildPlayerStatsForSide(
      currentMatch,
      player,
      sideFilter
    );

    mapRatings.push(mapStats.playerRating);
    sideRatingTotal += (Number(mapStats.playerRating) || 0) * (Number(mapStats.roundsPlayed) || 0);
    usesRating3 ||= Boolean(mapStats.usesRating3);
    combinedStats.totalKills += Number(mapStats.totalKills) || 0;
    combinedStats.totalAssists += Number(mapStats.totalAssists) || 0;
    combinedStats.totalDeaths += Number(mapStats.totalDeaths) || 0;
    combinedStats.kasRounds += Number(mapStats.kasRounds) || 0;
    combinedStats.twoKillRounds += Number(mapStats.twoKillRounds) || 0;
    combinedStats.threeKillRounds += Number(mapStats.threeKillRounds) || 0;
    combinedStats.fourKillRounds += Number(mapStats.fourKillRounds) || 0;
    combinedStats.fiveKillRounds += Number(mapStats.fiveKillRounds) || 0;
    combinedStats.roundsPlayed += Number(mapStats.roundsPlayed) || 0;
    combinedStats.openingKills += Number(mapStats.openingKills) || 0;
    combinedStats.openingDeaths += Number(mapStats.openingDeaths) || 0;
    combinedStats.openingRoundWins += Number(mapStats.openingRoundWins) || 0;
    combinedStats.tradeKills += Number(mapStats.tradeKills) || 0;
    combinedStats.tradedDeaths += Number(mapStats.tradedDeaths) || 0;
    combinedStats.clutchAttempts += Number(mapStats.clutchAttempts) || 0;
    combinedStats.clutchesWon += Number(mapStats.clutchesWon) || 0;
    combinedStats.bombPlants += Number(mapStats.bombPlants) || 0;
    combinedStats.bombDefuses += Number(mapStats.bombDefuses) || 0;
    combinedStats.clutchDetails.push(...(mapStats.clutchDetails || []));

    Object.entries(mapStats.weaponKills || {}).forEach(([weapon, kills]) => {
      combinedStats.weaponKills[weapon] =
        (combinedStats.weaponKills[weapon] || 0) + Number(kills || 0);
    });

    if (mapStats.isLogTracked) {
      trackedMaps += 1;
      totalDamage += sideFilter === "all"
        ? Number(player.advancedStats?.totalDamage) || 0
        : Number(mapStats.selectedDamage) || 0;
    }

    totalAdr += Number(mapStats.averageAdr) || 0;
    mapsPlayed += 1;
  });

  const averageAdr =
    trackedMaps === mapsPlayed && combinedStats.roundsPlayed > 0
      ? totalDamage / combinedStats.roundsPlayed
      : mapsPlayed === 0
        ? 0
        : totalAdr / mapsPlayed;

  combinedStats.isLogTracked = trackedMaps > 0;
  combinedStats.totalWpa = !swingAvailable ? null : combinedStats.roundSwingRounds
    ? (combinedStats.roundSwingTotal / combinedStats.roundSwingRounds) * 100
    : 0;
  const openingDuels = combinedStats.openingKills + combinedStats.openingDeaths;
  combinedStats.openingSuccessPercentage =
    openingDuels === 0 ? 0 : (combinedStats.openingKills / openingDuels) * 100;
  combinedStats.openingRoundWinPercentage =
    combinedStats.openingKills === 0
      ? 0
      : (combinedStats.openingRoundWins / combinedStats.openingKills) * 100;

  if (usesRating3 && combinedStats.roundsPlayed > 0) {
    combinedStats.rating3 = sideRatingTotal / combinedStats.roundsPlayed;
  }
  const pooled = finalizePlayerStats(combinedStats, averageAdr, mapsPlayed);
  // Same rule as careers and events: the average of the map ratings. One side
  // stays pooled over its rounds, since a map can have only a round or two on it.
  const ratingValue = sideFilter === "all"
    ? averageMapRating(mapRatings)
    : averageMapRating([pooled.playerRating]);
  const result = {
    ...pooled,
    playerRating: ratingValue === null ? "N/A" : ratingValue.toFixed(2),
    ratingValue,
    totalWpa: combinedStats.totalWpa,
  };
  playerTotalsCache.set(cacheKey, result);
  return result;
}

function getPlayerMapStats(playerName, sideFilter = seriesSideFilter) {
  const cacheKey = playerName + "::" + sideFilter;
  if (playerMapStatsCache.has(cacheKey)) return playerMapStatsCache.get(cacheKey);
  const result = seriesMatches
    .map((savedMatch, index) => {
      const currentMatch = savedMatch.match;
      const player = currentMatch.players.find(
        (currentPlayer) => currentPlayer.name === playerName
      );

      if (!player) return null;

      const game = findSeriesGameForSavedMatch(
        seriesGames,
        selectedSeries,
        savedMatch
      );
      const finalizedStats = buildPlayerStatsForSide(
        currentMatch,
        player,
        sideFilter
      );
      const roundSwing = getCachedSeriesRoundSwing(
        currentMatch,
        predictionHistory,
        seriesPrediction.mapPredictions?.[index]?.team1Probability || 0.5
      );
      const wpa = roundSwing.available===false ? null : (summarizePlayerRoundSwingBySide(currentMatch, roundSwing, sideFilter).get(String(player.id))?.wpa || 0) * 100;

      return {
        matchId: savedMatch.id,
        mapName: game?.map || currentMatch.map || `Map ${index + 1}`,
        gameNumber: game?.gameNumber || index + 1,
        totalKills: finalizedStats.totalKills,
        totalAssists: finalizedStats.totalAssists,
        totalDeaths: finalizedStats.totalDeaths,
        adr: Number(finalizedStats.averageAdr || 0).toFixed(1),
        kasPercentage: finalizedStats.kasPercentage,
        playerRating: finalizedStats.playerRating,
        wpa,
      };
    })
    .filter(Boolean);
  playerMapStatsCache.set(cacheKey, result);
  return result;
}

  function sortPlayersByRating(players) {
    const value = (player) => getPlayerTotals(player.name).ratingValue ?? -Infinity;
    return [...players].sort((a, b) => {
      const ratingA = value(a), ratingB = value(b);
      if (ratingA === ratingB) return getPlayerTotals(b.name).totalKills - getPlayerTotals(a.name).totalKills;
      return ratingB - ratingA;
    });
  }

  function getRatingClass(rating) {
    if (rating === "N/A") {
      return "rating-none";
    }

    const numberRating =
      Number(rating);

    if (numberRating >= 1.2) {
      return "rating-high";
    }

    if (numberRating >= 1.0) {
      return "rating-average";
    }

    return "rating-low";
  }

  const sortedTeam1Players =
    sortPlayersByRating(team1Players);

  const sortedTeam2Players =
    sortPlayersByRating(team2Players);

  const seriesMvp = getSeriesMvp(seriesMatches);
  const mvpPlayerName = seriesMvp?.player.name || null;
  const highestRating = seriesMvp?.rating ?? 0;
  const isHistoricalSeries = ["match-history", "news-feed"].includes(backPage) && Boolean(selectedSeries.winner);

// Everything the admin can change about a series. Visitors get none of these handlers.
const fixable = isHistoricalSeries ? [] : seriesGames.map((game) => ({ game, saved: resolveSeriesGameMatch(matchHistory, selectedSeries, game) })).filter(({ saved }) => (saved ? onRepairCompletedMap || onVoidGroupMap : onRecoverMissingMap));
const adminTools = !onStartSeries && !onUpdateVeto ? null : (
  <>
    {(!selectedSeries.winner || reconnectCandidates.length > 0) && <AdminTools title="Series controls">
    {!isHistoricalSeries && onStartSeries && !selectedSeries.winner && selectedSeries.team1 && selectedSeries.team2 && (
      <section className="match-center-start-v25">
        <div>
          <span>NEXT MAP</span>
          <strong>{predictionMaps[seriesGames.length] || `Map ${seriesGames.length + 1}`}</strong>
          <small>Choose the starting side below, then prepare the tournament map in New Match to copy the server commands.</small>
        </div>
        <button type="button" onClick={() => onStartSeries(selectedSeries.sourceRef || { matchId: selectedSeries.id })}>Start Map {seriesGames.length + 1}</button>
      </section>
    )}
    {!isHistoricalSeries && reconnectCandidates.length > 0 && (
      <section className="series-map-repair-tools series-history-reconnect">
        <strong>Saved tournament match found</strong>
        <small>
          A completed match between these teams exists in Match History but is not attached to this series.
          Use this after an update/restore rolled the bracket back. No log file is required.
        </small>
        <div className="series-repair-candidates">
          {reconnectCandidates.map((savedMatch) => (
            <button
              type="button"
              className="series-repair-log-button"
              disabled={reconnectBusy}
              key={savedMatch.id}
              onClick={async () => {
                setReconnectBusy(true);
                setReconnectMessage("Reattaching the saved result and syncing the tournament...");
                try {
                  const result = await onReconnectSavedMatch(selectedSeries, savedMatch);
                  setReconnectMessage(`Restored ${result?.game?.map || "map"}: ${result?.game?.team1Score ?? "?"}-${result?.game?.team2Score ?? "?"}.`);
                } catch (error) {
                  setReconnectMessage(error?.message || "Could not reconnect the saved match.");
                } finally {
                  setReconnectBusy(false);
                }
              }}
            >
              {reconnectBusy ? "Restoring..." : `Restore ${savedMatch.map || savedMatch.match?.map || "match"} · ${savedMatch.team1Score ?? "?"}-${savedMatch.team2Score ?? "?"}`}
            </button>
          ))}
        </div>
        {reconnectMessage && <strong className="series-map-repair-status">{reconnectMessage}</strong>}
      </section>
    )}
{!selectedSeries.winner && (
    <section className="match-center-veto-v21">
      <div className="series-section-heading">
        <span>MAP VETO</span>
        <h2>{effectiveVeto?.completed ? effectiveVeto.mode === "automatic" ? "Automatic veto" : "Manual veto" : "Build the Series Map Pool"}</h2>
      </div>

      {effectiveVeto?.steps?.length > 0 && (
        <div className="match-center-veto-steps-v21">
          {effectiveVeto.steps.map((step, index) => (
            <div className={`match-center-veto-step-v21 on-photo ${step.type}`} key={`${step.type}-${step.map}-${index}`}>
              <MapPhoto map={step.map} />
              <span>{step.type === "ban" ? "Ban" : step.type === "pick" ? "Pick" : "Decider"}</span>
              <strong>{step.map}</strong>
              <small><TeamLink name={step.teamName} /></small>
            </div>
          ))}
        </div>
      )}

      {shownSidePlan.length > 0 && (
        <div className="match-center-side-plan-v215">
          <div className="match-center-side-plan-heading-v215">
            <div>
              <span>STARTING SIDE PLAN</span>
              <strong>Map picker gives side choice to the opponent. Deciders use one locked 50/50 coin flip.</strong>
            </div>
            <small>Historical CT-start rates are recommendations only. They do not change the bots.</small>
          </div>

          <div className="match-center-side-plan-grid-v215">
            {shownSidePlan.map((entry) => {
              const history = entry.history || {};
              const sideEntryLocked = Number(entry.gameNumber) <= seriesGames.length;
              const sideEntryAvailable = Boolean(onUpdateVeto) && !selectedSeries.winner && Number(entry.gameNumber) === seriesGames.length + 1;
              const useMapEvidence = history.evidenceScope === "map";
              const ctRate = useMapEvidence ? history.mapCtWinRate : history.overallCtWinRate;
              const ctPercent = Number.isFinite(Number(ctRate)) ? `${(Number(ctRate) * 100).toFixed(1)}%` : "50.0%";
              const evidenceMatches = history.evidenceMatches || 0;
              const recommendation = history.recommendedSide === "TERRORIST" ? "T" : "CT";

              return (
                <article className={`match-center-side-card-v215 ${entry.locked ? "locked" : ""}`} key={`${entry.gameNumber}-${entry.map}`}>
                  <div className="match-center-side-card-top-v215">
                    <div>
                      <span>MAP {entry.gameNumber}</span>
                      <strong>{entry.map}</strong>
                    </div>
                    <span className="match-center-side-method-v215">
                      {entry.method === "coin-flip" ? "50/50 COIN FLIP" : "OPPONENT CHOOSES"}
                    </span>
                  </div>

                  {entry.method === "opponent-choice" ? (
                    <>
                      <p>
                        <strong><TeamLink name={entry.pickedByTeamName} /></strong> picked the map, so <strong><TeamLink name={entry.chooserTeamName} /></strong> chooses its starting side.
                      </p>
                      <div className="match-center-side-history-v215">
                        <span>{useMapEvidence ? `${entry.map} history` : "Overall history"}</span>
                        <strong>CT starters won {ctPercent}</strong>
                        <small>{evidenceMatches} saved match{evidenceMatches === 1 ? "" : "es"} · recommendation: {recommendation}</small>
                      </div>
                      <div className="match-center-side-choice-v215">
                        <button
                          type="button"
                          className={entry.chosenSide === "CT" ? "active" : ""}
                          disabled={!sideEntryAvailable}
                          onClick={() => chooseOpponentStartingSide(entry.gameNumber, "CT")}
                        >
                          {entry.chooserTeamName} starts CT
                        </button>
                        <button
                          type="button"
                          className={entry.chosenSide === "TERRORIST" ? "active" : ""}
                          disabled={!sideEntryAvailable}
                          onClick={() => chooseOpponentStartingSide(entry.gameNumber, "TERRORIST")}
                        >
                          {entry.chooserTeamName} starts T
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>No team owns the decider map. One coin flip determines who starts CT.</p>
                      <div className="match-center-side-history-v215">
                        <span>{useMapEvidence ? `${entry.map} history` : "Overall history"}</span>
                        <strong>CT starters won {ctPercent}</strong>
                        <small>{evidenceMatches} saved match{evidenceMatches === 1 ? "" : "es"} · informational only</small>
                      </div>
                      {entry.locked && entry.ctStartTeamName ? (
                        <div className="match-center-coin-result-v215">
                          <span>COIN FLIP RESULT</span>
                          <strong><TeamLink name={entry.ctStartTeamName} /> starts CT</strong>
                          <small><TeamLink name={entry.tStartTeamName} /> starts T · result is locked</small>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="match-center-coin-flip-v215"
                          disabled={!sideEntryAvailable}
                          onClick={() => flipDeciderStartingSide(entry.gameNumber)}
                        >
                          Flip Coin for Map {entry.gameNumber}
                        </button>
                      )}
                    </>
                  )}

                  {!sideEntryLocked && !sideEntryAvailable && !selectedSeries.winner && (
                    <small className="match-center-side-wait-v215">Side decision opens when Map {entry.gameNumber} is next to play.</small>
                  )}

                  {entry.ctStartTeamName && entry.tStartTeamName && entry.method === "opponent-choice" && (
                    <div className="match-center-side-result-v215">
                      <span>CT · <strong><TeamLink name={entry.ctStartTeamName} /></strong></span>
                      <span>T · <strong><TeamLink name={entry.tStartTeamName} /></strong></span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {!vetoLocked && onUpdateVeto && (
        <div className="match-center-veto-controls-v21">
          <button type="button" className="view-series-button" onClick={generateAutomaticVeto}>
            Generate Automatic Veto
          </button>
          <button type="button" className="series-recover-log-button" onClick={generateAutomaticVetoAndSides}>
            Auto Veto + Sides
          </button>
          <div className="match-center-manual-veto-v21">
            <strong>Manual Veto</strong>
            <div className="match-center-manual-maps-v21">
              {Array.from({ length: manualTarget }, (_, index) => (
                <label key={index}>
                  <span>{index === manualTarget - 1 && manualTarget > 1 ? `Map ${index + 1} · Decider` : `Map ${index + 1}`}</span>
                  <select
                    value={manualMaps[index] || ""}
                    onChange={(event) => {
                      const next = [...manualMaps];
                      next[index] = event.target.value;
                      setManualMaps(next);
                    }}
                  >
                    <option value="">Select map</option>
                    {V21_MAP_POOL.map((mapName) => (
                      <option key={mapName} value={mapName}>{mapName}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button type="button" className="series-recover-log-button" onClick={saveManualVeto}>
              Save Manual Veto
            </button>
          </div>
        </div>
      )}

      {vetoLocked && <small className="match-center-veto-lock-v21">Veto locked after Map 1. Future maps will use the saved order.</small>}
      {vetoMessage && <small className="match-center-veto-message-v21">{vetoMessage}</small>}
    </section>
    )}
    </AdminTools>}
    {fixable.length > 0 && <details className="admin-tools" open={fixable.some(({ saved }) => !saved) || undefined}><summary>Fix a map</summary>
      {fixable.map(({ game, saved }) => <div key={game.completedMatchId || game.gameNumber}>
        <h3>Map {game.gameNumber}, {game.map || "unknown map"}</h3>
        {saved ? <CompletedMapRepairControls game={game} selectedSeries={selectedSeries} onRepairCompletedMap={onRepairCompletedMap} onVoidGroupMap={onVoidGroupMap} />
          : <MissingMapRecoveryButton game={game} selectedSeries={selectedSeries} onRecoverMissingMap={onRecoverMissingMap} />}
      </div>)}
    </details>}
  </>
);

if (publicSite) {
  const teams = [team1Name, team2Name], bestOf = selectedSeries.bestOf || 3;
  const winner = selectedSeries.winner?.name || "", leadTeam = winner || team1Name;
  const flip = leadTeam === team2Name;
  const saved = seriesMatches.at(-1);
  const event = selectedSeries.tournamentName || saved?.tournamentName;
  const lastMap = seriesGames.at(-1)?.map || effectiveVeto?.selectedMaps?.[0];
  const mvpTeam = teams.find((name, side) => [team1Players, team2Players][side].some((player) => player.name === mvpPlayerName));
  const played = saved?.completedAt ? formatEventTime(saved.completedAt).split(",")[0] : "";
  const boards = [[team1Name, sortedTeam1Players], [team2Name, sortedTeam2Players]].filter(([, players]) => players.length);
  const upcoming = !seriesGames.length;
  return (
    <div className="site-page mx">
      <button type="button" className="site-back" onClick={() => setPage(backPage || "tournament")}>Back</button>
      <ScoreHero map={lastMap} teams={teams} scores={[currentTeam1Wins, currentTeam2Wins]} winner={winner}>
        {event && <span><EventLink name={event} id={selectedSeries.tournamentId} /></span>}
        <span>{selectedSeries.roundName || "Tournament series"}{selectedSeries.matchNumber ? `, match ${selectedSeries.matchNumber}` : ""}</span>
        <span>Best of {bestOf}{!winner && (upcoming ? ", not played yet" : ", in progress")}</span>
        {played && <span>{played}</span>}
        {mvpPlayerName && <span className="mx-mvp"><PlayerFace player={mvpPlayerName} team={mvpTeam} /><span>MVP <PlayerLink name={mvpPlayerName}>{getPlayerDisplayName({ name: mvpPlayerName })}</PlayerLink></span><b>{highestRating.toFixed(2)}</b></span>}
      </ScoreHero>
      {adminTools}

      {!upcoming && <ol className="mx-series">{seriesGames.map((game, index) => {
        const savedMap = resolveSeriesGameMatch(matchHistory, selectedSeries, game);
        const score = game.scoreUnavailable ? ["–", "–"] : [game.team1Score, game.team2Score];
        const tied = game.scoreUnavailable || Number(game.team1Score) === Number(game.team2Score);
        const mapWinner = tied ? game.winner : Number(game.team1Score) > Number(game.team2Score) ? team1Name : team2Name;
        return <li key={game.completedMatchId || index}><LinkRow className="mx-map on-photo" label={`Open map ${game.gameNumber}, ${game.map || "unknown map"}`} onOpen={() => viewMapSummary(game)}>
          <MapPhoto map={game.map} />
          <p><MatchLink id={savedMap?.id}>{game.map || "Unknown map"}</MatchLink><span>{(flip ? [...score].reverse() : score).join("-")}</span></p>
          <small>{savedMap ? <TeamLink name={mapWinner} /> : "Stats missing"}</small>
          <LeadChart match={savedMap?.match} team={leadTeam} />
        </LinkRow></li>;
      })}</ol>}
      {!upcoming && <p className="mx-note">Scores and lines are from {leadTeam}’s side. A line climbs with every round they won.</p>}

      {missingDetails && <p role="status" className="mx-note">{detailError || (loadMatchDetails ? "Loading detailed match stats…" : "Round Swing requires detailed match stats.")} {detailError && <button type="button" className="site-button is-quiet" onClick={() => setDetailRetry((n) => n + 1)}>Retry</button>}</p>}
      {boards.length > 0 && <section>
        <SectionHead title="Players" />
        <SideTabs value={seriesSideFilter} onChange={setSeriesSideFilter} label="Side" />
        {boards.map(([name, players]) => <Scoreboard key={name} team={name} won={name === winner} openId={openPlayerName} onToggle={togglePlayerDetails}
          rows={players.map((player) => { const totals = getPlayerTotals(player.name); return { id: player.name, player, totals, swing: totals.totalWpa, mvp: player.name === mvpPlayerName }; })}
          details={({ id, totals }) => <>
            <Facts items={[["K/D", totals.kdRatio], ["Opening duels", `${totals.openingKills}-${totals.openingDeaths}`], ["Trades", totals.tradeKills], ["Clutches", `${totals.clutchesWon}/${totals.clutchAttempts}`], ["Plants / defuses", `${totals.bombPlants}/${totals.bombDefuses}`], ["Maps", totals.mapsPlayed]]} />
            <MapLines maps={getPlayerMapStats(id)} />
          </>} />)}
      </section>}

      <section>
        {upsetAnalysis && <p>Before the series, <TeamLink name={winner} /> had a {percent(upsetAnalysis.winnerChance)} chance. Upset score {upsetAnalysis.score} of 10, {upsetAnalysis.label.toLowerCase()}.</p>}
        {liveSeriesPrediction && <PublicForecast title="Forecast from here" forecast={liveSeriesPrediction} teams={teams} bestOf={bestOf} from={completedSeriesMaps} open />}
        <PublicForecast title="Forecast before the series" forecast={seriesPrediction} teams={teams} bestOf={bestOf} open={upcoming} />
        {(effectiveVeto?.steps?.length > 0 || shownSidePlan.length > 0) && <details open={upcoming || undefined}>
          <summary>Map veto</summary>
          <ol className="mx-veto">{(effectiveVeto.steps || []).map((step, index) => <li className={`on-photo is-${step.type}`} key={`${step.map}-${index}`}><MapPhoto map={step.map} /><strong>{step.map}</strong><small>{step.type === "ban" ? "Banned" : step.type === "pick" ? "Picked" : "Decider"}{step.type !== "decider" && step.teamName && <> by <TeamLink name={step.teamName} /></>}</small></li>)}</ol>
          <ol className="mx-sides">{shownSidePlan.map((entry) => {
            const history = entry.history || {}, onMap = history.evidenceScope === "map", rate = Number(onMap ? history.mapCtWinRate : history.overallCtWinRate), count = history.evidenceMatches || 0;
            return <li key={`${entry.gameNumber}-${entry.map}`}>
              <strong>Map {entry.gameNumber}, {entry.map}</strong>
              <p>{entry.ctStartTeamName && entry.tStartTeamName ? <><TeamLink name={entry.ctStartTeamName} /> starts CT, <TeamLink name={entry.tStartTeamName} /> starts T. </> : null}{entry.method === "coin-flip" ? "The decider, so a coin flip sets the sides." : <><TeamLink name={entry.pickedByTeamName} />’s pick, so <TeamLink name={entry.chooserTeamName} /> has choice of side.</>} Teams starting CT won {percent(Number.isFinite(rate) ? rate : .5)} of {count} earlier {count === 1 ? "match" : "matches"}{onMap && ` on ${entry.map}`}{entry.method !== "coin-flip" && `, so ${history.recommendedSide === "TERRORIST" ? "T" : "CT"} was recommended`}.</p>
            </li>;
          })}</ol>
        </details>}
        <StatGlossary terms={["Rating", "Lineup Edge", "Round Swing", "BO1 protection"]} />
      </section>
    </div>
  );
}

return (
  <section className={`series-details-page ${isHistoricalSeries ? "historical-series-summary-v246" : ""}`}>
    <div className="series-details-top-bar">
      <button
        type="button"
        className="series-details-back"
        onClick={() =>
          setPage(
            backPage || "tournament"
          )
        }
      >
        ← Back
      </button>
    </div>

    <header className="series-details-hero">
      <span className="series-details-label">
        CS LEGACY
      </span>

      <h1>{isHistoricalSeries ? "Series Summary" : "Match Center"}</h1>

      <p>
        {selectedSeries.roundName ||
          "Tournament Series"}

        {selectedSeries.matchNumber
          ? ` • Match ${selectedSeries.matchNumber}`
          : ""}
      </p>
    </header>
    <StatGlossary terms={["Lineup Edge", "Round Swing", "BO1 protection"]} />


    <section className="match-center-prediction-v21">
      <div className="series-section-heading">
        <span>V24 MATCH INTELLIGENCE</span>
        <h2>Pre-Match Prediction</h2>
      </div>

      <div className="match-center-odds-v21">
        <div>
          <strong><TeamLink name={team1Name} /></strong>
          <span>{(seriesPrediction.team1SeriesProbability * 100).toFixed(1)}%</span>
          <small>Team rating {seriesPrediction.team1Rating}</small>
        </div>
        <div className="match-center-odds-middle-v21">
          <span>BO{selectedSeries.bestOf || 3}</span>
          <strong>{seriesPrediction.mostLikelyScore}</strong>
          <small>Most likely score</small>
        </div>
        <div>
          <strong><TeamLink name={team2Name} /></strong>
          <span>{(seriesPrediction.team2SeriesProbability * 100).toFixed(1)}%</span>
          <small>Team rating {seriesPrediction.team2Rating}</small>
        </div>
      </div>

      {seriesPrediction.mapPredictions.length > 0 && predictionMaps.length > 0 && (
        <div className="match-center-map-predictions-v21">
          {seriesPrediction.mapPredictions.map((map, index) => (
            <div className="match-center-map-prediction-v21" key={`${map.map}-${index}`}>
              <div><span>Map {index + 1}</span><strong>{map.map}</strong></div>
              <div>
                <span><TeamLink name={team1Name} /></span>
                <strong>{(map.team1Probability * 100).toFixed(0)}%</strong>
                <small>{map.team1MapRating} · {map.team1Grade}</small>
              </div>
              <div>
                <span><TeamLink name={team2Name} /></span>
                <strong>{(map.team2Probability * 100).toFixed(0)}%</strong>
                <small>{map.team2MapRating} · {map.team2Grade}</small>
              </div>
            </div>
          ))}
        </div>
      )}

      {seriesPrediction.lineupEdge && (
        <div className="match-center-lineup-edge-v24">
          <span>LINEUP EDGE</span>
          <strong>{seriesPrediction.lineupEdge.edgeTeamName ? <><TeamLink name={seriesPrediction.lineupEdge.edgeTeamName} /> +{seriesPrediction.lineupEdge.edgeAmount.toFixed(1)}</> : "Even"}</strong>
          <small>{seriesPrediction.lineupEdge.weightPercent.toFixed(1)}% prediction influence · {seriesPrediction.lineupEdge.sampleMaps} current-lineup maps</small>
        </div>
      )}

      <div className="match-center-explanation-v21">
        <strong>Why?</strong>
        {seriesPrediction.explanations.map((reason, index) => (
          <p key={`${reason}-${index}`}>• <LinkedText>{reason}</LinkedText></p>
        ))}
      </div>
    </section>

    {liveSeriesPrediction && (
      <section className="match-center-prediction-v21">
        <div className="series-section-heading">
          <span>V24 MATCH INTELLIGENCE</span>
          <h2>Live Series Prediction</h2>
        </div>

        <div className="match-center-odds-v21">
          <div>
            <strong><TeamLink name={team1Name} /></strong>
            <span>{(liveSeriesPrediction.team1SeriesProbability * 100).toFixed(1)}%</span>
            <small>Live team rating {liveSeriesPrediction.team1Rating}</small>
          </div>
          <div className="match-center-odds-middle-v21">
            <span>BO{selectedSeries.bestOf || 3} · {currentTeam1Wins}-{currentTeam2Wins}</span>
            <strong>{liveSeriesPrediction.mostLikelyScore}</strong>
            <small>Most likely final score</small>
          </div>
          <div>
            <strong><TeamLink name={team2Name} /></strong>
            <span>{(liveSeriesPrediction.team2SeriesProbability * 100).toFixed(1)}%</span>
            <small>Live team rating {liveSeriesPrediction.team2Rating}</small>
          </div>
        </div>

        {liveSeriesPrediction.mapPredictions.length > completedSeriesMaps && (
          <div className="match-center-map-predictions-v21">
            {liveSeriesPrediction.mapPredictions.slice(completedSeriesMaps).map((map, index) => (
              <div
                className="match-center-map-prediction-v21"
                key={`live-${map.map}-${completedSeriesMaps + index}`}
              >
                <div>
                  <span>Map {completedSeriesMaps + index + 1}</span>
                  <strong>{map.map}</strong>
                </div>
                <div>
                  <span><TeamLink name={team1Name} /></span>
                  <strong>{(map.team1Probability * 100).toFixed(0)}%</strong>
                  <small>{map.team1MapRating} · {map.team1Grade}</small>
                </div>
                <div>
                  <span><TeamLink name={team2Name} /></span>
                  <strong>{(map.team2Probability * 100).toFixed(0)}%</strong>
                  <small>{map.team2MapRating} · {map.team2Grade}</small>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="match-center-explanation-v21">
          <strong>Live outlook</strong>
          <p>• Conditions on the current {currentTeam1Wins}-{currentTeam2Wins} series score and only the maps still left to play.</p>
          {liveSeriesPrediction.explanations.slice(0, 3).map((reason, index) => (
            <p key={`live-${reason}-${index}`}>• <LinkedText>{reason}</LinkedText></p>
          ))}
        </div>
      </section>
    )}

    {upsetAnalysis && (
      <section className={`match-center-upset-v21 ${upsetAnalysis.score >= 8 ? "major" : ""}`}>
        <div>
          <span>UPSET SCORE</span>
          <strong>{upsetAnalysis.score}/10</strong>
          <small>{upsetAnalysis.label}</small>
        </div>
        <p>
          <TeamLink name={selectedSeries.winner?.name} /> entered with {upsetAnalysis.winnerChance < 0.5 ? "only " : ""}{(upsetAnalysis.winnerChance * 100).toFixed(1)}% projected series win probability.
        </p>
      </section>
    )}



    <section className="series-score-card">
      <span className="series-score-label">
        {selectedSeries.winner ? "FINAL SERIES SCORE" : "CURRENT SERIES SCORE"}
      </span>

      <div className="series-scoreboard">
        <div className="series-score-team">
          <strong><TeamLink name={team1Name} /></strong>

          <span>
            {selectedSeries.team1SeriesWins ||
              0}
          </span>
        </div>

        <div className="series-score-divider">
          <span>BO{selectedSeries.bestOf || 3}</span>
        </div>

        <div className="series-score-team">
          <span>
            {selectedSeries.team2SeriesWins ||
              0}
          </span>

          <strong><TeamLink name={team2Name} /></strong>
        </div>
      </div>

      {selectedSeries.winner && (
        <div className="series-winner-banner">
          <span>🏆</span>

          <strong>
            <TeamLink name={selectedSeries.winner.name} />
          </strong>

          <span>wins the series</span>
        </div>
      )}

      <div className="series-score-footer">
        {seriesMatches.length} maps played
      </div>
    </section>

    <section className="series-maps-section">
      <div className="series-section-heading">
        <span>MAP RESULTS</span>
        <h2>Series Breakdown</h2>
      </div>

      <div className="series-map-list">
        {seriesGames.map((game, index) => {
          const savedMatch = resolveSeriesGameMatch(
            matchHistory,
            selectedSeries,
            game
          );

          return (
            <div
              className={`series-map-entry ${savedMatch ? "" : "missing-stats"}`}
              key={game.completedMatchId || index}
            >
              <LinkRow
                className="series-map-card"
                label={`Open map ${game.gameNumber}, ${game.map || "Unknown Map"}`}
                onOpen={() => viewMapSummary(game)}
              >
                <div className="series-map-number">
                  {game.gameNumber}
                </div>

                <div className="series-map-main">
                  <div className="series-map-heading">
                    <strong>
                      <MatchLink id={savedMatch?.id}>{game.map || "Unknown Map"}</MatchLink>
                    </strong>

                    <span>
                      <TeamLink name={!savedMatch ? "Stats missing" : game.scoreUnavailable || Number(game.team1Score) === Number(game.team2Score) ? game.winner : Number(game.team1Score) > Number(game.team2Score) ? team1Name : team2Name} />
                    </span>
                  </div>

                  <div className="series-map-score">
                    <span><TeamLink name={team1Name} /></span>

                    <strong>
                      {game.scoreUnavailable ? "—" : game.team1Score}
                      {" - "}
                      {game.scoreUnavailable ? "—" : game.team2Score}
                    </strong>

                    <span><TeamLink name={team2Name} /></span>
                  </div>
                </div>

                <span className="series-map-arrow">
                  {savedMatch ? "›" : "!"}
                </span>
              </LinkRow>

              {!isHistoricalSeries && !savedMatch && (
                <MissingMapRecoveryButton
                  game={game}
                  selectedSeries={selectedSeries}
                  onRecoverMissingMap={onRecoverMissingMap}
                />
              )}

              {!isHistoricalSeries && savedMatch && (onRepairCompletedMap || onVoidGroupMap) && (
                <CompletedMapRepairControls
                  game={game}
                  selectedSeries={selectedSeries}
                  onRepairCompletedMap={onRepairCompletedMap}
                  onVoidGroupMap={onVoidGroupMap}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>

    {mvpPlayerName && (
      <section className="series-mvp-section">
        <div className="series-section-heading">
          <span>SERIES AWARD</span>
          <h2>Series MVP</h2>
        </div>

        <div className="series-mvp-card">
          <span className="series-mvp-icon">
            ★
          </span>

          <div>
            <strong>
              <PlayerLink name={mvpPlayerName}>{getPlayerDisplayName({ name: mvpPlayerName })}</PlayerLink>
            </strong>

            <span>
              Highest rated player
              across the series
            </span>
          </div>

          <strong
            className={getRatingClass(
              highestRating
            )}
          >
            {highestRating.toFixed(2)}
          </strong>
        </div>
      </section>
    )}

    {(sortedTeam1Players.length > 0 || sortedTeam2Players.length > 0) && (
      <section className="series-team-section series-side-filter-section">
        <div className="series-section-heading">
          <span>PLAYER SPLITS</span>
          <h2>View series stats by side</h2>
        </div>
        <div className="side-filter-toggle" role="group" aria-label="Series player side stats">
          {[
            ["all", "Both"],
            ["ct", "CT"],
            ["t", "T"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={seriesSideFilter === value ? "active" : ""}
              onClick={() => setSeriesSideFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    )}

      {missingDetails && <p role="status" className="season-note">{detailError || (loadMatchDetails ? 'Loading detailed match stats…' : 'Round Swing requires detailed match stats.')}{detailError && <button type="button" onClick={()=>setDetailRetry(n=>n+1)}>Retry loading stats</button>}</p>}

    {sortedTeam1Players.length > 0 && (
      <AlignedSeriesStatsTable
        teamName={team1Name}
        players={sortedTeam1Players}
        openPlayerName={openPlayerName}
        togglePlayerDetails={togglePlayerDetails}
        getPlayerTotals={getPlayerTotals}
        getPlayerMapStats={getPlayerMapStats}
        getRatingClass={getRatingClass}
        mvpPlayerName={mvpPlayerName}
      />
    )}

    {sortedTeam2Players.length > 0 && (
      <AlignedSeriesStatsTable
        teamName={team2Name}
        players={sortedTeam2Players}
        openPlayerName={openPlayerName}
        togglePlayerDetails={togglePlayerDetails}
        getPlayerTotals={getPlayerTotals}
        getPlayerMapStats={getPlayerMapStats}
        getRatingClass={getRatingClass}
        mvpPlayerName={mvpPlayerName}
      />
    )}
  </section>
);
}

export default SeriesDetailsPage;
