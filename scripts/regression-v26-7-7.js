import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");

assert(
  dockerfile.includes("COPY --from=build /app/src/utils ./src/utils"),
  "Production runtime must include src/utils because backend/database.js imports those modules."
);
console.log("✓ Railway runtime image includes src/utils required by backend/database.js");

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2677-runtime-"));
try {
  fs.cpSync(path.join(root, "backend"), path.join(runtime, "backend"), { recursive: true });
  fs.cpSync(path.join(root, "shared"), path.join(runtime, "shared"), { recursive: true });
  fs.mkdirSync(path.join(runtime, "src"), { recursive: true });
  fs.cpSync(path.join(root, "src", "utils"), path.join(runtime, "src", "utils"), { recursive: true });
  fs.copyFileSync(path.join(root, "package.json"), path.join(runtime, "package.json"));

  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", "await import('./backend/database.js'); console.log('database-import-ok')"],
    { cwd: runtime, encoding: "utf8" }
  );

  assert.equal(
    result.status,
    0,
    `Runtime-shaped database import failed:\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`
  );
  assert(result.stdout.includes("database-import-ok"));
  console.log("✓ backend/database.js resolves successfully from a production-runtime-shaped filesystem");
  console.log("\nv26.7.7 Railway runtime packaging regression passed");
} finally {
  fs.rmSync(runtime, { recursive: true, force: true });
}
