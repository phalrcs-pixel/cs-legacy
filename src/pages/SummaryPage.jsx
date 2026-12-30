import { AdminTools } from "../site/adminParts.jsx";
import {formatRoundSwing} from '../utils/matchSwing.js';
import { Fragment, useContext, useMemo, useRef, useState } from "react";

import {
  finalizePlayerStats,
} from "../utils/playerStats";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { EventLink, LinkedText, LinkRow, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { Facts, FlowPlot, KillList, RoundStrip, Scoreboard, ScoreHero, sideName, SideTabs } from "../site/matchParts.jsx";
import { PlayerFace, SectionHead, TeamTag } from "../site/parts.jsx";
import {
  buildPlayerStatsForSide,
  getCorrectedWinnerSide,
} from "../utils/sideStats.js";
import {
  createPlayerStatsCsv,
  getBombOverview,
  getClutchBreakdown,
  getMomentumPoints,
  getPhaseMetadata,
  getTeamComparison,
  getWinReasonIcon,
  getWinReasonLabel,
  rebuildCumulativeStats,
  rebuildEditedAdvancedStats,
} from "../utils/matchInsights";

import { createMatchPackage } from "../../shared/dataContract.js";
import { getMatchHighlights } from "../utils/v19Insights.js";
import { buildSeriesPrediction } from "../utils/v21MatchIntelligence.js";
import { getBotProfileCalibrationMatches } from "../utils/botProfileCenter.js";
import { calculateMatchSwing, calculatePlayerRoundSwing, summarizePlayerRoundSwingBySide } from "../utils/matchSwing.js";

function MatchSwingChart({ analysis, match, team1Name, team2Name }) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [view, setView] = useState("probability");
  const biggestIndex = Math.max(0, analysis?.points?.findIndex((point) => Number(point.round) === Number(analysis?.biggest?.roundNumber)) ?? 0);
  const [activeIndex, setActiveIndex] = useState(biggestIndex);
  if (!analysis?.points?.length) return null;
  const width = 1000;
  const height = 240;
  const inset = 22;
  const maxRound = Math.max(1, ...analysis.points.map((point) => point.round));
  const pathFor = (key) => analysis.points.map((point, index) => {
    const x = inset + (point.round / maxRound) * (width - inset * 2);
    const y = inset + (1 - point[key]) * (height - inset * 2);
    return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const selectedIndex = Math.min(Math.max(0, activeIndex), analysis.points.length - 1);
  const activePoint = analysis.points[selectedIndex];
  const activeSwing = analysis.swings.find((swing) => Number(swing.roundNumber) === Number(activePoint.round));
  const activeX = inset + (activePoint.round / maxRound) * (width - inset * 2);
  const activeY = inset + (1 - activePoint.team1Probability) * (height - inset * 2);
  const selectPointerRound = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    setActiveIndex(Math.round(ratio * (analysis.points.length - 1)));
  };

  if (publicSite) {
    const leads = getMomentumPoints(match), most = Math.max(1, ...leads.map((point) => Math.abs(point.differential)));
    const momentum = view === "momentum" && leads.length > 0, spot = Math.max(0, leads.findIndex((point) => Number(point.round) === Number(activePoint.round)));
    const pick = (index) => setActiveIndex(momentum ? Math.max(0, analysis.points.findIndex((point) => Number(point.round) === Number(leads[index].round))) : index);
    const size = momentum ? leads.length : analysis.points.length, picked = momentum ? spot : selectedIndex;
    const lead = leads[spot];
    return (
      <section>
        <SectionHead title="How the map went" />
        <div className="site-tabs" role="group" aria-label="Chart">
          <button type="button" aria-pressed={!momentum} onClick={() => setView("probability")}>Win probability</button>
          <button type="button" aria-pressed={momentum} onClick={() => setView("momentum")}>Momentum</button>
        </div>
        <p className="mx-end"><TeamTag name={team1Name} size="is-small" /><TeamLink name={team1Name} /></p>
        <FlowPlot values={momentum ? leads.map((point) => .5 + point.differential / most / 2) : analysis.points.map((point) => point.team1Probability)} picked={picked} onPick={pick}
          label={momentum ? `Score difference by round. Higher is better for ${team1Name}.` : `Win probability by round. Higher is better for ${team1Name}.`} />
        <p className="mx-end"><TeamTag name={team2Name} size="is-small" /><TeamLink name={team2Name} /></p>
        <input className="mx-scrub" type="range" min="0" max={size - 1} value={picked} onChange={(event) => pick(Number(event.target.value))} aria-label="Round shown" aria-valuetext={activePoint.round ? `Round ${activePoint.round}` : "Before the match"} />
        <p className="mx-read"><strong>{momentum ? `Round ${lead.round}` : activePoint.round ? `Round ${activePoint.round}` : "Before the match"}</strong>{momentum ? `, ${lead.team1Score}-${lead.team2Score}` : <>, <TeamLink name={team1Name} /> {(activePoint.team1Probability * 100).toFixed(1)}%, <TeamLink name={team2Name} /> {(activePoint.team2Probability * 100).toFixed(1)}%</>}
          {!momentum && activeSwing && <small><TeamLink name={activeSwing.winnerTeamName} /> won it for {activeSwing.score1}-{activeSwing.score2}, up {(activeSwing.winnerSwing * 100).toFixed(1)}%</small>}</p>
        {analysis.biggest && <p className="mx-note">Biggest swing: round {analysis.biggest.roundNumber}, <TeamLink name={analysis.biggest.winnerTeamName} /> +{(analysis.biggest.winnerSwing * 100).toFixed(1)}%. {analysis.sideEvidenceRounds ? `Based on ${analysis.sideEvidenceRounds} earlier rounds on ${match?.map || "this map"}.` : "Based on default side odds."}</p>}
      </section>
    );
  }

  return (
    <section className="match-swing-v24">
      <div className="summary-section-header">
        <div><span>MATCH FLOW</span><h2>{view === "probability" ? "Win Probability" : "Momentum"}</h2></div>
        <div className="match-flow-toggle-v245" role="group" aria-label="Match flow chart">
          <button type="button" className={view === "probability" ? "active" : ""} onClick={() => setView("probability")}>Win Probability</button>
          <button type="button" className={view === "momentum" ? "active" : ""} onClick={() => setView("momentum")}>Momentum</button>
        </div>
      </div>
      {view === "momentum" ? <MomentumChart match={match} activeRound={activePoint.round} onSelectRound={(round) => setActiveIndex(Math.max(0, analysis.points.findIndex((point) => Number(point.round) === Number(round))))} /> : (
        <>
          <div className="match-swing-summary-v245">
            <span><strong>100% <TeamLink name={team1Name} /></strong><small>Line tracks <TeamLink name={team1Name} /></small></span>
            {analysis.biggest && <b>Biggest swing: R{analysis.biggest.roundNumber} · <TeamLink name={analysis.biggest.winnerTeamName} /> +{(analysis.biggest.winnerSwing * 100).toFixed(1)}%</b>}
            <small>{analysis.sideEvidenceRounds ? `${analysis.sideEvidenceRounds} rounds of ${match?.map || "map"} side evidence` : "Default map-side baseline"}</small>
          </div>
          <div className="match-swing-chart-v24 single-line">
            <div className="match-swing-y-labels-v245"><span>100%</span><span>50% EVEN</span><span>0%</span></div>
            <svg className="match-swing-interactive-v246" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${team1Name} map win probability by round. Above 50 percent favors ${team1Name}; below 50 percent favors ${team2Name}.`} onPointerMove={selectPointerRound} onPointerDown={selectPointerRound}>
              {[0.25, 0.5, 0.75].map((value) => <line className={value === 0.5 ? "even" : ""} key={value} x1={inset} x2={width - inset} y1={inset + (1 - value) * (height - inset * 2)} y2={inset + (1 - value) * (height - inset * 2)} />)}
              <path className="team-1" d={pathFor("team1Probability")} />
              <line className="match-swing-guide-v246" x1={activeX} x2={activeX} y1={inset} y2={height - inset} />
              <circle className="match-swing-active-v246" cx={activeX} cy={activeY} r="8" />
            </svg>
          </div>
          <div className="match-swing-tooltip-v246">
            <strong>{activePoint.round ? `Round ${activePoint.round}` : "Pre-match"}</strong>
            <span><TeamLink name={team1Name} /> {(activePoint.team1Probability * 100).toFixed(1)}%</span>
            <span><TeamLink name={team2Name} /> {(activePoint.team2Probability * 100).toFixed(1)}%</span>
            {activeSwing && <small><TeamLink name={activeSwing.winnerTeamName} /> won · {activeSwing.score1}-{activeSwing.score2} · +{(activeSwing.winnerSwing * 100).toFixed(1)}% swing</small>}
          </div>
          <input className="match-swing-scrubber-v246" type="range" min="0" max={analysis.points.length - 1} value={selectedIndex} onChange={(event) => setActiveIndex(Number(event.target.value))} aria-label="Explore win probability by round" />
          <div className="match-swing-axis-v24"><span>Pre-match</span><strong>Above 50% favors <TeamLink name={team1Name} /> · below favors <TeamLink name={team2Name} /></strong><span>Round {maxRound}</span></div>
        </>
      )}
    </section>
  );
}
function downloadTextFile(fileName, text, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function safeFileName(value) {
  return String(value || "match")
    .trim()
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-+|-+$/g, "") || "match";
}

function TeamStatsTable({
  players,
  openPlayerId,
  togglePlayerDetails,
  getPlayerTotals,
  getRatingClass,
  mvpPlayerId,
  readOnly,
  updatePlayerAdr,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  playerProfileBackPage,
  setPage,
  playerWpaById,
}) {
  return (
    <div className="table-container">
      <table className="summary-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>K</th>
            <th>A</th>
            <th>D</th>
            <th>ADR</th>
            <th>KAST</th>
            <th>Rating</th>
            <th>Round Swing</th>
            <th>Details</th>
          </tr>
        </thead>

        <tbody>
          {players.map((player) => {
            const totals = getPlayerTotals(player.id, player.adr);
            const playerWpaValue = playerWpaById.get(String(player.id))?.wpa ?? null;
            const isOpen = openPlayerId === player.id;
            const playerIsTracked = totals.isLogTracked;
            const weaponKills = Object.entries(totals.weaponKills || {})
              .sort(([, killsA], [, killsB]) => killsB - killsA)
              .slice(0, 8);
            const clutchBreakdown = getClutchBreakdown({ advancedStats: { clutchDetails: totals.clutchDetails } });
            const openingDuels = totals.openingKills + totals.openingDeaths;
            const openingSuccess =
              openingDuels === 0
                ? 0
                : (totals.openingKills / openingDuels) * 100;
            const tradedDeathRate =
              totals.totalDeaths === 0
                ? 0
                : (totals.tradedDeaths / totals.totalDeaths) * 100;
            const tradeKillsPerRound =
              totals.roundsPlayed === 0
                ? 0
                : totals.tradeKills / totals.roundsPlayed;

            return (
              <Fragment key={player.id}>
                <tr>
                  <td>
                    <button
                      type="button"
                      className="player-link"
                      onClick={() => {
                        setSelectedPlayerName(player.name);
                        setPlayerProfileBackPage(playerProfileBackPage);
                        setPage("player-profile");
                      }}
                    >
                      {getPlayerDisplayName(player)}
                    </button>

                    {player.id === mvpPlayerId && (
                      <span className="mvp-badge">MVP</span>
                    )}
                  </td>

                  <td>{totals.totalKills}</td>
                  <td>{totals.totalAssists}</td>
                  <td>{totals.totalDeaths}</td>

                  <td>
                    {readOnly || playerIsTracked ? (
                      Number(totals.averageAdr || 0).toFixed(1)
                    ) : (
                      <input
                        className="adr-input"
                        type="number"
                        min="0"
                        max="300"
                        step="1.0"
                        value={player.adr || ""}
                        onChange={(event) => {
                          const newAdr = Number(event.target.value);
                          updatePlayerAdr(
                            player.id,
                            Math.min(300, Math.max(0, newAdr))
                          );
                        }}
                      />
                    )}
                  </td>

                  <td>{totals.kasPercentage}%</td>
                  <td className={getRatingClass(totals.playerRating)}>
                    {totals.playerRating}
                  </td>
                  <td className={playerWpaValue >= 0 ? "player-wpa-v245 positive" : "player-wpa-v245 negative"}>
                    {formatRoundSwing(playerWpaValue==null?null:playerWpaValue*100)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="details-button"
                      onClick={() => togglePlayerDetails(player.id)}
                    >
                      {isOpen ? "Hide ▲" : "View ▼"}
                    </button>
                  </td>
                </tr>

                {isOpen && (
                  <tr className="details-row">
                    <td colSpan="9">
                      <div className="details-grid summary-expanded-details">
                        <span>K/D Ratio: {totals.kdRatio}</span>
                        <span>
                          KAST Rounds: {totals.kasRounds}/{totals.roundsPlayed}
                        </span>
                        <span>2K Rounds: {totals.twoKillRounds}</span>
                        <span>3K Rounds: {totals.threeKillRounds}</span>
                        <span>4K Rounds: {totals.fourKillRounds}</span>
                        <span>ACE Rounds: {totals.fiveKillRounds}</span>

                        {playerIsTracked && (
                          <>
                            <span>
                              Opening Duels: {totals.openingKills}-{totals.openingDeaths}
                            </span>
                            <span>
                              Opening Success: {openingSuccess.toFixed(1)}%
                            </span>
                            <span>
                              Team Win After Opening Kill: {Number(
                                totals.openingRoundWinPercentage || 0
                              ).toFixed(1)}%
                            </span>
                            <span>Trade Kills: {totals.tradeKills}</span>
                            <span>
                              Trade K/R: {tradeKillsPerRound.toFixed(2)}
                            </span>
                            <span>
                              Deaths Traded: {totals.tradedDeaths} ({tradedDeathRate.toFixed(1)}%)
                            </span>
                            <span>
                              Clutches: {totals.clutchesWon}/{totals.clutchAttempts}
                            </span>
                            <span>
                              Clutch Split: {[1, 2, 3, 4, 5]
                                .map((opponents) => {
                                  const item = clutchBreakdown[opponents];
                                  return `1v${opponents} ${item.wins}/${item.attempts}`;
                                })
                                .join(" · ")}
                            </span>
                            {totals.ctSplit && <span>
                              CT: {totals.ctSplit?.kills || 0}/{totals.ctSplit?.assists || 0}/{totals.ctSplit?.deaths || 0} · {Number(totals.ctSplit?.adr || 0).toFixed(1)} ADR
                            </span>}
                            {totals.tSplit && <span>
                              T: {totals.tSplit?.kills || 0}/{totals.tSplit?.assists || 0}/{totals.tSplit?.deaths || 0} · {Number(totals.tSplit?.adr || 0).toFixed(1)} ADR
                            </span>}
                            <span>
                              Bomb: {totals.bombPlants || 0} plants · {totals.bombDefuses || 0} defuses
                            </span>
                            <span className="summary-weapon-kills">
                              Weapon Kills: {weaponKills.length === 0
                                ? "None"
                                : weaponKills
                                    .map(([weapon, kills]) => `${weapon} ${kills}`)
                                    .join(" · ")}
                            </span>
                          </>
                        )}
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
  );
}

function MomentumChart({ match, activeRound, onSelectRound }) {
  const points = getMomentumPoints(match);

  if (points.length === 0) {
    return <p className="summary-empty-state">No completed rounds yet.</p>;
  }

  const width = 920;
  const height = 260;
  const padding = 34;
  const maxAbs = Math.max(
    1,
    ...points.map((point) => Math.abs(point.differential))
  );
  const usableWidth = width - padding * 2;
  const usableHeight = height - padding * 2;
  const xForIndex = (index) =>
    padding + (points.length <= 1 ? 0 : (index / (points.length - 1)) * usableWidth);
  const yForValue = (value) =>
    padding + ((maxAbs - value) / (maxAbs * 2)) * usableHeight;
  const polyline = points
    .map((point, index) => `${xForIndex(index)},${yForValue(point.differential)}`)
    .join(" ");

  return (
    <div className="summary-momentum-wrap">
      <div className="summary-momentum-labels">
        <strong><TeamLink name={match.teams[0].name} /></strong>
        <span>Score differential</span>
        <strong><TeamLink name={match.teams[1].name} /></strong>
      </div>
      <svg
        className="summary-momentum-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Match momentum by round"
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
          onSelectRound?.(points[Math.round(ratio * (points.length - 1))]?.round);
        }}
      >
        <line
          x1={padding}
          x2={width - padding}
          y1={yForValue(0)}
          y2={yForValue(0)}
          className="momentum-zero-line"
        />
        <polyline points={polyline} className="momentum-line" />
        {points.map((point, index) => (
          <g key={point.round}>
            <circle
              cx={xForIndex(index)}
              cy={yForValue(point.differential)}
              r="5"
              className={(point.differential >= 0 ? "momentum-point team-one" : "momentum-point team-two") + (Number(activeRound) === Number(point.round) ? " active" : "")}
            />
            {(index === 0 || index === points.length - 1 || (index + 1) % 5 === 0) && (
              <text
                x={xForIndex(index)}
                y={height - 8}
                textAnchor="middle"
                className="momentum-round-label"
              >
                R{point.round}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function TeamComparison({ match }) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const teams = getTeamComparison(match);
  const [team1, team2] = teams;

  if (!team1 || !team2) {
    return null;
  }

  const rows = [
    ["Rounds", team1.roundsWon, team2.roundsWon],
    ["Kills", team1.kills, team2.kills],
    ["Assists", team1.assists, team2.assists],
    ["Average ADR", team1.adr.toFixed(1), team2.adr.toFixed(1)],
    ["Team KAST", `${team1.kast.toFixed(1)}%`, `${team2.kast.toFixed(1)}%`],
    ["Opening Kills", team1.openingKills, team2.openingKills],
    ["Opening Conversion", `${team1.openingConversion.toFixed(1)}%`, `${team2.openingConversion.toFixed(1)}%`],
    ["Trade Kills", team1.trades, team2.trades],
    ["Clutches", team1.clutches, team2.clutches],
    ["Bomb Plants", team1.plants, team2.plants],
    ["Defuses", team1.defuses, team2.defuses],
    ["Post-plant Conversion", `${team1.postPlantConversion.toFixed(1)}%`, `${team2.postPlantConversion.toFixed(1)}%`],
    ["Retake Wins", team1.retakeWins, team2.retakeWins],
    ["Pistol Rounds", `${team1.pistolWins}/${team1.pistolRounds}`, `${team2.pistolWins}/${team2.pistolRounds}`],
    ["CT Wins", team1.ctWins, team2.ctWins],
    ["T Wins", team1.tWins, team2.tWins],
    ["CT K-D / ADR", `${team1.ctSplit.kills}-${team1.ctSplit.deaths} / ${team1.ctSplit.adr.toFixed(1)}`, `${team2.ctSplit.kills}-${team2.ctSplit.deaths} / ${team2.ctSplit.adr.toFixed(1)}`],
    ["T K-D / ADR", `${team1.tSplit.kills}-${team1.tSplit.deaths} / ${team1.tSplit.adr.toFixed(1)}`, `${team2.tSplit.kills}-${team2.tSplit.deaths} / ${team2.tSplit.adr.toFixed(1)}`],
  ];

  if (publicSite) {
    const list = (part) => part.map(([label, value1, value2]) => <li key={label}><b>{value1}</b><span>{label.charAt(0) + label.slice(1).replace(/ [A-Z](?=[a-z])/g, (text) => text.toLowerCase())}</span><b>{value2}</b></li>);
    return <>
      <ul className="mx-compare"><li className="mx-heads"><TeamTag name={team1.name} /><span /><span><TeamTag name={team2.name} /></span></li>{list(rows.slice(0, 8))}</ul>
      <details><summary>All team stats</summary><ul className="mx-compare">{list(rows.slice(8))}</ul></details>
    </>;
  }

  return (
    <div className="summary-comparison-table">
      <div className="summary-comparison-row header">
        <strong><TeamLink name={team1.name} /></strong>
        <span>TEAM COMPARISON</span>
        <strong><TeamLink name={team2.name} /></strong>
      </div>
      {rows.map(([label, value1, value2]) => (
        <div className="summary-comparison-row" key={label}>
          <strong>{value1}</strong>
          <span>{label}</span>
          <strong>{value2}</strong>
        </div>
      ))}
    </div>
  );
}

function RoundEditor({ match, round, setMatch, onClose }) {
  const [draft, setDraft] = useState(() => structuredClone(round));

  function updateKill(index, field, value) {
    setDraft((previous) => ({
      ...previous,
      killFeed: (previous.killFeed || []).map((kill, killIndex) =>
        killIndex === index ? { ...kill, [field]: value } : kill
      ),
    }));
  }

  function save() {
    setMatch((previousMatch) => {
      const override = {
        winnerTeamId: draft.winnerTeamId || "",
        winnerSide: draft.winnerSide || "",
        winReason: draft.winReason || "",
        killFeed: draft.killFeed || [],
      };
      const updatedRounds = previousMatch.rounds.map((currentRound) =>
        currentRound.number === round.number
          ? { ...currentRound, ...override }
          : currentRound
      );
      const rebuiltRounds = rebuildCumulativeStats(
        updatedRounds,
        previousMatch.players
      );
      const updatedPlayers = rebuildEditedAdvancedStats(
        previousMatch.players,
        rebuiltRounds
      );

      return {
        ...previousMatch,
        players: updatedPlayers,
        rounds: rebuiltRounds,
        manualRoundOverrides: {
          ...(previousMatch.manualRoundOverrides || {}),
          [round.number]: override,
        },
      };
    });

    onClose();
  }

  return (
    <div className="summary-round-editor">
      <div className="summary-round-editor-header">
        <div>
          <span>MANUAL CORRECTION</span>
          <h3>Round {round.number}</h3>
        </div>
        <button type="button" onClick={onClose}>Close</button>
      </div>

      <div className="summary-round-editor-controls">
        <label>
          Winner
          <select
            value={draft.winnerTeamId || ""}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                winnerTeamId: event.target.value,
              }))
            }
          >
            <option value="">No winner</option>
            {match.teams.map((team) => (
              <option key={team.id} value={team.id}>{team.name}</option>
            ))}
          </select>
        </label>

        <label>
          Winning side
          <select
            value={draft.winnerSide || ""}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                winnerSide: event.target.value,
              }))
            }
          >
            <option value="">Unknown</option>
            <option value="CT">CT</option>
            <option value="TERRORIST">T</option>
          </select>
        </label>

        <label>
          Win reason
          <select
            value={draft.winReason || ""}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                winReason: event.target.value,
              }))
            }
          >
            <option value="">Unknown</option>
            <option value="elimination">Elimination</option>
            <option value="bomb_exploded">Bomb exploded</option>
            <option value="bomb_defused">Bomb defused</option>
            <option value="time">Time expired</option>
            <option value="round_win">Round win</option>
          </select>
        </label>
      </div>

      <div className="summary-round-editor-kills">
        {(draft.killFeed || []).map((kill, index) => (
          <div className="summary-round-editor-kill" key={`${index}-${kill.killerId}-${kill.victimId}`}>
            <select
              value={kill.killerId || ""}
              onChange={(event) => {
                const player = match.players.find((item) => item.id === event.target.value);
                updateKill(index, "killerId", event.target.value);
                updateKill(index, "killerName", player?.name || "");
              }}
            >
              <option value="">Killer</option>
              {match.players.map((player) => (
                <option key={player.id} value={player.id}>{getPlayerDisplayName(player)}</option>
              ))}
            </select>

            <input
              type="text"
              value={kill.weapon || ""}
              placeholder="weapon"
              onChange={(event) => updateKill(index, "weapon", event.target.value)}
            />

            <select
              value={kill.victimId || ""}
              onChange={(event) => {
                const player = match.players.find((item) => item.id === event.target.value);
                updateKill(index, "victimId", event.target.value);
                updateKill(index, "victimName", player?.name || "");
              }}
            >
              <option value="">Victim</option>
              {match.players.map((player) => (
                <option key={player.id} value={player.id}>{getPlayerDisplayName(player)}</option>
              ))}
            </select>

            <select
              value={kill.assistId || ""}
              onChange={(event) => {
                const player = match.players.find((item) => item.id === event.target.value);
                updateKill(index, "assistId", event.target.value);
                updateKill(index, "assistName", player?.name || "");
              }}
            >
              <option value="">No assist</option>
              {match.players.map((player) => (
                <option key={player.id} value={player.id}>{getPlayerDisplayName(player)}</option>
              ))}
            </select>

            <label className="summary-round-editor-check">
              <input
                type="checkbox"
                checked={Boolean(kill.opening)}
                onChange={(event) => updateKill(index, "opening", event.target.checked)}
              />
              OPEN
            </label>
            <label className="summary-round-editor-check">
              <input
                type="checkbox"
                checked={Boolean(kill.trade)}
                onChange={(event) => updateKill(index, "trade", event.target.checked)}
              />
              TRADE
            </label>
            <button
              type="button"
              className="summary-round-editor-delete"
              onClick={() =>
                setDraft((previous) => ({
                  ...previous,
                  killFeed: previous.killFeed.filter((_, killIndex) => killIndex !== index),
                }))
              }
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div className="summary-round-editor-footer">
        <button
          type="button"
          onClick={() =>
            setDraft((previous) => ({
              ...previous,
              killFeed: [
                ...(previous.killFeed || []),
                {
                  time: "",
                  killerId: "",
                  killerName: "",
                  victimId: "",
                  victimName: "",
                  weapon: "unknown",
                  headshot: false,
                  opening: false,
                  trade: false,
                  assistId: "",
                  assistName: "",
                },
              ],
            }))
          }
        >
          + Add Kill
        </button>
        <small>
          Manual kill edits recalculate K/A/D and opening/multikill/trade counts. ADR and damage stay log-derived.
        </small>
        <button type="button" className="summary-round-editor-save" onClick={save}>
          Save Correction
        </button>
      </div>
    </div>
  );
}

function SummaryPage({
  match,
  setMatch,
  setPage,
  readOnly,
  // Edits here change only the live copy, so they stop once the result is saved.
  resultSaved = false,
  updatePlayerAdr,
  resetMatch,
  backPage,
  returnToTournament,
  playerProfileBackPage,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedTeamName,
  setTeamProfileBackPage,
  teamProfileBackPage,
  matchHistory = [],
  teamDatabase = [],
  playerDatabase = [],
  botProfileStore = null,
  seasonStore = null,
  tournamentHistory = [],
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const roundRef = useRef(null);
  const [openPlayerId, setOpenPlayerId] = useState(null);
  const [roundHistoryOpen, setRoundHistoryOpen] = useState(false);
  const [roundFilter, setRoundFilter] = useState("all");
  const [playerSideFilter, setPlayerSideFilter] = useState("all");
  const [selectedRoundNumber, setSelectedRoundNumber] = useState(null);
  const [editingRoundNumber, setEditingRoundNumber] = useState(null);

  function viewTeamProfile(teamName) {
    setSelectedTeamName(teamName);
    setTeamProfileBackPage(teamProfileBackPage);
    setPage("team-profile");
  }

  function togglePlayerDetails(playerId) {
    setOpenPlayerId((previousId) =>
      previousId === playerId ? null : playerId
    );
  }

  const team1Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-1"
  ).length;
  const team2Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-2"
  ).length;

  function getPlayerTotals(playerId, playerAdr, sideFilter = playerSideFilter) {
    const player = match.players.find(
      (currentPlayer) => currentPlayer.id === playerId
    );

    if (!player) {
      return finalizePlayerStats(
        {
          totalKills: 0,
          totalAssists: 0,
          totalDeaths: 0,
          kasRounds: 0,
          twoKillRounds: 0,
          threeKillRounds: 0,
          fourKillRounds: 0,
          fiveKillRounds: 0,
          roundsPlayed: 0,
        },
        0,
        0
      );
    }

    return buildPlayerStatsForSide(match, { ...player, adr: Number(playerAdr) || 0 }, sideFilter);
  }

  const team1Players = match.players.filter(
    (player) => player.teamId === "team-1"
  );
  const team2Players = match.players.filter(
    (player) => player.teamId === "team-2"
  );

  function sortPlayersByRating(players) {
    return [...players].sort((playerA, playerB) => {
      const ratingA = getPlayerTotals(playerA.id, playerA.adr).playerRating;
      const ratingB = getPlayerTotals(playerB.id, playerB.adr).playerRating;
      if (ratingA === "N/A") return 1;
      if (ratingB === "N/A") return -1;
      return Number(ratingB) - Number(ratingA);
    });
  }

  const sortedTeam1Players = sortPlayersByRating(team1Players);
  const sortedTeam2Players = sortPlayersByRating(team2Players);

  function getRatingClass(rating) {
    if (rating === "N/A") return "rating-none";
    const numberRating = Number(rating);
    if (numberRating >= 1.2) return "rating-high";
    if (numberRating >= 1.0) return "rating-average";
    return "rating-low";
  }

  const allPlayers = [...team1Players, ...team2Players];
  let mvpPlayerId = null;
  let highestRating = -Infinity;

  allPlayers.forEach((player) => {
    const totals = getPlayerTotals(player.id, player.adr, "all");
    if (
      totals.playerRating !== "N/A" &&
      Number(totals.playerRating) > highestRating
    ) {
      highestRating = Number(totals.playerRating);
      mvpPlayerId = player.id;
    }
  });

  const mvpPlayer = allPlayers.find((player) => player.id === mvpPlayerId) || null;
  const mvpTotals = mvpPlayer
    ? getPlayerTotals(mvpPlayer.id, mvpPlayer.adr, "all")
    : null;
  const winningTeamName =
    team1Score > team2Score
      ? match.teams[0].name
      : team2Score > team1Score
        ? match.teams[1].name
        : "Tie";

  const phaseMetadata = useMemo(
    () => getPhaseMetadata(match.rounds),
    [match.rounds]
  );
  const bombOverview = getBombOverview(match);
  const automaticHighlights = useMemo(
    () => getMatchHighlights(match).slice(0, 8),
    [match]
  );
  const predictionHistory = useMemo(() => {
    const cutoff = Date.parse(match?.completedAt || "");
    return (matchHistory || []).filter((savedMatch) => {
      const candidate = savedMatch?.match || savedMatch;
      if (candidate === match) return false;
      const completedAt = Date.parse(savedMatch?.completedAt || candidate?.completedAt || "");
      return Number.isFinite(cutoff) && Number.isFinite(completedAt) ? completedAt < cutoff : candidate?.matchName !== match?.matchName;
    });
  }, [match, matchHistory]);
  const profileHistory = useMemo(
    () => getBotProfileCalibrationMatches(botProfileStore, seasonStore, tournamentHistory, predictionHistory),
    [botProfileStore, seasonStore, tournamentHistory, predictionHistory]
  );
  const preMatchPrediction = useMemo(() => buildSeriesPrediction({
    matchHistory: predictionHistory,
    team1Name: match.teams?.[0]?.name || "Team 1",
    team2Name: match.teams?.[1]?.name || "Team 2",
    bestOf: 1,
    maps: [match.map || "Unknown Map"],
    teamDatabase,
    playerDatabase,
    lineupProfiles: botProfileStore?.profiles || [],
    profileMatchHistory: profileHistory,
  }), [predictionHistory, match, teamDatabase, playerDatabase, botProfileStore, profileHistory]);
  const swingAnalysis = useMemo(() => calculateMatchSwing({
    match,
    matchHistory: predictionHistory,
    initialTeam1Probability: preMatchPrediction.mapPredictions?.[0]?.team1Probability ?? preMatchPrediction.team1SeriesProbability,
  }), [match, predictionHistory, preMatchPrediction]);
  const swingByRound = useMemo(
    () => new Map(swingAnalysis.swings.map((swing) => [swing.roundNumber, swing])),
    [swingAnalysis]
  );
  const playerWpa = useMemo(() => calculatePlayerRoundSwing(match, swingAnalysis), [match, swingAnalysis]);
  const playerWpaById = useMemo(
    () => summarizePlayerRoundSwingBySide(match, playerWpa, playerSideFilter),
    [match, playerWpa, playerSideFilter]
  );
  const roundWpaByNumber = useMemo(
    () => new Map(playerWpa.rounds.map((round) => [round.roundNumber, round])),
    [playerWpa]
  );

  const filteredRounds = match.rounds.filter((round, index) => {
    if (roundFilter === "all") return true;
    if (roundFilter === "ct") return getCorrectedWinnerSide(match, round) === "CT";
    if (roundFilter === "t") return getCorrectedWinnerSide(match, round) === "TERRORIST";
    if (roundFilter === "pistol") return Boolean(phaseMetadata[index]?.isPistol);
    if (roundFilter === "clutch") return Boolean(round.clutch?.won);
    if (roundFilter === "multi") {
      return (round.multiKills || []).some((item) => Number(item.kills) >= 3);
    }
    return true;
  });

  const selectedRound =
    match.rounds.find((round) => round.number === selectedRoundNumber) || null;
  const editingRound =
    match.rounds.find((round) => round.number === editingRoundNumber) || null;

  function exportJson() {
    downloadTextFile(
      `${safeFileName(match.matchName)}.json`,
      JSON.stringify(createMatchPackage(match), null, 2),
      "application/json"
    );
  }

  function exportCsv() {
    downloadTextFile(
      `${safeFileName(match.matchName)}-players.csv`,
      createPlayerStatsCsv(match, getPlayerTotals),
      "text/csv;charset=utf-8"
    );
  }

  if (publicSite) {
    const teams = match.teams.map((team) => team.name), winner = winningTeamName === "Tie" ? "" : winningTeamName;
    // The page gets a copy of the match, but its rounds are still the saved ones.
    const saved = matchHistory.find((item) => item.match?.rounds === match.rounds);
    const game = saved?.tournamentMatch?.gameNumber;
    const round = selectedRound, roundWinner = round && match.teams.find((team) => team.id === round.winnerTeamId)?.name;
    const swing = round && swingByRound.get(Number(round.number)), side = round && sideName(getCorrectedWinnerSide(match, round));
    const boards = [[match.teams[0], sortedTeam1Players], [match.teams[1], sortedTeam2Players]];
    const byHand = readOnly || resultSaved ? [] : match.players.filter((player) => !getPlayerTotals(player.id, player.adr).isLogTracked);
    const teamOf = (name) => match.teams.find((team) => team.id === match.players.find((player) => player.name === name)?.teamId)?.name;
    const details = ({ totals }) => {
      const duels = totals.openingKills + totals.openingDeaths, clutches = getClutchBreakdown({ advancedStats: { clutchDetails: totals.clutchDetails } });
      const split = (part) => `${part.kills || 0}/${part.assists || 0}/${part.deaths || 0}, ${Number(part.adr || 0).toFixed(1)} ADR`;
      const share = (part, whole) => `${(whole ? (part / whole) * 100 : 0).toFixed(1)}%`;
      const weapons = Object.entries(totals.weaponKills || {}).sort(([, a], [, b]) => b - a).slice(0, 8);
      return <>
        <Facts items={[
          ["K/D", totals.kdRatio], ["KAST rounds", `${totals.kasRounds}/${totals.roundsPlayed}`], ["2K rounds", totals.twoKillRounds], ["3K rounds", totals.threeKillRounds], ["4K rounds", totals.fourKillRounds], ["Aces", totals.fiveKillRounds],
          ...(totals.isLogTracked ? [
            ["Opening duels", `${totals.openingKills}-${totals.openingDeaths}`], ["Opening duels won", share(totals.openingKills, duels)], ["Rounds won after opening", `${Number(totals.openingRoundWinPercentage || 0).toFixed(1)}%`],
            ["Trade kills", totals.tradeKills], ["Trade kills a round", (totals.roundsPlayed ? totals.tradeKills / totals.roundsPlayed : 0).toFixed(2)], ["Deaths traded", `${totals.tradedDeaths} (${share(totals.tradedDeaths, totals.totalDeaths)})`],
            ["Clutches", `${totals.clutchesWon}/${totals.clutchAttempts}`], ...[1, 2, 3, 4, 5].map((count) => [`1v${count}`, `${clutches[count].wins}/${clutches[count].attempts}`]),
            totals.ctSplit && ["CT", split(totals.ctSplit)], totals.tSplit && ["T", split(totals.tSplit)], ["Plants / defuses", `${totals.bombPlants || 0}/${totals.bombDefuses || 0}`],
          ] : []),
        ]} />
        {totals.isLogTracked && <p className="mx-note">{weapons.length ? `Kills by weapon: ${weapons.map(([weapon, kills]) => `${weapon} ${kills}`).join(", ")}` : "No weapon kills"}</p>}
      </>;
    };
    return (
      <div className="site-page mx">
        <button type="button" className="site-back" onClick={() => (backPage === "tournament" ? returnToTournament() : setPage(backPage))}>{backPage === "tournament" ? "Tournament" : "Back"}</button>
        <ScoreHero map={match.map} teams={teams} scores={[team1Score, team2Score]} winner={winner}>
          <span>{match.map || "Map not selected"}{!winner && ", tied"}</span>
          {saved?.tournamentName ? <><span><EventLink name={saved.tournamentName} id={saved.tournamentId} /></span><span>{[saved.tournamentRound, game && `map ${game}`].filter(Boolean).join(", ")}</span></> : <span><LinkedText>{match.matchName || "Untitled match"}</LinkedText></span>}
          {match.testMode && <span>Test match, not counted in any stats</span>}
          {mvpPlayer && mvpTotals && <span className="mx-mvp"><PlayerFace player={mvpPlayer} team={teamOf(mvpPlayer.name)} /><span>MVP <PlayerLink name={mvpPlayer.name}>{getPlayerDisplayName(mvpPlayer)}</PlayerLink>, {mvpTotals.totalKills} kills, {mvpPlayer.adr || 0} ADR</span><b>{mvpTotals.playerRating}</b></span>}
        </ScoreHero>

        <section>
          <SectionHead title="Players" />
          <SideTabs value={playerSideFilter} onChange={setPlayerSideFilter} label="Side" />
          {boards.map(([team, players]) => <Scoreboard key={team.id} team={team.name} won={team.name === winner} openId={openPlayerId} onToggle={togglePlayerDetails} details={details}
            rows={players.map((player) => { const wpa = playerWpaById.get(String(player.id))?.wpa ?? null; return { id: player.id, player, totals: getPlayerTotals(player.id, player.adr), swing: wpa == null ? null : wpa * 100, mvp: player.id === mvpPlayerId }; })} />)}
          <p className="mx-note">Round Swing is how much a player changed their team’s chance of winning a round, on average.</p>
        </section>

        <MatchSwingChart analysis={swingAnalysis} match={match} team1Name={teams[0]} team2Name={teams[1]} />

        {automaticHighlights.length > 0 && <section>
          <SectionHead title="Highlights" />
          <ul className="mx-high">{automaticHighlights.map((highlight) => {
            const shown = highlight.playerName ? getPlayerDisplayName({ name: highlight.playerName }) : "", team = highlight.playerName ? teamOf(highlight.playerName) : winner;
            const content = <>{highlight.playerName ? <PlayerFace player={highlight.playerName} team={team} /> : <TeamTag name={team} />}<strong>{shown && highlight.title.startsWith(shown) ? <><PlayerLink name={highlight.playerName}>{shown}</PlayerLink>{highlight.title.slice(shown.length)}</> : <LinkedText>{highlight.title}</LinkedText>}</strong><small><LinkedText>{highlight.detail}</LinkedText></small></>;
            return <li key={highlight.id}>{highlight.round ? <LinkRow label={`Show round ${highlight.round}`} onOpen={() => { setRoundFilter("all"); setSelectedRoundNumber(highlight.round); roundRef.current?.scrollIntoView({ block: "center" }); }}>{content}</LinkRow> : <div>{content}</div>}</li>;
          })}</ul>
        </section>}

        <section>
          <SectionHead title="Rounds" />
          <div className="site-tabs" role="group" aria-label="Rounds shown">{[["all", "All"], ["ct", "CT wins"], ["t", "T wins"], ["pistol", "Pistols"], ["clutch", "Clutches"], ["multi", "3K or more"]].map(([value, label]) => <button type="button" key={value} aria-pressed={roundFilter === value} onClick={() => setRoundFilter(value)}>{label}</button>)}</div>
          {filteredRounds.length ? <RoundStrip match={match} rounds={filteredRounds} selected={selectedRoundNumber} onPick={(number) => setSelectedRoundNumber(number === selectedRoundNumber ? null : number)} /> : <p className="mx-note">No rounds like that on this map.</p>}
          <div className="mx-round" ref={roundRef} aria-live="polite">{round ? <>
            <h3>Round {round.number}, {roundWinner ? <TeamLink name={roundWinner} /> : "no winner"}</h3>
            <p>{[side && `Won as ${side}`, side ? getWinReasonLabel(round.winReason).toLowerCase() : getWinReasonLabel(round.winReason), phaseMetadata[match.rounds.indexOf(round)]?.isPistol && "pistol round", swing && `+${(swing.winnerSwing * 100).toFixed(1)}% win probability`].filter(Boolean).join(", ")}</p>
            <ul>
              {round.bomb?.planted && <li>Planted by <PlayerLink name={round.bomb.planterName || "Unknown"} /></li>}
              {round.bomb?.defused && <li>Defused by <PlayerLink name={round.bomb.defuserName || "Unknown"} /></li>}
              {round.clutch?.won && <li><PlayerLink name={round.clutch.playerName}>{getPlayerDisplayName({ name: round.clutch.playerName })}</PlayerLink> won a 1v{round.clutch.opponents}</li>}
              {(round.multiKills || []).map((item) => <li key={`${item.playerId}-${item.kills}`}><PlayerLink name={item.playerName}>{getPlayerDisplayName({ name: item.playerName })}</PlayerLink> {item.kills >= 5 ? "ace" : `${item.kills}K`}</li>)}
              {(roundWpaByNumber.get(Number(round.number))?.contributions || []).slice(0, 3).map((entry) => <li key={`wpa-${entry.playerId}`}><PlayerLink name={entry.playerName}>{getPlayerDisplayName({ name: entry.playerName })}</PlayerLink> {entry.wpa >= 0 ? "+" : ""}{(entry.wpa * 100).toFixed(1)}% swing</li>)}
            </ul>
            <KillList kills={round.killFeed || []} />
            {!readOnly && !resultSaved && <button type="button" className="ctl-button" onClick={() => setEditingRoundNumber(round.number)}>Edit this round</button>}
          </> : <p>Pick a round to see its kills.</p>}</div>
          {editingRound && !readOnly && !resultSaved && <div className="admin-tools"><RoundEditor match={match} round={editingRound} setMatch={setMatch} onClose={() => setEditingRoundNumber(null)} /></div>}
        </section>

        <section>
          <SectionHead title="Teams" />
          <TeamComparison match={match} />
          <p className="mx-note">Bomb: {bombOverview.plants} plants, {bombOverview.defuses} defuses, {bombOverview.explosions} explosions, {bombOverview.postPlantRounds} rounds after a plant.</p>
        </section>

        {byHand.length > 0 && <AdminTools title="Enter ADR by hand">
          <p>These players have no game log, so their ADR has to be typed in.</p>
          <ul className="ctl-list">{byHand.map((player) => <li key={player.id}><PlayerFace player={player} team={teamOf(player.name)} /><strong>{getPlayerDisplayName(player)}</strong>
            <input className="adr-input" type="number" min="0" max="300" aria-label={`ADR for ${getPlayerDisplayName(player)}`} value={player.adr || ""} onChange={(event) => updatePlayerAdr(player.id, Math.min(300, Math.max(0, Number(event.target.value))))} /></li>)}</ul>
        </AdminTools>}
        {!readOnly && <button type="button" className="ctl-button is-main" onClick={() => { if (match.testMode) setPage("test-lab"); else resetMatch(); }}>{match.testMode ? "Return to Testing Lab" : "Start new match"}</button>}
        <div className="mx-actions"><button type="button" className="site-button is-quiet" onClick={exportCsv}>Export CSV</button><button type="button" className="site-button is-quiet" onClick={exportJson}>Export JSON</button></div>
      </div>
    );
  }

  return (
    <section className="summary-page">
      <div className="summary-top-bar">
        <button
          type="button"
          className="summary-back-button"
          onClick={() => {
            if (backPage === "tournament") {
              returnToTournament();
            } else {
              setPage(backPage);
            }
          }}
        >
          ← {backPage === "tournament" ? "Tournament" : "Back"}
        </button>

        <div className="summary-export-actions">
          <button type="button" onClick={exportCsv}>Export CSV</button>
          <button type="button" onClick={exportJson}>Export JSON</button>
        </div>
      </div>

      <header className="summary-hero">
        <span className="summary-label">
          {match.testMode
            ? readOnly
              ? "TEST MATCH RESULTS"
              : "TEST MATCH COMPLETE"
            : readOnly
              ? "MATCH RESULTS"
              : "MATCH COMPLETE"}
        </span>
        <h1><LinkedText>{match.matchName || "Untitled Match"}</LinkedText></h1>
        <p>{match.map || "Map not selected"}</p>
      </header>

      {match.testMode && (
        <div className="summary-test-mode-banner">
          <strong>🧪 Rating-Safe Test Match</strong>
          <span>
            This result is stored only in Testing Lab and is excluded from
            Team Rating, map ratings, records, career stats, Match History,
            and tournament results.
          </span>
        </div>
      )}

      <div className="summary-score-card">
        <button
          type="button"
          className="summary-team-button"
          onClick={() => viewTeamProfile(match.teams[0].name)}
        >
          {match.teams[0].name}
        </button>
        <div className="summary-final-score">
          <strong>{team1Score}</strong><span>-</span><strong>{team2Score}</strong>
        </div>
        <button
          type="button"
          className="summary-team-button"
          onClick={() => viewTeamProfile(match.teams[1].name)}
        >
          {match.teams[1].name}
        </button>
      </div>

      <div className={winningTeamName === "Tie" ? "summary-winner-card tie" : "summary-winner-card"}>
        <span>{winningTeamName === "Tie" ? "FINAL RESULT" : "WINNER"}</span>
        <strong>{winningTeamName === "Tie" ? "Match Tied" : <TeamLink name={winningTeamName} />}</strong>
        <small>{match.rounds.length} rounds recorded</small>
      </div>

      {mvpPlayer && mvpTotals && (
        <section className="summary-mvp-card">
          <span className="summary-mvp-label">MATCH MVP</span>
          <button
            type="button"
            className="summary-mvp-player"
            onClick={() => {
              setSelectedPlayerName(mvpPlayer.name);
              setPlayerProfileBackPage(playerProfileBackPage);
              setPage("player-profile");
            }}
          >
            {getPlayerDisplayName(mvpPlayer)}
          </button>
          <div className="summary-mvp-stats">
            <div><strong>{mvpTotals.playerRating}</strong><span>Rating</span></div>
            <div><strong>{mvpTotals.totalKills}</strong><span>Kills</span></div>
            <div><strong>{mvpPlayer.adr || 0}</strong><span>ADR</span></div>
          </div>
        </section>
      )}

      {automaticHighlights.length > 0 && (
        <section className="summary-section summary-highlights-v19">
          <div className="summary-section-header">
            <div><span>AUTOMATIC</span><h2>Match Highlights</h2></div>
          </div>

          <div className="summary-highlight-grid-v19">
            {automaticHighlights.map((highlight) => {
              const playerName = highlight.playerName ? getPlayerDisplayName({ name: highlight.playerName }) : "";
              const content = (
                <>
                  <span>{highlight.badge}</span>
                  <div>
                    <strong>
                      {playerName && highlight.title.startsWith(playerName)
                        ? <><PlayerLink name={highlight.playerName}>{playerName}</PlayerLink>{highlight.title.slice(playerName.length)}</>
                        : <LinkedText>{highlight.title}</LinkedText>}
                    </strong>
                    <small><LinkedText>{highlight.detail}</LinkedText></small>
                  </div>
                </>
              );
              return highlight.round ? (
                <LinkRow
                  key={highlight.id}
                  className="summary-highlight-card-v19"
                  label={`Show round ${highlight.round}`}
                  onOpen={() => {
                    setSelectedRoundNumber(highlight.round);
                    setRoundHistoryOpen(true);
                  }}
                >
                  {content}
                </LinkRow>
              ) : <div className="summary-highlight-card-v19" key={highlight.id}>{content}</div>;
            })}
          </div>
        </section>
      )}

      <section className="summary-section">
        <div className="summary-section-header">
          <div><span>HEAD TO HEAD</span><h2>Team Comparison</h2></div>
        </div>
        <TeamComparison match={match} />
      </section>

      <section className="summary-section summary-bomb-section">
        <div className="summary-section-header">
          <div><span>OBJECTIVE PLAY</span><h2>Bomb Stats</h2></div>
        </div>
        <div className="summary-bomb-overview">
          <div><strong>{bombOverview.plants}</strong><span>Plants</span></div>
          <div><strong>{bombOverview.defuses}</strong><span>Defuses</span></div>
          <div><strong>{bombOverview.explosions}</strong><span>Explosions</span></div>
          <div><strong>{bombOverview.postPlantRounds}</strong><span>Post-plants</span></div>
        </div>
      </section>

      <MatchSwingChart analysis={swingAnalysis} match={match} team1Name={match.teams[0].name} team2Name={match.teams[1].name} />
      <p className="match-wpa-note-v245">
        Round Swing is the average change a player creates in their team’s round-win probability per round. CT and T splits include only rounds played on that side.
      </p>

      <section className="summary-section summary-round-history-section">
        <div className="summary-section-header summary-round-history-header">
          <div><span>ROUND BY ROUND</span><h2>Round History</h2></div>
          <button
            type="button"
            className="summary-round-history-toggle"
            onClick={() => setRoundHistoryOpen((isOpen) => !isOpen)}
            aria-expanded={roundHistoryOpen}
          >
            {match.rounds.length} rounds <span>{roundHistoryOpen ? "▲" : "▼"}</span>
          </button>
        </div>

        <div className="summary-round-side-legend">
          <span className="ct">CT win</span>
          <span className="t">T win</span>
        </div>

        {roundHistoryOpen && (
          <>
            <div className="summary-round-filters">
              {[
                ["all", "All"],
                ["ct", "CT Wins"],
                ["t", "T Wins"],
                ["pistol", "Pistols"],
                ["clutch", "Clutches"],
                ["multi", "3K+"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={roundFilter === value ? "active" : ""}
                  onClick={() => setRoundFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {selectedRound && (
              <div className="summary-round-inspector">
                <div className="summary-round-inspector-header">
                  <div>
                    <span>ROUND {selectedRound.number}</span>
                    <h3>
                      {selectedRound.winnerTeamId
                        ? <TeamLink name={match.teams.find((team) => team.id === selectedRound.winnerTeamId)?.name} />
                        : "No winner"}
                    </h3>
                  </div>
                  <div className="summary-round-inspector-actions">
                    {!readOnly && !resultSaved && (
                      <button type="button" onClick={() => setEditingRoundNumber(selectedRound.number)}>
                        Edit Round
                      </button>
                    )}
                    <button type="button" onClick={() => setSelectedRoundNumber(null)}>Close</button>
                  </div>
                </div>
                <div className="summary-round-inspector-meta">
                  <span>{getCorrectedWinnerSide(match, selectedRound) === "CT" ? "CT" : getCorrectedWinnerSide(match, selectedRound) === "TERRORIST" ? "T" : "Side ?"}</span>
                  <span>{getWinReasonLabel(selectedRound.winReason)}</span>
                  {selectedRound.bomb?.planted && (
                    <span>Plant: <PlayerLink name={selectedRound.bomb.planterName || "Unknown"} /></span>
                  )}
                  {selectedRound.bomb?.defused && (
                    <span>Defuse: <PlayerLink name={selectedRound.bomb.defuserName || "Unknown"} /></span>
                  )}
                  {selectedRound.clutch?.won && (
                    <span>CLUTCH: <PlayerLink name={selectedRound.clutch.playerName}>{getPlayerDisplayName({ name: selectedRound.clutch.playerName })}</PlayerLink> 1v{selectedRound.clutch.opponents}</span>
                  )}
                  {(selectedRound.multiKills || []).map((item) => (
                    <span key={`${item.playerId}-${item.kills}`}>
                      {item.kills >= 5 ? "ACE" : `${item.kills}K`}: <PlayerLink name={item.playerName}>{getPlayerDisplayName({ name: item.playerName })}</PlayerLink>
                    </span>
                  ))}
                  {(roundWpaByNumber.get(Number(selectedRound.number))?.contributions || []).slice(0, 3).map((entry) => (
                    <span className="round-player-wpa-v245" key={`wpa-${entry.playerId}`}>
                      <PlayerLink name={entry.playerName}>{getPlayerDisplayName({ name: entry.playerName })}</PlayerLink> {entry.wpa >= 0 ? "+" : ""}{(entry.wpa * 100).toFixed(1)}% Swing
                    </span>
                  ))}
                </div>
                <div className="summary-round-inspector-feed">
                  {(selectedRound.killFeed || []).map((kill, killIndex) => (
                    <div key={`${selectedRound.number}-${killIndex}`}>
                      <span>{kill.opening ? "OPEN · " : ""}{kill.trade ? "TRADE · " : ""}<PlayerLink name={kill.killerName} /></span>
                      <small>{kill.weapon}{kill.headshot ? " · HS" : ""}</small>
                      <span><PlayerLink name={kill.victimName} /></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {editingRound && !readOnly && !resultSaved && (
              <RoundEditor
                match={match}
                round={editingRound}
                setMatch={setMatch}
                onClose={() => setEditingRoundNumber(null)}
              />
            )}

            <div className="summary-round-grid">
              {filteredRounds.map((round) => {
                const originalIndex = match.rounds.findIndex(
                  (item) => item.number === round.number
                );
                const phase = phaseMetadata[originalIndex] || {};
                const roundSwing = swingByRound.get(Number(round.number));
                const roundWpa = roundWpaByNumber.get(Number(round.number));
                let winnerName = "No winner";
                let winnerClass = "none";
                let winnerSideLabel = "";

                if (round.winnerTeamId === "team-1") winnerName = match.teams[0].name;
                if (round.winnerTeamId === "team-2") winnerName = match.teams[1].name;

                const winnerSide = getCorrectedWinnerSide(match, round);
                if (winnerSide === "CT") {
                  winnerClass = "ct-win";
                  winnerSideLabel = "CT";
                } else if (winnerSide === "TERRORIST") {
                  winnerClass = "t-win";
                  winnerSideLabel = "T";
                } else if (round.winnerTeamId) {
                  winnerClass = "side-unknown";
                }

                return (
                  <Fragment key={round.number}>
                    {phase.marker && (
                      <div className="summary-phase-divider">{phase.marker}</div>
                    )}
                    <LinkRow
                      className={`summary-round-card ${winnerClass} ${selectedRoundNumber === round.number ? "selected" : ""}`}
                      label={`Show round ${round.number}, ${winnerName}`}
                      onOpen={() => setSelectedRoundNumber(round.number)}
                    >
                      <div className="summary-round-card-top">
                        <span>R{round.number}</span>
                        <div className="summary-round-card-badges">
                          {roundSwing && (
                            <small className={`round-swing-v24 ${swingAnalysis.biggest?.roundNumber === roundSwing.roundNumber ? "biggest" : ""}`}>
                              +{(roundSwing.winnerSwing * 100).toFixed(1)}%
                            </small>
                          )}
                          {phase.isPistol && <small className="pistol">PISTOL</small>}
                          {winnerSideLabel && (
                            <small className={`summary-round-side ${winnerSideLabel.toLowerCase()}`}>
                              {winnerSideLabel}
                            </small>
                          )}
                        </div>
                      </div>

                      <strong><TeamLink name={winnerName} /></strong>
                      <small className="summary-round-reason">
                        {getWinReasonIcon(round.winReason)} · {getWinReasonLabel(round.winReason)}
                      </small>

                      <div className="summary-round-feature-badges">
                        {roundWpa?.contributions?.[0] && (
                          <span className="round-player-wpa-v245">
                            Swing <PlayerLink name={roundWpa.contributions[0].playerName}>{getPlayerDisplayName({ name: roundWpa.contributions[0].playerName })}</PlayerLink> {roundWpa.contributions[0].wpa >= 0 ? "+" : ""}{(roundWpa.contributions[0].wpa * 100).toFixed(1)}%
                          </span>
                        )}
                        {round.clutch?.won && (
                          <span>CLUTCH <PlayerLink name={round.clutch.playerName}>{getPlayerDisplayName({ name: round.clutch.playerName })}</PlayerLink> 1v{round.clutch.opponents}</span>
                        )}
                        {(round.multiKills || []).filter((item) => item.kills >= 3).map((item) => (
                          <span key={`${item.playerId}-${item.kills}`}>
                            {item.kills >= 5 ? "ACE" : `${item.kills}K`} <PlayerLink name={item.playerName} />
                          </span>
                        ))}
                        {round.bomb?.planted && <span>BOMB PLANTED</span>}
                      </div>

                      {round.killFeed?.length > 0 && (
                        <div className="summary-round-kill-feed">
                          {round.killFeed.map((kill, killIndex) => (
                            <div
                              className="summary-round-kill"
                              key={`${round.number}-${killIndex}-${kill.killerName}-${kill.victimName}`}
                            >
                              <span>{kill.opening ? "OPEN · " : ""}{kill.trade ? "TRADE · " : ""}<PlayerLink name={kill.killerName} /></span>
                              <small>{kill.weapon}{kill.headshot ? " · HS" : ""}</small>
                              <span><PlayerLink name={kill.victimName} /></span>
                            </div>
                          ))}
                        </div>
                      )}
                    </LinkRow>
                  </Fragment>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="summary-section summary-player-side-controls">
        <div className="summary-section-header">
          <div>
            <span>PLAYER SPLITS</span>
            <h2>View player stats by side</h2>
          </div>
          <div className="side-filter-toggle" role="group" aria-label="Player side stats">
            {[
              ["all", "Both"],
              ["ct", "CT"],
              ["t", "T"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={playerSideFilter === value ? "active" : ""}
                onClick={() => setPlayerSideFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="side-filter-note">
          Both shows the full match. CT and T recalculate K/A/D, ADR, KAST,
          opening stats and Rating from only the rounds played on that side.
        </p>
      </section>

      <section className="summary-section">
        <div className="summary-section-header">
          <div>
            <span>PLAYER STATS</span>
            <h2>
              <button type="button" className="summary-section-team" onClick={() => viewTeamProfile(match.teams[0].name)}>
                {match.teams[0].name}
              </button>
            </h2>
          </div>
        </div>
        <TeamStatsTable
          players={sortedTeam1Players}
          openPlayerId={openPlayerId}
          togglePlayerDetails={togglePlayerDetails}
          getPlayerTotals={getPlayerTotals}
          getRatingClass={getRatingClass}
          mvpPlayerId={mvpPlayerId}
          readOnly={readOnly || resultSaved}
          updatePlayerAdr={updatePlayerAdr}
          setSelectedPlayerName={setSelectedPlayerName}
          setPlayerProfileBackPage={setPlayerProfileBackPage}
          playerProfileBackPage={playerProfileBackPage}
          setPage={setPage}
          playerWpaById={playerWpaById}
        />
      </section>

      <section className="summary-section">
        <div className="summary-section-header">
          <div>
            <span>PLAYER STATS</span>
            <h2>
              <button type="button" className="summary-section-team" onClick={() => viewTeamProfile(match.teams[1].name)}>
                {match.teams[1].name}
              </button>
            </h2>
          </div>
        </div>
        <TeamStatsTable
          players={sortedTeam2Players}
          openPlayerId={openPlayerId}
          togglePlayerDetails={togglePlayerDetails}
          getPlayerTotals={getPlayerTotals}
          getRatingClass={getRatingClass}
          mvpPlayerId={mvpPlayerId}
          readOnly={readOnly || resultSaved}
          updatePlayerAdr={updatePlayerAdr}
          setSelectedPlayerName={setSelectedPlayerName}
          setPlayerProfileBackPage={setPlayerProfileBackPage}
          playerProfileBackPage={playerProfileBackPage}
          setPage={setPage}
          playerWpaById={playerWpaById}
        />
      </section>

      {!readOnly && (
        <button
          type="button"
          className="summary-new-match-button"
          onClick={() => {
            if (match.testMode) {
              setPage("test-lab");
            } else {
              resetMatch();
            }
          }}
        >
          {match.testMode ? "← Return to Testing Lab" : "＋ Start New Match"}
        </button>
      )}
    </section>
  );
}

export default SummaryPage;
