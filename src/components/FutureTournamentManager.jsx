import { useMemo, useState } from "react";
import {
  FUTURE_EVENT_TYPES,
  FUTURE_TOURNAMENT_FORMATS,
  QUALIFICATION_METHODS,
  canLockTournamentField,
  createFutureTournament,
  canFinalizeAutomaticInvites,
  finalizeAutomaticInvites,
  qualificationFieldProgress,
  filledQualificationSlots,
  normalizeFutureTournament,
  replaceQualificationTeam,
  reserveQualificationSlots,
  reserveFutureTournamentQualification,
  setPredeterminedField,
  importCompletedTournamentQualification,
  updateFutureTournament,
  updateQualificationSlot,
} from "../utils/qualificationEngine.js";
import { TOURNAMENT_TIERS } from "../utils/tournamentTier.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { buildSeasonSnapshot } from "../utils/seasonEngine.js";

const futureFormatLabel = (format) => FUTURE_TOURNAMENT_FORMATS.find((item) => item.id === (format || ""))?.label || "Decide Later";

export default function FutureTournamentManager({ seasonStore, setSeasonStore, teamDatabase, matchHistory = [], tournamentHistory = [], powerRankingSnapshots = [], activeTournament = null, onConfigure }) {
  const alphabeticalTeams = useMemo(() => [...(teamDatabase || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })), [teamDatabase]);
  const [draft, setDraft] = useState({ name: "", tier: "A", seasonId: seasonStore?.activeSeasonId || "", fieldSize: 16, status: "Qualification Open", eventType: "Main Event", plannedFormat: "", fieldMode: "qualification" });
  const [error, setError] = useState("");
  const [plan, setPlan] = useState({});
  const events = seasonStore?.futureTournaments || [];
  const tier = TOURNAMENT_TIERS.find((item) => item.id === draft.tier);
  const fieldSizes = [4,8,16,32,64].filter((size) => size >= (tier?.minimumTeams || 4));
  const saveEvent = (nextEvent) => setSeasonStore((current) => ({ ...current, futureTournaments: (current.futureTournaments || []).map((event) => event.id === nextEvent.id ? nextEvent : event) }));

  const ratingRows = useMemo(() => calculateTeamElo(matchHistory).map((row, index) => ({ team: teamDatabase.find((team) => team.id === row.id) || teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: index + 1, score: row.elo })).filter((row) => row.team?.name), [matchHistory, teamDatabase]);
  const latestPower = useMemo(() => [...powerRankingSnapshots].sort((a,b) => (Date.parse(b.completedAt || "") || 0) - (Date.parse(a.completedAt || "") || 0))[0] || null, [powerRankingSnapshots]);
  const powerRows = useMemo(() => (latestPower?.rankings || []).map((row) => ({ team: teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: row.rank, score: row.powerScore })), [latestPower, teamDatabase]);

  const seasonSnapshotFor = (event) => {
    const season = (seasonStore?.seasons || []).find((item) => item.id === event.seasonId);
    if (!season) return null;
    return season.status === "Completed" && season.finalSnapshot ? season.finalSnapshot : buildSeasonSnapshot(season, tournamentHistory, matchHistory, seasonStore, activeTournament);
  };

  const seasonRowsFor = (event) => {
    const snapshot = seasonSnapshotFor(event);
    return (snapshot?.teams || []).map((row, index) => ({ team: teamDatabase.find((team) => team.id === row.id) || teamDatabase.find((team) => team.name === row.name) || { id: row.id || row.name, name: row.name }, rank: index + 1, score: row.points }));
  };

  const seasonMapCountsFor = (event) => {
    const snapshot = seasonSnapshotFor(event);
    const counts = {};
    (snapshot?.teams || []).forEach((row) => {
      const maps = Number(row.mapWins || 0) + Number(row.mapLosses || 0);
      if (row.id != null) counts[String(row.id)] = maps;
      counts[String(row.name || "").trim().toLowerCase()] = maps;
    });
    return counts;
  };

  const create = () => {
    if (!draft.name.trim()) return setError("Enter a tournament name.");
    try {
      const event = createFutureTournament(draft);
      setSeasonStore((current) => ({ ...current, futureTournaments: [...(current.futureTournaments || []), event] }));
      setDraft((current) => ({ ...current, name: "" })); setError("");
    } catch (problem) { setError(problem.message); }
  };

  const changeTier = (nextTier) => {
    const definition = TOURNAMENT_TIERS.find((item) => item.id === nextTier);
    setDraft((current) => ({ ...current, tier: nextTier, fieldSize: Math.max(current.fieldSize, definition?.minimumTeams || 4) }));
  };

  const editSlot = (event, slot, key, value) => {
    try {
      const team = key === "team" ? teamDatabase.find((candidate) => candidate.id === value) || null : undefined;
      if (slot.frozen && key === "team") {
        const reason = window.prompt(team ? "Reason for replacing this qualified team:" : "Reason for withdrawing this qualified team:");
        if (!reason) return;
        saveEvent(replaceQualificationTeam(event, slot.id, team, reason));
      } else saveEvent(updateQualificationSlot(event, slot.id, key === "team" ? { team } : { [key]: value }, "Admin slot edit"));
      setError("");
    } catch (problem) { setError(problem.message); }
  };

  const patchEvent = (event, patch) => {
    try { saveEvent(updateFutureTournament(event, patch)); setError(""); }
    catch (problem) { setError(problem.message); }
  };

  const reserve = (event) => {
    const state = plan[event.id] || { method: "Power Ranking invite", count: 1, source: "", sourceKind: "announced", sourceId: "", scope: "champion" };
    try {
      let next;
      if (state.method === "Tournament result") {
        if (!state.sourceId) throw new Error("Choose a source tournament.");
        if (state.sourceKind === "completed") {
          const sourceTournament = tournamentHistory.find((item) => item.id === state.sourceId);
          next = importCompletedTournamentQualification(event, sourceTournament, state.scope, true);
        } else {
          const sourceEvent = events.find((item) => item.id === state.sourceId);
          next = reserveFutureTournamentQualification(event, sourceEvent, state.scope);
        }
      } else if (state.method === "Wildcard") {
        const count = Math.max(1, Number(state.count) || 1);
        if (count > 8) throw new Error("Automatic wildcard draws support a maximum of 8 slots.");
        next = reserveQualificationSlots(event, "Wildcard", count, state.source || "Automatic bottom-8 least-maps draw");
      } else {
        next = reserveQualificationSlots(event, state.method, state.count, state.source);
      }
      saveEvent(next); setError("");
    } catch (problem) { setError(problem.message); }
  };

  const finalizeField = (event) => {
    try {
      const next = finalizeAutomaticInvites(event, {
        ratingRows,
        powerRows,
        seasonRows: seasonRowsFor(event),
        teamDatabase,
        mapCounts: seasonMapCountsFor(event),
        futureEvents: events,
        tournamentHistory,
      });
      saveEvent(next); setError("");
    } catch (problem) { setError(problem.message); }
  };

  return <section className="future-events-v261 future-events-v262">
    <div className="future-events-header-v261"><div><span>V26.5 · QUALIFICATION CIRCUIT</span><h2>Announced Future Tournaments</h2><p>Plan tournament-result routes first. Once every reserved result is decided, finalize ranking invites and automatic wildcards, then lock the completed field into the bracket builder.</p></div></div>
    <div className="future-event-create-v261 future-event-create-v262">
      <label className="future-event-name-v261"><span>Tournament Name</span><input placeholder="CS Legacy Masters S2" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
      <label><span>Event Type</span><select value={draft.eventType} onChange={(e) => setDraft({ ...draft, eventType: e.target.value })}>{FUTURE_EVENT_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
      <label><span>Field Type</span><select value={draft.fieldMode} onChange={(e) => setDraft({ ...draft, fieldMode: e.target.value })}><option value="qualification">Qualification Field</option><option value="predetermined">Predetermined Field</option></select></label>
      <label><span>Tournament Tier</span><select value={draft.tier} onChange={(e) => changeTier(e.target.value)}>{TOURNAMENT_TIERS.map((item) => <option key={item.id} value={item.id}>{item.label} — {item.subtitle}</option>)}</select></label>
      <label><span>Season</span><select value={draft.seasonId} onChange={(e) => setDraft({ ...draft, seasonId: e.target.value })}><option value="">No season</option>{(seasonStore?.seasons || []).map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}</select></label>
      <label><span>Field Size</span><select value={draft.fieldSize} onChange={(e) => { const fieldSize = Number(e.target.value); setDraft({ ...draft, fieldSize, plannedFormat: fieldSize < 8 && draft.plannedFormat === "groups-playoffs" ? "" : draft.plannedFormat }); }}>{fieldSizes.map((size) => <option key={size} value={size}>{size} Teams</option>)}</select></label>
      <label><span>Format</span><select value={draft.plannedFormat} onChange={(e) => setDraft({ ...draft, plannedFormat: e.target.value })}>{FUTURE_TOURNAMENT_FORMATS.filter((item) => item.id !== "groups-playoffs" || draft.fieldSize >= 8).map((item) => <option key={item.id || "later"} value={item.id}>{item.label}</option>)}</select></label>
      <label><span>Status</span><select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option>Announced</option><option>Qualification Open</option></select></label>
      <div className="future-event-create-action-v261"><button type="button" onClick={create}>Announce Tournament</button></div>
    </div>
    <p className="future-event-helper-v261">{draft.tier === "S" || draft.tier === "A" ? "S/A events require at least 16 teams." : `${draft.tier}-Tier events can use fields of 4 teams or larger.`} Format is optional and can be changed after announcement, including after field lock, until the tournament is generated. Qualification slots stay separate from the bracket until field lock.</p>
    {error && <p className="future-event-error-v261">{error}</p>}
    <div className="future-event-list-v261">{events.map((rawEvent) => { const event = normalizeFutureTournament(rawEvent); const filled = filledQualificationSlots(event).length; const eventPlan = plan[event.id] || { method: "Power Ranking invite", count: 1, source: "", sourceKind: "announced", sourceId: "", scope: "champion" }; return <details key={event.id} className={`future-event-card-v261 ${event.status === "Cancelled" ? "cancelled-v262" : ""}`}>
      <summary><span><b>{event.name}</b><small>{event.eventType} · {event.tier}-Tier · {futureFormatLabel(event.plannedFormat)} · {(seasonStore?.seasons || []).find((season) => season.id === event.seasonId)?.name || "Unassigned"}</small></span><strong>{filled}/{event.fieldSize} · {event.status}</strong></summary>
      <div className="future-event-meta-v262">
        <label><span>Name</span><input defaultValue={event.name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== event.name && patchEvent(event, { name: e.target.value.trim() })} /></label>
        <label><span>Type</span><select value={event.eventType} onChange={(e) => patchEvent(event, { eventType: e.target.value })}>{FUTURE_EVENT_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label><span>Field Type</span><select value={event.fieldMode} onChange={(e) => patchEvent(event, { fieldMode: e.target.value })}><option value="qualification">Qualification</option><option value="predetermined">Predetermined</option></select></label>
        <label><span>Tier</span><select value={event.tier} onChange={(e) => { const nextTier = e.target.value; const min = TOURNAMENT_TIERS.find((item) => item.id === nextTier)?.minimumTeams || 4; patchEvent(event, { tier: nextTier, fieldSize: Math.max(event.fieldSize, min) }); }}>{TOURNAMENT_TIERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label><span>Season</span><select value={event.seasonId || ""} onChange={(e) => patchEvent(event, { seasonId: e.target.value || null })}><option value="">No season</option>{(seasonStore?.seasons || []).map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}</select></label>
        <label><span>Field Size</span><select value={event.fieldSize} onChange={(e) => { const fieldSize = Number(e.target.value); patchEvent(event, { fieldSize, plannedFormat: fieldSize < 8 && event.plannedFormat === "groups-playoffs" ? "" : event.plannedFormat }); }}>{[4,8,16,32,64].filter((size) => size >= (TOURNAMENT_TIERS.find((item) => item.id === event.tier)?.minimumTeams || 4)).map((size) => <option key={size} value={size}>{size} Teams</option>)}</select></label>
        <label><span>Format</span><select value={event.plannedFormat || ""} disabled={event.status === "Cancelled"} onChange={(e) => patchEvent(event, { plannedFormat: e.target.value })}>{FUTURE_TOURNAMENT_FORMATS.filter((item) => item.id !== "groups-playoffs" || event.fieldSize >= 8).map((item) => <option key={item.id || "later"} value={item.id}>{item.label}</option>)}</select></label>
        <label><span>Status</span><select value={event.status} onChange={(e) => patchEvent(event, { status: e.target.value })}><option>Announced</option><option>Qualification Open</option><option>Cancelled</option>{event.status === "Field Locked" && <option>Field Locked</option>}</select></label>
      </div>
      {event.issues?.length > 0 && <div className="qualification-issues-v261"><b>Qualification needs attention</b>{event.issues.slice().reverse().map((issue) => <p key={issue.id}>{issue.message}</p>)}</div>}
      {event.status !== "Cancelled" && event.fieldMode === "predetermined" && <div className="predetermined-field-v264">
        <div className="qualification-builder-heading-v263"><div><span>PREDETERMINED FIELD</span><b>Select the teams playing this tournament</b></div><small>{filled}/{event.fieldSize} selected. These teams do not need qualification routes.</small></div>
        <div className="predetermined-team-grid-v264">{Array.from({ length: event.fieldSize }, (_, index) => { const slot = event.slots[index]; return <label key={slot.id}><span>#{index + 1}</span><select value={slot.team?.id || ""} onChange={(e) => { try { const currentTeams = event.slots.map((item) => item.team ? teamDatabase.find((team) => team.id === item.team.id) || teamDatabase.find((team) => team.name === item.team.name) : null); const chosen = e.target.value ? teamDatabase.find((team) => team.id === e.target.value) : null; currentTeams[index] = chosen; if (chosen && currentTeams.filter((team) => team?.id === chosen.id).length > 1) throw new Error(`${chosen.name} is already in this field.`); saveEvent(setPredeterminedField(event, currentTeams)); setError(""); } catch (problem) { setError(problem.message); } }}><option value="">Choose team...</option>{alphabeticalTeams.filter((team) => !event.slots.some((other, otherIndex) => otherIndex !== index && other.team?.id === team.id)).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>; })}</div>
      </div>}
      {event.status !== "Cancelled" && event.fieldMode !== "predetermined" && <div className="qualification-builder-v263">
        <div className="qualification-builder-heading-v263"><div><span>QUALIFICATION ROUTES</span><b>Add a route</b></div><small>Reserved routes never overwrite each other. Tournament sources can be selected from announced or completed events.</small></div>
        <div className="qualification-builder-controls-v263">
          <label><span>Method</span><select value={eventPlan.method} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, method: e.target.value } }))}>{QUALIFICATION_METHODS.map((method) => <option key={method}>{method}</option>)}</select></label>
          {eventPlan.method === "Tournament result" ? <>
            <label><span>Source type</span><select value={eventPlan.sourceKind || "announced"} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, sourceKind: e.target.value, sourceId: "" } }))}><option value="announced">Announced tournament</option><option value="completed">Completed tournament</option></select></label>
            <label className="qualification-source-v263"><span>Source tournament</span><select value={eventPlan.sourceId || ""} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, sourceId: e.target.value } }))}><option value="">Choose tournament...</option>{(eventPlan.sourceKind === "completed" ? tournamentHistory : events.filter((candidate) => candidate.id !== event.id && candidate.status !== "Cancelled")).map((source) => <option key={source.id} value={source.id}>{source.name} · {source.tier || "?"}-Tier</option>)}</select></label>
            <label><span>Result</span><select value={eventPlan.scope || "champion"} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, scope: e.target.value } }))}><option value="champion">Champion · 1 slot</option><option value="top2">Top 2 · 2 slots</option><option value="top4">Top 4 · 4 slots</option><option value="top8">Top 8 · 8 slots</option></select></label>
          </> : <>
            <label><span>Slots</span><input type="number" min="1" max={eventPlan.method === "Wildcard" ? Math.min(8, event.fieldSize) : event.fieldSize} value={eventPlan.count} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, count: Number(e.target.value) } }))} /></label>
            <label className="qualification-source-v263"><span>Label / reason</span><input placeholder={eventPlan.method === "Wildcard" ? "Automatic bottom-8 least-maps draw" : "Optional"} value={eventPlan.source} onChange={(e) => setPlan((current) => ({ ...current, [event.id]: { ...eventPlan, source: e.target.value } }))} /></label>
          </>}
          <button type="button" onClick={() => reserve(event)}>{eventPlan.method === "Tournament result" && eventPlan.sourceKind === "completed" ? "Import Results" : "Add Route"}</button>
        </div>
        {eventPlan.method === "Wildcard" && <p className="automatic-wildcard-help-v265">Wildcards are not drawn now. After tournament-result, Team Rating, Power Ranking, and Season Standings spots are resolved, the tracker randomly selects the requested number of wildcards from the 8 remaining eligible teams with the fewest maps played in this season.</p>}
      </div>}
      {event.fieldMode !== "predetermined" && event.status !== "Cancelled" && (() => {
        const progress = qualificationFieldProgress(event);
        const ready = canFinalizeAutomaticInvites(event);
        const hasAutomaticRoutes = progress.automaticTotal > 0;
        const latestDraw = [...(event.audit || [])].reverse().find((entry) => entry.action === "Automatic wildcard draw");
        if (!hasAutomaticRoutes && progress.unreserved > 0) return null;
        return <div className={`automatic-finalize-v265 ${ready ? "ready" : "waiting"}`}>
          <div><span>AUTOMATIC FIELD FINALIZATION</span><b>{progress.tournamentResultsFilled}/{progress.tournamentResultsTotal} tournament-result spots filled</b><small>{progress.unreserved > 0 ? `${progress.unreserved} field slots still need a route.` : progress.tournamentResultsPending > 0 ? `Waiting for ${progress.tournamentResultsPending} tournament-result spot${progress.tournamentResultsPending === 1 ? "" : "s"}. Ranking and wildcard calculations stay locked until those results are final.` : progress.automaticPending > 0 ? `${progress.automaticPending} automatic invite spots are ready to calculate in priority order: Team Rating → Power Ranking → Season Standings → Wildcard.` : "All automatic invite spots are filled."}</small></div>
          {progress.automaticPending > 0 && <button type="button" disabled={!ready} onClick={() => finalizeField(event)}>Finalize Remaining Field</button>}
          {latestDraw && <details><summary>Latest wildcard draw · {latestDraw.winners?.length || 0} selected</summary><p>Bottom-8 pool: {(latestDraw.pool || []).map((row) => `${row.name} (${row.maps} maps)`).join(" · ")}</p><p>Selected: {(latestDraw.winners || []).map((row) => row.name).join(", ")}</p></details>}
        </div>;
      })()}
      {event.fieldMode !== "predetermined" && <div className="qualification-route-summary-v263">{(() => {
        const groups = [];
        event.slots.forEach((slot) => {
          const unreserved = !slot.team && slot.method === "Wildcard" && !slot.source && !slot.sourceTournamentId && !slot.sourceFutureEventId;
          const key = unreserved ? "unreserved" : `${slot.method}|${slot.sourceFutureEventId || slot.sourceTournamentId || slot.source || ""}`;
          let group = groups.find((item) => item.key === key);
          if (!group) { group = { key, method: unreserved ? "Unreserved" : slot.method, source: unreserved ? "Available for a new route" : (slot.sourceTournamentName || slot.source || ""), total: 0, filled: 0 }; groups.push(group); }
          group.total += 1; if (slot.team) group.filled += 1;
        });
        return groups.map((group) => <article key={group.key} className={group.method === "Unreserved" ? "unreserved-v263" : ""}><span>{group.method}</span><b>{group.total} slot{group.total === 1 ? "" : "s"}</b><small>{group.source || "Reserved route"}</small><em>{group.filled}/{group.total} filled</em></article>);
      })()}</div>}
      {event.fieldMode !== "predetermined" && <details className="qualification-slot-editor-v263"><summary>Advanced slot editor · {event.fieldSize} slots</summary><div className="qualification-slots-v261">{event.slots.map((slot) => <div className={`qualification-slot-v261 ${slot.team ? "filled" : ""}`} key={slot.id}>
        <b>#{slot.position}</b>
        <select aria-label={`Team for slot ${slot.position}`} value={slot.team?.id || ""} disabled={event.status === "Cancelled"} onChange={(e) => editSlot(event, slot, "team", e.target.value)}><option value="">Empty slot</option>{alphabeticalTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
        <select value={slot.method} disabled={event.status === "Cancelled" || slot.frozen} onChange={(e) => editSlot(event, slot, "method", e.target.value)}>{QUALIFICATION_METHODS.map((method) => <option key={method}>{method}</option>)}</select>
        <input placeholder="Source / reason" value={slot.source} disabled={event.status === "Cancelled" || slot.frozen} onChange={(e) => editSlot(event, slot, "source", e.target.value)} />
        {slot.rankingPosition && <span className="qualification-rank-v262">#{slot.rankingPosition}</span>}
        {slot.frozen && <span title="Earned qualification">🔒</span>}
      </div>)}</div></details>}
      {event.status !== "Cancelled" && <div className="future-event-actions-v261"><button type="button" disabled={!canLockTournamentField(event)} onClick={() => onConfigure(event)}>Lock Field & Configure Bracket</button><small>{canLockTournamentField(event) ? "All slots contain unique teams and the field is ready." : `${event.fieldSize - filled} slots still need teams. Reserved slots do not count as filled until a team is actually awarded.`}</small></div>}
      {event.audit.length > 0 && <details className="qualification-audit-v261"><summary>Audit history ({event.audit.length})</summary>{event.audit.slice().reverse().map((entry) => <p key={entry.id}><b>{entry.action}</b> · {entry.reason || entry.resolution || new Date(entry.at).toLocaleString()}</p>)}</details>}
    </details>; })}</div>
  </section>;
}
