import { SWISS_SIZES, swissSeriesCount, swissTarget } from "./swissStage.js";
import { createTournamentStructure, seedTeams } from "./tournamentEngine.js";
import { normalizeTournamentRewards } from "./tournamentRewards.js";
import { QUALIFICATION_SCOPES, normalizeFutureTournament, qualificationHistory, replaceQualificationTeam, reserveTournamentSourceSlots } from "./qualificationEngine.js";

export const TEAM_COUNTS = [4, 8, 16, 32, 64];

export const DEFAULT_SETTINGS = Object.freeze({
  earlyBestOf: 3, quarterfinalBestOf: 3, semifinalBestOf: 3, finalBestOf: 5, losersBestOf: 3, grandFinalBestOf: 5,
  groupBestOf: 1, groupOpeningBestOf: 1, groupWinnersBestOf: 1, groupEliminationBestOf: 3, groupDeciderBestOf: 3,
  swissBestOf: 1, swissDecidingBestOf: 3,
  groupFormat: "round-robin", playoffFormat: "single-elimination", groupSize: 4, advancePerGroup: 2,
});

const gsl = { ...DEFAULT_SETTINGS, groupFormat: "gsl" };
export const TOURNAMENT_PRESETS = Object.freeze([
  { id: "quick-cup", label: "Quick cup", about: "Lose once and you're out", name: "CS Legacy Cup", map: "Mirage", teams: 8, tier: "C", format: "single-elimination", seeding: "elo", settings: DEFAULT_SETTINGS },
  { id: "challenger", label: "Challenger", about: "Groups, then playoffs", name: "CS Legacy Challenger", map: "Inferno", teams: 16, tier: "B", format: "groups-playoffs", seeding: "rating-pots", settings: gsl },
  { id: "classic-major", label: "Classic major", about: "Double elimination", name: "CS Legacy Major", map: "Nuke", teams: 16, tier: "S", format: "double-elimination", seeding: "elo", settings: DEFAULT_SETTINGS },
  { id: "swiss-major", label: "Swiss major", about: "Three wins to get through, then playoffs", name: "CS Legacy Swiss Major", map: "Anubis", teams: 16, tier: "S", format: "swiss", seeding: "elo", settings: DEFAULT_SETTINGS },
  { id: "knockout", label: "Big knockout", about: "Lose once and you're out", name: "CS Legacy Knockout", map: "Dust II", teams: 32, tier: "A", format: "single-elimination", seeding: "elo", settings: DEFAULT_SETTINGS },
  { id: "championship", label: "Championship", about: "Groups, then playoffs", name: "CS Legacy Championship", map: "Overpass", teams: 32, tier: "A", format: "groups-playoffs", seeding: "rating-pots", settings: DEFAULT_SETTINGS },
  { id: "season-opener", label: "Season opener", about: "Groups, then playoffs", name: "CS Legacy Season Opener", map: "Ancient", teams: 64, tier: "S", format: "groups-playoffs", seeding: "rating-pots", settings: gsl },
]);

const isPowerOfTwo = (value) => value >= 2 && (value & (value - 1)) === 0;

export function getTournamentPlan(teamCount, format, settings) {
  if (format === "swiss") {
    const valid = SWISS_SIZES.includes(teamCount), target = swissTarget(teamCount), playoffTeams = teamCount / 2;
    const groupSeries = valid ? swissSeriesCount(teamCount) : 0;
    const playoffSeries = settings.playoffFormat === "double-elimination" ? playoffTeams * 2 - 2 : playoffTeams - 1;
    return { valid, playoffTeams, groupSeries, playoffSeries, series: groupSeries + playoffSeries, summary: `${target} wins go through, ${target} losses are out, then ${playoffTeams} teams in the playoffs` };
  }
  if (format !== "groups-playoffs") {
    const double = format === "double-elimination";
    return { valid: isPowerOfTwo(teamCount), series: double ? teamCount * 2 - 2 : teamCount - 1, summary: double ? "Out after two defeats" : "Out after one defeat" };
  }
  const isGsl = settings.groupFormat === "gsl";
  const groupSize = isGsl ? 4 : Number(settings.groupSize) || 4;
  const advancePerGroup = isGsl ? 2 : Number(settings.advancePerGroup) || 2;
  const groupCount = teamCount / groupSize;
  const playoffTeams = groupCount * advancePerGroup;
  const groupSeries = groupCount * (isGsl ? 5 : (groupSize * (groupSize - 1)) / 2);
  const playoffSeries = settings.playoffFormat === "double-elimination" ? playoffTeams * 2 - 2 : playoffTeams - 1;
  return {
    valid: Number.isInteger(groupCount) && isPowerOfTwo(playoffTeams),
    groupSize, groupCount, advancePerGroup, playoffTeams, groupSeries, playoffSeries, series: groupSeries + playoffSeries,
    summary: `${groupCount} group${groupCount === 1 ? "" : "s"} of ${groupSize}, top ${advancePerGroup === 1 ? "team goes" : `${advancePerGroup} go`} through`,
  };
}

// "CS Legacy Cup", then "CS Legacy Cup 2" once that name is taken.
export function freeTournamentName(base, taken = []) {
  const used = new Set(taken.map((name) => String(name || "").trim().toLowerCase()));
  let name = base;
  for (let number = 2; used.has(name.toLowerCase()); number += 1) name = `${base} ${number}`;
  return name;
}

// Announced events that have not been played yet.
export const openFutureEvents = (futureTournaments = [], history = []) => futureTournaments.filter((event) =>
  event.status !== "Cancelled" && !history.some((played) => played.futureEventId === event.id));

// Where an announced event already sends its best teams.
export function linkedReward(event, futureTournaments = []) {
  const target = event && futureTournaments.find((other) => other.id !== event.id && (other.slots || []).some((slot) => slot.sourceFutureEventId === event.id));
  if (!target) return null;
  const slots = target.slots.filter((slot) => slot.sourceFutureEventId === event.id);
  const label = slots[0]?.sourcePlacement || "Champion";
  const scope = QUALIFICATION_SCOPES.find((item) => item.label === label) || QUALIFICATION_SCOPES.find((item) => item.slots === slots.length) || QUALIFICATION_SCOPES[0];
  return { targetTournamentId: target.id, targetTournamentName: target.name, scope: scope.id, placement: scope.label, slotsAwarded: slots.length || scope.slots, allowPassDown: true };
}

// The announced field, with any team swapped by hand recorded as a replacement.
export function fieldWithTeams(event, teams) {
  let field = normalizeFutureTournament(event);
  const same = (a, b) => Boolean(a && b) && (a.id === b.id || a.name === b.name);
  const added = teams.filter((team) => !field.slots.some((slot) => same(slot.team, team)));
  const open = field.slots.filter((slot) => !teams.some((team) => same(slot.team, team)));
  open.forEach((slot, index) => { if (added[index]) field = replaceQualificationTeam(field, slot.id, added[index], "Chosen when the tournament was created"); });
  return field;
}

export function buildTournament({ id, name, tier, teams, format, seedingMode, settings, rewards, ratings = {}, event = null, futureTournaments = [], reward = null, createdAt }) {
  const plan = getTournamentPlan(teams.length, format, settings);
  const byHand = seedingMode === "manual-groups" && format === "groups-playoffs";
  const created = createTournamentStructure({
    id, name: name.trim(), format, seedingMode, tier, createdAt,
    seededTeams: seedTeams(teams, seedingMode === "manual-groups" ? "manual" : seedingMode, ratings),
    settings: {
      ...settings,
      groupSize: plan.groupSize || settings.groupSize,
      advancePerGroup: plan.advancePerGroup || settings.advancePerGroup,
      manualGroupIds: byHand ? Array.from({ length: plan.groupCount }, (_, group) => teams.slice(group * plan.groupSize, (group + 1) * plan.groupSize).map((team) => team.id)) : null,
    },
    rewardDefinition: normalizeTournamentRewards(rewards, tier),
  });
  if (event) {
    created.qualificationHistory = qualificationHistory(fieldWithTeams(event, teams));
    created.futureEventId = event.id;
    created.seasonId = event.seasonId || null;
  }
  const qualificationReward = reward || linkedReward(event, futureTournaments);
  if (qualificationReward) created.qualificationReward = qualificationReward;
  return created;
}

// The announced events after this one starts: its own entry goes, and the event it feeds keeps places for it.
export function futureEventsAfterCreating(futureTournaments = [], created) {
  const reward = created.qualificationReward;
  return futureTournaments
    .map((event) => event.id === reward?.targetTournamentId ? reserveTournamentSourceSlots(event, created, reward.slotsAwarded || 1, `${created.name} · ${reward.placement || "Champion"}`) : event)
    .filter((event) => event.id !== created.futureEventId);
}
