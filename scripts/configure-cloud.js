import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [rawBackendUrl, rawToken] = process.argv.slice(2);

if (!rawBackendUrl || !rawToken) {
  console.error("Usage: npm run configure:cloud -- https://your-app.up.railway.app YOUR_SYNC_TOKEN");
  process.exit(1);
}

function cleanUrl(value) {
  const text = String(value || "").trim();
  if (/^https?:\/\/https?:\/\//i.test(text)) {
    throw new Error("Backend URL contains http:// or https:// twice.");
  }
  const parsed = new URL(text);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Backend URL must use http:// or https://.");
  }
  if (["http", "https"].includes(parsed.hostname.toLowerCase())) {
    throw new Error("Backend URL is malformed.");
  }
  return parsed.origin;
}

try {
  const backendUrl = cleanUrl(rawBackendUrl);
  const syncToken = String(rawToken).trim();
  if (syncToken.length < 24) {
    throw new Error("Sync token is too short. Use the same long token already configured on Railway.");
  }

  const settingsDir = path.join(os.homedir(), ".cs-match-tracker");
  const target = path.join(settingsDir, "cloud.json");
  fs.mkdirSync(settingsDir, { recursive: true });
  fs.writeFileSync(
    target,
    `${JSON.stringify({ backendUrl, syncToken }, null, 2)}\n`,
    { encoding: "utf8", mode: 0o600 }
  );

  console.log(`Saved cloud companion settings to ${target}`);
  console.log(`Hosted backend: ${backendUrl}`);
  console.log("\nNext run: npm run companion:cloud");
} catch (error) {
  console.error(error?.message || error);
  process.exit(1);
}
