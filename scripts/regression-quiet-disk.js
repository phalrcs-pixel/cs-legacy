// The live map shares the server with the database, so nothing that happens during a match may wait for the disk.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-disk-")), file = path.join(folder, "t.sqlite");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), stored = (db) => db.getSingleton("companionSnapshot")?.text;
let db = new TrackerDatabase(file);
const text = (index) => "x".repeat(200_000) + index;
for (let index = 0; index < 20; index += 1) db.setCompanionSnapshot({ status: { hasLog: true, fileName: "a.log" }, text: text(index) });
assert.equal(stored(db), text(0), "the log is not written again with every update");
assert.equal(db.getCompanionSnapshot().snapshot.text, text(19), "but the newest one is used"); assert.equal(db.getStats().hasCompanionRelay, true); assert.equal(db.getStats().companionUpdatedAt, db.getCompanionSnapshot().updatedAt);
db.setCompanionSnapshot({ status: { hasLog: true } }); assert.equal(db.getCompanionSnapshot().snapshot.text, text(19), "a sign of life keeps the log");
db.close(); db = new TrackerDatabase(file); assert.equal(db.getCompanionSnapshot().snapshot.text, text(19), "a restart loses nothing");

const limit = () => db.db.prepare("PRAGMA wal_autocheckpoint").get().wal_autocheckpoint, stop = db.checkpointInBackground(50);
for (let tries = 0; limit() !== 4000 && tries < 100; tries += 1) await wait(20);
assert.equal(limit(), 4000, "the server leaves checkpoints to the other thread");
const big = "y".repeat(300_000), wal = () => fs.statSync(`${file}-wal`).size; let most = 0;
for (let index = 0; index < 100; index += 1) { db.setMeta("big", big + index); most = Math.max(most, wal()); await wait(10); }
assert(most < 20_000_000, `the journal stays small: ${most}`);
await wait(200); const left = db.db.prepare("PRAGMA wal_checkpoint(PASSIVE)").get(); assert.equal(left.checkpointed, left.log, "everything reaches the database file");
await stop(); assert.equal(limit(), 250, "and the server takes over again when that ends");

const add = (id, more = {}) => db.db.prepare("INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)").run(id, JSON.stringify({ id, map: "Nuke", ...more }), new Date().toISOString());
add("good"); assert.deepEqual(db.getDataQualityIssues(), []); add("bad", { dataQuality: { status: "quarantined" } });
assert.deepEqual(db.getDataQualityIssues().map((item) => item.id), ["bad"]); const reader = TrackerDatabase.openReadOnly(file); assert.deepEqual(reader.getDataQualityIssues().map((item) => item.id), ["bad"], "the copy for visitors sees the same"); reader.close();
db.db.prepare("DELETE FROM matches WHERE id = 'bad'").run(); assert.deepEqual(db.getDataQualityIssues(), []);
assert.match(JSON.stringify(db.db.prepare("EXPLAIN QUERY PLAN SELECT COUNT(*), MAX(updated_at) FROM matches").all()), /COVERING INDEX/);
db.close(); fs.rmSync(folder, { recursive: true, force: true });
console.log("✓ live updates do not wait for the disk");
