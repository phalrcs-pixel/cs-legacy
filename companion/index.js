import { startCompanionRuntime } from "./runtime.js";

const runtime = await startCompanionRuntime();

console.log(`CS Match Tracker Companion running at ${runtime.getStatus().localUrl}`);
console.log("The companion is bound to this computer only (127.0.0.1).");
console.log(`Settings: ${runtime.paths.companionSettingsPath}`);
const cloud = runtime.getStatus().cloud;
if (cloud.enabled) {
  console.log(`Cloud:    ${cloud.backendOrigin}`);
}
const status = runtime.service.getStatus();
console.log(status.message);
if (status.logDir) {
  console.log(`Log folder: ${status.logDir}`);
}

async function shutdown() {
  await runtime.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
