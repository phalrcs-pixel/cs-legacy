import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const viteBin = path.join(projectRoot, "node_modules", "vite", "bin", "vite.js");
const companionEntry = path.join(projectRoot, "companion", "index.js");

const children = [];
let stopping = false;

function start(label, args) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    stdio: "inherit",
    env: { ...process.env },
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
}

function stopAll(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(exitCode), 250);
}

console.log("Starting local CS:GO companion + tracker connected to the hosted backend...\n");
console.log("Remote settings are loaded from .env.remote.local.\n");

start("Companion", [companionEntry]);
start("Website", [viteBin, "--mode", "remote"]);

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
