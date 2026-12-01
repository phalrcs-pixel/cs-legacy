import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const viteBin = path.join(projectRoot, "node_modules", "vite", "bin", "vite.js");
const backendEntry = path.join(projectRoot, "backend", "index.js");
const companionEntry = path.join(projectRoot, "companion", "index.js");

const baseEnv = { ...process.env };
const children = [];
let stopping = false;

function start(label, args, extraEnv = {}) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    stdio: "inherit",
    env: { ...baseEnv, ...extraEnv },
  });

  child.on("error", (error) => {
    if (stopping) return;
    console.error(`${label} failed to start: ${error.message}`);
    stopAll(1);
  });

  child.on("exit", (code, signal) => {
    if (stopping) return;
    if (code && code !== 0) {
      console.error(`${label} exited with code ${code}.`);
      stopAll(code);
    } else if (signal) {
      console.error(`${label} stopped (${signal}).`);
      stopAll(1);
    }
  });

  children.push(child);
  return child;
}

function stopAll(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach((child) => {
    if (!child.killed) child.kill("SIGTERM");
  });
  setTimeout(() => process.exit(exitCode), 250);
}

console.log("Starting backend database, CS:GO companion, and React website...\n");

// Launch Node programs directly instead of spawning `npm.cmd`.
// This avoids Windows/Node spawn EINVAL issues with .cmd wrappers.
start("Backend", ["--no-warnings", backendEntry]);
start("Companion", [companionEntry]);
start("Website", [viteBin, "--mode", "companion"], {
  VITE_CSGO_COMPANION_URL: "http://127.0.0.1:4177",
  VITE_CSMT_BACKEND_URL: "http://127.0.0.1:4180",
});

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
