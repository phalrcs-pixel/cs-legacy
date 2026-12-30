import {activateBotProfile, calibrationHistoryRows} from '../utils/botCalibration.js';
import {calculatePlayerScheduleStats} from '../utils/competitiveBalance.js';
import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeBotProfileStore, getBotProfileCalibrationMatches, parseBotProfile } from "../utils/botProfileCenter.js";

function signed(value) {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${Number(value).toFixed(2)}`;
}

function downloadProfile(store) {
  if (!store?.sourceText) return;
  const blob = new Blob([store.sourceText], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = store.fileName || "botprofile.db";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function BotProfileCenterPage({
  setPage,
  store,
  setStore,
  playerDatabase,
  teamDatabase,
  matchHistory,
  seasonStore,
  tournamentHistory,
}) {
  const inputRef = useRef(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [showPrevious, setShowPrevious] = useState(false);
  const activeSeasonId = seasonStore?.activeSeasonId || "";
  const calibrationScope = store?.calibrationScope || (activeSeasonId ? `season:${activeSeasonId}` : "activation");
  useEffect(() => {
    if (!store || store.calibrationScope) return;
    setStore((previous) => previous ? {
      ...previous,
      calibrationScope: activeSeasonId ? `season:${activeSeasonId}` : "activation",
    } : previous);
  }, [activeSeasonId, setStore, store]);
  const calibrationMatches = useMemo(
    () => getBotProfileCalibrationMatches({ ...store, calibrationScope }, seasonStore, tournamentHistory, matchHistory),
    [calibrationScope, matchHistory, seasonStore, store, tournamentHistory]
  );
  const analysis = useMemo(
    () => analyzeBotProfileStore(store, playerDatabase, calibrationMatches),
    [store, playerDatabase, calibrationMatches]
  );
  const teamById = useMemo(
    () => new Map((teamDatabase || []).map((team) => [team.id, team.name])),
    [teamDatabase]
  );

  async function importFile(file) {
    if (!file) return;
    try {
      const parsed = parseBotProfile(await file.text(), file.name);
      setStore(previous => activateBotProfile(parsed, previous));
      setMessage(`Imported ${parsed.profiles.length} profiles. Unchanged players keep their calibration maps; changed settings start a separate period.`);
    } catch (error) {
      setMessage(error.message || "That botprofile could not be read.");
    }
  }

  async function loadIncludedProfile() {
    try {
      const response = await fetch("/botprofile-v64-era-2026-form.db");
      if (!response.ok) throw new Error("The included profile could not be loaded.");
      const parsed = parseBotProfile(
        await response.text(),
        "botprofile-v64-era-2026-form.db"
      );
      setStore(previous => activateBotProfile(parsed, previous));
      setMessage(`Loaded ${parsed.profiles.length} profiles. Unchanged players keep their calibration maps.`);
    } catch (error) {
      setMessage(error.message || "The included profile could not be loaded.");
    }
  }

  const previousRows = useMemo(() => showPrevious ? calibrationHistoryRows(store, playerDatabase, matchHistory, (history, players, options) => calculatePlayerScheduleStats(history, players, {...options, classicRating:true})) : [], [showPrevious, store, playerDatabase, matchHistory]);
  const allStats = useMemo(() => calculatePlayerScheduleStats(matchHistory, playerDatabase), [matchHistory, playerDatabase]);
  const currentMapCount = analysis.rows.reduce((n,row)=>n+row.maps,0);
  const knownKeys = new Set((store?.profiles || []).map(p=>p.name.toLowerCase()));
  const totalMapCount = allStats.filter(p=>knownKeys.has(p.internalName.toLowerCase())).reduce((n,p)=>n+p.maps,0);
  const tierOrder = ["Elite", "Expert", "VeryHard", "Hard", "Tough"];
  const tierSummary = useMemo(() => Object.fromEntries(tierOrder.map((tier) => {
    const rows = analysis.rows.filter((row) => row.tier === tier);
    const summarize = (role) => {
      const roleRows = rows.filter((row) => row.role === role);
      const rated = roleRows.filter((row) => row.rating != null && Number.isFinite(Number(row.rating)));
      return {
        count: roleRows.length,
        average: rated.length ? rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length : null,
      };
    };
    const rated = rows.filter((row) => row.rating != null && Number.isFinite(Number(row.rating)));
    return [tier, {
      count: rows.length,
      average: rated.length ? rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length : null,
      rifler: summarize("Rifler"),
      awper: summarize("AWPer"),
    }];
  })), [analysis.rows]);

  const filteredRows = analysis.rows.filter((row) => {
    const matchesSearch = [row.displayName, row.name, row.versionLabel, teamById.get(row.teamId)]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || row.status.id === statusFilter;
    const matchesTier = tierFilter === "all" || row.tier === tierFilter;
    const matchesRole = roleFilter === "all" || row.role === roleFilter;
    return matchesSearch && matchesStatus && matchesTier && matchesRole;
  }).sort((a, b) => {
    const tierDelta = tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier);
    if (tierDelta !== 0) return tierDelta;
    return (Number(b.rating) || -Infinity) - (Number(a.rating) || -Infinity);
  });

  return (
    <section className="v24-page bot-profile-center-page">
      <div className="v24-top-bar">
        <button type="button" onClick={() => setPage("home")}>← Home</button>
        {store?.sourceText && (
          <button type="button" onClick={() => downloadProfile(store)}>Download profile</button>
        )}
      </div>

      <header className="v24-hero">
        <span>V24 · CALIBRATION</span>
        <h1>Bot Profile Center</h1>
        <p>Validate every CS bot identity and see who is performing above or below the average for their tier and role.</p>
      </header>

      <section className="v24-import-card">
        <div>
          <strong>{store?.fileName || "No botprofile imported"}</strong>
          <span>{store?.importedAt ? `Imported ${new Date(store.importedAt).toLocaleString()}` : "Import your active .db profile to begin."}</span>
        </div>
        <div className="v24-inline-actions">
          <input
            ref={inputRef}
            type="file"
            accept=".db,.txt"
            hidden
            onChange={(event) => {
              importFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button type="button" className="v24-primary-button" onClick={() => inputRef.current?.click()}>Import botprofile</button>
          <button type="button" onClick={loadIncludedProfile}>Load included v24 profile</button>
          {store && (
            <button type="button" onClick={() => {
              if (window.confirm("Remove the imported botprofile analysis? Your website rosters and match data will not be changed.")) {
                setStore(null);
                setMessage("Botprofile analysis removed.");
              }
            }}>Clear</button>
          )}
        </div>
      </section>

      {message && <div className="v24-message">{message}</div>}

      {!store ? (
        <div className="v24-empty-state">
          <strong>Import a profile to run the calibration check</strong>
          <p>The center reads the file locally. It never edits tiers automatically.</p>
        </div>
      ) : (
        <>
          <section className="v24-metric-grid">
            <article><span>MATCHED</span><strong>{analysis.matched}</strong><small>website players found</small></article>
            <article><span>MISSING</span><strong>{analysis.missingProfiles.length}</strong><small>active players without profiles</small></article>
            <article><span>EXTRA</span><strong>{analysis.extraProfiles.length}</strong><small>profiles outside the roster</small></article>
            <article><span>DUPLICATES</span><strong>{analysis.duplicateNames.length}</strong><small>reused internal names</small></article>
          </section>

          <section className="bot-tier-strip-v24 bot-tier-summary-v266">
            {tierOrder.map((tier) => {
              const summary = tierSummary[tier];
              return (
                <button type="button" key={tier} className={tierFilter === tier ? "active" : ""} onClick={() => setTierFilter((current) => current === tier ? "all" : tier)}>
                  <span>{tier}</span><strong>{summary?.count || 0}</strong>
                  <small>Avg {summary?.average == null ? "—" : summary.average.toFixed(2)}</small>
                  <small>Rifle {summary?.rifler.count || 0} · {summary?.rifler.average == null ? "—" : summary.rifler.average.toFixed(2)}</small>
                  <small>AWP {summary?.awper.count || 0} · {summary?.awper.average == null ? "—" : summary.awper.average.toFixed(2)}</small>
                </button>
              );
            })}
          </section>

          {(analysis.missingProfiles.length > 0 || analysis.extraProfiles.length > 0 || analysis.duplicateNames.length > 0) && (
            <section className="v24-warning-panel">
              <h2>Profile validation</h2>
              {analysis.missingProfiles.length > 0 && <p><strong>Missing:</strong> {analysis.missingProfiles.map((player) => player.name).join(", ")}</p>}
              {analysis.extraProfiles.length > 0 && <p><strong>Extra:</strong> {analysis.extraProfiles.map((profile) => profile.name).join(", ")}</p>}
              {analysis.duplicateNames.length > 0 && <p><strong>Duplicates:</strong> {analysis.duplicateNames.join(", ")}</p>}
            </section>
          )}

          <section className="v24-table-section">
            <div className="v24-section-heading">
              <div><span>PERFORMANCE CHECK</span><h2>Tier calibration</h2></div>
              <p>The default view compares each player’s current settings period. Unchanged bots keep their earlier maps; changed settings are tracked separately.</p>
            </div>
            <div className="v24-filter-row">
              <select
                value={calibrationScope}
                onChange={(event) => setStore((previous) => ({ ...previous, calibrationScope: event.target.value }))}
                aria-label="Choose bot profile calibration window"
              >
                {(seasonStore?.seasons || []).map((season) => (
                  <option key={season.id} value={`season:${season.id}`}>{season.name}{season.id === activeSeasonId ? " (Current)" : ""}</option>
                ))}
                <option value="player">Current settings per player (preserves unchanged bots)</option>
                <option value="activation">Since whole-file activation</option>
                <option value="all">All-time (different profiles may be mixed)</option>
              </select>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search player or team…" aria-label="Search calibration players" />
              <select value={tierFilter} onChange={(event) => setTierFilter(event.target.value)} aria-label="Filter calibration tier">
                <option value="all">All tiers</option>
                {tierOrder.map((tier) => <option value={tier} key={tier}>{tier}</option>)}
              </select>
              <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} aria-label="Filter calibration role">
                <option value="all">Riflers + AWPers</option>
                <option value="Rifler">Riflers</option>
                <option value="AWPer">AWPers</option>
              </select>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter calibration status">
                <option value="all">All statuses</option>
                <option value="strong-over">Strongly overperforming</option>
                <option value="over">Overperforming</option>
                <option value="expected">Performing as expected</option>
                <option value="under">Underperforming</option>
                <option value="strong-under">Strongly underperforming</option>
                <option value="sample">Insufficient sample</option>
              </select>
            </div>

            <p className="tournament-draw-note-v24">{calibrationScope === "player" ? `${currentMapCount} player-map samples under current settings. ${Math.max(0,totalMapCount-currentMapCount)} older player-map samples are in previous periods or have unverified settings.` : `${calibrationMatches.length} maps in this calibration window.`} Status begins at 10 maps and is marked early until 15 maps.</p>

            <div className="v24-table-wrap">
              <table className="v24-table">
                <thead><tr><th>Player</th><th>Profile</th><th>Maps</th><th>Original rating</th><th>Adjusted</th><th>Tier average</th><th>Difference</th><th>Status</th></tr></thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr key={row.name}>
                      <td><strong>{row.displayName}</strong><small>{row.versionLabel || teamById.get(row.teamId) || row.name}</small></td>
                      <td>{row.tier} · {row.role}</td>
                      <td>{row.maps}<small>{row.calibrationPeriod?.startedAt ? `Since ${new Date(row.calibrationPeriod.startedAt).toLocaleDateString()}` : ""}</small></td>
                      <td>{row.rating == null ? "—" : row.rating.toFixed(2)}</td>
                      <td>{row.adjustedRating == null ? "—" : row.adjustedRating.toFixed(2)}</td>
                      <td>{row.tierAverage == null ? "—" : row.tierAverage.toFixed(2)}</td>
                      <td className={row.delta > 0 ? "v24-positive" : row.delta < 0 ? "v24-negative" : ""}>{signed(row.delta)}</td>
                      <td><span className={`v24-status-pill ${row.status.id}`}>{row.status.label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="v24-table-section">
            <button type="button" onClick={() => setShowPrevious(value => !value)}>{showPrevious ? "Hide" : "Show"} previous settings periods</button>
            {showPrevious && <>
              <p>Earlier results are preserved here. Maps without enough profile evidence stay unverified and are excluded from current tier averages.</p>
              {previousRows.length ? <div className="v24-table-wrap"><table className="v24-table">
                <thead><tr><th>Player</th><th>Previous settings</th><th>Period</th><th>Maps</th><th>Original rating</th><th>Adjusted</th></tr></thead>
                <tbody>{previousRows.filter(row => !search || row.name.includes(search.toLowerCase())).map(row => <tr key={row.id}>
                  <td>{playerDatabase.find(p=>p.name.toLowerCase()===row.name)?.displayName || row.name}</td><td>{row.tier} · {row.role}</td>
                  <td>{row.startedAt ? new Date(row.startedAt).toLocaleDateString() : "Unknown"} – {row.endedAt ? new Date(row.endedAt).toLocaleDateString() : "Archived"}</td>
                  <td>{row.maps}</td><td>{row.rating?.toFixed(2) || "—"}</td><td>{row.adjustedRating?.toFixed(2) || "—"}</td>
                </tr>)}</tbody></table></div> : <p>No previous settings periods recorded.</p>}
            </>}
          </section>
        </>
      )}
    </section>
  );
}

export default BotProfileCenterPage;
