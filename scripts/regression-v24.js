import assert from "node:assert/strict";
import fs from "node:fs";
import { applyEraRosterCatalog, catalogPlayers, ERA_ROSTER_CATALOG } from "../src/data/eraRosterCatalog.js";
import { analyzeBotProfileStore, parseBotProfile } from "../src/utils/botProfileCenter.js";
import { compareLineups } from "../src/utils/lineupStrength.js";
import { buildSeriesPrediction } from "../src/utils/v21MatchIntelligence.js";
import { calculateMatchSwing, calculatePlayerRoundSwing, calculatePlayerWpa, summarizePlayerRoundSwingBySide } from "../src/utils/matchSwing.js";
import { buildMatchHistoryEntries } from "../src/utils/seriesHistory.js";
import { parseCsgoLog } from "../shared/statEngine/csgoLogParser.js";
import {
  calculatePowerRankings,
  calculateScheduleStrength,
  ensurePowerRankingSnapshots,
  POWER_SNAPSHOT_VERSION,
} from "../src/utils/competitiveBalance.js";
import { createTournamentStructure, reconcileTournamentFromMatchHistory, seedTeams } from "../src/utils/tournamentEngine.js";
import { analyzeSeasonReadiness, buildSeasonSnapshot, createSeason, seasonMatches } from "../src/utils/seasonEngine.js";

const teams = Array.from({ length: 8 }, (_, index) => ({
  id: `team-${index + 1}`,
  name: `Team ${index + 1}`,
}));
const seededTeams = seedTeams(teams, "manual");

const tradeMatch = {
  hostTimescale: 2,
  teams: [{ id: "team-1", name: "Alpha" }, { id: "team-2", name: "Bravo" }],
  players: [
    { id: "a1", name: "AlphaOne", teamId: "team-1" },
    { id: "a2", name: "AlphaTwo", teamId: "team-1" },
    { id: "b1", name: "BravoOne", teamId: "team-2" },
    { id: "b2", name: "BravoTwo", teamId: "team-2" },
  ],
};
const tradeLog = [
  'L 09/03/2026 - 12:00:00: World triggered "Round_Start"',
  'L 09/03/2026 - 12:00:10: "BravoOne<1><BOT><TERRORIST>" killed "AlphaOne<2><BOT><CT>" with "ak47"',
  'L 09/03/2026 - 12:00:12: "AlphaTwo<3><BOT><CT>" killed "BravoOne<1><BOT><TERRORIST>" with "m4a1"',
].join("\n");
const scaledTrade = parseCsgoLog(tradeLog, tradeMatch);
assert.equal(scaledTrade.tradeWindowSeconds, 2, "2× simulation uses two real seconds for a four-gameplay-second trade window");
assert.equal(scaledTrade.players.a2.advancedStats.tradeKills, 1, "a kill on the scaled boundary counts as a trade");
const outsideScaledTrade = parseCsgoLog(tradeLog.replace("12:00:12", "12:00:13"), tradeMatch);
assert.equal(outsideScaledTrade.players.a2.advancedStats.tradeKills, 0, "three real seconds at 2× is outside the four-gameplay-second window");
const manualGroupIds = [
  ["team-1", "team-8", "team-4", "team-5"],
  ["team-2", "team-7", "team-3", "team-6"],
];
const tournament = createTournamentStructure({
  id: "manual-draw",
  name: "Manual Draw Test",
  seededTeams,
  format: "groups-playoffs",
  seedingMode: "manual-groups",
  tier: "B",
  settings: {
    groupFormat: "gsl",
    groupSize: 4,
    advancePerGroup: 2,
    manualGroupIds,
  },
});

assert.deepEqual(
  tournament.groupStage.groups[0].teams.map((team) => team.id),
  manualGroupIds[0],
  "manual group membership and slot order are preserved"
);
assert.equal(tournament.groupStage.groups[0].matches[0].team1.id, "team-1");
assert.equal(tournament.groupStage.groups[0].matches[0].team2.id, "team-5");
assert.equal(tournament.groupStage.groups[0].matches[1].team1.id, "team-8");
assert.equal(tournament.groupStage.groups[0].matches[1].team2.id, "team-4");

function savedMap({ id, tournamentId, completedAt, team1, team2, score1, score2, rating1, rating2 }) {
  return {
    id,
    tournamentId,
    completedAt,
    team1Score: score1,
    team2Score: score2,
    team1EloBefore: rating1,
    team2EloBefore: rating2,
    match: {
      teams: [{ id: "team-1", name: team1 }, { id: "team-2", name: team2 }],
      players: [],
      rounds: [],
    },
  };
}

const ratingTeams = [
  { id: "alpha", name: "Alpha" },
  { id: "bravo", name: "Bravo" },
  { id: "charlie", name: "Charlie" },
];
const history = [
  savedMap({ id: "m2", tournamentId: "cup-2", completedAt: "2026-02-01T12:00:00Z", team1: "Charlie", team2: "Alpha", score1: 16, score2: 5, rating1: 55, rating2: 52 }),
  savedMap({ id: "m1", tournamentId: "cup-1", completedAt: "2026-01-01T12:00:00Z", team1: "Alpha", team2: "Bravo", score1: 16, score2: 10, rating1: 50, rating2: 70 }),
];
const schedules = calculateScheduleStrength(history, ratingTeams);
const alphaSchedule = schedules.find((row) => row.name === "Alpha");
assert.equal(alphaSchedule.matches, 2);
assert.equal(alphaSchedule.opponentAverage, 50, "opponent strength is replayed through the current formula");
assert.ok(!Object.hasOwn(alphaSchedule, "tier"), "schedule strength does not expose S/A/B/C buckets");

const legacyScaleHistory = [
  savedMap({ id: "legacy", completedAt: "2025-12-01T12:00:00Z", team1: "Alpha", team2: "Bravo", score1: 16, score2: 12, rating1: 4860, rating2: 5584.6 }),
];
const legacyScaleSchedule = calculateScheduleStrength(legacyScaleHistory, ratingTeams);
assert.equal(legacyScaleSchedule.find((row) => row.name === "Alpha").opponentAverage, 50, "legacy metadata is ignored in favor of a current-formula replay");
assert.ok(legacyScaleSchedule.every((row) => row.opponentAverage <= 100));

const previousSnapshot = { rankings: [{ name: "Bravo", rank: 1 }, { name: "Alpha", rank: 2 }] };
const rankings = calculatePowerRankings(history, ratingTeams, previousSnapshot);
assert.ok(rankings.every((row) => row.movement === "NEW" || Number.isFinite(row.movement)));

const snapshots = ensurePowerRankingSnapshots([], [
  { id: "cup-2", name: "Cup Two", status: "Completed", completedAt: "2026-02-02T00:00:00Z" },
  { id: "cup-1", name: "Cup One", status: "Completed", completedAt: "2026-01-02T00:00:00Z" },
], history, ratingTeams);
assert.deepEqual(snapshots.map((snapshot) => snapshot.tournamentId), ["cup-1", "cup-2"]);
assert.equal(snapshots[0].rankings.find((row) => row.name === "Charlie"), undefined, "first snapshot is frozen at its tournament cutoff");
assert.ok(snapshots[1].rankings.some((row) => row.movement !== "NEW"), "later snapshots compare movement to the prior tournament");
assert.ok(snapshots.every((snapshot) => snapshot.version === POWER_SNAPSHOT_VERSION));

const repairedSnapshots = ensurePowerRankingSnapshots([{
  ...snapshots[0],
  version: undefined,
  rankings: [{ name: "Alpha", rank: 1, teamRating: 52, opponentAverage: 5584.6, powerScore: 870 }],
}], [
  { id: "cup-1", name: "Cup One", status: "Completed", completedAt: "2026-01-02T00:00:00Z" },
], history, ratingTeams);
assert.equal(repairedSnapshots[0].version, POWER_SNAPSHOT_VERSION, "legacy snapshots are automatically rebuilt");
assert.ok(repairedSnapshots[0].rankings.every((row) => row.opponentAverage <= 100 && row.powerScore <= 100));

const profileText = fs.readFileSync(new URL("../public/private/botprofile-v64-era-2026-form.db", import.meta.url), "utf8");
const profileStore = parseBotProfile(profileText, "botprofile-v64-era-2026-form.db");
const roster = applyEraRosterCatalog([], []);
const botAnalysis = analyzeBotProfileStore(profileStore, roster.players, []);
const catalogPlayerCount = ERA_ROSTER_CATALOG.flatMap(catalogPlayers).length;
assert.equal(profileStore.profiles.length, catalogPlayerCount, "only active catalog profiles are analyzed");
assert.equal(botAnalysis.matched, catalogPlayerCount);
assert.equal(botAnalysis.missingProfiles.length, 0);
assert.equal(botAnalysis.extraProfiles.length, 0);
assert.equal(botAnalysis.duplicateNames.length, 0);
assert.ok(profileStore.profiles.some((profile) => profile.role === "AWPer"));
assert.ok(profileStore.profiles.some((profile) => profile.role === "Rifler"));

const lineupTeams = [{ id: "lineup-a", name: "Lineup A" }, { id: "lineup-b", name: "Lineup B" }];
const lineupPlayers = [
  ...Array.from({ length: 5 }, (_, index) => ({ name: `elite-${index}`, teamId: "lineup-a", active: true })),
  ...Array.from({ length: 5 }, (_, index) => ({ name: `hard-${index}`, teamId: "lineup-b", active: true })),
];
const lineupProfiles = [
  ...Array.from({ length: 5 }, (_, index) => ({ name: `elite-${index}`, tier: "Elite", role: "Rifler" })),
  ...Array.from({ length: 5 }, (_, index) => ({ name: `hard-${index}`, tier: "Hard", role: "Rifler" })),
];
const lineupBase = { team1Name: "Lineup A", team2Name: "Lineup B", teamDatabase: lineupTeams, playerDatabase: lineupPlayers };
const lineupForecast = (extra = {}) => buildSeriesPrediction({ ...lineupBase, bestOf: 1, maps: ["Mirage"], lineupProfiles, ...extra });
const fresh = lineupForecast();
assert.equal(compareLineups({ ...lineupBase, profiles: lineupProfiles }).strengthDifference, 12);
assert.ok(fresh.team1SeriesProbability > 0.8, "a much stronger lineup is favoured before it has played");
assert.equal(lineupForecast({ lineupProfiles: [] }).team1SeriesProbability, 0.5, "without lineups two new teams are even");
assert.equal(compareLineups({ ...lineupBase, team2Name: "Nobody", profiles: lineupProfiles }), null);
const swapped = lineupForecast({ team1Name: "Lineup B", team2Name: "Lineup A" });
assert.ok(Math.abs(swapped.team1SeriesProbability - fresh.team2SeriesProbability) < 1e-9, "the order of the teams does not matter");

// Good results by the players raise their side, and the reason uses ratings only.
const evenProfiles = lineupPlayers.map(({ name }) => ({ name, tier: "Hard" }));
const playedMap = (id, ratingA, ratingB, extra = {}) => ({ id, team1Name: "Lineup A", team2Name: "Lineup B", team1Score: 0, team2Score: 0, completedAt: `2026-01-0${id}T10:00:00.000Z`, ...extra,
  match: { map: "Mirage", rounds: [], teams: [{ id: "team-1", name: "Lineup A" }, { id: "team-2", name: "Lineup B" }],
    players: lineupPlayers.map(({ name, teamId }) => ({ name, teamId: teamId === "lineup-a" ? "team-1" : "team-2", advancedStats: { rating3: { rating: teamId === "lineup-a" ? ratingA : ratingB } } })) } });
const hotHistory = [1, 2, 3].map((id) => playedMap(id, 1.4, 0.7));
const hot = lineupForecast({ lineupProfiles: evenProfiles, matchHistory: hotHistory });
assert.ok(hot.team1SeriesProbability > 0.6);
assert.ok(hot.explanations.some((reason) => reason === "Lineup A's players have the better ratings so far (1.09 vs 0.93)."));
assert.equal(compareLineups({ ...lineupBase, profiles: evenProfiles, matchHistory: hotHistory.map((saved) => ({ ...saved, testMode: true })) }).ratingDifference, 0, "Testing Lab maps do not count");
for (const forecast of [fresh, hot]) assert.doesNotMatch(forecast.explanations.join(" "), /lineup edge|bot|difficult|elite|expert|hard|influence/i, "difficulty stays off the page");

// A saved match keeps the settings it was played with after a later difficulty change.
const settled = playedMap(4, 1, 1).match;
settled.botProfileSnapshot = { profiles: Object.fromEntries(lineupProfiles.map(({ name, tier }) => [name, { tier }])) };
assert.equal(lineupForecast({ lineupProfiles: evenProfiles, playedMatch: settled }).team1SeriesProbability, fresh.team1SeriesProbability);
// ... and the players who played, even after they changed teams.
assert.equal(lineupForecast({ playedMatch: settled, playerDatabase: lineupPlayers.map((player) => ({ ...player, teamId: "" })) }).team1SeriesProbability, fresh.team1SeriesProbability);

// Admin and public pages load different calibration scopes, which no longer reach the forecast.
for (const page of ["SeriesDetailsPage", "SummaryPage"]) assert.doesNotMatch(fs.readFileSync(new URL(`../src/pages/${page}.jsx`, import.meta.url), "utf8"), /profileMatchHistory|getBotProfileCalibrationMatches|lineupEdge/);

const swingMatch = {
  matchName: "Swing Test",
  map: "Mirage",
  teams: [{ id: "team-1", name: "Lineup A" }, { id: "team-2", name: "Lineup B" }],
  players: [],
  rounds: Array.from({ length: 26 }, (_, index) => ({
    number: index + 1,
    winnerTeamId: index < 10 || index >= 20 ? "team-1" : "team-2",
    teamSides: index < 15
      ? { "team-1": "CT", "team-2": "TERRORIST" }
      : { "team-1": "TERRORIST", "team-2": "CT" },
  })),
};
const swingAnalysis = calculateMatchSwing({ match: swingMatch, initialTeam1Probability: 0.6 });
assert.ok(Math.abs(swingAnalysis.initialTeam1Probability - 0.6) < 0.01, "swing chart begins at the pre-match prediction");
assert.equal(swingAnalysis.points.length, swingMatch.rounds.length + 1);
assert.equal(swingAnalysis.points.at(-1).team1Probability, 1, "finished winner reaches 100% map probability");
assert.ok(swingAnalysis.biggest?.winnerSwing > 0);
const wpaMatch = {
  ...swingMatch,
  players: [
    { id: "a", name: "Alpha Player", teamId: "team-1" },
    { id: "b", name: "Bravo Player", teamId: "team-2" },
  ],
  rounds: swingMatch.rounds.map((round) => ({
    ...round,
    killFeed: round.winnerTeamId === "team-1"
      ? [{ killerId: "a", killerName: "Alpha Player", victimId: "b", victimName: "Bravo Player", opening: true }]
      : [{ killerId: "b", killerName: "Bravo Player", victimId: "a", victimName: "Alpha Player", opening: true }],
  })),
};
const wpaAnalysis = calculatePlayerWpa(wpaMatch, calculateMatchSwing({ match: wpaMatch, initialTeam1Probability: 0.6 }));
assert.ok(wpaAnalysis.players.some((player) => player.wpa > 0));
assert.ok(wpaAnalysis.players.some((player) => player.wpa < 0));
assert.ok(wpaAnalysis.rounds.every((round) => Math.abs(round.contributions.reduce((sum, player) => sum + player.wpa, 0)) < 0.000001), "each round's player WPA balances to zero");
const roundSwingAnalysis = calculatePlayerRoundSwing(wpaMatch, calculateMatchSwing({ match: wpaMatch, initialTeam1Probability: 0.6 }));
assert.ok(roundSwingAnalysis.players.some((player) => player.wpa > 0));
assert.ok(roundSwingAnalysis.players.some((player) => player.wpa < 0));
assert.ok(roundSwingAnalysis.rounds.every((round) => Math.abs(round.contributions.reduce((sum, player) => sum + player.wpa, 0)) < 0.000001), "event-level Round Swing remains zero-sum");
const ctRoundSwing = summarizePlayerRoundSwingBySide(wpaMatch, roundSwingAnalysis, "ct");
const tRoundSwing = summarizePlayerRoundSwingBySide(wpaMatch, roundSwingAnalysis, "t");
assert.ok([...ctRoundSwing.values()].every((player) => player.roundsPlayed > 0), "CT split includes CT rounds");
assert.ok([...tRoundSwing.values()].every((player) => player.roundsPlayed > 0), "T split includes T rounds");

const historySeriesMap = (bestOf, matchId, gameNumber, winnerName) => ({
  id: `${matchId}-${gameNumber}`,
  tournamentId: "format-cup",
  tournamentName: "Format Cup",
  tournamentRound: "Playoffs",
  seriesBestOf: bestOf,
  tournamentMatch: { matchId, seriesBestOf: bestOf, gameNumber },
  team1Name: "Alpha",
  team2Name: "Bravo",
  team1Score: winnerName === "Alpha" ? 16 : 10,
  team2Score: winnerName === "Bravo" ? 16 : 10,
  winnerName,
  map: `Map ${gameNumber}`,
  completedAt: `2026-04-0${gameNumber}T00:00:00Z`,
  match: { teams: [{ name: "Alpha" }, { name: "Bravo" }], players: [] },
});
const groupedHistory = buildMatchHistoryEntries([
  historySeriesMap(1, "bo1-series", 1, "Alpha"),
  historySeriesMap(3, "bo3-series", 1, "Alpha"),
  { ...historySeriesMap(3, "bo3-series", 1, "Alpha"), id: "bo3-duplicate-old-name", winnerName: "Legacy Alpha" },
  historySeriesMap(3, "bo3-series", 2, "Bravo"),
  historySeriesMap(3, "bo3-series", 3, "Alpha"),
  historySeriesMap(5, "bo5-series", 1, "Bravo"),
  historySeriesMap(5, "bo5-series", 2, "Alpha"),
  historySeriesMap(5, "bo5-series", 3, "Alpha"),
  historySeriesMap(5, "bo5-series", 4, "Alpha"),
]);
assert.deepEqual(groupedHistory.map((entry) => [entry.bestOf, entry.team1Score, entry.team2Score, entry.series.games.length]), [[1, 1, 0, 1], [3, 2, 1, 3], [5, 3, 1, 4]], "BO1, BO3, and BO5 history series retain their correct format, score, and maps");

const staleTournament = {
  id: "repair-cup",
  name: "Repair Cup",
  status: "In Progress",
  groupStage: {
    groups: [{
      name: "Group C",
      matches: [{
        id: "group-c-decider",
        label: "Decider Match",
        bestOf: 3,
        status: "In Progress",
        team1: { id: "legacy", name: "Legacy 2026" },
        team2: { id: "bc", name: "BC.Game 2026" },
        team1SeriesWins: 0,
        team2SeriesWins: 1,
        games: [{ gameNumber: 1, map: "Dust II", team1Score: 14, team2Score: 16, winner: "BC.Game 2026", completedMatchId: "repair-map-1" }],
      }],
    }],
  },
  rounds: [],
};
const orphanedSecondMap = {
  id: "repair-map-2",
  tournamentId: "repair-cup",
  tournamentName: "Repair Cup",
  tournamentRound: "Group C · Decider Match",
  team1Name: "Legacy 2026",
  team2Name: "BC.Game 2026",
  team1Score: 12,
  team2Score: 16,
  map: "Ancient",
  completedAt: "2026-09-03T14:55:36Z",
  match: { teams: [{ name: "Legacy 2026" }, { name: "BC.Game 2026" }] },
};
const repairedSeries = reconcileTournamentFromMatchHistory(staleTournament, [orphanedSecondMap]);
const repairedDecider = repairedSeries.tournament.groupStage.groups[0].matches[0];
assert.equal(repairedSeries.repaired, 1, "an orphaned tournament map is reattached once");
assert.deepEqual([repairedDecider.team1SeriesWins, repairedDecider.team2SeriesWins], [0, 2]);
assert.equal(repairedDecider.status, "Completed");
assert.equal(repairedDecider.winner.name, "BC.Game 2026");
assert.deepEqual(repairedSeries.links[0], {
  savedMatchId: "repair-map-2",
  seriesId: "group-c-decider",
  gameNumber: 2,
  bestOf: 3,
  stageName: "Group C · Decider Match",
});
const staleIdOrphan = { ...orphanedSecondMap, tournamentId: "older-repair-cup-id" };
assert.equal(
  reconcileTournamentFromMatchHistory(staleTournament, [staleIdOrphan]).repaired,
  1,
  "exact tournament name, stage, and teams recover a map after a tournament ID changed"
);
const linkedFirstMap = {
  ...orphanedSecondMap,
  id: "repair-map-1",
  team1Score: 14,
  team2Score: 16,
  map: "Dust II",
  seriesBestOf: 3,
  tournamentMatch: { matchId: "group-c-decider", seriesBestOf: 3, gameNumber: 1 },
};
const repairedHistoryGrouping = buildMatchHistoryEntries([linkedFirstMap, staleIdOrphan]);
assert.equal(repairedHistoryGrouping.length, 1, "an orphan map joins the unique series with the same tournament, stage, and teams");
assert.equal(repairedHistoryGrouping[0].kind, "series");
assert.equal(repairedHistoryGrouping[0].series.games.length, 2);
assert.deepEqual([repairedHistoryGrouping[0].team1Score, repairedHistoryGrouping[0].team2Score], [0, 2]);
const backendArchivedOrphan = {
  ...orphanedSecondMap,
  tournamentId: null,
  tournamentName: null,
  tournamentRound: null,
  matchName: "Repair Cup - Group C - Decider Match - Legacy 2026 vs BC.Game 2026 - Map 2",
};
assert.equal(
  reconcileTournamentFromMatchHistory(staleTournament, [backendArchivedOrphan]).repaired,
  1,
  "a backend-archived standalone map recovers from its generated match name"
);
const archivedHistoryGrouping = buildMatchHistoryEntries([linkedFirstMap, backendArchivedOrphan]);
assert.equal(archivedHistoryGrouping.length, 1, "a metadata-less archived map joins its uniquely named series");
assert.equal(archivedHistoryGrouping[0].series.games.length, 2);
const duplicateMirage = {
  ...linkedFirstMap,
  id: "duplicate-mirage",
  tournamentId: null,
  tournamentName: null,
  tournamentRound: null,
  tournamentMatch: null,
  matchName: "Repair Cup - Group C - Decider Match - Legacy 2026 vs BC.Game 2026 - Map 1",
};
const duplicateSafeHistory = buildMatchHistoryEntries([linkedFirstMap, duplicateMirage, backendArchivedOrphan]);
assert.equal(duplicateSafeHistory[0].series.games.length, 2, "an identical standalone copy cannot create a BO3 3-0");
assert.deepEqual([duplicateSafeHistory[0].team1Score, duplicateSafeHistory[0].team2Score], [0, 2]);

const liveSeason = createSeason("Season 2");
liveSeason.tournamentIds = ["live-cup"];
const liveMap = savedMap({ id: "live-map", tournamentId: "live-cup", completedAt: "2026-03-01T12:00:00Z", team1: "Alpha", team2: "Bravo", score1: 16, score2: 14, rating1: 50, rating2: 50 });
const liveTournament = { id: "live-cup", name: "Live Cup", status: "In Progress" };
assert.equal(seasonMatches(liveSeason, [], [liveMap], liveTournament).length, 1, "active-tournament maps count before the tournament is archived");
const liveSnapshot = buildSeasonSnapshot(liveSeason, [], [liveMap], { activeSeasonId: liveSeason.id, seasons: [liveSeason] }, liveTournament);
assert.equal(liveSnapshot.matches.length, 1);
assert.equal(liveSnapshot.tournaments[0].id, "live-cup");
assert.equal(analyzeSeasonReadiness({ seasonStore: { activeSeasonId: liveSeason.id, seasons: [liveSeason] }, seasonId: liveSeason.id, activeTournament: liveTournament }).checks.find((check) => check.id === "references").ok, true);

const publicSource = fs.readFileSync(new URL("../src/pages/PublicPortal.jsx", import.meta.url), "utf8");
assert.ok(publicSource.includes('if (segments[0] === "power-rankings")'));
assert.ok(publicSource.includes('["power-rankings", "Power rankings"]'));
assert.ok(publicSource.includes("teamStrengths"), "public match predictions receive team strengths, never bot tiers");
const seriesSource = fs.readFileSync(new URL("../src/pages/SeriesDetailsPage.jsx", import.meta.url), "utf8");
assert.doesNotMatch(seriesSource, /lineup edge/i);
assert.ok(seriesSource.includes("stableSeriesMatches"), "completed BO1 stats can recover through the stable tournament series id");
assert.ok(seriesSource.includes("seriesGames.length > 0"), "an unplayed series cannot attach a recycled tournament match id");
assert.ok(seriesSource.includes("savedTeamsMatchSeries"), "stable-id recovery also requires the same two teams");
assert.ok(seriesSource.includes("Boolean(expectedCompletedId)"), "BO1 fallback requires an explicit completed match id");
assert.ok(seriesSource.includes("Number(totals.averageAdr || 0).toFixed(1)"), "Match Center ADR is formatted to one decimal");
assert.ok(seriesSource.includes("historical-series-summary-v246"), "completed history series use the focused summary view");
assert.ok(seriesSource.includes("totalWpa"), "series player totals include WPA");
assert.ok(seriesSource.includes("series-summary-table-v246"), "series player stats use fixed aligned table columns");
assert.ok(seriesSource.includes("cachedSeriesRoundSwing"), "series Round Swing is cached instead of recalculated for every player row");
const summarySource = fs.readFileSync(new URL("../src/pages/SummaryPage.jsx", import.meta.url), "utf8");
assert.ok(summarySource.includes("Win Probability") && summarySource.includes("Momentum"));
assert.ok(summarySource.includes("player-wpa-v245"));
assert.ok(summarySource.includes("summarizePlayerRoundSwingBySide"), "match CT/T splits include side-specific Round Swing");
assert.ok(summarySource.includes("match-swing-scrubber-v246") && summarySource.includes("onPointerMove"), "win probability supports pointer and keyboard/mobile range exploration");
const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const cssSource = fs.readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
assert.ok(appSource.includes('className="site-nav"') && publicSource.includes('className="site-nav"'), "admin and public share one top bar");
assert.ok(cssSource.includes(".admin-app-v24") && appSource.includes("admin-app-v24"), "admin-only rules are scoped to the admin surface");
assert.ok(!publicSource.includes("admin-app-v24"), "the public site never uses the admin scope");

console.log("✓ v24 manual draw, schedule strength, power snapshots, calibration, and lineup forecast verified");
