import { GameLaunchStatus } from "../components/AutomaticMatches.jsx";
import "../site/admin.css";
import { PlayerFace, TeamTag } from "../site/parts.jsx";
import { ScoreHero } from "../site/matchParts.jsx";
import LiveBoard from "../site/LiveBoard.jsx";
import { useEffect, useRef, useState } from "react";
import useCsgoLogTracker from "../hooks/useCsgoLogTracker";
import { getSpectatorUrl } from "../services/backendClient";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";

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

  function renderTeamTable(teamId, teamName) {
    const teamPlayers = match.players.filter(
      (player) => player.teamId === teamId
    );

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

      <GameLaunchStatus launch={match.gameLaunch} control={logTracker.gameControl} started={match.rounds.some((round) => round.winnerTeamId)} onLaunch={onLaunchInGame} />

      <div className="mx">
        {automaticTracking
          ? <LiveBoard match={match} round={currentRound} sessionId={liveSessionId} isFinal={Boolean(match.logTracking?.gameOver)} />
          : <ScoreHero map={match.map} teams={match.teams.map((team) => team.name)} scores={[team1Score, team2Score]}>
              <span>{match.matchName || "Live match"}</span><span>{match.map || "Map not selected"}</span>
            </ScoreHero>}
      </div>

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

      {!automaticTracking && <div className="live-teams-stack">
        {renderTeamTable("team-1", match.teams[0].name)}
        {renderTeamTable("team-2", match.teams[1].name)}
      </div>}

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
