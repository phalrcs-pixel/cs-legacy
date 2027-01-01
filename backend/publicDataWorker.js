// Builds the public page data away from the web server's thread, which takes seconds with a long history.
import { parentPort, workerData } from "node:worker_threads";
import { TrackerDatabase } from "./database.js";
import { packData } from "../src/utils/packedData.js";

const database = TrackerDatabase.openReadOnly(workerData.databasePath);
try {
  database.db.exec("BEGIN");
  const body = Buffer.from(JSON.stringify(packData(database.createPublicData())));
  database.db.exec("COMMIT");
  parentPort.postMessage(body, body.byteLength === body.buffer.byteLength ? [body.buffer] : []);
} finally {
  database.close();
}
