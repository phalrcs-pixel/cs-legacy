import { getTournamentTier, getTournamentPlacement } from "./tournamentTier.js";
const norm = (value) => String(value || "").trim().toLowerCase();
const uid = (prefix) => globalThis.crypto?.randomUUID?.() || `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const QUALIFICATION_METHODS = Object.freeze([
  "Tournament result", "Team Rating invite", "Power Ranking invite",
  "Season Standings invite", "Direct invite", "Wildcard", "Qualifier",
]);

export const FUTURE_EVENT_TYPES = Object.freeze([
  "Main Event", "Open Qualifier", "Closed Qualifier", "Last Chance Qualifier",
]);

export const FUTURE_TOURNAMENT_FORMATS = Object.freeze([
  { id: "", label: "Decide Later" },
  { id: "single-elimination", label: "Single Elimination" },
  { id: "double-elimination", label: "Double Elimination" },
  { id: "groups-playoffs", label: "Groups + Playoffs" },
  { id: "swiss", label: "Swiss + Playoffs" },
]);

const FUTURE_TOURNAMENT_FORMAT_IDS = new Set(FUTURE_TOURNAMENT_FORMATS.map((item) => item.id));

// These need a stage before the playoffs, so at least eight teams.
export const needsEightTeams = (format) => format === "groups-playoffs" || format === "swiss";
const checkFormatSize = ({ plannedFormat, fieldSize }) => {
  if (needsEightTeams(plannedFormat) && fieldSize < 8) throw new Error(`${plannedFormat === "swiss" ? "Swiss" : "Groups"} + Playoffs requires at least 8 teams.`);
};

export const QUALIFICATION_SCOPES = Object.freeze([
  { id: "champion", label: "Champion", slots: 1 },
  { id: "top2", label: "Top 2", slots: 2 },
  { id: "top4", label: "Top 4", slots: 4 },
  { id: "top8", label: "Top 8", slots: 8 },
]);

export function normalizeQualificationSlot(slot = {}, index = 0) {
  return {
    id: slot.id || uid(`slot-${index + 1}`),
    position: index + 1,
    team: slot.team?.name ? { id: slot.team.id || norm(slot.team.name), name: slot.team.name } : null,
    method: QUALIFICATION_METHODS.includes(slot.method) ? slot.method : "Wildcard",
    source: String(slot.source || ""),
    sourceTournamentId: slot.sourceTournamentId || null,
    sourceFutureEventId: slot.sourceFutureEventId || null,
    sourceTournamentName: slot.sourceTournamentName || null,
    sourceTournamentTier: slot.sourceTournamentTier || null,
    sourcePlacement: slot.sourcePlacement || null,
    rankingPosition: Number(slot.rankingPosition) || null,
    earnedAt: slot.earnedAt || null,
    note: String(slot.note || ""),
    frozen: Boolean(slot.frozen),
  };
}

export function normalizeFutureTournament(event = {}) {
  const fieldSize = Math.max(4, Math.min(64, Number(event.fieldSize) || 16));
  const existing = Array.isArray(event.slots) ? event.slots : [];
  return {
    id: event.id || uid("future-event"),
    name: String(event.name || "Upcoming Tournament").trim(),
    tier: ["S", "A", "B", "C"].includes(event.tier) ? event.tier : "B",
    seasonId: event.seasonId || null,
    fieldSize,
    eventType: FUTURE_EVENT_TYPES.includes(event.eventType) ? event.eventType : "Main Event",
    fieldMode: ["qualification", "predetermined"].includes(event.fieldMode) ? event.fieldMode : "qualification",
    plannedFormat: FUTURE_TOURNAMENT_FORMAT_IDS.has(event.plannedFormat || "") ? (event.plannedFormat || "") : "",
    status: ["Announced", "Qualification Open", "Field Locked", "Cancelled"].includes(event.status) ? event.status : "Qualification Open",
    createdAt: event.createdAt || new Date().toISOString(),
    slots: Array.from({ length: fieldSize }, (_, index) => normalizeQualificationSlot(existing[index], index)),
    audit: Array.isArray(event.audit) ? event.audit : [],
    issues: Array.isArray(event.issues) ? event.issues : [],
    eligibility: event.eligibility ? { ...event.eligibility } : null,
  };
}

export function createFutureTournament(input) {
  const normalized = normalizeFutureTournament({ ...input, id: uid("future-event"), createdAt: new Date().toISOString() });
  const minimumTeams = getTournamentTier({ tier: normalized.tier }).minimumTeams;
  checkFormatSize(normalized);
  if (normalized.fieldSize < minimumTeams) throw new Error(`${normalized.tier}-Tier tournaments require at least ${minimumTeams} teams.`);
  return normalized;
}

export function updateFutureTournament(event, update = {}) {
  const previous = normalizeFutureTournament(event);
  const candidate = normalizeFutureTournament({ ...previous, ...update, slots: previous.slots });
  const minimumTeams = getTournamentTier({ tier: candidate.tier }).minimumTeams;
  checkFormatSize(candidate);
  if (candidate.fieldSize < minimumTeams) throw new Error(`${candidate.tier}-Tier tournaments require at least ${minimumTeams} teams.`);
  if (candidate.fieldSize !== previous.fieldSize) {
    if (previous.slots.some((slot) => slot.team) && candidate.fieldSize < previous.fieldSize) throw new Error("Remove filled qualification slots before shrinking the field.");
    candidate.slots = Array.from({ length: candidate.fieldSize }, (_, index) => normalizeQualificationSlot(previous.slots[index], index));
  }
  candidate.audit = [...previous.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Future event edited", before: { name: previous.name, tier: previous.tier, seasonId: previous.seasonId, fieldSize: previous.fieldSize, eventType: previous.eventType, fieldMode: previous.fieldMode, plannedFormat: previous.plannedFormat, status: previous.status }, after: { name: candidate.name, tier: candidate.tier, seasonId: candidate.seasonId, fieldSize: candidate.fieldSize, eventType: candidate.eventType, fieldMode: candidate.fieldMode, plannedFormat: candidate.plannedFormat, status: candidate.status } }];
  return candidate;
}

export function filledQualificationSlots(event) { return normalizeFutureTournament(event).slots.filter((slot) => slot.team); }
export function setPredeterminedField(event, teams = []) {
  const normalized = normalizeFutureTournament(event);
  if (teams.length > normalized.fieldSize) throw new Error(`This field only has ${normalized.fieldSize} spots.`);
  const seen = new Set();
  for (const team of teams.filter(Boolean)) {
    const key = team?.id || norm(team?.name);
    if (!key || seen.has(key)) throw new Error("Predetermined field contains a duplicate or invalid team.");
    seen.add(key);
  }
  const slots = normalized.slots.map((slot, index) => normalizeQualificationSlot({
    ...slot,
    team: teams[index] || null,
    method: teams[index] ? "Direct invite" : "Wildcard",
    source: teams[index] ? "Predetermined field" : "",
    sourceTournamentId: null, sourceFutureEventId: null, sourceTournamentName: null, sourceTournamentTier: null, sourcePlacement: null, rankingPosition: null,
    earnedAt: teams[index] ? new Date().toISOString() : null, frozen: false,
  }, index));
  return { ...normalized, fieldMode: "predetermined", slots, audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Predetermined field updated", count: teams.length }] };
}


function sameTeam(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id) return String(a.id) === String(b.id);
  return norm(a.name) === norm(b.name);
}

export function updateQualificationSlot(event, slotId, update, reason = "Slot updated") {
  const normalized = normalizeFutureTournament(event);
  const target = normalized.slots.find((slot) => slot.id === slotId);
  if (!target) throw new Error("Qualification slot was not found.");
  if (target.frozen) throw new Error("This earned qualification is frozen. Use a replacement override.");
  const nextTeam = update.team === undefined ? target.team : update.team;
  if (nextTeam && normalized.slots.some((slot) => slot.id !== slotId && sameTeam(slot.team, nextTeam))) {
    throw new Error(`${nextTeam.name} already occupies a qualification slot.`);
  }
  const nextSlot = normalizeQualificationSlot({ ...target, ...update, team: nextTeam, earnedAt: nextTeam ? (update.earnedAt || target.earnedAt || new Date().toISOString()) : null }, target.position - 1);
  return {
    ...normalized,
    slots: normalized.slots.map((slot) => slot.id === slotId ? nextSlot : slot),
    audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), slotId, action: reason, before: target, after: nextSlot }],
  };
}

export function replaceQualificationTeam(event, slotId, team, reason) {
  if (!String(reason || "").trim()) throw new Error("A replacement or withdrawal requires a reason.");
  const normalized = normalizeFutureTournament(event);
  const target = normalized.slots.find((slot) => slot.id === slotId);
  if (!target) throw new Error("Qualification slot was not found.");
  if (team && normalized.slots.some((slot) => slot.id !== slotId && sameTeam(slot.team, team))) throw new Error(`${team.name} already occupies a qualification slot.`);
  const replacement = normalizeQualificationSlot({ ...target, team, method: team ? "Wildcard" : target.method, source: team ? "Admin replacement" : target.source, note: String(reason).trim(), frozen: Boolean(team), earnedAt: team ? new Date().toISOString() : null }, target.position - 1);
  return { ...normalized, slots: normalized.slots.map((slot) => slot.id === slotId ? replacement : slot), audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), slotId, action: team ? "Replacement" : "Withdrawal", reason: String(reason).trim(), before: target, after: replacement }] };
}

export function reserveTournamentSourceSlots(event, tournament, count = 1, source = "") {
  let normalized = normalizeFutureTournament(event);
  const requested = Math.max(1, Number(count) || 1);
  const planned = tournament?.futureEventId
    ? normalized.slots.filter((slot) => !slot.team && !slot.frozen && slot.method === "Tournament result" && slot.sourceFutureEventId === tournament.futureEventId)
    : [];
  const candidates = [
    ...planned,
    ...normalized.slots.filter((slot) => !slot.team && !slot.frozen && slot.method === "Tournament result" && !slot.sourceTournamentId && !slot.sourceFutureEventId),
    ...normalized.slots.filter((slot) => !slot.team && !slot.frozen && slot.method === "Wildcard" && !slot.sourceTournamentId && !slot.sourceFutureEventId && !slot.source),
  ].filter((slot, index, list) => list.findIndex((item) => item.id === slot.id) === index).slice(0, requested);
  const ids = new Set(candidates.map((slot) => slot.id));
  return {
    ...normalized,
    issues: candidates.length < requested ? [...normalized.issues, { id: uid("qualification-issue"), at: new Date().toISOString(), outcome: "Insufficient reserved slots", message: `${tournament?.name || "Tournament"} is configured to award ${requested} qualification slots, but only ${candidates.length} target slots are currently open.`, sourceTournamentId: tournament?.id || null }] : normalized.issues,
    slots: normalized.slots.map((slot) => ids.has(slot.id) ? normalizeQualificationSlot({
      ...slot, method: "Tournament result", source: source || `${tournament?.name || "Tournament"} qualification`,
      sourceTournamentId: tournament?.id || null, sourceFutureEventId: tournament?.futureEventId || slot.sourceFutureEventId || null, sourceTournamentName: tournament?.name || null, sourceTournamentTier: tournament?.tier || null,
    }, slot.position - 1) : slot),
    audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Tournament qualification slots reserved", sourceTournamentId: tournament?.id || null, sourceTournamentName: tournament?.name || null, count: requested }],
  };
}

export function isUnreservedQualificationSlot(slot) {
  return !slot.team && !slot.frozen && slot.method === "Wildcard" && !slot.source && !slot.sourceTournamentId && !slot.sourceFutureEventId && !slot.rankingPosition;
}

export function reserveQualificationSlots(event, method, count, source = "", metadata = {}) {
  let normalized = normalizeFutureTournament(event);
  const requested = Math.max(0, Number(count) || 0);
  const open = normalized.slots.filter(isUnreservedQualificationSlot).slice(0, requested);
  if (!open.length) throw new Error("No unreserved field slots are available. Existing qualification routes were left unchanged.");
  if (open.length < requested) throw new Error(`Only ${open.length} unreserved field slot${open.length === 1 ? " is" : "s are"} available. Existing qualification routes were left unchanged.`);
  const ids = new Set(open.map((slot) => slot.id));
  normalized = {
    ...normalized,
    slots: normalized.slots.map((slot) => ids.has(slot.id) ? normalizeQualificationSlot({ ...slot, method, source, ...metadata }, slot.position - 1) : slot),
    audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Qualification slots reserved", method, count: open.length, source, sourceFutureEventId: metadata.sourceFutureEventId || null }],
  };
  return normalized;
}

export function reserveFutureTournamentQualification(event, sourceEvent, scope = "champion") {
  const definition = QUALIFICATION_SCOPES.find((item) => item.id === scope) || QUALIFICATION_SCOPES[0];
  if (!sourceEvent?.id) throw new Error("Choose an announced source tournament.");
  if (sourceEvent.id === event.id) throw new Error("A tournament cannot qualify teams into itself.");
  return reserveQualificationSlots(event, "Tournament result", definition.slots, `${sourceEvent.name} · ${definition.label}`, {
    sourceFutureEventId: sourceEvent.id,
    sourceTournamentName: sourceEvent.name || null,
    sourceTournamentTier: sourceEvent.tier || null,
    sourcePlacement: definition.label,
  });
}

export function importCompletedTournamentQualification(event, tournament, scope = "champion", allowPassDown = true) {
  const definition = QUALIFICATION_SCOPES.find((item) => item.id === scope) || QUALIFICATION_SCOPES[0];
  if (!tournament?.id) throw new Error("Choose a completed tournament.");
  let reserved = reserveQualificationSlots(event, "Tournament result", definition.slots, `${tournament.name} · ${definition.label}`, {
    sourceTournamentId: tournament.id,
    sourceTournamentName: tournament.name || null,
    sourceTournamentTier: tournament.tier || null,
    sourcePlacement: definition.label,
  });
  return awardTournamentQualifications(reserved, tournament, { scope: definition.id, slotsAwarded: definition.slots, allowPassDown }).event;
}

export function fillRankingInvites(event, method, rankedTeams = []) {
  if (!["Team Rating invite", "Power Ranking invite", "Season Standings invite"].includes(method)) throw new Error("Choose a ranking invitation method.");
  let normalized = normalizeFutureTournament(event);
  const targetSlots = normalized.slots.filter((slot) => !slot.team && slot.method === method);
  if (!targetSlots.length) throw new Error(`Reserve at least one ${method} slot first.`);
  const already = normalized.slots.filter((slot) => slot.team).map((slot) => slot.team);
  const candidates = rankedTeams.filter((row) => row?.team?.name && !already.some((team) => sameTeam(team, row.team)));
  if (!candidates.length) throw new Error(`No eligible teams are available for ${method}.`);
  targetSlots.forEach((slot, index) => {
    const candidate = candidates[index];
    if (!candidate) return;
    normalized = updateQualificationSlot(normalized, slot.id, {
      team: candidate.team,
      method,
      source: `${method.replace(" invite", "")} #${candidate.rank}`,
      rankingPosition: candidate.rank,
      earnedAt: new Date().toISOString(),
      frozen: true,
    }, "Automatic ranking invitation");
  });
  if (candidates.length < targetSlots.length) {
    normalized = { ...normalized, issues: [...normalized.issues, { id: uid("qualification-issue"), at: new Date().toISOString(), outcome: "Ranking invites incomplete", message: `${method} filled ${candidates.length} of ${targetSlots.length} reserved slots because no additional eligible ranked teams were available.` }] };
  }
  return normalized;
}

const placementRank = (placement) => {
  const text = norm(placement);
  if (text === "champion") return 1;
  if (text.includes("runner")) return 2;
  if (text.includes("semi") || text.includes("top 4") || text === "3rd-4th" || text === "3rd" || text === "4th") return 4;
  if (text.includes("quarter") || text.includes("top 8") || text === "5th-8th") return 8;
  return 999;
};

export function getQualificationRecipients(tournament, scope = "champion") {
  const limit = QUALIFICATION_SCOPES.find((item) => item.id === scope)?.slots || 1;
  return (tournament?.teams || [])
    .filter((team) => team?.name)
    .map((team) => ({ team, placement: getTournamentPlacement(tournament, team.name) }))
    .filter((entry) => placementRank(entry.placement) <= limit)
    .sort((a, b) => placementRank(a.placement) - placementRank(b.placement) || String(a.team.name).localeCompare(String(b.team.name)))
    .slice(0, limit);
}

function qualificationIssue(event, tournament, outcome, message) {
  return { ...event, issues: [...event.issues, { id: uid("qualification-issue"), at: new Date().toISOString(), outcome, message, sourceTournamentId: tournament?.id || null }] };
}

export function awardTournamentQualifications(event, tournament, { scope = "champion", slotsAwarded = null, allowPassDown = false } = {}) {
  let normalized = normalizeFutureTournament(event);
  const requested = Math.max(1, Number(slotsAwarded) || QUALIFICATION_SCOPES.find((item) => item.id === scope)?.slots || 1);
  if(normalized.slots.filter(slot=>slot.team && slot.sourceTournamentId===tournament.id).length>=requested)return {event:normalized,outcomes:['Already awarded'],outcome:'Already awarded'};
  let recipients = getQualificationRecipients(tournament, scope).slice(0, requested);
  if (!recipients.length && tournament?.champion?.name) recipients = [{ team: tournament.champion, placement: "Champion" }];
  const outcomes = [];
  // Decided once: places filled by this loop must not look like reserved ones.
  const isOwnSlot = slot=>slot.sourceTournamentId===tournament.id || (tournament.futureEventId && slot.sourceFutureEventId===tournament.futureEventId) || (slot.method==='Tournament result' && slot.sourceTournamentName===tournament.name);
  const hasReservedSlots = normalized.slots.some(isOwnSlot);
  const allPlacements = (tournament?.teams || []).filter((team) => team?.name).map((team) => ({ team, placement: getTournamentPlacement(tournament, team.name) })).sort((a,b) => placementRank(a.placement)-placementRank(b.placement));

  for (let index = 0; index < requested; index += 1) {
    if(normalized.slots.filter(slot=>slot.team && slot.sourceTournamentId===tournament.id).length>=requested)break;
    let recipient = recipients[index] || null;
    if (!recipient) {
      normalized = qualificationIssue(normalized, tournament, "No eligible team", `${tournament?.name || "Tournament"} did not produce enough eligible qualification recipients.`);
      outcomes.push("No eligible team");
      continue;
    }
    if (normalized.slots.some((slot) => slot.sourceTournamentId === tournament.id && sameTeam(slot.team, recipient.team))) {
      outcomes.push("Already awarded");
      continue;
    }
    if (normalized.slots.some((slot) => sameTeam(slot.team, recipient.team))) {
      if (!allowPassDown) {
        normalized = { ...normalized, audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Duplicate qualification", team: recipient.team.name, sourceTournamentId: tournament.id, resolution: "Slot remains open for reassignment" }] };
        outcomes.push("Duplicate");
        continue;
      }
      const next = allPlacements.find((candidate) => !recipients.some((chosen) => sameTeam(chosen.team, candidate.team)) && !normalized.slots.some((slot) => sameTeam(slot.team, candidate.team)));
      if (!next) {
        normalized = qualificationIssue(normalized, tournament, "Pass-down unresolved", `${tournament.name} requires a pass-down, but no eligible team is available.`);
        outcomes.push("Pass-down unresolved");
        continue;
      }
      normalized = { ...normalized, audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Qualification passed down", sourceTournamentId: tournament.id, fromTeam: recipient.team.name, toTeam: next.team.name, resolution: `${recipient.team.name} was already qualified` }] };
      recipient = next;
    }
    const slot = hasReservedSlots ? normalized.slots.find(slot=>isOwnSlot(slot) && !slot.team) : normalized.slots.find(candidate=>!candidate.team && candidate.method==='Tournament result' && !candidate.sourceTournamentId && !candidate.sourceFutureEventId) || normalized.slots.find(isUnreservedQualificationSlot);
    if (!slot) {
      normalized = qualificationIssue(normalized, tournament, "Field full", `${recipient.team.name} earned qualification through ${tournament.name}, but the target field is already full.`);
      outcomes.push("Field full");
      continue;
    }
    normalized = updateQualificationSlot(normalized, slot.id, {
      team: recipient.team,
      method: "Tournament result",
      source: `${tournament.name} ${recipient.placement || "Qualifier"}`,
      sourceTournamentId: tournament.id,
      sourceTournamentName: tournament.name || null,
      sourceTournamentTier: tournament.tier || null,
      sourcePlacement: recipient.placement || null,
      earnedAt: new Date().toISOString(),
      frozen: true,
    }, "Automatic tournament qualification");
    outcomes.push("Awarded");
  }
  return { event: normalized, outcomes, outcome: outcomes.length === 1 ? outcomes[0] : `${outcomes.filter((item) => item === "Awarded").length}/${requested} awarded` };
}

export function awardTournamentQualification(event, tournament, team, { allowPassDown = false } = {}) {
  const result = awardTournamentQualifications(event, { ...tournament, champion: team || tournament?.champion }, { scope: "champion", slotsAwarded: 1, allowPassDown });
  const passedDown = result.event.audit?.some((entry) => entry.sourceTournamentId === tournament?.id && entry.action === "Qualification passed down");
  return { event: result.event, outcome: passedDown && result.outcome === "Awarded" ? "Passed down" : result.outcome };
}


export const AUTOMATIC_INVITE_METHODS = Object.freeze([
  "Team Rating invite", "Power Ranking invite", "Season Standings invite", "Wildcard",
]);

// The spots that are still free to be filled from a ranking or a draw. Places earned in a tournament are never among them.
const isInviteSlot = (slot) => !slot.team && !slot.frozen && !slot.sourceTournamentId && !slot.sourceFutureEventId && AUTOMATIC_INVITE_METHODS.includes(slot.method);

export function inviteMix(event) {
  const normalized = normalizeFutureTournament(event);
  const counts = Object.fromEntries(AUTOMATIC_INVITE_METHODS.map((method) => [method, 0]));
  if (normalized.fieldMode === "predetermined" || !["Announced", "Qualification Open"].includes(normalized.status)) return { counts, total: 0 };
  const slots = normalized.slots.filter(isInviteSlot);
  for (const slot of slots) if (!isUnreservedQualificationSlot(slot)) counts[slot.method] += 1;
  return { counts, total: slots.length };
}

export function setInviteMix(event, counts) {
  const { total } = inviteMix(event);
  const methods = ["Season Standings invite", "Power Ranking invite", "Team Rating invite", "Wildcard"].flatMap((method) => {
    const count = Number(counts?.[method]) || 0;
    if (!Number.isInteger(count) || count < 0) throw new Error("Spots must be whole numbers.");
    return Array(count).fill(method);
  });
  if (methods.length !== total) throw new Error(`Give out all ${total} spots. ${methods.length} are given out now.`);
  if (methods.filter((method) => method === "Wildcard").length > 8) throw new Error("A tournament can have at most 8 wild cards.");
  const normalized = normalizeFutureTournament(event);
  const before = inviteMix(event).counts;
  let next = 0;
  const slots = normalized.slots.map((slot) => {
    if (!isInviteSlot(slot)) return slot;
    const method = methods[next++];
    return method === slot.method && !isUnreservedQualificationSlot(slot) ? slot : { ...slot, method, source: method === "Wildcard" ? "Automatic bottom-8 least-maps draw" : "", rankingPosition: null, note: "" };
  });
  return { ...normalized, slots, audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Invite spots changed", before, after: { ...before, ...Object.fromEntries(AUTOMATIC_INVITE_METHODS.map((method) => [method, methods.filter((item) => item === method).length])) } }] };
}

export function qualificationFieldProgress(event) {
  const normalized = normalizeFutureTournament(event);
  const tournamentResultSlots = normalized.slots.filter((slot) => slot.method === "Tournament result");
  const unreservedSlots = normalized.slots.filter(isUnreservedQualificationSlot);
  const automaticSlots = normalized.slots.filter((slot) => AUTOMATIC_INVITE_METHODS.includes(slot.method) && !isUnreservedQualificationSlot(slot));
  return {
    fieldSize: normalized.fieldSize,
    filled: normalized.slots.filter((slot) => slot.team).length,
    tournamentResultsTotal: tournamentResultSlots.length,
    tournamentResultsFilled: tournamentResultSlots.filter((slot) => slot.team).length,
    tournamentResultsPending: tournamentResultSlots.filter((slot) => !slot.team).length,
    automaticTotal: automaticSlots.length,
    automaticFilled: automaticSlots.filter((slot) => slot.team).length,
    automaticPending: automaticSlots.filter((slot) => !slot.team).length,
    unreserved: unreservedSlots.length,
  };
}

export function canFinalizeAutomaticInvites(event) {
  const normalized = normalizeFutureTournament(event);
  if (normalized.fieldMode === "predetermined" || normalized.status === "Cancelled") return false;
  const progress = qualificationFieldProgress(normalized);
  return progress.unreserved === 0 && progress.tournamentResultsPending === 0 && progress.automaticPending > 0;
}

function teamKey(team) {
  return team?.id ? `id:${String(team.id)}` : `name:${norm(team?.name)}`;
}

function mapCountFor(team, mapCounts = {}) {
  const byId = team?.id != null ? mapCounts[String(team.id)] : undefined;
  if (Number.isFinite(Number(byId))) return Number(byId);
  const byName = mapCounts[norm(team?.name)];
  return Number.isFinite(Number(byName)) ? Number(byName) : 0;
}

function drawWithoutReplacement(rows, count, randomFn = Math.random) {
  const pool = [...rows];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const raw = Number(randomFn());
    const bounded = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999999, raw)) : 0;
    const swapIndex = Math.floor(bounded * (index + 1));
    [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
  }
  return pool.slice(0, count);
}

export function finalizeAutomaticInvites(event, { ratingRows = [], powerRows = [], seasonRows = [], teamDatabase = [], mapCounts = {}, randomFn = Math.random, futureEvents = [], tournamentHistory = [], isPlayable = () => true } = {}) {
  let normalized = normalizeFutureTournament(event);
  const before = qualificationFieldProgress(normalized);
  const rules=normalized.eligibility;
  if(rules?.waitForFutureEventId && !tournamentHistory.some(t=>t.futureEventId===rules.waitForFutureEventId && t.status==='Completed'))throw new Error('Wait for the World Championship to finish before selecting Last Chance teams.');
  const excluded=(futureEvents.find(e=>e.id===rules?.excludeQualifiedForFutureEventId)?.slots || []).filter(s=>s.team).map(s=>s.team);
  const eligible=rows=>rows.filter(row=>isPlayable(row.team) && !excluded.some(team=>sameTeam(team,row.team)));

  if (before.unreserved > 0) throw new Error(`Reserve all ${normalized.fieldSize} field slots before finalizing automatic invitations. ${before.unreserved} slot${before.unreserved === 1 ? " is" : "s are"} still unreserved.`);
  if (before.tournamentResultsPending > 0) throw new Error(`Wait for all tournament-result qualifications first. ${before.tournamentResultsPending} tournament-result slot${before.tournamentResultsPending === 1 ? " is" : "s are"} still waiting for teams.`);

  const rankingSources = [
    ["Season Standings invite", eligible(seasonRows)],
    ["Power Ranking invite", eligible(powerRows)],
    ["Team Rating invite", eligible(ratingRows)],
  ];
  for (const [method, rows] of rankingSources) {
    const open = normalized.slots.filter((slot) => !slot.team && slot.method === method);
    if (!open.length) continue;
    normalized = fillRankingInvites(normalized, method, rows);
    const stillOpen = normalized.slots.filter((slot) => !slot.team && slot.method === method);
    if (stillOpen.length) throw new Error(`${method.replace(" invite", "")} could not fill ${stillOpen.length} reserved slot${stillOpen.length === 1 ? "" : "s"}. Update that ranking and try again.`);
  }

  const wildcardSlots = normalized.slots.filter((slot) => !slot.team && slot.method === "Wildcard" && !isUnreservedQualificationSlot(slot));
  if (wildcardSlots.length > 8) throw new Error("Automatic wildcard draws support a maximum of 8 wildcard slots per tournament.");
  if (wildcardSlots.length) {
    const qualified = new Set(normalized.slots.filter((slot) => slot.team).map((slot) => teamKey(slot.team)));
    const eligible = (teamDatabase || [])
      .filter((team) => team?.name && isPlayable(team) && !qualified.has(teamKey(team)) && !excluded.some(qualified=>sameTeam(qualified,team)))
      .map((team) => ({ team, maps: mapCountFor(team, mapCounts) }))
      .sort((a, b) => a.maps - b.maps || String(a.team.name).localeCompare(String(b.team.name)));
    // Teams that have not played this season wait for the next one, unless too few others are left to draw from.
    const played = eligible.filter((row) => row.maps > 0);
    const pool = (played.length >= wildcardSlots.length ? played : eligible).slice(0, 8);
    if (pool.length < wildcardSlots.length) throw new Error(`Only ${pool.length} eligible team${pool.length === 1 ? " is" : "s are"} available for ${wildcardSlots.length} wildcard slots.`);
    const winners = drawWithoutReplacement(pool, wildcardSlots.length, randomFn);
    wildcardSlots.forEach((slot, index) => {
      const winner = winners[index];
      normalized = updateQualificationSlot(normalized, slot.id, {
        team: winner.team,
        source: `Automatic wildcard · bottom-8 least maps · ${winner.maps} map${winner.maps === 1 ? "" : "s"}`,
        earnedAt: new Date().toISOString(),
        frozen: true,
      }, "Automatic wildcard awarded");
    });
    normalized = {
      ...normalized,
      audit: [...normalized.audit, {
        id: uid("audit"),
        at: new Date().toISOString(),
        action: "Automatic wildcard draw",
        pool: pool.map((row) => ({ id: row.team.id || null, name: row.team.name, maps: row.maps })),
        winners: winners.map((row) => ({ id: row.team.id || null, name: row.team.name, maps: row.maps })),
        wildcardCount: wildcardSlots.length,
      }],
    };
  }

  const after = qualificationFieldProgress(normalized);
  if (after.filled !== normalized.fieldSize) throw new Error(`${normalized.fieldSize - after.filled} reserved field slot${normalized.fieldSize - after.filled === 1 ? " is" : "s are"} still unfilled.`);
  normalized = { ...normalized, audit: [...normalized.audit, { id: uid("audit"), at: new Date().toISOString(), action: "Automatic field finalized", filled: after.filled }] };
  return normalized;
}

export function canLockTournamentField(event) {
  const normalized = normalizeFutureTournament(event);
  return normalized.status !== "Cancelled" && normalized.slots.length === normalized.fieldSize && normalized.slots.every((slot) => slot.team) && new Set(normalized.slots.map((slot) => slot.team.id || norm(slot.team.name))).size === normalized.fieldSize;
}

export function qualificationHistory(event) {
  return normalizeFutureTournament(event).slots.map((slot) => ({ ...slot, frozen: true }));
}
