import fs from "node:fs";
import assert from "node:assert/strict";
import {
  activateSeasonInStore,
  analyzeSeasonReadiness,
  assignTournamentToSeason,
  completeSeasonInStore,
  createSeason,
  normalizeSeasonStore,
  SEASON_STATUSES,
  unassignTournamentFromSeason,
} from "../src/utils/seasonEngine.js";
import { createFullBackup, normalizeFullBackup } from "../src/utils/dataPortability.js";

const active = createSeason("Season One", 1);
const planned = createSeason("Season Two", 2, SEASON_STATUSES.planned);
let store = normalizeSeasonStore({
  activeSeasonId: active.id,
  seasons: [active, { ...planned, status: SEASON_STATUSES.active }],
});

assert.equal(store.seasons.filter((season) => season.status === SEASON_STATUSES.active).length, 1);
assert.equal(store.seasons.find((season) => season.id === planned.id).status, SEASON_STATUSES.planned);

store = assignTournamentToSeason(store, active.id, "tournament-1");
assert.deepEqual(store.seasons.find((season) => season.id === active.id).tournamentIds, ["tournament-1"]);

store = assignTournamentToSeason(store, planned.id, "tournament-1");
assert.deepEqual(store.seasons.find((season) => season.id === active.id).tournamentIds, []);
assert.deepEqual(store.seasons.find((season) => season.id === planned.id).tournamentIds, ["tournament-1"]);

store = unassignTournamentFromSeason(store, planned.id, "tournament-1");
store = assignTournamentToSeason(store, active.id, "tournament-1");
const frozen = {
  frozenAt: "2026-09-02T00:00:00.000Z",
  tournamentCount: 1,
  matchCount: 3,
  playerCount: 10,
  players: [{ id: "p1", name: "Player One", rating: 1.2 }],
  teams: [{ id: "a", name: "Alpha", points: 100 }],
  tournaments: [{ id: "tournament-1", name: "Cup" }],
};
store = completeSeasonInStore(store, active.id, {
  finalAwards: { top20: [{ id: "p1", name: "Player One" }] },
  finalSnapshot: frozen,
  completedAt: "2026-09-02T00:00:00.000Z",
});

const completed = store.seasons.find((season) => season.id === active.id);
assert.equal(completed.status, SEASON_STATUSES.completed);
assert.deepEqual(completed.finalSnapshot, frozen);
assert.throws(
  () => assignTournamentToSeason(store, planned.id, "tournament-1"),
  /completed/i,
  "A tournament frozen into a completed season cannot be moved"
);

store = activateSeasonInStore(store, planned.id);
assert.equal(store.activeSeasonId, planned.id);
assert.equal(store.seasons.find((season) => season.id === planned.id).status, SEASON_STATUSES.active);
assert.equal(store.seasons.find((season) => season.id === active.id).status, SEASON_STATUSES.completed);

store = activateSeasonInStore(store, active.id, { reopen: true });
const reopened = store.seasons.find((season) => season.id === active.id);
assert.equal(reopened.status, SEASON_STATUSES.active);
assert.equal(reopened.finalAwards, null);
assert.equal(reopened.finalSnapshot, null);
assert.equal(store.seasons.find((season) => season.id === planned.id).status, SEASON_STATUSES.planned);

const readiness = analyzeSeasonReadiness({
  seasonStore: store,
  seasonId: active.id,
  tournamentHistory: [{ id: "tournament-1", name: "Cup" }],
  teamDatabase: [{ id: "team-a", name: "Alpha" }, { id: "team-b", name: "Bravo" }],
  playerDatabase: [{ id: "p1", name: "Player One" }, { id: "p2", name: "Player Two" }],
});
assert.equal(readiness.ready, true);
assert.ok(readiness.checks.every((check) => check.ok));

const duplicateReadiness = analyzeSeasonReadiness({
  seasonStore: store,
  seasonId: active.id,
  tournamentHistory: [{ id: "tournament-1", name: "Cup" }],
  playerDatabase: [{ id: "p1", name: "Player One" }, { id: "p2", name: " player one " }],
});
assert.equal(duplicateReadiness.ready, false);
assert.equal(duplicateReadiness.checks.find((check) => check.id === "players").ok, false);

const backup = createFullBackup({ seasonStore: store, matchHistory: [], tournamentHistory: [] });
const restored = normalizeFullBackup(backup);
assert.deepEqual(restored.seasonStore, store, "Full backup round-trip preserves lifecycle and archive data");

const pageSource = fs.readFileSync(new URL("../src/pages/SeasonsPage.jsx", import.meta.url), "utf8");
assert.match(pageSource, /disabled=\{isCompleted \|\| lockedElsewhere\}/);
assert.match(pageSource, /frozenSnapshot\?\.players \|\| snapshot\?\.players/);
assert.match(pageSource, /frozenSnapshot\?\.tournaments \|\| snapshot\?\.tournaments/);
assert.match(pageSource, /Assign at least one completed tournament/);

console.log("v22.10 season lifecycle regression passed:");
console.log("✓ exactly one Active season; other unfinished seasons become Planned");
console.log("✓ tournament membership is exclusive and completed ownership is locked");
console.log("✓ frozen season data survives completion and full-backup restore");
console.log("✓ reopening clears the archive and preseason checks detect identity conflicts");
