import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const scripts = fs.readdirSync(new URL("./", import.meta.url))
  .filter((name) => /^regression-v.*\.js$/.test(name))
  .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

for (const script of scripts) {
  console.log(`\n### ${script}`);
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url))], {
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

console.log(`\n✓ ${scripts.length} regression suites passed.`);
