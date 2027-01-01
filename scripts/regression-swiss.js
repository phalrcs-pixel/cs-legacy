import assert from "node:assert/strict";
import { applyCompletedMapToTournament, getGroupStandings, getTournamentSeries, reconcileTournamentFromMatchHistory, resolveTournamentParticipants, tournamentFormatLabel } from "../src/utils/tournamentEngine.js";
import { buildTournament, DEFAULT_SETTINGS, getTournamentPlan, TOURNAMENT_PRESETS } from "../src/utils/tournamentPlan.js";
import { nextPlayableSeries, playableSeries } from "../src/utils/automaticMatches.js";
import { createFutureTournament, updateFutureTournament } from "../src/utils/qualificationEngine.js";
import { getTournamentStageMetadata } from "../src/utils/statScopes.js";
import { getTournamentAwardMatches } from "../src/utils/tournamentAwardRules.js";
import { TrackerDatabase } from "../backend/database.js";
import { swissRecords } from "../src/utils/swissStage.js";

// The same numbers every run.
const randomFrom = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const field = (size) => Array.from({ length: size }, (_, index) => ({ id: `t${index + 1}`, name: `Team ${index + 1}` }));
const make = (size, settings = {}) => buildTournament({ id: "swiss-event", name: "Swiss event", tier: "B", teams: field(size), format: "swiss", seedingMode: "manual", settings: { ...DEFAULT_SETTINGS, ...settings }, rewards: null, createdAt: "2027-01-01T00:00:00.000Z" });
const stage = (event) => event.groupStage.groups[0];
const pairs = (event) => stage(event).matches.map((match) => `${match.swissRound} ${match.team1.id} ${match.team2.id} ${match.bestOf}`);
let saved = 0;

function playMap(event, next, history, firstWins) {
  const { series, ref } = next, id = `map-${saved += 1}`;
  const scores = firstWins ? [16, 9] : [9, 16], located = getTournamentSeries(event, ref), gameNumber = series.games.length + 1;
  history.push({ id, tournamentId: event.id, tournamentName: event.name, team1Name: series.team1.name, team2Name: series.team2.name, team1Score: scores[0], team2Score: scores[1], map: `Map ${gameNumber}`,
    completedAt: new Date(Date.UTC(2027, 0, 1, 0, saved)).toISOString(), tournamentRound: located.stageName, tournamentMatch: { matchId: series.id, gameNumber, stageType: located.stageType, stageName: located.stageName }, match: { players: [{}] } });
  return applyCompletedMapToTournament(event, ref, { team1Id: series.team1.id, team2Id: series.team2.id, team1Name: series.team1.name, team2Name: series.team2.name, mapName: `Map ${gameNumber}`, team1Score: scores[0], team2Score: scores[1], winnerName: (firstWins ? series.team1 : series.team2).name, completedMatchId: id, gameNumber });
}

function checkStage(event, size, target) {
  const group = stage(event), rows = getGroupStandings(group), done = rows.every((row) => row.state !== "playing");
  const played = new Map();
  for (const match of group.matches) {
    const before = swissRecords(group, group.matches.filter((other) => other.swissRound < match.swissRound));
    const [one, two] = [before.get(match.team1.id), before.get(match.team2.id)];
    assert.equal(`${one.wins}-${one.losses}`, match.swissRecord); assert.equal(`${two.wins}-${two.losses}`, match.swissRecord, "both teams have the same record");
    assert(one.wins < target && one.losses < target, "nobody plays after going through or out");
    assert.equal(match.bestOf, one.wins === target - 1 || one.losses === target - 1 ? 3 : 1, "matches that decide a place are longer");
    const key = [match.team1.id, match.team2.id].sort().join();
    played.set(key, (played.get(key) || 0) + 1);
  }
  for (let round = 1; round <= target * 2 - 1; round += 1) {
    const teams = group.matches.filter((match) => match.swissRound === round).flatMap((match) => [match.team1.id, match.team2.id]);
    assert.equal(new Set(teams).size, teams.length, "a team plays once a round");
  }
  if (!done) return { done, rematches: 0 };
  assert.equal(rows.filter((row) => row.state === "through").length, size / 2);
  assert(rows.slice(0, size / 2).every((row) => row.state === "through" && row.wins === target) && rows.slice(size / 2).every((row) => row.losses === target));
  return { done, rematches: [...played.values()].filter((count) => count > 1).length };
}

// 1. The first round and the sizes.
{
  const event = make(16), first = stage(event).matches;
  assert.equal(event.format, "swiss"); assert.equal(tournamentFormatLabel("swiss"), "Swiss + Playoffs");
  assert.deepEqual(first.map((match) => [match.team1.seed, match.team2.seed]), Array.from({ length: 8 }, (_, index) => [index + 1, index + 9]), "the top half meets the bottom half");
  assert(event.rounds[0].matches.every((match) => !match.team1 && !match.team2), "the playoffs wait for the Swiss stage");
  assert.deepEqual([8, 16, 32, 64].map((size) => getTournamentPlan(size, "swiss", DEFAULT_SETTINGS).groupSeries), [10, 33, 66, 132]);
  assert.equal(getTournamentPlan(16, "swiss", DEFAULT_SETTINGS).series, 40); assert.equal(getTournamentPlan(4, "swiss", DEFAULT_SETTINGS).valid, false);
  assert(TOURNAMENT_PRESETS.some((preset) => preset.format === "swiss"));
}

// 2. Whole events, many different ways. Every one finds a champion, and saved maps alone rebuild it.
let rematches = 0, events = 0;
for (const [size, runs, settings] of [[8, 20, {}], [16, 40, {}], [16, 8, { playoffFormat: "double-elimination" }], [32, 6, {}], [64, 2, {}], [32, 2, { playoffFormat: "double-elimination" }]]) {
  const target = size === 8 ? 2 : 3, plan = getTournamentPlan(size, "swiss", { ...DEFAULT_SETTINGS, ...settings });
  for (let run = 0; run < runs; run += 1) {
    const random = randomFrom(size * 1000 + run), history = [], start = make(size, settings);
    let event = start, open = "";
    while (!event.champion) {
      const next = nextPlayableSeries(event);
      assert(next, `${size} teams, run ${run}: nothing left to play`);
      if (open) assert.equal(next.series.id, open, "a started series is finished first");
      const favourite = next.series.team1.seed < next.series.team2.seed;
      event = playMap(event, next, history, run === 0 ? favourite : random() < 0.5);
      open = getTournamentSeries(event, next.ref).series.winner ? "" : next.series.id;
      assert(history.length < 2000);
    }
    const result = checkStage(event, size, target);
    assert(result.done); rematches += result.rematches; events += 1;
    const series = [...stage(event).matches, ...event.rounds.flatMap((round) => round.matches)];
    assert.equal(series.length, plan.series); assert(series.every((match) => match.winner));
    const opening = event.rounds.find((round) => round.matches.some((match) => match.team1Source?.type === "groupQualifier"));
    assert.deepEqual(opening.matches.flatMap((match) => [match.team1.id, match.team2.id]).sort(), getGroupStandings(stage(event)).slice(0, size / 2).map((row) => row.team.id).sort(), "the teams that went through play on");
    assert.deepEqual([opening.matches[0].team1.id, opening.matches[0].team2.id], [getGroupStandings(stage(event))[0].team.id, getGroupStandings(stage(event))[size / 2 - 1].team.id], "first meets last of those who went through");
    assert.deepEqual(resolveTournamentParticipants(event), event, "looking again changes nothing");
    if (run < 8) {
      const rebuilt = reconcileTournamentFromMatchHistory(start, [...history].reverse()).tournament;
      assert.equal(rebuilt.champion?.id, event.champion.id); assert.deepEqual(pairs(rebuilt), pairs(event), "the same rounds come out of the saved maps");
      const scopes = getTournamentAwardMatches(event, history).map((match) => getTournamentStageMetadata(match).isGroup ?? getTournamentStageMetadata(match).stageType);
      assert.equal(scopes.length, history.length);
    }
  }
}
assert.equal(rematches, 0, "no rematches in the Swiss stage");

// 3. The next round appears only when the last one is over, and a corrected result redraws it.
{
  let event = make(16); const history = [];
  for (let index = 0; index < 8; index += 1) {
    assert.equal(stage(event).matches.length, 8); assert.equal(playableSeries(event).length, 8 - index);
    assert.equal(nextPlayableSeries(event).stage, "Swiss stage, round 1");
    event = playMap(event, nextPlayableSeries(event), history, true);
  }
  assert.equal(stage(event).matches.length, 16); assert.equal(nextPlayableSeries(event).series.swissRecord, "1-0");
  const before = pairs(event), fixed = structuredClone(event), first = stage(fixed).matches[0];
  first.winner = first.team2; first.team1SeriesWins = 0; first.team2SeriesWins = 1;
  const redrawn = resolveTournamentParticipants(fixed);
  assert.notDeepEqual(pairs(redrawn), before); checkStage(redrawn, 16, 3);
  Object.assign(first, { winner: null, status: "Pending", games: [], team1SeriesWins: 0, team2SeriesWins: 0 });
  assert.equal(stage(resolveTournamentParticipants(fixed)).matches.length, 8, "a removed result takes the next round away");
  const going = playMap(event, nextPlayableSeries(event), history, true), late = structuredClone(going), again = stage(late).matches[0];
  again.winner = again.team2;
  assert.deepEqual(pairs(resolveTournamentParticipants(late)), pairs(going), "a round that has started is never redrawn");
}

// 4. Planned events.
assert.equal(createFutureTournament({ name: "Planned", tier: "B", fieldSize: 16, plannedFormat: "swiss" }).plannedFormat, "swiss");
assert.throws(() => createFutureTournament({ name: "Tiny", tier: "C", fieldSize: 4, plannedFormat: "swiss" }), /at least 8/);
assert.throws(() => updateFutureTournament(createFutureTournament({ name: "Small", tier: "C", fieldSize: 4 }), { plannedFormat: "swiss" }), /at least 8/);
assert.equal(getTournamentStageMetadata({ tournamentId: "x", tournamentRound: "Swiss stage · Round 2 Match 1" }).stageType ?? "group", getTournamentStageMetadata({ tournamentId: "x", tournamentRound: "Group A" }).stageType ?? "group");
// 5. A lost bracket comes back from the maps that were played, with the same seeds and rounds.
{
  const teams = field(16), drawn = [7, 2, 15, 4, 11, 0, 9, 13, 1, 12, 5, 8, 3, 14, 6, 10].map((index) => teams[index]), random = randomFrom(5);
  let event = buildTournament({ id: "lost", name: "Lost Major", tier: "B", teams: drawn, format: "swiss", seedingMode: "manual", settings: DEFAULT_SETTINGS, rewards: null, createdAt: "2027-01-01T00:00:00.000Z" });
  const db = new TrackerDatabase(":memory:");
  try {
    const season = { version: 26, activeSeasonId: "s", seasons: [{ id: "s", name: "Season", status: "Active", tournamentIds: [] }], futureTournaments: [] };
    db.replaceBackup({ kind: "cs-legacy-backup", version: 1, data: { currentMatch: null, matchHistory: [], teamDatabase: teams, playerDatabase: [], tournament: { id: "old", name: "Older event", status: "In Progress", createdAt: "2026-12-01T00:00:00.000Z", rounds: [] }, tournamentHistory: [], activeTournamentMatch: null, seasonStore: season } });
    for (let map = 0; map < 22; map += 1) {
      const next = nextPlayableSeries(event), { series, ref } = next, located = getTournamentSeries(event, ref), gameNumber = series.games.length + 1, firstWins = random() < 0.5, at = new Date(Date.UTC(2027, 0, 2, 0, map * 5)).toISOString();
      const winners = (id, count) => Array.from({ length: count }, () => ({ winnerTeamId: id }));
      db.setLiveMatch({ kind: "cs-match-tracker-live-match", version: 1, sessionId: `lost-${map}`, status: "completed", updatedAt: at, currentRoundIndex: 0, match: { liveSessionToken: `lost-${map}`, matchName: `Lost Major - ${located.stageName} - ${series.team1.name} vs ${series.team2.name} - Map ${gameNumber}`, map: `Map ${gameNumber}`,
        tournamentContext: { stageType: "group", stageName: located.stageName, groupIndex: 0, groupId: "swiss", matchIndex: located.matchIndex, matchId: series.id, seriesBestOf: series.bestOf, gameNumber, bracket: "Swiss stage" },
        teams: [{ id: "team-1", databaseTeamId: series.team1.id, name: series.team1.name }, { id: "team-2", databaseTeamId: series.team2.id, name: series.team2.name }], players: [], rounds: firstWins ? winners("team-1", 1) : winners("team-2", 1), logTracking: { gameOver: true } } });
      event = playMap(event, next, [], firstWins);
    }
    const planned = { id: "future-lost", name: "Lost Major", tier: "B", seasonId: "s", fieldSize: 16, eventType: "Main Event", fieldMode: "qualification", plannedFormat: "swiss", status: "Field Locked", createdAt: "2026-12-30T00:00:00.000Z", audit: [], issues: [],
      slots: teams.map((team, index) => ({ id: `slot-${index}`, position: index + 1, team, method: "Direct invite", source: "Test", frozen: true })) };
    const recovery = db.recoverActiveTournamentFromFutureEventSessions([{ name: "before.json", createdAt: "2027-01-01T12:00:00.000Z", payload: { kind: "cs-legacy-backup", version: 1, data: { seasonStore: { ...season, futureTournaments: [planned] } } } }]);
    assert.equal(recovery.recovered, 1, JSON.stringify(recovery));
    const back = db.createBackup().data.tournament;
    assert.equal(back.format, "swiss"); assert.deepEqual(pairs(back), pairs(event));
    assert.deepEqual(stage(back).matches.map((match) => match.winner?.id || null), stage(event).matches.map((match) => match.winner?.id || null));
  } finally { db.close(); }
}

console.log(`✓ Swiss stage: ${events} whole events with 8 to 64 teams, no rematches, corrections, rebuild from saved maps and planned events`);
