import { GameLaunchStatus } from "../components/AutomaticMatches.jsx";
import "../site/admin.css";
import { PlayerFace, TeamTag } from "../site/parts.jsx";
import { ScoreHero } from "../site/matchParts.jsx";
import { useEffect, useRef, useState } from "react";
import useCsgoLogTracker from "../hooks/useCsgoLogTracker";
import { getSpectatorUrl } from "../services/backendClient";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { getCorrectedSideSplits } from "../utils/sideStats.js";
import {
  buildRoundTimeline,
  getMatchDuels,
  getMatchHighlights,
  getMatchLeaders,
  getRoundAliveState,
} from "../utils/v19Insights.js";

function LiveMatchPage({
  match,
  setPage,
  currentRound,
  currentRoundIndex,
  goToPreviousRound,
  goToNextRound,
  goToLiveRound,
  isFollowingLiveRound,
  deleteCurrentRound,
  updatePlayerRoundStat,
  updateRoundWinner,
  loadMatch,
  deleteSavedMatch,
  lastSavedAt,
  finishMatch,
  openStats,
  applyCsgoLogSnapshot,
  matchHistory,
  onLaunchInGame,
  backendSync,
}) {
  const [openAdvancedPlayerId, setOpenAdvancedPlayerId] = useState(null);
  const [showLogSettings, setShowLogSettings] = useState(false);
  const [logDirDraft, setLogDirDraft] = useState("");
  const snapshotInputRef = useRef(null);
  const autoFinishTriggeredRef = useRef(false);

  const logTracker = useCsgoLogTracker({
    match,
    applySnapshot: applyCsgoLogSnapshot,
    matchHistory,
  });

  const automaticTracking =
    logTracker.automaticTrackingEnabled ||
    logTracker.status === "snapshot";

  const liveSessionId = backendSync?.status?.liveSessionId || "";
  const spectatorUrl = getSpectatorUrl(liveSessionId);

  async function copySpectatorUrl() {
    if (!spectatorUrl) return;
    try {
      await navigator.clipboard.writeText(spectatorUrl);
    } catch {
      window.prompt("Copy spectator link:", spectatorUrl);
    }
  }

  useEffect(() => {
    // Imported snapshots are a recovery/manual workflow. Do not auto-finish
    // them, because the import can update the match and game-over state in
    // separate React renders. Let the user verify the recovered score and
    // explicitly press End Match once the snapshot is fully applied.
    if (logTracker.status === "snapshot") {
      autoFinishTriggeredRef.current = false;
      return undefined;
    }

    if (!logTracker.gameOverDetected) {
      autoFinishTriggeredRef.current = false;
      return undefined;
    }

    if (autoFinishTriggeredRef.current) {
      return undefined;
    }

    // Give Source a short quiet period after Game Over so any late post-round
    // kill/assist lines are included before the match is saved. Every fresh
    // log update restarts this timer through updateVersion.
    const timeoutId = window.setTimeout(() => {
      if (autoFinishTriggeredRef.current) {
        return;
      }

      autoFinishTriggeredRef.current = true;
      finishMatch();
    }, 2500);

    return () => window.clearTimeout(timeoutId);
  }, [
    logTracker.gameOverDetected,
    logTracker.status,
    logTracker.updateVersion,
    finishMatch,
  ]);

  const team1Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-1"
  ).length;

  const team2Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-2"
  ).length;

  const matchIsOver = team1Score >= 16 || team2Score >= 16;

  const plannedStartingSides = match.tournamentStartingSides || null;
  const roundOne = match.rounds.find((round) => Number(round?.number) === 1) || match.rounds[0];
  const actualCtTeamId = Object.entries(roundOne?.teamSides || {}).find(([, side]) => side === "CT")?.[0] || "";
  const startingSideMismatch = Boolean(
    plannedStartingSides?.ctTrackerTeamId
      && actualCtTeamId
      && plannedStartingSides.ctTrackerTeamId !== actualCtTeamId
  );

  const currentRoundHasWinner = currentRound.winnerTeamId !== "";

  const disableWinnerButtons =
    automaticTracking || (matchIsOver && !currentRoundHasWinner);

  const previousRound =
    currentRoundIndex > 0
      ? match.rounds[currentRoundIndex - 1]
      : null;

  function roundStatsAreValid() {
    return match.players.every((player) => {
      const stats = currentRound.playerStats[player.id];

      if (!stats) {
        return false;
      }

      return (
        Number(stats.kills) >= 0 &&
        Number(stats.assists) >= 0 &&
        Number(stats.deaths) >= 0
      );
    });
  }

  function StatControl({
    playerId,
    statName,
    value,
    minimum,
    maximum,
  }) {
    function decreaseStat() {
      const newValue = Math.max(minimum, Number(value) - 1);

      updatePlayerRoundStat(playerId, statName, newValue);
    }

    function increaseStat() {
      const newValue = Math.min(maximum, Number(value) + 1);

      updatePlayerRoundStat(playerId, statName, newValue);
    }

    return (
      <div className="stat-control">
        <button
          type="button"
          className="stat-button"
          onClick={increaseStat}
          disabled={Number(value) >= maximum}
        >
          +
        </button>

        <span className="stat-value">{value}</span>

        <button
          type="button"
          className="stat-button"
          onClick={decreaseStat}
          disabled={Number(value) <= minimum}
        >
          −
        </button>
      </div>
    );
  }

  function DeathToggle({
    playerId,
    value,
    previousDeaths,
  }) {
    const currentDeaths = Number(value) || 0;
    const baseDeaths = Number(previousDeaths) || 0;
    const diedThisRound = currentDeaths > baseDeaths;

    function toggleDeath() {
      updatePlayerRoundStat(
        playerId,
        "deaths",
        diedThisRound ? baseDeaths : baseDeaths + 1
      );
    }

    return (
      <button
        type="button"
        className={
          diedThisRound
            ? "death-toggle dead"
            : "death-toggle alive"
        }
        onClick={toggleDeath}
      >
        {diedThisRound ? "Dead ✓" : "Alive"}
      </button>
    );
  }

  function renderAdvancedDetails(player) {
    const advanced = player.advancedStats;

    if (!advanced) {
      return null;
    }

    const splits = getCorrectedSideSplits(match, player);
    const weaponKills = Object.entries(advanced.weaponKills || {})
      .sort(([, killsA], [, killsB]) => killsB - killsA)
      .slice(0, 6);

    return (
      <div className="live-advanced-details">
        <div>
          <span>Opening</span>
          <strong>
            {advanced.openingKills || 0}-{advanced.openingDeaths || 0}
          </strong>
        </div>

        <div>
          <span>Trade Kills</span>
          <strong>{advanced.tradeKills || 0}</strong>
        </div>

        <div>
          <span>Clutches</span>
          <strong>
            {advanced.clutchesWon || 0}/{advanced.clutchAttempts || 0}
          </strong>
        </div>

        <div>
          <span>Multi-kills</span>
          <strong>
            2K {advanced.multiKills?.two || 0} · 3K {advanced.multiKills?.three || 0} · 4K {advanced.multiKills?.four || 0} · 5K {advanced.multiKills?.five || 0}
          </strong>
        </div>

        <div>
          <span>CT Split</span>
          <strong>
            {splits.ct?.kills || 0}/{splits.ct?.assists || 0}/{splits.ct?.deaths || 0} · {(splits.ct?.adr || 0).toFixed(1)} ADR
          </strong>
        </div>

        <div>
          <span>T Split</span>
          <strong>
            {splits.t?.kills || 0}/{splits.t?.assists || 0}/{splits.t?.deaths || 0} · {(splits.t?.adr || 0).toFixed(1)} ADR
          </strong>
        </div>

        <div className="live-weapon-kills">
          <span>Weapon Kills</span>
          <strong>
            {weaponKills.length === 0
              ? "None yet"
              : weaponKills
                  .map(([weapon, kills]) => `${weapon} ${kills}`)
                  .join(" · ")}
          </strong>
        </div>
      </div>
    );
  }

  function renderTeamTable(teamId, teamName) {
    const teamPlayers = match.players.filter(
      (player) => player.teamId === teamId
    );

    if (automaticTracking) {
      return (
        <div className="live-team-card">
          <div className="live-team-header live-team-header-tracked">
            <h2 className="ctl-team"><TeamTag name={teamName} />{teamName}</h2>
            <span>K</span>
            <span>A</span>
            <span>D</span>
            <span>ADR</span>
            <span>KAST</span>
          </div>

          <div className="live-player-list">
            {teamPlayers.map((player) => {
              const stats = currentRound.playerStats[player.id] || {
                kills: 0,
                assists: 0,
                deaths: 0,
              };
              const advanced = player.advancedStats || {};
              const isOpen = openAdvancedPlayerId === player.id;

              return (
                <div className="live-player-block" key={player.id}>
                  <div className="live-player-row live-player-row-tracked">
                    <button
                      type="button"
                      className="live-player-expand"
                      onClick={() =>
                        setOpenAdvancedPlayerId(
                          isOpen ? null : player.id
                        )
                      }
                    >
                      <strong className="live-player-name ctl-team">
                        <PlayerFace player={player.name} team={teamName} />
                        {getPlayerDisplayName(player)}
                      </strong>
                      <span>{isOpen ? "▲" : "▼"}</span>
                    </button>

                    <strong>{stats.kills || 0}</strong>
                    <strong>{stats.assists || 0}</strong>
                    <strong>{stats.deaths || 0}</strong>
                    <strong>{Number(player.adr || 0).toFixed(1)}</strong>
                    <strong>
                      {Number(advanced.kastPercentage || 0).toFixed(1)}%
                    </strong>
                  </div>

                  {isOpen && renderAdvancedDetails(player)}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="live-team-card">
        <div className="live-team-header">
          <h2 className="ctl-team"><TeamTag name={teamName} />{teamName}</h2>
          <span>K</span>
          <span>A</span>
          <span>D</span>
        </div>

        <div className="live-player-list">
          {teamPlayers.map((player) => {
            const stats = currentRound.playerStats[player.id];

            const previousStats = previousRound?.playerStats[player.id] || {
              kills: 0,
              assists: 0,
              deaths: 0,
            };

            return (
              <div className="live-player-row" key={player.id}>
                <strong className="live-player-name ctl-team">
                  <PlayerFace player={player.name} team={teamName} />
                  {getPlayerDisplayName(player)}
                </strong>

                <StatControl
                  playerId={player.id}
                  statName="kills"
                  value={stats.kills}
                  minimum={Number(previousStats.kills) || 0}
                  maximum={(Number(previousStats.kills) || 0) + 5}
                />

                <StatControl
                  playerId={player.id}
                  statName="assists"
                  value={stats.assists}
                  minimum={Number(previousStats.assists) || 0}
                  maximum={(Number(previousStats.assists) || 0) + 5}
                />

                <DeathToggle
                  playerId={player.id}
                  value={stats.deaths}
                  previousDeaths={previousStats.deaths}
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const killFeed = currentRound.killFeed || [];
  const roundState = getRoundAliveState(match, currentRound);
  const roundTimeline = buildRoundTimeline(currentRound, match);
  const liveHighlights = getMatchHighlights(match).slice(0, 4);
  const matchLeaders = getMatchLeaders(match, currentRound);
  const keyDuels = getMatchDuels(match).slice(0, 5);

  return (
    <section className="live-match-page">
      <div className="live-top-bar">
        <button
          type="button"
          className="live-top-button"
          onClick={() => setPage("home")}
        >
          ← Home
        </button>

        <div className="live-top-actions">
          <button
            type="button"
            className="live-top-button"
            onClick={() => setPage("new-match")}
          >
            Edit
          </button>

          <button
            type="button"
            className="live-top-button"
            onClick={openStats}
          >
            Stats
          </button>
        </div>
      </div>

      <div className="mx">
      <ScoreHero map={match.map} teams={match.teams.map((team) => team.name)} scores={[team1Score, team2Score]}>
        <span>{match.matchName || "Live match"}</span><span>{match.map || "Map not selected"}</span>
      </ScoreHero>
      </div>

      <GameLaunchStatus launch={match.gameLaunch} control={logTracker.gameControl} started={match.rounds.some((round) => round.winnerTeamId)} onLaunch={onLaunchInGame} />

      {plannedStartingSides?.ctStartTeamName && (
        <section className={`live-starting-sides-v215 ${startingSideMismatch ? "mismatch" : ""}`}>
          <div>
            <span>{startingSideMismatch ? "SIDE SETUP MISMATCH" : "TOURNAMENT SIDE PLAN"}</span>
            <strong>CT · {plannedStartingSides.ctStartTeamName}</strong>
            <strong>T · {plannedStartingSides.tStartTeamName}</strong>
          </div>
          <small>
            {startingSideMismatch
              ? "The Round 1 CS log shows a different CT team than the veto plan. Swap/restart before continuing if you want to follow the assigned sides."
              : actualCtTeamId
                ? "Round 1 side assignment matches the veto plan."
                : "Waiting for the Round 1 CS log to confirm the side assignment."}
          </small>
        </section>
      )}

      <section className="live-log-panel">
        <div className="live-log-panel-header">
          <div>
            <span className="live-round-label">CS:GO LOG TRACKING</span>
            <h2>
              {logTracker.status === "connected"
                ? "Automatic local tracking"
                : logTracker.status === "snapshot"
                  ? "Log snapshot imported"
                  : logTracker.status === "waiting"
                    ? "Waiting for CS:GO"
                    : logTracker.status === "paused"
                      ? "Automatic tracking paused"
                      : logTracker.status === "unavailable"
                        ? "Snapshot mode"
                        : "Connecting to local reader"}
            </h2>
          </div>

          <span
            className={`live-log-status ${logTracker.status}`}
          >
            {logTracker.status === "connected"
              ? "LIVE"
              : logTracker.status === "snapshot"
                ? "SNAPSHOT"
                : logTracker.status === "waiting"
                  ? "WAITING"
                  : logTracker.status === "paused"
                    ? "PAUSED"
                    : logTracker.status === "connecting"
                      ? "CONNECTING"
                      : "OFF"}
          </span>
        </div>

        <p>
          The local reader watches the newest CS:GO server log automatically.
          The stat engine stays separate from the data source so the same UI can
          later connect to a desktop companion or hosted backend.
        </p>

        <div className="live-log-actions">
          {logTracker.localReaderAvailable && !logTracker.paused && (
            <button type="button" onClick={logTracker.pause}>
              Pause Tracking
            </button>
          )}

          {logTracker.localReaderAvailable && logTracker.paused && (
            <button type="button" onClick={logTracker.resume}>
              Resume Tracking
            </button>
          )}

          {!logTracker.localReaderAvailable && (
            <button type="button" onClick={logTracker.connect}>
              Retry Local Reader
            </button>
          )}

          {logTracker.localReaderAvailable && !logTracker.paused && (
            <button
              type="button"
              className="live-secondary-action"
              onClick={logTracker.refresh}
            >
              Refresh Now
            </button>
          )}

          {logTracker.localReaderAvailable && (
            <button
              type="button"
              className="live-secondary-action"
              onClick={() => {
                setLogDirDraft(logTracker.logDir || "");
                setShowLogSettings((current) => !current);
              }}
            >
              Log Folder
            </button>
          )}

          <button
            type="button"
            className="live-secondary-action"
            onClick={() => snapshotInputRef.current?.click()}
          >
            Import Snapshot
          </button>
        </div>

        {showLogSettings && (
          <div className="live-log-settings">
            <label htmlFor="csgo-log-folder">CS:GO log folder</label>
            <input
              id="csgo-log-folder"
              type="text"
              value={logDirDraft}
              placeholder="C:\\Program Files (x86)\\Steam\\steamapps\\common\\csgo legacy\\csgo\\logs"
              onChange={(event) => setLogDirDraft(event.target.value)}
            />

            <div>
              <button
                type="button"
                onClick={async () => {
                  const saved = await logTracker.setCustomLogDir(logDirDraft);
                  if (saved) {
                    setShowLogSettings(false);
                  }
                }}
              >
                Save Folder
              </button>

              <button
                type="button"
                className="live-secondary-action"
                onClick={async () => {
                  const reset = await logTracker.resetCustomLogDir();
                  if (reset) {
                    setLogDirDraft("");
                    setShowLogSettings(false);
                  }
                }}
              >
                Auto Detect
              </button>
            </div>
          </div>
        )}

        <input
          ref={snapshotInputRef}
          className="live-hidden-file-input"
          type="file"
          accept=".log,.txt,text/plain"
          onChange={(event) => {
            const file = event.target.files?.[0];
            logTracker.importSnapshot(file);
            event.target.value = "";
          }}
        />

        <div className="live-log-details">
          <small>
            <strong>File:</strong> {logTracker.fileName || "Waiting for newest log"}
            {logTracker.lastUpdatedAt
              ? ` · updated ${logTracker.lastUpdatedAt}`
              : ""}
          </small>

          {logTracker.logDir && (
            <small>
              <strong>Folder:</strong> {logTracker.logDir}
            </small>
          )}

          <small>
            <strong>Players matched:</strong>{" "}
            {logTracker.diagnostics.matchedPlayers || 0}/
            {logTracker.diagnostics.totalPlayers || match.players.length}
            {match.logTracking?.roundsCompleted !== undefined
              ? ` · ${match.logTracking.roundsCompleted} rounds completed`
              : ""}
          </small>

          <small>
            <strong>Reader:</strong>{" "}
            {logTracker.companionInfo?.serviceMode === "cloud-relay"
              ? "Cloud companion relay"
              : logTracker.companionInfo?.serviceMode === "standalone-companion"
                ? "Standalone companion"
                : "Embedded local reader"}
            {logTracker.companionInfo?.protocolVersion
              ? ` · protocol v${logTracker.companionInfo.protocolVersion}`
              : ""}
          </small>
        </div>

        {spectatorUrl && (
          <div className="live-spectator-actions">
            <button
              type="button"
              onClick={() => window.open(spectatorUrl, "_blank", "noopener,noreferrer")}
            >
              Open Spectator View
            </button>
            <button
              type="button"
              className="live-secondary-action"
              onClick={copySpectatorUrl}
            >
              Copy Live Link
            </button>
            <small className="live-spectator-url">{spectatorUrl}</small>
          </div>
        )}

        <details className="live-parser-status">
          <summary>Parser Status / Debug</summary>
          <div className="live-parser-status-grid">
            <span><strong>Connection</strong>{logTracker.status}</span>
            <span><strong>Players</strong>{logTracker.diagnostics.matchedPlayers || 0}/{logTracker.diagnostics.totalPlayers || match.players.length}</span>
            <span><strong>Rounds started</strong>{logTracker.diagnostics.roundsStarted || match.logTracking?.roundsStarted || 0}</span>
            <span><strong>Rounds completed</strong>{logTracker.diagnostics.roundsCompleted || match.logTracking?.roundsCompleted || 0}</span>
            <span><strong>Winners detected</strong>{logTracker.diagnostics.winnersDetected || 0}</span>
            <span><strong>Kill events</strong>{logTracker.diagnostics.eventCounters?.kills || 0}</span>
            <span><strong>Damage events</strong>{logTracker.diagnostics.eventCounters?.damage || 0}</span>
            <span><strong>Assist events</strong>{logTracker.diagnostics.eventCounters?.assists || 0}</span>
            <span><strong>Bomb plants</strong>{logTracker.diagnostics.eventCounters?.bombPlants || 0}</span>
            <span><strong>Defuses</strong>{logTracker.diagnostics.eventCounters?.bombDefuses || 0}</span>
            <span><strong>Backend relay</strong>{backendSync?.enabled ? (["offline", "conflict"].includes(backendSync.status.state) ? backendSync.status.state : "active") : "off"}</span>
            <span><strong>Relay updated</strong>{backendSync?.status?.lastLiveAt ? new Date(backendSync.status.lastLiveAt).toLocaleTimeString() : "waiting"}</span>
          </div>

          {(logTracker.diagnostics.warnings || []).length > 0 && (
            <div className="live-parser-warnings">
              {(logTracker.diagnostics.warnings || []).map((warning) => (
                <span key={warning}>⚠ {warning}</span>
              ))}
            </div>
          )}

          {(logTracker.diagnostics.unknownLogPlayers || []).length > 0 && (
            <small>
              Unknown names: {(logTracker.diagnostics.unknownLogPlayers || []).join(", ")}
            </small>
          )}
        </details>

        {logTracker.gameOverDetected && (
          <div className="live-log-game-over">
            Game Over detected. Waiting briefly for final log events, then the match will finish automatically.
          </div>
        )}

        {logTracker.error && (
          <div
            className={
              logTracker.status === "waiting"
                ? "live-log-warning"
                : "live-log-error"
            }
          >
            {logTracker.error}
          </div>
        )}

        <small className="live-log-note">
          ADR uses actual HP removed, ignores overkill damage, and is averaged
          over completed rounds only. Keep <code>mp_logdetail 1</code> enabled.
        </small>
      </section>

      {automaticTracking && (
        <section className="live-broadcast-overview-v19">
          <div className="live-round-state-v19">
            <div>
              <span>ROUND STATE</span>
              <strong>{roundState.label}</strong>
            </div>

            {roundState.teams.map((team) => (
              <div className="live-alive-team-v19" key={team.id}>
                <span>{team.side === "TERRORIST" ? "T" : team.side || "?"} · {team.name}</span>
                <strong>{team.alive}/{team.total} alive</strong>
                <small>{team.alivePlayers.length ? team.alivePlayers.join(", ") : "No players alive"}</small>
              </div>
            ))}

            <div>
              <span>BOMB</span>
              <strong>{roundState.bombStatus}</strong>
            </div>
          </div>

          <div className="live-broadcast-secondary-v19">
            <div>
              <span>OPENING DUEL</span>
              <strong>
                {roundState.openingKill
                  ? `${roundState.openingKill.killerName} → ${roundState.openingKill.victimName}`
                  : "Waiting"}
              </strong>
            </div>

            {matchLeaders.map((leader) => (
              <div key={leader.teamId}>
                <span>{leader.teamName} LEADER</span>
                <strong>{getPlayerDisplayName({ name: leader.playerName })}</strong>
                <small>{leader.kills} K · {leader.deaths} D · {leader.adr.toFixed(1)} ADR</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="live-round-card">
        <span className="live-round-label">CURRENT ROUND</span>

        <h2>Round {currentRound.number}</h2>

        <p>
          {automaticTracking
            ? "Round winner is read automatically from the CS:GO log"
            : "Select the round winner"}
        </p>

        <div className="live-winner-buttons">
          <button
            type="button"
            disabled={disableWinnerButtons}
            className={
              currentRound.winnerTeamId === "team-1"
                ? "live-winner-button active"
                : "live-winner-button"
            }
            onClick={() => updateRoundWinner("team-1")}
          >
            {match.teams[0].name}
          </button>

          <button
            type="button"
            disabled={disableWinnerButtons}
            className={
              currentRound.winnerTeamId === "team-2"
                ? "live-winner-button active"
                : "live-winner-button"
            }
            onClick={() => updateRoundWinner("team-2")}
          >
            {match.teams[1].name}
          </button>
        </div>
      </div>

      {matchIsOver && (
        <div className="live-match-complete">
          <strong>Match Complete</strong>
          <span>Click End Match to view the final summary.</span>
        </div>
      )}

      <div className="live-teams-stack">
        {renderTeamTable("team-1", match.teams[0].name)}
        {renderTeamTable("team-2", match.teams[1].name)}
      </div>

      {automaticTracking && (
        <section className="live-kill-feed-card">
          <div className="live-kill-feed-header">
            <div>
              <span className="live-round-label">ROUND {currentRound.number}</span>
              <h2>Kill Feed</h2>
            </div>

            <small>{killFeed.length} kills</small>
          </div>

          {killFeed.length === 0 ? (
            <p className="live-kill-feed-empty">
              Waiting for the first kill of the round.
            </p>
          ) : (
            <div className="live-kill-feed-list">
              {killFeed.map((kill, index) => (
                <div
                  className="live-kill-feed-row"
                  key={`${kill.time}-${kill.killerName}-${kill.victimName}-${index}`}
                >
                  <span className="live-kill-number">{index + 1}</span>

                  <div className="live-kill-main">
                    <strong>{kill.killerName}</strong>
                    {kill.assistName && (
                      <span className="live-kill-assist">
                        + {kill.assistName}
                      </span>
                    )}
                    <span className="live-kill-weapon">
                      {kill.weapon}
                      {kill.headshot ? " · HS" : ""}
                    </span>
                    <strong>{kill.victimName}</strong>
                  </div>

                  <div className="live-kill-badges">
                    {kill.opening && <span>OPEN</span>}
                    {kill.trade && <span>TRADE</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {automaticTracking && roundTimeline.length > 0 && (
        <section className="live-timeline-card-v19">
          <div className="live-kill-feed-header">
            <div>
              <span className="live-round-label">ROUND {currentRound.number}</span>
              <h2>Event Timeline</h2>
            </div>
            <small>{roundTimeline.length} events</small>
          </div>

          <div className="live-timeline-list-v19">
            {roundTimeline.map((event) => (
              <div className={`live-timeline-event-v19 ${event.type}`} key={event.id}>
                <time>{event.time || "—"}</time>
                <div>
                  <strong>{event.title}</strong>
                  {event.detail && <small>{event.detail}</small>}
                </div>
                <div className="live-timeline-tags-v19">
                  {event.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {automaticTracking && (liveHighlights.length > 0 || keyDuels.length > 0) && (
        <div className="live-analysis-grid-v19">
          {liveHighlights.length > 0 && (
            <section className="live-analysis-card-v19">
              <div className="live-kill-feed-header">
                <div>
                  <span className="live-round-label">AUTOMATIC</span>
                  <h2>Match Highlights</h2>
                </div>
              </div>
              <div className="live-highlight-list-v19">
                {liveHighlights.map((highlight) => (
                  <div key={highlight.id}>
                    <span>{highlight.badge}</span>
                    <div><strong>{highlight.title}</strong><small>{highlight.detail}</small></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {keyDuels.length > 0 && (
            <section className="live-analysis-card-v19">
              <div className="live-kill-feed-header">
                <div>
                  <span className="live-round-label">HEAD TO HEAD</span>
                  <h2>Key Duels</h2>
                </div>
              </div>
              <div className="live-duel-list-v19">
                {keyDuels.map((duel) => {
                  const [left, right] = duel.players;
                  return (
                    <div key={duel.key}>
                      <strong>{left.name}</strong>
                      <span>{duel.killsByPlayer[left.id] || 0} - {duel.killsByPlayer[right.id] || 0}</span>
                      <strong>{right.name}</strong>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {automaticTracking ? (
        <div className="live-auto-round-note">
          Rounds and stats update automatically from the local CS:GO log reader.
        </div>
      ) : (
        <button
          type="button"
          className="live-save-round"
          onClick={() => {
            if (!currentRoundHasWinner) {
              window.alert(
                "Please select the round winner before continuing."
              );
              return;
            }

            if (!roundStatsAreValid()) {
              window.alert(
                "Please enter valid player totals before continuing."
              );
              return;
            }

            goToNextRound();
          }}
          disabled={currentRoundIndex === 29 || matchIsOver}
        >
          <span>Save Round & Continue</span>
          <span>›</span>
        </button>
      )}

      <div className="live-round-actions">
        <button
          type="button"
          className="live-secondary-action"
          onClick={goToPreviousRound}
          disabled={currentRoundIndex === 0}
        >
          ‹ Previous
        </button>

        <button
          type="button"
          className="live-secondary-action"
          onClick={goToNextRound}
          disabled={currentRoundIndex >= match.rounds.length - 1}
        >
          Next ›
        </button>

        {automaticTracking && !isFollowingLiveRound && (
          <button
            type="button"
            className="live-secondary-action"
            onClick={goToLiveRound}
          >
            Go to Live Round
          </button>
        )}
      </div>

      <section className="live-match-tools">
        <h2>Match Tools</h2>

        <div className="live-tool-buttons">
          <button type="button" onClick={loadMatch}>
            Load Saved Match
          </button>

          <button
            type="button"
            className="live-delete-action"
            onClick={deleteCurrentRound}
            disabled={match.rounds.length === 1 || automaticTracking}
          >
            Delete Current Round
          </button>

          <button
            type="button"
            className="live-delete-action"
            onClick={deleteSavedMatch}
          >
            Delete Saved Match
          </button>
        </div>

        {lastSavedAt && (
          <p className="live-save-status">Saved at {lastSavedAt}</p>
        )}
      </section>

      <button
        type="button"
        className="live-end-match"
        disabled={team1Score === 0 && team2Score === 0}
        onClick={() => {
          const confirmed = window.confirm(
            `End the match at ${team1Score} - ${team2Score}?`
          );

          if (confirmed) {
            finishMatch();
          }
        }}
      >
        End Match
      </button>
    </section>
  );
}

export default LiveMatchPage;
