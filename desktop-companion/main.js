import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const logDir = path.join(os.homedir(), ".cs-match-tracker");
const desktopLogPath = path.join(logDir, "desktop-companion.log");

function logDesktop(message, error) {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const details = error
      ? `\n${error?.stack || error?.message || String(error)}`
      : "";
    fs.appendFileSync(
      desktopLogPath,
      `[${new Date().toISOString()}] ${message}${details}\n`,
      "utf8",
    );
  } catch {
    // Logging must never prevent the app from starting.
  }
}

logDesktop(`Desktop companion booting. packaged=${app.isPackaged} appPath=${app.getAppPath()}`);

let startCompanionRuntime;
let loadCloudSettings;
let saveCloudSettings;
let runtime;
let mainWindow;
let tray;
let quitting = false;
let startupError = "";
let cloudSettings = { backendUrl: "", syncToken: "" };
const launchHidden = process.argv.includes("--hidden");

async function loadCompanionCore() {
  const coreRoot = path.join(here, "core");
  const runtimePath = path.join(coreRoot, "companion", "runtime.js");
  logDesktop(`Loading companion core from ${runtimePath}`);
  const module = await import(pathToFileURL(runtimePath).href);
  startCompanionRuntime = module.startCompanionRuntime;
  loadCloudSettings = module.loadCloudSettings;
  saveCloudSettings = module.saveCloudSettings;
  logDesktop("Companion core loaded.");
}

function normalizeBackendUrl(value) {
  const text = String(value || "").trim();
  if (/^https?:\/\/https?:\/\//i.test(text)) {
    throw new Error("The backend URL contains http:// or https:// twice.");
  }
  const parsed = new URL(text);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("The backend URL must start with https:// or http://.");
  }
  if (["http", "https"].includes(parsed.hostname.toLowerCase())) {
    throw new Error("The backend URL is malformed.");
  }
  return parsed.origin;
}

function publicState() {
  const status = runtime?.getStatus() || {};
  return {
    localUrl: status.localUrl || "http://127.0.0.1:4177",
    log: status.log || {},
    cloud: status.cloud || {
      enabled: false,
      backendOrigin: cloudSettings.backendUrl || "",
      connectionState: "not-configured",
      lastSuccessAt: "",
      lastError: "",
    },
    game: status.game || { enabled: false, state: "idle", message: "" },
    settings: {
      backendUrl: cloudSettings.backendUrl || "",
      hasSyncToken: Boolean(cloudSettings.syncToken),
      syncTokenPreview: cloudSettings.syncToken
        ? `${cloudSettings.syncToken.slice(0, 4)}••••${cloudSettings.syncToken.slice(-4)}`
        : "",
    },
    autoStart: app.getLoginItemSettings().openAtLogin,
    runtimeReady: Boolean(runtime),
    startupError,
  };
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("companion:state", publicState());
  }
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const state = publicState();
  const connected = state.cloud.connectionState === "connected";
  tray.setToolTip(
    connected
      ? "CS Match Tracker Companion — connected"
      : `CS Match Tracker Companion — ${state.cloud.connectionState || "waiting"}`,
  );
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Companion", click: showWindow },
    {
      label: "Open Hosted Admin",
      enabled: Boolean(state.settings.backendUrl),
      click: openAdmin,
    },
    { type: "separator" },
    { label: connected ? "Cloud: Connected" : `Cloud: ${state.cloud.connectionState || "waiting"}`, enabled: false },
    { label: state.cloud?.pendingUpload ? "Recovery queue: pending upload" : "Recovery queue: clear", enabled: false },
    { label: state.log?.hasLog ? `Log: ${state.log.fileName}` : "Log: waiting", enabled: false },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTrayIcon() {
  const iconPath = path.join(here, "assets", "tray.png");
  const icon = nativeImage.createFromPath(iconPath);
  return icon.isEmpty() ? nativeImage.createEmpty() : icon;
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function openAdmin() {
  const backend = cloudSettings.backendUrl || runtime?.getStatus()?.cloud?.backendOrigin;
  if (!backend) return;
  await shell.openExternal(`${backend.replace(/\/$/, "")}/admin`);
}

async function createWindow() {
  logDesktop("Creating main window.");
  mainWindow = new BrowserWindow({
    width: 760,
    height: 720,
    minWidth: 640,
    minHeight: 620,
    show: false,
    title: "CS Match Tracker Companion",
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.removeMenu();
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    logDesktop(`Renderer process exited: ${details?.reason || "unknown"}`);
  });
  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    logDesktop(`Renderer failed to load (${code}): ${description}`);
  });
  await mainWindow.loadFile(path.join(here, "renderer", "index.html"));
  if (!launchHidden) {
    mainWindow.show();
    mainWindow.focus();
  }
  logDesktop(`Main window loaded. hidden=${launchHidden}`);
  mainWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

async function startRuntime() {
  cloudSettings = loadCloudSettings();
  try {
    runtime = await startCompanionRuntime({
      backendUrl: cloudSettings.backendUrl,
      syncToken: cloudSettings.syncToken,
    });
  } catch (error) {
    const message = String(error?.message || error);
    if (!/URL|backend/i.test(message)) throw error;
    logDesktop("Saved cloud URL was invalid; starting without cloud relay.", error);
    runtime = await startCompanionRuntime({ backendUrl: "", syncToken: "" });
  }
  runtime.service.on("change", broadcastState);
  startupError = "";
  logDesktop("Companion runtime started.");
  broadcastState();
}

ipcMain.handle("companion:get-state", () => publicState());
ipcMain.handle("companion:save-cloud", async (_event, values) => {
  const backendUrl = normalizeBackendUrl(values?.backendUrl);
  const syncToken = String(values?.syncToken || cloudSettings.syncToken || "").trim();
  if (syncToken.length < 24) {
    throw new Error("The sync token is too short. Use the long CSMT sync token from Railway.");
  }
  cloudSettings = { backendUrl, syncToken };
  saveCloudSettings(cloudSettings);
  if (!runtime) throw new Error("The companion runtime is not ready yet. Close any older companion process and reopen this app.");
  runtime.updateCloud(cloudSettings);
  broadcastState();
  return publicState();
});
ipcMain.handle("companion:choose-log-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose CS:GO logs folder",
    properties: ["openDirectory"],
  });
  if (!result.canceled && result.filePaths[0]) {
    if (!runtime) throw new Error("The companion runtime is not ready yet.");
    runtime.service.saveLogDir(result.filePaths[0]);
  }
  broadcastState();
  return publicState();
});
ipcMain.handle("companion:clear-log-folder", () => {
  if (!runtime) throw new Error("The companion runtime is not ready yet.");
  runtime.service.clearSavedLogDir();
  broadcastState();
  return publicState();
});
ipcMain.handle("companion:set-game-control", (_event, enabled) => {
  if (!runtime) throw new Error("The companion runtime is not ready yet.");
  runtime.gameControl.setEnabled(enabled);
  broadcastState();
  return publicState();
});
ipcMain.handle("companion:copy-launch-options", () => {
  if (!runtime) throw new Error("The companion runtime is not ready yet.");
  // Saved first, so the game and the companion keep using the same password.
  runtime.gameControl.save();
  clipboard.writeText(runtime.gameControl.launchOptions);
});
ipcMain.handle("companion:open-admin", openAdmin);
ipcMain.handle("companion:get-auto-start", () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle("companion:set-auto-start", (_event, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    args: Boolean(enabled) ? ["--hidden"] : [],
  });
  broadcastState();
  return app.getLoginItemSettings().openAtLogin;
});
ipcMain.handle("companion:quit", () => {
  quitting = true;
  app.quit();
});

process.on("uncaughtException", (error) => {
  logDesktop("Uncaught exception.", error);
  if (app.isReady()) dialog.showErrorBox("CS Match Tracker Companion error", String(error?.stack || error));
});
process.on("unhandledRejection", (error) => {
  logDesktop("Unhandled rejection.", error);
});

app.on("before-quit", () => { quitting = true; });

logDesktop("Registering app.whenReady startup handler.");
app.whenReady().then(async () => {
  logDesktop("Electron app is ready.");

  // Create and show the UI first. Even if the log service or cloud relay has a
  // startup problem, the user should always get a visible window explaining it.
  try {
    await createWindow();
    logDesktop("Initial window created successfully.");
  } catch (error) {
    logDesktop("Main window creation failed.", error);
    dialog.showErrorBox(
      "CS Match Tracker Companion could not open",
      `${String(error?.message || error)}\n\nDiagnostic log:\n${desktopLogPath}`,
    );
    return;
  }

  try {
    await loadCompanionCore();
    await startRuntime();
  } catch (error) {
    startupError = error?.code === "EADDRINUSE"
      ? "Port 4177 is already in use by another companion process. Close the old companion, then click this app again."
      : String(error?.message || error);
    logDesktop("Companion runtime startup failed; keeping the window open.", error);
    broadcastState();
    dialog.showErrorBox(
      "Companion runtime issue",
      `${startupError}\n\nThe desktop window will remain open so you can see the diagnostic state.\n\nDiagnostic log:\n${desktopLogPath}`,
    );
  }

  try {
    tray = new Tray(createTrayIcon());
    tray.on("double-click", showWindow);
    updateTrayMenu();
    logDesktop("Tray icon created.");
  } catch (error) {
    logDesktop("Tray icon could not be created; companion will continue with its window.", error);
  }

  setInterval(broadcastState, 2000).unref?.();
}).catch((error) => {
  logDesktop("Unexpected app.whenReady failure.", error);
  dialog.showErrorBox(
    "CS Match Tracker Companion startup error",
    `${String(error?.message || error)}\n\nDiagnostic log:\n${desktopLogPath}`,
  );
});

app.on("activate", () => showWindow());

app.on("will-quit", async () => {
  if (runtime) await runtime.close();
});
