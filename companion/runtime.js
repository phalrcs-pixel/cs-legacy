import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { CsgoLogService } from "./CsgoLogService.js";
import { createCsgoApiHandler } from "./httpApi.js";
import { CloudRelay } from "./CloudRelay.js";
import { GameControl } from "./GameControl.js";
import { GameStateFeed } from "./GameStateFeed.js";
import { CSGO_SERVICE_MODES } from "../shared/csgoProtocol.js";

export function getCompanionPaths() {
  const settingsDir = path.join(os.homedir(), ".cs-match-tracker");
  return {
    settingsDir,
    companionSettingsPath: path.join(settingsDir, "companion.json"),
    cloudSettingsPath: path.join(settingsDir, "cloud.json"),
    gameControlPath: path.join(settingsDir, "game-control.json"),
    pendingSnapshotPath: path.join(settingsDir, "pending-cloud-snapshot.json"),
  };
}

export function loadCloudSettings(cloudSettingsPath = getCompanionPaths().cloudSettingsPath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(cloudSettingsPath, "utf8"));
    return {
      backendUrl: typeof parsed?.backendUrl === "string" ? parsed.backendUrl.trim() : "",
      syncToken: typeof parsed?.syncToken === "string" ? parsed.syncToken.trim() : "",
    };
  } catch {
    return { backendUrl: "", syncToken: "" };
  }
}

export function saveCloudSettings(
  { backendUrl, syncToken },
  cloudSettingsPath = getCompanionPaths().cloudSettingsPath,
) {
  const settingsDir = path.dirname(cloudSettingsPath);
  fs.mkdirSync(settingsDir, { recursive: true });
  fs.writeFileSync(
    cloudSettingsPath,
    `${JSON.stringify({ backendUrl, syncToken }, null, 2)}\n`,
    { encoding: "utf8", mode: 0o600 },
  );
}

export async function startCompanionRuntime({
  host = process.env.CSGO_COMPANION_HOST || "127.0.0.1",
  port = Number(process.env.CSGO_COMPANION_PORT || 4177),
  backendUrl = process.env.CSMT_REMOTE_BACKEND_URL || "",
  syncToken = process.env.CSMT_SYNC_TOKEN || "",
  configPath = getCompanionPaths().companionSettingsPath,
} = {}) {
  const paths = getCompanionPaths();
  fs.mkdirSync(paths.settingsDir, { recursive: true });

  const service = new CsgoLogService({ configPath });
  // CS:GO reads the settings file when it starts, so a new one works from the next start of the game.
  const gameState = new GameStateFeed({ url: `http://127.0.0.1:${port}/api/csgo/game-state`, service, relay: () => cloudRelay });
  const apiHandler = createCsgoApiHandler({
    service,
    gameState,
    serviceMode: CSGO_SERVICE_MODES.standalone,
  });
  const server = http.createServer((req, res) => apiHandler(req, res));

  const gameControl = new GameControl({ service, settingsPath: paths.gameControlPath });
  let cloudRelay = new CloudRelay({ service, backendUrl, syncToken, queuePath: paths.pendingSnapshotPath, gameControl });
  service.start();
  gameState.install();
  cloudRelay.start();

  await new Promise((resolve, reject) => {
    const handleError = (error) => {
      server.off("listening", handleListening);
      reject(error);
    };
    const handleListening = () => {
      server.off("error", handleError);
      resolve();
    };
    server.once("error", handleError);
    server.once("listening", handleListening);
    server.listen(port, host);
  });

  let closed = false;

  return {
    host,
    port,
    paths,
    service,
    gameControl,
    gameState,
    get cloudRelay() {
      return cloudRelay;
    },
    getStatus() {
      return {
        localUrl: `http://${host}:${port}`,
        log: service.getStatus(),
        cloud: cloudRelay.getStatus(),
        game: gameControl.getStatus(),
        feed: gameState.getStatus(),
      };
    },
    updateCloud({ backendUrl: nextBackendUrl, syncToken: nextSyncToken }) {
      cloudRelay.stop();
      cloudRelay = new CloudRelay({
        service,
        backendUrl: nextBackendUrl,
        syncToken: nextSyncToken,
        queuePath: paths.pendingSnapshotPath,
        gameControl,
      });
      cloudRelay.start();
      return cloudRelay.getStatus();
    },
    async close() {
      if (closed) return;
      closed = true;
      cloudRelay.stop();
      gameControl.stop();
      service.stop();
      if (!server.listening) return;
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
