import { unpackData } from "../utils/packedData.js";

const configuredBackendUrl = String(
  import.meta.env.VITE_CSMT_BACKEND_URL || ""
).trim();

const configuredPublicSiteUrl = String(
  import.meta.env.VITE_CSMT_PUBLIC_SITE_URL || ""
).trim();

const syncToken = String(
  import.meta.env.VITE_CSMT_SYNC_TOKEN || ""
).trim();

const browserOrigin = window.location.origin;
const isLocalBrowser = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const defaultBackendOrigin = isLocalBrowser
  ? "http://127.0.0.1:4180"
  : browserOrigin;

const backendOrigin = (configuredBackendUrl || defaultBackendOrigin).replace(/\/$/, "");
const publicSiteOrigin = (
  configuredPublicSiteUrl || configuredBackendUrl || browserOrigin
).replace(/\/$/, "");

export const backendConnection = Object.freeze({
  origin: backendOrigin,
  publicSiteOrigin,
  apiVersion: 1,
  hasSyncToken: Boolean(syncToken),
  isRemote: backendOrigin !== "http://127.0.0.1:4180",
  sameOrigin: backendOrigin === browserOrigin,
});

function endpoint(pathname) {
  return `${backendConnection.origin}/api/v1${pathname}`;
}

async function requestJson(pathname, options = {}) {
  const headers = new Headers(options.headers || {});
  const method = String(options.method || "GET").toUpperCase();

  if (syncToken) {
    headers.set("X-CSMT-Sync-Token", syncToken);
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-CSMT-Admin-Request", "1");
  }

  const response = await fetch(endpoint(pathname), {
    cache: "no-store",
    credentials: "include",
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : null;

  if (!response.ok) {
    const error = new Error(payload?.error || `Backend request failed (${response.status}).`);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

export function getBackendHealth() {
  return requestJson("/health");
}

export function getAdminSession() {
  return requestJson("/auth/me");
}

export function loginAdmin(password) {
  return requestJson("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

export function logoutAdmin() {
  return requestJson("/auth/logout", { method: "POST" });
}


// `packed` is a smaller, exact form of the same data. A server without it answers with the plain form.
let publicDataTag = "";

// The full history is large, so ask the server to answer only when it changed.
// Returns null when the data this page already shows is still current.
export async function getPublicData({ onlyIfChanged = false } = {}) {
  const response = await fetch(endpoint("/public-data?packed=1"), {
    // A returning visitor keeps their copy, and the server only confirms it is still current.
    cache: onlyIfChanged ? "no-store" : "no-cache",
    credentials: "include",
    headers: onlyIfChanged && publicDataTag ? { "If-None-Match": publicDataTag } : {},
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`Backend request failed (${response.status}).`);
  const payload = await response.json();
  publicDataTag = response.headers.get("etag") || "";
  return payload?.packed ? unpackData(payload) : payload;
}

export function getBackendStats() {
  return requestJson("/stats");
}

export function getBackendBackup() {
  return requestJson("/backup");
}

export function getBackendBootstrap() {
  return requestJson("/backup?compact=1&recover=0");
}

export function getBackendBackupStreamUrl() {
  return endpoint("/backup-stream");
}

export async function restoreBackendBackupStream(file, { onProgress } = {}) {
  if (!file) throw new Error("Choose a streamed backup file first.");

  const start = await requestJson("/backup-upload/start", { method: "POST" });
  const uploadId = String(start?.uploadId || "");
  const chunkSize = Math.max(256 * 1024, Number(start?.chunkSize) || (4 * 1024 * 1024));
  if (!uploadId) throw new Error("Backend did not create a backup upload session.");

  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  for (let index = 0; index < totalChunks; index += 1) {
    const startByte = index * chunkSize;
    const endByte = Math.min(file.size, startByte + chunkSize);
    const body = file.slice(startByte, endByte);
    await requestJson(`/backup-upload/${encodeURIComponent(uploadId)}/chunks/${index}`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body,
    });
    onProgress?.({
      uploadedBytes: endByte,
      totalBytes: file.size,
      chunkIndex: index + 1,
      totalChunks,
    });
  }

  return requestJson(`/backup-upload/${encodeURIComponent(uploadId)}/finish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ totalChunks, totalBytes: file.size }),
  });
}

export function runBackendStorageCleanup() {
  return requestJson("/maintenance/cleanup", { method: "POST" });
}

export function replaceBackendBackup(backup) {
  return requestJson("/backup", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(backup),
  });
}

export function putBackendStateDelta(data, baseRevision) {
  return requestJson("/state-delta", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "cs-match-tracker-state-delta",
      version: 1,
      baseRevision,
      data,
    }),
  });
}

export function putBackendTournamentState(data) {
  return requestJson("/tournament-state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "cs-match-tracker-tournament-state",
      version: 1,
      data,
    }),
  });
}

export function getBackendCollection(collection) {
  const allowed = new Set(["matches", "players", "teams", "tournaments"]);
  if (!allowed.has(collection)) {
    throw new Error("Unknown backend collection.");
  }
  return requestJson(`/${collection}`);
}

export function getBackendItem(collection, id) {
  return requestJson(`/${collection}/${encodeURIComponent(id)}`);
}

export function getBackendLiveMatch(sessionId = null) {
  if (sessionId) {
    return requestJson(`/live-matches/${encodeURIComponent(sessionId)}`);
  }
  return requestJson("/live-match");
}

// The maps, odds and player totals of the series the live map belongs to.
export function getBackendLiveSeries() {
  return requestJson("/live-series");
}

// Clocks, health, guns and positions from the game itself, while a match is live.
export const getBackendGameStateUrl = () => endpoint("/game-state-events");

export function getBackendLiveEventsUrl(sessionId = null) {
  const suffix = sessionId
    ? `/live-events/${encodeURIComponent(sessionId)}`
    : "/live-events";
  return endpoint(suffix);
}

export function getSpectatorUrl(sessionId) {
  if (!sessionId) return "";
  return `${backendConnection.publicSiteOrigin}/live/${encodeURIComponent(sessionId)}`;
}

export function putBackendLiveMatch(payload) {
  return requestJson("/live-match", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function clearBackendLiveMatch() {
  return requestJson("/live-match", { method: "DELETE" });
}

export function restoreQuarantinedLog(matchId,logText,fileName){
  return requestJson(`/matches/${encodeURIComponent(matchId)}/restore-log`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({logText,fileName})});
}

export function getArchivedLogs({matchId='',search='',offset=0}={}){
  return requestJson(`/raw-logs?${new URLSearchParams({matchId,search,offset:String(offset)})}`);
}
export function archivedLogDownloadUrl(id){return endpoint(`/raw-logs/${encodeURIComponent(id)}`);}
export function restoreArchivedLog(matchId,archiveId){
  return requestJson(`/matches/${encodeURIComponent(matchId)}/restore-log`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({archiveId})});
}
