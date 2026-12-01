import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const cloudPath = path.join(os.homedir(), ".cs-match-tracker", "cloud.json");

try {
  const settings = JSON.parse(fs.readFileSync(cloudPath, "utf8"));
  if (!settings?.backendUrl || !settings?.syncToken) {
    throw new Error("Cloud settings are incomplete.");
  }
  process.env.CSMT_REMOTE_BACKEND_URL = settings.backendUrl;
  process.env.CSMT_SYNC_TOKEN = settings.syncToken;
  await import("../companion/index.js");
} catch (error) {
  console.error("Cloud companion is not configured yet.");
  console.error(error?.message || error);
  console.error("\nRun: npm run configure:cloud -- https://YOUR-SITE YOUR_SYNC_TOKEN\n");
  process.exit(1);
}
