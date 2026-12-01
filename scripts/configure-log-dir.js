import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const raw = process.argv.slice(2).join(" ").trim();
if (!raw) {
  console.error('Usage: npm run configure:log-dir -- "C:\\Program Files (x86)\\Steam\\steamapps\\common\\csgo legacy\\csgo\\logs"');
  process.exit(1);
}

const resolved = path.resolve(raw);
try {
  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error("That path is not a directory.");
  }
  const settingsDir = path.join(os.homedir(), ".cs-match-tracker");
  const target = path.join(settingsDir, "companion.json");
  fs.mkdirSync(settingsDir, { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify({ logDir: resolved }, null, 2)}\n`, "utf8");
  console.log(`Saved CS:GO log folder: ${resolved}`);
  console.log(`Settings: ${target}`);
} catch (error) {
  console.error(error?.message || error);
  process.exit(1);
}
