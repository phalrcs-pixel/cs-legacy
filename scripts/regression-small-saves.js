// Ending a match sends that match, not the whole history again.
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildPersistentDelta, capturePersistentSnapshot } from "../src/utils/saveDelta.js";
import { createSyncBackup } from "../src/utils/dataPortability.js";

const loaded = {
  matchHistory: Array.from({ length: 600 }, (_, index) => ({ id: `m${index}`, match: { rounds: [] } })), teamDatabase: [{ id: "t" }], playerDatabase: [{ id: "p" }],
  tournament: { id: "cup", status: "In Progress" }, tournamentHistory: [{ id: "old", status: "Completed" }], activeTournamentMatch: { matchId: "s" },
  testLab: { seriesHistory: [] }, seasonStore: { seasons: [] }, botProfileStore: { profiles: [] }, powerRankingSnapshots: [],
};
const before = capturePersistentSnapshot({ data: loaded });
const ended = { ...loaded, matchHistory: [{ id: "new" }, ...loaded.matchHistory], tournament: { ...loaded.tournament, games: 1 } };
const first = buildPersistentDelta(before, createSyncBackup(ended));
assert.deepEqual(first.data.collections.matches.upsert.map((item) => item.id), ["new"], "only the new map is sent");
assert.deepEqual(first.data.collections.tournaments.upsert.map((item) => item.id), ["cup"]);
assert.deepEqual(Object.keys(first.data.collections), ["matches", "tournaments"]); assert.equal(first.data.extras, undefined);
assert.equal(buildPersistentDelta(first.currentSnapshot, { data: ended }).hasChanges, false, "and nothing is sent twice");
const edited = { ...ended, matchHistory: ended.matchHistory.filter((item) => item.id !== "m5").map((item) => (item.id === "m7" ? { ...item, notes: "x" } : item)) };
const second = buildPersistentDelta(first.currentSnapshot, createSyncBackup(edited)).data.collections.matches;
assert.deepEqual([second.upsert.map((item) => item.id), second.delete], [["m7"], ["m5"]], "edits and removals still are");
assert.ok(!/syncBackupNow[\s\S]{0,40}createFullBackup|= createFullBackup/.test(fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8")));
console.log("✓ a save sends only what changed");
