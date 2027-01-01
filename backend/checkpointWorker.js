// Moves finished writes from the database's journal into its file, away from the web server's thread.
// That step waits for the disk, sometimes for seconds, and the live map must not wait with it.
import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";

const db = new DatabaseSync(workerData.databasePath);
db.exec("PRAGMA busy_timeout = 5000;");
const timer = setInterval(() => {
  // Busy only means that the next turn does it.
  try { db.prepare("PRAGMA wal_checkpoint(PASSIVE)").get(); } catch (error) { console.error("Checkpoint:", error?.message || error); }
}, workerData.everyMs);
parentPort.once("message", () => { clearInterval(timer); db.close(); parentPort.close(); });
