// Writes a backup away from the web server's thread, so saves and visitors never wait for it.
// Records go from the database to the file as they are, one at a time, which also keeps memory use low.
import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { createGzip } from "node:zlib";

const { databasePath, tempPath, backupMeta } = workerData;
const db = new DatabaseSync(databasePath, { readOnly: true });
db.exec("PRAGMA busy_timeout = 5000;");

const meta = (key) => db.prepare("SELECT value FROM app_meta WHERE key = ?").get(key)?.value ?? null;
const singleton = (key) => db.prepare("SELECT payload FROM singletons WHERE key = ?").get(key)?.payload ?? "null";

function* list(rows) {
  let first = true;
  yield "[";
  for (const row of rows) { yield first ? row : `,${row}`; first = false; }
  yield "]";
}
function* rawLogs() {
  for (const row of db.prepare("SELECT id, metadata, content FROM raw_log_archives ORDER BY rowid").iterate())
    yield `{"id":${JSON.stringify(row.id)},"metadata":${row.metadata},"gzip":"${Buffer.from(row.content).toString("base64")}"}`;
}
function* payloads(table) {
  for (const row of db.prepare(`SELECT payload FROM ${table} ORDER BY rowid DESC`).iterate()) yield row.payload;
}

let bytes = 0;
function* backup() {
  // The same document TrackerDatabase.createBackup() makes.
  const extras = JSON.parse(meta("extraBackupData") || "null") || {};
  const tournaments = db.prepare("SELECT payload, is_active FROM tournaments ORDER BY rowid DESC").all();
  const active = tournaments.find((row) => row.is_active === 1)?.payload ?? null;
  const activeId = active ? JSON.parse(active)?.id || null : null;
  const history = tournaments.map((row) => row.payload).filter((payload) => {
    if (!activeId) return true;
    const item = JSON.parse(payload);
    return item?.id !== activeId || item?.status === "Completed";
  });
  const own = ["currentMatch", "matchHistory", "teamDatabase", "playerDatabase", "tournament", "tournamentHistory", "activeTournamentMatch"];
  yield `{"kind":"cs-legacy-backup","rawLogArchives":`;
  yield* list(rawLogs());
  yield `,"version":${Number(JSON.parse(meta("formatVersion") || "1")) || 1},"exportedAt":${JSON.stringify(new Date().toISOString())},"data":{`;
  for (const [key, value] of Object.entries(extras)) if (!own.includes(key) && value !== undefined) yield `${JSON.stringify(key)}:${JSON.stringify(value)},`;
  yield `"currentMatch":${singleton("currentMatch")},"matchHistory":`;
  yield* list(payloads("matches"));
  yield `,"teamDatabase":`;
  yield* list(payloads("teams"));
  yield `,"playerDatabase":`;
  yield* list(payloads("players"));
  yield `,"tournament":${active ?? "null"},"tournamentHistory":`;
  yield* list(history);
  yield `,"activeTournamentMatch":${singleton("activeTournamentMatch")}},"backupMeta":${JSON.stringify({
    ...backupMeta, stateRevision: Number(JSON.parse(meta("stateRevision") || "0")) || 0,
  })}}\n`;
}
function* chunks() {
  for (const text of backup()) { const chunk = Buffer.from(text, "utf8"); bytes += chunk.length; yield chunk; }
}

try {
  // One read transaction: a save made meanwhile is either all in the backup or not at all.
  db.exec("BEGIN");
  await pipeline(Readable.from(chunks(), { objectMode: false }), createGzip({ level: 6 }), fs.createWriteStream(tempPath));
  db.exec("COMMIT");
  parentPort.postMessage({ ok: true, uncompressedBytes: bytes });
} catch (error) {
  parentPort.postMessage({ ok: false, error: String(error?.message || error) });
} finally {
  db.close();
}
