import { AdminHead } from "../site/adminParts.jsx";
import { useMemo, useState } from "react";
import { renameCatalogTeamName } from "../data/eraRosterCatalog.js";
import {
  versionLabelFor,
  getPlayerCanonicalName,
  getPlayerDisplayName,
  makeUniqueInternalPlayerName,
} from "../utils/playerIdentity.js";

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

function parseTeamHeader(value) {
  const raw = String(value || "").trim();
  const bracketMatch = raw.match(/\[([^\]]+)\]\s*$/);
  const teamName = bracketMatch ? raw.slice(0, bracketMatch.index).trim() : raw;
  const yearMatch = teamName.match(/\b((?:19|20)\d{2})\b/);
  return {
    teamName,
    era: String(bracketMatch?.[1] || yearMatch?.[1] || "").trim(),
  };
}

function buildPreview(input, teamDatabase, playerDatabase) {
  const usedNames = new Set((playerDatabase || []).map((player) => norm(player.name)));
  const rows = [];

  String(input || "").split("\n").forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) {
      rows.push({ lineNumber: index + 1, valid: false, warning: "Missing : between the team and roster." });
      return;
    }

    const header = parseTeamHeader(line.slice(0, colonIndex));
    const playerNames = line.slice(colonIndex + 1).split(",").map((name) => name.trim()).filter(Boolean);
    if (!header.teamName) {
      rows.push({ lineNumber: index + 1, valid: false, warning: "Team name is missing." });
      return;
    }

    const wanted = [header.teamName, renameCatalogTeamName(header.teamName)].map(norm);
    const existingTeam = (teamDatabase || []).find((team) => wanted.includes(norm(team.name)));
    const teamName = existingTeam?.name || header.teamName;
    // A team of today has no year in its name, so it keeps the one it has on record.
    const era = header.era || existingTeam?.era || "";
    const existingRoster = existingTeam
      ? (playerDatabase || []).filter((player) => player.teamId === existingTeam.id)
      : [];
    const players = playerNames.map((displayName) => {
      const onTeam = existingRoster.find((player) =>
        norm(getPlayerDisplayName(player)) === norm(displayName) || norm(player.name) === norm(displayName)
      );
      if (onTeam) return { displayName, internalName: onTeam.name, kind: "existing" };

      const otherVersions = (playerDatabase || []).filter((player) =>
        norm(getPlayerCanonicalName(player)) === norm(displayName)
      );
      const internalName = makeUniqueInternalPlayerName(displayName, era || "era", teamName, usedNames);
      usedNames.add(norm(internalName));
      return { displayName, internalName, kind: otherVersions.length ? "version" : "new" };
    });

    const warnings = [];
    if (playerNames.length !== 5) warnings.push(`${playerNames.length} players instead of 5`);
    if (!era) warnings.push("no era/year found");
    if (new Set(playerNames.map(norm)).size !== playerNames.length) warnings.push("duplicate player on this line");
    rows.push({
      lineNumber: index + 1,
      valid: playerNames.length > 0,
      teamName,
      era,
      existingTeam,
      players,
      warnings,
    });
  });

  return rows;
}

function BulkAddPage({
  teamDatabase,
  setTeamDatabase,
  playerDatabase,
  setPlayerDatabase,
  setPage,
}) {
  const [bulkInput, setBulkInput] = useState("");
  const [message, setMessage] = useState("");
  const [conflictMode, setConflictMode] = useState("versions");
  const preview = useMemo(
    () => buildPreview(bulkInput, teamDatabase, playerDatabase),
    [bulkInput, teamDatabase, playerDatabase]
  );
  const validRows = preview.filter((row) => row.valid);
  const warningCount = preview.filter((row) => !row.valid || row.warnings?.length).length;
  const newVersionCount = validRows.flatMap((row) => row.players).filter((player) => player.kind === "version").length;
  const newPlayerCount = validRows.flatMap((row) => row.players).filter((player) => player.kind !== "existing").length;

  function handleBulkAdd() {
    const updatedTeams = structuredClone(teamDatabase);
    const updatedPlayers = structuredClone(playerDatabase);
    let teamsAdded = 0;
    let playersAdded = 0;
    let teamsSkipped = 0;
    const rosterNews = [];

    validRows.forEach((row) => {
      let team = updatedTeams.find((savedTeam) => norm(savedTeam.name) === norm(row.teamName));
      if (team && conflictMode === "skip") {
        teamsSkipped += 1;
        return;
      }
      if (!team) {
        team = { id: crypto.randomUUID(), name: row.teamName };
        updatedTeams.push(team);
        teamsAdded += 1;
      }
      team.era = row.era;

      const priorRoster = updatedPlayers.filter((player) => player.teamId === team.id);
      const retainedIds = new Set();
      row.players.forEach((planned) => {
        let player = priorRoster.find((candidate) =>
          norm(getPlayerDisplayName(candidate)) === norm(planned.displayName) ||
          norm(candidate.name) === norm(planned.internalName)
        );
        if (!player) {
          player = { id: crypto.randomUUID(), name: planned.internalName, teamId: team.id };
          updatedPlayers.push(player);
          playersAdded += 1;
        }
        player.teamId = team.id;
        player.statsTeamId = team.id;
        player.displayName = planned.displayName;
        player.canonicalName = planned.displayName;
        player.versionLabel = versionLabelFor(row.teamName, row.era);
        player.era = row.era;
        player.active = true;
        retainedIds.add(player.id);
      });

      if (conflictMode === "replace") {
        priorRoster.forEach((player) => {
          if (retainedIds.has(player.id)) return;
          player.statsTeamId = player.statsTeamId || player.teamId;
          player.teamId = "";
          player.active = false;
          player.archivedTeamName = team.name;
        });
      }
      rosterNews.push({
        id: `roster-${team.id}-${Date.now()}`,
        type: "roster-change",
        date: new Date().toISOString(),
        headline: `${team.name} confirms its lineup`,
        description: row.players.map((player) => player.displayName).join(", "),
        target: "team",
        teamName: team.name,
      });
    });

    setTeamDatabase(updatedTeams);
    setPlayerDatabase(updatedPlayers);
    try {
      const previousNews = JSON.parse(localStorage.getItem("csLegacyRosterNews") || "[]");
      localStorage.setItem("csLegacyRosterNews", JSON.stringify([...rosterNews, ...previousNews].slice(0, 100)));
    } catch { /* News history is optional; roster changes still succeed. */ }
    setMessage(`Added ${teamsAdded} teams and ${playersAdded} separate player profiles${teamsSkipped ? `; skipped ${teamsSkipped} existing teams` : ""}.`);
    setBulkInput("");
  }

  return (
    <section className="bulk-add-page">
      <AdminHead map="Inferno" title="Teams & Players" onBack={() => setPage("home")}>Add whole rosters without changing the players you already have.</AdminHead>

      <section className="bulk-add-section">
        <div className="bulk-add-section-heading"><span>FORMAT</span><h2>Era-aware roster format</h2></div>
        <div className="bulk-add-format-card">
          <span>Put the era in the team name or in brackets:</span>
          <code>BC.Game: s1mple, asap, Magisk, Senzu, mzinho</code>
          <small>The public site shows clean names. The generated bot/log name stays unique, such as s1mple_2026.</small>
        </div>
      </section>

      <section className="bulk-add-section">
        <div className="bulk-add-section-heading"><span>IMPORT</span><h2>Teams & Players</h2></div>
        <div className="bulk-add-editor-card">
          <div className="bulk-add-editor-top">
            <span>Paste one five-player roster per line</span>
            {bulkInput.trim() && <button type="button" className="bulk-add-clear-input" onClick={() => setBulkInput("")}>Clear</button>}
          </div>
          <textarea
            className="bulk-add-textarea"
            value={bulkInput}
            onChange={(event) => { setBulkInput(event.target.value); setMessage(""); }}
            placeholder={`FaZe 2022 [2022]: karrigan, Twistzz, broky, ropz, rain\nBC.Game: s1mple, asap, Magisk, Senzu, mzinho`}
          />
          <label className="bulk-add-conflict-mode">
            <span>When a team already exists</span>
            <select value={conflictMode} onChange={(event) => setConflictMode(event.target.value)}>
              <option value="versions">Keep roster and add missing versions</option>
              <option value="replace">Replace its active roster</option>
              <option value="skip">Skip the existing team</option>
            </select>
          </label>
        </div>
      </section>

      {preview.length > 0 && (
        <section className="bulk-add-section bulk-add-preview-section">
          <div className="bulk-add-section-heading"><span>PREVIEW</span><h2>Review before adding</h2></div>
          <div className="bulk-add-preview-summary">
            <div><strong>{validRows.length}</strong><span>Teams</span></div>
            <div><strong>{newPlayerCount}</strong><span>New profiles</span></div>
            <div><strong>{newVersionCount}</strong><span>New eras</span></div>
            <div className={warningCount ? "warning" : ""}><strong>{warningCount}</strong><span>Warnings</span></div>
          </div>
          <div className="bulk-add-preview-list">
            {preview.map((row) => (
              <article key={row.lineNumber} className={!row.valid || row.warnings?.length ? "has-warning" : ""}>
                {!row.valid ? (
                  <><strong>Line {row.lineNumber}</strong><span>{row.warning}</span></>
                ) : (
                  <>
                    <div><strong>{row.teamName}</strong><span>{row.existingTeam ? "Existing team" : "New team"} · {row.era || "Era missing"}</span></div>
                    <ul>
                      {row.players.map((player) => (
                        <li key={`${row.lineNumber}-${player.internalName}`}>
                          <span>{player.displayName}</span><code>{player.internalName}</code><small>{player.kind === "version" ? "NEW ERA" : player.kind.toUpperCase()}</small>
                        </li>
                      ))}
                    </ul>
                    {row.warnings?.length > 0 && <p>⚠ {row.warnings.join(" · ")}</p>}
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <button type="button" className="bulk-add-submit" onClick={handleBulkAdd} disabled={!validRows.length}>
        <span>Add Separate Era Profiles</span><span>›</span>
      </button>

      {message && <div className="bulk-add-success"><span>✓</span><div><strong>Import complete</strong><p>{message}</p></div></div>}

      <section className="bulk-add-database-summary">
        <div><strong>{teamDatabase.length}</strong><span>Saved Teams</span></div>
        <div><strong>{playerDatabase.filter((player) => player.active !== false).length}</strong><span>Active Players</span></div>
      </section>
    </section>
  );
}

export default BulkAddPage;
