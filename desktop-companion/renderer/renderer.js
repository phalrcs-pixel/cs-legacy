const el = (id) => document.getElementById(id);
let state;

function prettyTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString();
}


function prettyAge(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return "—";
  const seconds = Math.max(0, Math.floor(Number(ms) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
}

function render(next) {
  state = next;
  const cloud = next.cloud || {};
  const log = next.log || {};
  const badge = el("cloudBadge");
  const cloudState = cloud.connectionState || "not-configured";
  badge.className = `badge ${cloudState === "connected" ? "connected" : ["offline", "reconnecting", "error"].includes(cloudState) ? "error" : "neutral"}`;
  badge.textContent = cloudState === "connected" ? "Connected" : cloudState === "reconnecting" ? "Reconnecting…" : cloudState === "offline" ? "Offline" : cloudState === "error" ? "Connection issue" : "Waiting";
  el("cloudState").textContent = cloudState === "not-configured" ? "Not configured" : cloudState;
  el("logState").textContent = log.hasLog ? "Tracking" : log.watching ? "Waiting for log" : "Folder not found";
  el("logFile").textContent = log.fileName || "—";
  el("lastCloud").textContent = prettyTime(cloud.lastSuccessAt);
  el("parserState").textContent = cloud.parserLocation === "desktop-companion"
    ? (cloud.lastParsedSessionId ? "Desktop parser active" : "Desktop parser ready")
    : "Waiting for match";
  el("lastParsed").textContent = prettyTime(cloud.lastParsedAt);
  el("queueState").textContent = cloud.pendingUpload ? `Queued · ${prettyTime(cloud.pendingSavedAt)}` : "Empty";
  el("logFreshness").textContent = log.hasLog ? (cloud.logStale ? `Stale · ${prettyAge(cloud.logAgeMs)}` : prettyAge(cloud.logAgeMs)) : "Waiting for log";
  el("recoveryState").textContent = cloud.connectionState === "connected"
    ? (cloud.lastRecoveredAt ? `Recovered ${prettyTime(cloud.lastRecoveredAt)}` : "Ready")
    : cloud.nextRetryAt
      ? `Retry ${prettyTime(cloud.nextRetryAt)} · ${cloud.consecutiveFailures || 0} failed`
      : "Ready";
  el("logFolder").textContent = log.logDir || "CS:GO log folder was not found automatically.";
  el("pathSource").textContent = log.pathSource || "missing";
  el("backendUrl").value = next.settings?.backendUrl || "";
  el("tokenHint").textContent = next.settings?.hasSyncToken
    ? `Saved token: ${next.settings.syncTokenPreview}. Leave the field blank to keep it.`
    : "No sync token is saved yet.";
  el("openAdmin").disabled = !next.settings?.backendUrl;
  el("autoStart").checked = Boolean(next.autoStart);
  el("gameControl").checked = Boolean(next.game?.enabled);
  el("gameControl").disabled = !next.runtimeReady;
  el("copyLaunchOptions").disabled = !next.runtimeReady;
  el("gameState").textContent = next.game?.message || "";
  const startup = el("startupError");
  if (next.startupError) {
    startup.textContent = next.startupError;
    startup.classList.remove("hidden");
  } else {
    startup.classList.add("hidden");
  }
  el("chooseFolder").disabled = !next.runtimeReady;
  el("clearFolder").disabled = !next.runtimeReady;
  if (cloud.lastError || cloud.lastLogError) {
    el("cloudError").textContent = cloud.lastError || cloud.lastLogError;
    el("cloudError").classList.remove("hidden");
  } else {
    el("cloudError").classList.add("hidden");
  }
}

async function refresh() {
  try { render(await window.companion.getState()); } catch (error) { console.error(error); }
}

el("saveCloud").addEventListener("click", async () => {
  el("cloudError").classList.add("hidden");
  try {
    const next = await window.companion.saveCloud({
      backendUrl: el("backendUrl").value,
      syncToken: el("syncToken").value,
    });
    el("syncToken").value = "";
    render(next);
  } catch (error) {
    el("cloudError").textContent = error?.message || String(error);
    el("cloudError").classList.remove("hidden");
  }
});
el("chooseFolder").addEventListener("click", async () => render(await window.companion.chooseLogFolder()));
el("clearFolder").addEventListener("click", async () => render(await window.companion.clearLogFolder()));
el("gameControl").addEventListener("change", async (event) => render(await window.companion.setGameControl(event.target.checked)));
el("copyLaunchOptions").addEventListener("click", async (event) => {
  await window.companion.copyLaunchOptions();
  event.target.textContent = "Copied";
  setTimeout(() => { event.target.textContent = "Copy Launch Options"; }, 2000);
});
el("openAdmin").addEventListener("click", () => window.companion.openAdmin());
el("autoStart").addEventListener("change", async (event) => {
  event.target.checked = await window.companion.setAutoStart(event.target.checked);
});
el("quit").addEventListener("click", () => window.companion.quit());

window.companion.onState(render);
refresh();
