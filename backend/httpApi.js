import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { brotliCompress, constants as zlib, gunzip, gzip } from "node:zlib";
import { promisify } from "node:util";
import path from "node:path";
import { URL } from "node:url";
import { createAdminAuth } from "./auth.js";
import { withoutPrivateLiveData } from "./database.js";
import {
  CSGO_COMPANION_PROTOCOL_VERSION,
  CSGO_ENDPOINTS,
  CSGO_SERVICE_MODES,
  CSGO_STATUS_EVENT,
  withCompanionMetadata,
} from "../shared/csgoProtocol.js";
import { sameLiveMatchIdentity } from "../shared/statEngine/liveMatchIdentity.js";
import { Worker } from "node:worker_threads";
import { packData } from "../src/utils/packedData.js";
import { isOlderLiveCopy } from "../src/utils/liveOrder.js";
import { repeatsSavedMap, savedMatchLog } from "../src/utils/matchDataQuality.js";
import { buildLiveSeries, liveTournament } from "../src/utils/liveSeries.js";
import {
  bindCompanionLiveMatchToActiveSession,
  canonicalizeLivePayload,
} from "../shared/statEngine/liveSessionBinding.js";

const API_PREFIX = "/api/v1";
const MAX_BODY_BYTES = 128 * 1024 * 1024;
const BACKUP_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_BACKUP_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
const BACKUP_UPLOAD_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const LOGIN_MAX_BODY_BYTES = 4 * 1024;
const LOGIN_MAX_TRACKED_ADDRESSES = 5000;
// Attackers can rotate addresses. Past this many recent failures overall, slow
// every attempt down instead of locking the real administrator out.
const LOGIN_GLOBAL_SLOWDOWN_FAILURES = 50;
const LOGIN_SLOWDOWN_MS = 1500;
const PUBLIC_DATA_MAX_AGE_MS = 10 * 60 * 1000;
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const brotliAsync = promisify(brotliCompress);

const CONTENT_TYPES = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
});

function setCommonHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "DENY");
}

function setCors(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE,OPTIONS");
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-CSMT-Sync-Token, X-CSMT-Admin-Request, Authorization"
  );
}

function sendJson(response, statusCode, payload) {
  setCommonHeaders(response);
  setCors(response);
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    let tooLarge = false;

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > maxBytes) {
        tooLarge = true;
        body = "";
        return;
      }
      if (!tooLarge) body += chunk;
    });
    request.on("end", () => {
      if (tooLarge) {
        const error = new Error(`Request body is too large. Maximum is ${maxBytes >= 1024 * 1024 ? `${Math.floor(maxBytes / 1024 / 1024)} MB` : `${Math.floor(maxBytes / 1024)} KB`}.`);
        error.statusCode = 413;
        reject(error);
        return;
      }
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        const error = new Error("Request body must be valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function readBufferBody(request, maxBytes = MAX_BACKUP_UPLOAD_CHUNK_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let tooLarge = false;

    request.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) {
        const error = new Error(`Upload chunk is too large. Maximum is ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
        error.statusCode = 413;
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks, bytes));
    });
    request.on("error", reject);
  });
}

function backupUploadRoot(database) {
  return path.join(path.dirname(database.databasePath), "restore-uploads");
}

function validUploadId(value) {
  return /^[a-f0-9-]{20,64}$/i.test(String(value || ""));
}

function cleanupBackupUploads(root) {
  fs.mkdirSync(root, { recursive: true });
  const now = Date.now();
  for (const name of fs.readdirSync(root)) {
    const target = path.join(root, name);
    try {
      const stat = fs.statSync(target);
      if (now - stat.mtimeMs <= BACKUP_UPLOAD_MAX_AGE_MS) continue;
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup only.
    }
  }
}

// A client that disconnects never drains; settle on close as well so an
// abandoned download cannot hold the export open forever.
function drained(response) {
  if (response.destroyed) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      response.off("drain", done);
      response.off("close", done);
      resolve();
    };
    response.on("drain", done);
    response.on("close", done);
  });
}

async function streamBackupNdjson(response, database) {
  setCommonHeaders(response);
  setCors(response);
  response.statusCode = 200;
  response.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader(
    "Content-Disposition",
    `attachment; filename="cs-legacy-backup-${new Date().toISOString().slice(0, 10)}.ndjson"`
  );

  for (const record of database.iterateBackupStreamRecords()) {
    const writable = response.write(`${JSON.stringify(record)}\n`);
    if (!writable) await drained(response);
    if (response.destroyed) return;
  }
  response.end();
}

function decodePathPart(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    const error = new Error("Malformed request path.");
    error.statusCode = 400;
    throw error;
  }
}

function collectionRoute(pathname) {
  const match = pathname.match(/^\/api\/v1\/(matches|players|teams|tournaments)(?:\/([^/]+))?$/);
  if (!match) return null;
  return { collection: match[1], id: match[2] ? decodePathPart(match[2]) : null };
}

function normalizeToken(value) {
  return String(value || "").trim();
}

function requestToken(request) {
  const direct = normalizeToken(request.headers["x-csmt-sync-token"]);
  if (direct) return direct;

  const authorization = normalizeToken(request.headers.authorization);
  if (authorization.toLowerCase().startsWith("bearer ")) {
    return normalizeToken(authorization.slice(7));
  }

  return "";
}

function tokensMatch(expected, received) {
  const left = Buffer.from(normalizeToken(expected));
  const right = Buffer.from(normalizeToken(received));
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function publicDatabaseStats(stats) {
  return {
    matches: stats.matches,
    teams: stats.teams,
    players: stats.players,
    tournaments: stats.tournaments,
    hasCurrentMatch: stats.hasCurrentMatch,
    hasLiveMatch: stats.hasLiveMatch,
    liveSessions: stats.liveSessions,
    hasCompanionRelay: stats.hasCompanionRelay,
    companionUpdatedAt: stats.companionUpdatedAt,
    lastSyncedAt: stats.lastSyncedAt,
    liveMatchUpdatedAt: stats.liveMatchUpdatedAt,
  };
}

function publicStorageStats(stats) {
  if (!stats) return null;
  const { volumeRoot, ...safe } = stats;
  return safe;
}

function isInsideDirectory(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

// Built code never changes under the same name, so each file is compressed once and kept.
const compressedAssets = new Map();

function compressedAsset(filePath, encoding) {
  const key = `${encoding}:${filePath}`;
  if (!compressedAssets.has(key)) {
    const work = fs.promises.readFile(filePath).then((body) => encoding === "br"
      ? brotliAsync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 9, [zlib.BROTLI_PARAM_SIZE_HINT]: body.length } })
      : gzipAsync(body, { level: 9 }));
    compressedAssets.set(key, work);
    work.catch(() => compressedAssets.delete(key));
  }
  return compressedAssets.get(key);
}

// Files in a folder named "private" hold bot settings, so they need an Admin login.
function isPrivateFile(staticDir, filePath) {
  return path.relative(staticDir, path.dirname(filePath)).toLowerCase().split(path.sep).includes("private");
}

function sendStaticFile(request, response, filePath, isPrivate = false) {
  const extension = path.extname(filePath).toLowerCase();
  const contentType = CONTENT_TYPES[extension] || "application/octet-stream";
  const isAsset = filePath.includes(`${path.sep}assets${path.sep}`);
  const isPicture = filePath.includes(`${path.sep}art${path.sep}`);

  setCommonHeaders(response);
  response.statusCode = 200;
  response.setHeader("Content-Type", contentType);
  response.setHeader(
    "Cache-Control",
    isPrivate ? "private, no-cache" : isAsset ? "public, max-age=31536000, immutable" : isPicture ? "public, max-age=86400" : "no-cache"
  );

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const sendPlain = () => fs.createReadStream(filePath).on("error", () => response.destroy()).pipe(response);
  if (!isAsset || ![".js", ".css"].includes(extension)) { sendPlain(); return; }
  response.setHeader("Vary", "Accept-Encoding");
  const accepted = String(request.headers["accept-encoding"] || "");
  const encoding = /\bbr\b/i.test(accepted) ? "br" : /\bgzip\b/i.test(accepted) ? "gzip" : "";
  if (!encoding) { sendPlain(); return; }
  compressedAsset(filePath, encoding).then((body) => {
    response.setHeader("Content-Encoding", encoding);
    response.setHeader("Content-Length", body.length);
    response.end(body);
  }, sendPlain);
}

function serveFrontend(request, response, staticDir, pathname, allowPrivate) {
  if (!staticDir || !fs.existsSync(staticDir)) return false;
  if (request.method !== "GET" && request.method !== "HEAD") return false;

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.statusCode = 400;
    response.end("Bad request");
    return true;
  }

  const requestedRelative = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const requestedFile = path.resolve(staticDir, requestedRelative);

  if (isInsideDirectory(staticDir, requestedFile)) {
    try {
      if (fs.statSync(requestedFile).isFile()) {
        const isPrivate = isPrivateFile(staticDir, requestedFile);
        if (isPrivate && !allowPrivate()) {
          response.setHeader("Cache-Control", "no-store");
          sendJson(response, 401, { error: "Admin login required." });
          return true;
        }
        sendStaticFile(request, response, requestedFile, isPrivate);
        return true;
      }
    } catch {
      // SPA routes intentionally fall through to index.html below.
    }
  }

  // A missing file is an error, but the dot in a name such as Virtus.pro or BC.Game does not make its page a file.
  if (path.extname(decodedPath) && !/^\/(players|teams|matches|tournaments|wrapped)\//.test(decodedPath)) return false;

  const indexFile = path.join(staticDir, "index.html");
  if (fs.existsSync(indexFile)) {
    sendStaticFile(request, response, indexFile);
    return true;
  }

  return false;
}

// X-Forwarded-For can carry caller-supplied values, so it must never decide who
// is rate limited. Behind the hosting edge, X-Real-IP is set by the edge itself.
function remoteAddress(request, trustEdge) {
  const edgeAddress = trustEdge ? String(request.headers["x-real-ip"] || "").trim() : "";
  return edgeAddress || request.socket.remoteAddress || "unknown";
}

function writeSseHeaders(response) {
  setCors(response);
  response.statusCode = 200;
  response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  response.setHeader("Cache-Control", "no-cache, no-transform");
  response.setHeader("Connection", "keep-alive");
  response.flushHeaders?.();
}

export function createBackendServer({
  database,
  host = "127.0.0.1",
  port = 4180,
  syncToken = "",
  staticDir = "",
  publicSiteUrl = "",
  adminPassword = "",
  adminSessionSecret = "",
  secureCookies = false,
  backupManager = null,
}) {
  const liveClients = new Set();
  const sessionClients = new Map();
  const companionClients = new Set();
  const normalizedSyncToken = normalizeToken(syncToken);
  const normalizedStaticDir = staticDir ? path.resolve(staticDir) : "";
  const loginFailures = new Map();
  const adminAuth = createAdminAuth({
    password: adminPassword,
    sessionSecret: adminSessionSecret,
    secureCookies,
  });
  const openLocal = !secureCookies && !normalizedSyncToken && !adminAuth.configured;

  function pruneLoginFailures(now) {
    for (const [address, entry] of loginFailures) {
      if (now - entry.startedAt >= LOGIN_WINDOW_MS) loginFailures.delete(address);
    }
    while (loginFailures.size > LOGIN_MAX_TRACKED_ADDRESSES) {
      loginFailures.delete(loginFailures.keys().next().value);
    }
  }

  // Serializing and compressing the full public history is expensive. Share one
  // build between visitors and only make them wait for it when the data has changed.
  let publicDataCache = null;
  let publicDataBuild = null;

  // On a thread of its own, so a save or a live update does not wait for it.
  async function packPublicData() {
    const { databasePath } = database;
    if (databasePath && databasePath !== ":memory:") {
      try {
        return await new Promise((resolve, reject) => {
          const worker = new Worker(new URL("./publicDataWorker.js", import.meta.url), { workerData: { databasePath } });
          worker.unref();
          worker.once("message", (body) => resolve(Buffer.from(body.buffer, body.byteOffset, body.byteLength)));
          worker.once("error", reject);
          worker.once("exit", () => reject(new Error("It stopped early.")));
        });
      } catch (error) {
        console.error("Public data could not be built in the background, building it directly:", error?.message || error);
      }
    }
    return Buffer.from(JSON.stringify(packData(database.createPublicData())));
  }

  function buildPublicData(version) {
    if (publicDataBuild?.version === version) return publicDataBuild.build;
    const build = (async () => {
      const body = await packPublicData();
      const etag = `"${crypto.createHash("sha256").update(body).digest("base64url")}"`;
      const previous = publicDataCache?.etag === etag ? publicDataCache : null;
      publicDataCache = {
        version,
        builtAt: Date.now(),
        etag,
        gzip: previous?.gzip || await gzipAsync(body, { level: 6 }),
        brotli: previous?.brotli || await brotliAsync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 7, [zlib.BROTLI_PARAM_SIZE_HINT]: body.length } }),
      };
      return publicDataCache;
    })();
    const entry = { version, build };
    publicDataBuild = entry;
    build.catch(() => {}).finally(() => {
      if (publicDataBuild === entry) publicDataBuild = null;
    });
    return build;
  }

  async function getPublicDataCache() {
    const version = database.getPublicDataVersion();
    if (publicDataCache?.version !== version) return buildPublicData(version);
    // The stored data is unchanged. Refresh an old copy for the next visitor, not this one.
    if (Date.now() - publicDataCache.builtAt >= PUBLIC_DATA_MAX_AGE_MS) {
      setTimeout(() => buildPublicData(version).catch(() => {}), 0).unref?.();
    }
    return publicDataCache;
  }

  async function sendPublicData(request, response, packed) {
    const cached = await getPublicDataCache();
    // The two forms have different bodies, so they need different tags.
    const etag = packed ? cached.etag : cached.etag.replace(/"$/, '-plain"');
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Vary", "Accept-Encoding");
    response.setHeader("ETag", etag);
    // Proxies may weaken the validator (W/"...") when they touch the response.
    const known = String(request.headers["if-none-match"] || "")
      .split(",")
      .map((value) => value.trim().replace(/^W\//, ""));
    if (known.includes(etag)) {
      response.statusCode = 304;
      response.end();
      return;
    }
    response.statusCode = 200;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    const accepted = String(request.headers["accept-encoding"] || "");
    const encoding = packed && /\bbr\b/i.test(accepted) ? "br" : /\bgzip\b/i.test(accepted) ? "gzip" : "";
    let body;
    if (packed) {
      body = encoding === "br" ? cached.brotli : encoding === "gzip" ? cached.gzip : await gunzipAsync(cached.gzip);
    } else {
      // Only pages opened before an update still ask for this form.
      cached.plain ||= gzipAsync(Buffer.from(JSON.stringify(database.createPublicData())), { level: 6 });
      body = encoding === "gzip" ? await cached.plain : await gunzipAsync(await cached.plain);
    }
    if (encoding) response.setHeader("Content-Encoding", encoding);
    response.setHeader("Content-Length", body.length);
    response.end(body);
  }

  function hasSyncAuthorization(request) {
    if (!normalizedSyncToken) return false;
    return tokensMatch(normalizedSyncToken, requestToken(request));
  }

  function requireSyncAuthorization(request, response) {
    if (openLocal) return true;
    if (!normalizedSyncToken) {
      sendJson(response, 503, {
        error: "Cloud sync is not configured on this backend.",
      });
      return false;
    }
    if (hasSyncAuthorization(request)) return true;

    sendJson(response, 401, {
      error: "This backend requires the tracker sync token for that request.",
    });
    return false;
  }

  function requireAdminOrSync(request, response, { mutation = false } = {}) {
    if (openLocal) return true;
    if (hasSyncAuthorization(request)) return true;

    if (adminAuth.isAuthenticated(request)) {
      if (
        mutation &&
        String(request.headers["x-csmt-admin-request"] || "") !== "1"
      ) {
        sendJson(response, 403, { error: "Missing admin request header." });
        return false;
      }
      return true;
    }

    sendJson(response, 401, { error: "Admin login required." });
    return false;
  }

  function spectatorConnectionCount() {
    let count = liveClients.size;
    for (const clients of sessionClients.values()) count += clients.size;
    return count;
  }

  function getSessionClients(sessionId) {
    if (!sessionClients.has(sessionId)) {
      sessionClients.set(sessionId, new Set());
    }
    return sessionClients.get(sessionId);
  }

  function broadcastLive(payload) {
    const message = `event: live-match\ndata: ${JSON.stringify(withoutPrivateLiveData(payload))}\n\n`;
    for (const client of liveClients) client.write(message);

    const sessionId = payload?.liveMatch?.sessionId || payload?.sessionId;
    if (sessionId && sessionClients.has(sessionId)) {
      for (const client of sessionClients.get(sessionId)) client.write(message);
    }
  }

  // The series around the live map. Reading every saved match takes a moment, so it is worked out once
  // per map and again only when something is saved.
  // The game's own feed: clocks, health, guns and positions. It is only worth something for seconds, so it is never stored.
  let gameState = null;
  const gameStateClients = new Set();
  let gameStateAllowed = { at: 0, live: false };
  const publicGameState = () => {
    // The feed arrives twice a second, and whether a public match is live is only worth asking every other second.
    if (Date.now() - gameStateAllowed.at > 2000) {
      gameStateAllowed = { at: Date.now(), live: withoutPrivateLiveData(database.getLiveMatch())?.liveMatch?.status === "live" };
    }
    return gameState && gameStateAllowed.live && Date.now() - gameState.at < 15000 ? gameState : null;
  };

  let liveSeries = { key: "", value: null };
  function getLiveSeries() {
    const live = withoutPrivateLiveData(database.getLiveMatch())?.liveMatch;
    if (!live?.match) return null;
    const { matchName, map, tournamentContext, teams } = live.match;
    const key = JSON.stringify([live.sessionId, matchName, map, tournamentContext, (teams || []).map((team) => team.name), database.getStateRevision()]);
    if (liveSeries.key !== key) {
      const value = buildLiveSeries({
        match: live.match,
        tournament: liveTournament(database.getTournaments(), database.getTournaments({ activeOnly: true })[0], live.match),
        matchHistory: database.getCollection("matches"),
        teamDatabase: database.getCollection("teams"),
        playerDatabase: database.getCollection("players"),
      });
      liveSeries = { key, value: value && { sessionId: live.sessionId || "", ...value } };
    }
    return liveSeries.value;
  }

  function companionStatusPayload() {
    const { snapshot, updatedAt } = database.getCompanionSnapshot();
    const ageMs = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
    const relayOnline = Boolean(snapshot) && Number.isFinite(ageMs) && ageMs < 15000;
    const status = snapshot?.status || {
      serviceAvailable: false,
      logDir: "",
      pathSource: "cloud",
      fileName: "",
      filePath: "",
      size: 0,
      modifiedAt: "",
      watching: false,
      hasLog: false,
      message: "Waiting for the desktop companion to connect to the hosted backend.",
    };

    return withCompanionMetadata(
      {
        ...status,
        serviceAvailable: relayOnline,
        relayOnline,
        relayUpdatedAt: updatedAt,
        message: relayOnline
          ? status.message
          : snapshot
            ? "Desktop companion is offline or has stopped checking in."
            : status.message,
      },
      CSGO_SERVICE_MODES.cloudRelay
    );
  }

  function broadcastCompanionStatus() {
    const payload = companionStatusPayload();
    const message = `event: ${CSGO_STATUS_EVENT}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of companionClients) client.write(message);
  }

  const heartbeat = setInterval(() => {
    for (const client of liveClients) client.write(": keep-alive\n\n");
    for (const client of gameStateClients) client.write(": keep-alive\n\n");
    for (const clients of sessionClients.values()) {
      for (const client of clients) client.write(": keep-alive\n\n");
    }
    for (const client of companionClients) client.write(": keep-alive\n\n");
  }, 15000);

  const server = http.createServer(async (request, response) => {
    setCommonHeaders(response);
    if (secureCookies) {
      response.setHeader("Strict-Transport-Security", "max-age=31536000");
    }
    setCors(response);

    if (request.method === "OPTIONS") {
      response.statusCode = 204;
      response.end();
      return;
    }

    // Requests such as "GET //" are not valid URLs. An exception here would be an
    // unhandled rejection and stop the whole server, so reject them instead.
    let url;
    try {
      url = new URL(request.url || "/", "http://localhost");
    } catch {
      sendJson(response, 400, { error: "Malformed request path." });
      return;
    }
    const pathname = url.pathname;

    try {
      if (request.method === "GET" && pathname === `${API_PREFIX}/health`) {
        const canSeeDetails = openLocal || hasSyncAuthorization(request) || adminAuth.isAuthenticated(request);
        sendJson(response, 200, {
          ok: true,
          service: "cs-match-tracker-backend",
          apiVersion: 1,
          publicSiteUrl: publicSiteUrl || null,
          writeProtection: normalizedSyncToken ? "token" : openLocal ? "open-local" : "missing-token",
          adminAuth: adminAuth.configured ? "configured" : "not-configured",
          database: publicDatabaseStats(database.getStats()),
          dataQuality: {quarantinedMatches: database.getDataQualityIssues().length, lastBlockedArchive: database.getMeta("lastArchiveValidation", null)},
          backups: (() => {
            const backup = backupManager?.getStatus?.();
            return backup ? {
              enabled: Boolean(backup.enabled),
              retention: backup.retention,
              retentionPolicy: backup.retentionPolicy || null,
              count: backup.count,
              bytes: backup.bytes || 0,
              latestBytes: backup.latestBytes || 0,
              lastBackupAt: backup.lastBackupAt,
              lastError: backup.lastError,
              lastPrune: backup.lastPrune || null,
            } : null;
          })(),
          storage: (() => {
            const storage = database.getStorageStats();
            const backup = backupManager?.getStatus?.();
            return publicStorageStats({
              ...storage,
              backupBytes: backup?.bytes || 0,
              backupRetention: backup?.retention || 0,
              trackedBytes: (storage.sqliteFilesBytes || 0) + (backup?.bytes || 0),
            });
          })(),
          spectators: { connections: spectatorConnectionCount() },
          companion: (() => {
            const status = companionStatusPayload();
            const updatedAt = status?.relayUpdatedAt || null;
            const ageMs = updatedAt ? Math.max(0, Date.now() - new Date(updatedAt).getTime()) : null;
            return {
              online: Boolean(status?.relayOnline),
              updatedAt,
              ageMs,
              hasLog: Boolean(status?.hasLog),
              // The log name contains the gaming PC's local network address.
              fileName: canSeeDetails ? status?.fileName || "" : "",
              modifiedAt: status?.modifiedAt || "",
              watching: Boolean(status?.watching),
              message: status?.message || "",
            };
          })(),
        });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/auth/me`) {
        sendJson(response, 200, {
          authenticated: adminAuth.isAuthenticated(request),
          adminEnabled: adminAuth.configured,
        });
        return;
      }

      if (request.method === "POST" && pathname === `${API_PREFIX}/auth/login`) {
        if (!adminAuth.configured) {
          sendJson(response, 503, {
            error: "Admin login is not configured on the server yet.",
          });
          return;
        }

        const address = remoteAddress(request, secureCookies);
        pruneLoginFailures(Date.now());
        const current = loginFailures.get(address);
        if (current && Date.now() - current.startedAt < LOGIN_WINDOW_MS && current.count >= LOGIN_MAX_FAILURES) {
          sendJson(response, 429, { error: "Too many failed login attempts. Try again later." });
          return;
        }

        const body = await readJsonBody(request, LOGIN_MAX_BODY_BYTES);
        const recentFailures = [...loginFailures.values()].reduce((sum, entry) => sum + entry.count, 0);
        if (recentFailures >= LOGIN_GLOBAL_SLOWDOWN_FAILURES) {
          await new Promise((resolve) => setTimeout(resolve, LOGIN_SLOWDOWN_MS));
        }
        if (!adminAuth.passwordMatches(body?.password)) {
          // Re-read: parallel attempts may have failed while this one waited.
          const latest = loginFailures.get(address);
          const active = latest && Date.now() - latest.startedAt < LOGIN_WINDOW_MS
            ? latest
            : { count: 0, startedAt: Date.now() };
          loginFailures.set(address, { ...active, count: active.count + 1 });
          sendJson(response, 401, { error: "Incorrect admin password." });
          return;
        }

        loginFailures.delete(address);
        adminAuth.setSessionCookie(response);
        sendJson(response, 200, { ok: true, authenticated: true });
        return;
      }

      if (request.method === "POST" && pathname === `${API_PREFIX}/auth/logout`) {
        adminAuth.clearSessionCookie(response);
        sendJson(response, 200, { ok: true, authenticated: false });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/companion/match-config`) {
        if (!requireSyncAuthorization(request, response)) return;

        // Prefer the current live-broadcast payload for the desktop parser.
        // The browser publishes this immediately when Start Match is pressed,
        // while the durable currentMatch backup may still be one render behind
        // (or may not contain the newly-created liveSessionToken yet).
        const liveConfig = database.getLiveMatch()?.liveMatch || null;
        const storedCurrentMatch = database.getSingleton("currentMatch");
        const currentMatch = liveConfig?.match
          ? {
              match: liveConfig.match,
              currentRoundIndex: liveConfig.currentRoundIndex || 0,
              savedAt: liveConfig.updatedAt || new Date().toISOString(),
            }
          : storedCurrentMatch;

        sendJson(response, 200, {
          currentMatch,
          activeTournamentMatch: database.getSingleton("activeTournamentMatch"),
          serverTime: new Date().toISOString(),
        });
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/companion/game-state`) {
        if (!requireSyncAuthorization(request, response)) return;
        const state = await readJsonBody(request);
        if (!state?.map || !Array.isArray(state.players) || state.players.length > 20) {
          sendJson(response, 400, { error: "Expected a game state." });
          return;
        }
        gameState = { ...state, at: Date.now() };
        if (gameStateClients.size) {
          const message = `data: ${JSON.stringify(publicGameState())}\n\n`;
          for (const client of gameStateClients) client.write(message);
        }
        sendJson(response, 200, { viewers: gameStateClients.size });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/game-state-events`) {
        writeSseHeaders(response);
        gameStateClients.add(response);
        response.write(`data: ${JSON.stringify(publicGameState())}\n\n`);
        request.on("close", () => gameStateClients.delete(response));
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/companion/snapshot`) {
        if (!requireSyncAuthorization(request, response)) return;
        const payload = await readJsonBody(request);
        if (payload?.kind !== "cs-match-tracker-companion-snapshot" || !payload?.status) {
          sendJson(response, 400, { error: "Expected a desktop companion snapshot payload." });
          return;
        }
        // A companion can briefly still hold the previous match configuration
        // during a tournament handoff. Never let a parsed snapshot with the
        // wrong roster overwrite the currently active live match, even when a
        // stale cached config happens to carry the new session token. Keep the
        // raw log/status so the Admin browser can safely reparse it instead.
        const activeLive = database.getLiveMatch()?.liveMatch || null;
        const incomingParsedLive = payload?.parsedLiveMatch || null;
        let binding = bindCompanionLiveMatchToActiveSession(activeLive, incomingParsedLive);
        // Right after a series map is saved, the newest log is still that map. It is not an error.
        // A log that is not over is only compared when the score jumps.
        const wonRounds = (live) => (live?.match?.rounds || []).filter((round) => round.winnerTeamId).length;
        const finishedLog = binding.accepted && binding.liveMatch?.match?.logTracking;
        if (finishedLog && (finishedLog.gameOver
          ? savedMatchLog(finishedLog, finishedLog.fileName, database.getMatchIdentities(), binding.liveMatch.sessionId)
          : wonRounds(binding.liveMatch) > wonRounds(activeLive) + 1 && repeatsSavedMap(binding.liveMatch, database.getMatchIdentities()))) {
          binding = { ...binding, accepted: false, reason: "log-of-saved-match" };
        }
        const boundParsedLive = binding.liveMatch;

        const storedPayload = binding.accepted
          ? {
              ...payload,
              parsedLiveMatch: boundParsedLive,
              sessionBinding: {
                accepted: true,
                rebound: binding.rebound,
                reason: binding.reason,
                sessionId: boundParsedLive.sessionId,
              },
            }
          : {
              ...payload,
              parsedSnapshot: null,
              parsedLiveMatch: null,
              sessionBinding: {
                accepted: false,
                rebound: false,
                reason: binding.reason,
                sessionId: String(activeLive?.sessionId || ""),
              },
            };
        let result = database.setCompanionSnapshot(storedPayload);

        let liveResult = null;
        let rejected = "";
        if (binding.accepted) {
          try { liveResult = database.setLiveMatch(boundParsedLive); }
          catch (error) {
            // A log that does not fit the match is not a lost connection. Say so, and wait for the next one.
            if (error?.statusCode !== 422) throw error;
            rejected = error.message;
            result = database.setCompanionSnapshot({ ...storedPayload, parsedSnapshot: null, parsedLiveMatch: null,
              sessionBinding: { ...storedPayload.sessionBinding, accepted: false, reason: "log-does-not-match", message: rejected } });
          }
        }
        if (liveResult) {
          database.setCurrentMatch({
            match: liveResult.liveMatch?.match || boundParsedLive.match,
            currentRoundIndex: boundParsedLive.currentRoundIndex || 0,
            savedAt: boundParsedLive.updatedAt || new Date().toISOString(),
          });
          if (boundParsedLive.status === "completed") {
            database.archiveCompletedLiveMatch(liveResult.liveMatch || boundParsedLive);
            if (boundParsedLive.match?.testMode || boundParsedLive.match?.ratingProtected) {
              database.setCurrentMatch(null);
            }
          }
          broadcastLive(liveResult);
          backupManager?.requestBackup?.(boundParsedLive.status === "completed" ? "match-completed" : "live-match");
        }

        broadcastCompanionStatus();
        sendJson(response, 200, {
          ok: true,
          updatedAt: result.updatedAt,
          parsedLiveAt: liveResult?.updatedAt || null,
          ...(rejected ? { rejected } : {}),
        });
        return;
      }

      if (request.method === "GET" && pathname === CSGO_ENDPOINTS.status) {
        if (!requireAdminOrSync(request, response)) return;
        sendJson(response, 200, companionStatusPayload());
        return;
      }

      if (request.method === "GET" && pathname === CSGO_ENDPOINTS.log) {
        if (!requireAdminOrSync(request, response)) return;
        const { snapshot, updatedAt } = database.getCompanionSnapshot();
        const ageMs = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
        if (Number.isFinite(ageMs) && ageMs >= 15000) {
          sendJson(response, 503, {
            error: "The desktop companion is offline or has stopped checking in.",
          });
          return;
        }
        if (!snapshot?.status?.hasLog || typeof snapshot?.text !== "string") {
          sendJson(response, 404, {
            error: "The cloud companion has not uploaded a readable CS:GO log yet.",
          });
          return;
        }
        const currentLiveSessionId = String(
          database.getLiveMatch()?.liveMatch?.sessionId || ""
        ).trim();
        const snapshotSessionId = String(
          snapshot?.parsedLiveMatch?.sessionId || ""
        ).trim();
        const currentLiveMatch = database.getLiveMatch()?.liveMatch || null;
        const parsedSnapshotIsCurrent = Boolean(
          currentLiveSessionId &&
          snapshotSessionId &&
          currentLiveSessionId === snapshotSessionId &&
          snapshot?.parsedLiveMatch?.match &&
          currentLiveMatch?.match &&
          sameLiveMatchIdentity(snapshot.parsedLiveMatch.match, currentLiveMatch.match)
        );

        sendJson(
          response,
          200,
          withCompanionMetadata(
            {
              ...snapshot.status,
              text: snapshot.text,
              // Never leak a parsed snapshot from the previous live session
              // into a newly-started match. Until the desktop parser publishes
              // the new session, the Admin browser safely falls back to parsing
              // the current raw log with its own current roster.
              parsedSnapshot: parsedSnapshotIsCurrent
                ? snapshot.parsedSnapshot || null
                : null,
              parsedLiveMatch: parsedSnapshotIsCurrent
                ? snapshot.parsedLiveMatch || null
                : null,
              relayUpdatedAt: updatedAt,
            },
            CSGO_SERVICE_MODES.cloudRelay
          )
        );
        return;
      }

      if (request.method === "GET" && pathname === CSGO_ENDPOINTS.events) {
        if (!requireAdminOrSync(request, response)) return;
        writeSseHeaders(response);
        companionClients.add(response);
        response.write(`event: ${CSGO_STATUS_EVENT}\ndata: ${JSON.stringify(companionStatusPayload())}\n\n`);
        request.on("close", () => companionClients.delete(response));
        return;
      }

      if (
        pathname === CSGO_ENDPOINTS.config &&
        ["POST", "DELETE"].includes(request.method)
      ) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        sendJson(response, 409, {
          error: "The hosted admin cannot change a folder on your PC. Configure the desktop companion on the gaming computer instead.",
        });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/public-data`) {
        await sendPublicData(request, response, url.searchParams.get("packed") === "1");
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/stats`) {
        if (!requireAdminOrSync(request, response)) return;
        sendJson(response, 200, database.getStats());
        return;
      }

      if (request.method === "POST" && pathname === `${API_PREFIX}/maintenance/cleanup`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const beforeStorage = database.getStorageStats();
        const beforeBackupStatus = backupManager?.getStatus?.() || null;
        const backupCleanup = backupManager?.cleanup?.() || {
          removedCount: 0,
          freedBytes: 0,
          removed: [],
        };
        const databaseCleanup = database.runStorageMaintenance({ keepRecentSessions: 12 });
        const backupStatus = backupManager?.getStatus?.() || null;
        const afterStorage = database.getStorageStats();
        sendJson(response, 200, {
          ok: true,
          at: new Date().toISOString(),
          before: publicStorageStats({
            ...beforeStorage,
            backupBytes: beforeBackupStatus?.bytes || 0,
          }),
          after: publicStorageStats({
            ...afterStorage,
            backupBytes: backupStatus?.bytes || 0,
          }),
          backups: backupCleanup,
          liveSessions: databaseCleanup.liveSessions,
          checkpoint: databaseCleanup.checkpoint,
          retainedBackups: backupStatus?.count || 0,
          backupRetention: backupStatus?.retention || 0,
        });
        return;
      }

      if(request.method==='GET' && pathname===`${API_PREFIX}/raw-logs`){
        if(!requireAdminOrSync(request,response))return;
        const matchId=url.searchParams.get('matchId');
        const match=matchId ? database.getCollection('matches').find(m=>m.id===matchId) : null;
        if(matchId && !match){sendJson(response,404,{error:'Match not found.'});return;}
        sendJson(response,200,{...database.rawLogs.stats(),logs:database.rawLogs.list({search:url.searchParams.get('search') || '',players:match?.match?.players,offset:Math.max(0,Number(url.searchParams.get('offset'))||0)})});return;
      }
      const archivedLogRoute=pathname.match(/^\/api\/v1\/raw-logs\/([a-f0-9]{64})$/);
      if(request.method==='GET' && archivedLogRoute){
        if(!requireAdminOrSync(request,response))return;
        const log=database.rawLogs.get(archivedLogRoute[1]);
        if(!log){sendJson(response,404,{error:'Archived log not found.'});return;}
        response.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':`attachment; filename="archived-${log.id.slice(0,12)}.log"`,'Cache-Control':'no-store'});response.end(log.text);return;
      }

      const restoreLogRoute=pathname.match(/^\/api\/v1\/matches\/([^/]+)\/restore-log$/);
      if(request.method==='POST' && restoreLogRoute){
        if(!requireAdminOrSync(request,response,{mutation:true}))return;
        let body=await readJsonBody(request);
        if(body?.archiveId){
          const archived=database.rawLogs.get(body.archiveId);
          if(!archived){sendJson(response,404,{error:'Archived log not found.'});return;}
          body={logText:archived.text,fileName:archived.fileName};
        }
        if(typeof body?.logText!=='string' || !body.logText.length || typeof body?.fileName!=='string'){
          sendJson(response,400,{error:'Choose the original CS:GO log file.'});return;
        }
        const safety=backupManager?.createBackup?.('before-verified-log-restoration');
        if(!safety?.ok){sendJson(response,500,{error:'Could not create a safety backup before restoration.'});return;}
        try {
          const result=database.restoreQuarantinedMatchFromLog(decodePathPart(restoreLogRoute[1]),body.logText,body.fileName);
          backupManager?.requestBackup?.('verified-log-restoration');sendJson(response,200,{ok:true,...result});
        }catch(error){sendJson(response,400,{error:error.message});}
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/state-delta`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const payload = await readJsonBody(request);
        if (payload?.kind !== "cs-match-tracker-state-delta" || !payload?.data) {
          sendJson(response, 400, { error: "Expected a CS Match Tracker state-delta payload." });
          return;
        }

        const baseRevision = Number(payload.baseRevision);
        const currentRevision = database.getStateRevision();
        if (!Number.isInteger(baseRevision) || baseRevision < 0) {
          sendJson(response, 400, { error: "Incremental sync requires a valid baseRevision." });
          return;
        }
        if (baseRevision !== currentRevision) {
          sendJson(response, 409, {
            error: "Database changed in another session. Reload Admin before syncing this state.",
            currentRevision,
          });
          return;
        }

        const result = database.saveStateDelta(payload.data);
        backupManager?.requestBackup?.("state-delta");
        sendJson(response, 200, { ok: true, ...result });
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/tournament-state`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const payload = await readJsonBody(request);
        if (payload?.kind !== "cs-match-tracker-tournament-state" || !payload?.data) {
          sendJson(response, 400, { error: "Expected a CS Match Tracker tournament-state payload." });
          return;
        }
        const result = database.replaceActiveTournamentState({
          tournament: payload.data.tournament || null,
          activeTournamentMatch: payload.data.activeTournamentMatch || null,
          seasonStore: payload.data.seasonStore,
        });
        database.repairTournamentAwards();
        result.revision = database.getStateRevision();
        backupManager?.requestBackup?.("tournament-state");
        sendJson(response, 200, { ok: true, ...result, stats: database.getStats() });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/backup`) {
        if (!requireAdminOrSync(request, response)) return;
        const shouldRecover = url.searchParams.get("recover") !== "0";
        let recovery = {
          skipped: true,
          reason: "startup-recovery-already-ran",
          totalRepaired: 0,
        };

        if (shouldRecover) {
          const recoverySnapshots = backupManager?.readBackupPayloads?.() || [];
          const backupRecovery = database.recoverMissingTournamentMatchesFromBackups(
            recoverySnapshots
          );
          const liveRecovery = database.recoverMissingTournamentMatchesFromLiveSessions();
          const duplicateResumeRepair = database.repairDuplicateResumedTournamentMaps();
          const duplicateArchiveRepair = database.repairDuplicateArchivedMatchFingerprints();
          const futureEventTournamentRecovery = database.recoverActiveTournamentFromFutureEventSessions(recoverySnapshots);
          const activeTournamentRecovery = database.recoverActiveTournamentFromBackups(
            recoverySnapshots
          );
          const effectiveActiveTournamentRecovery = futureEventTournamentRecovery.recovered > 0
            ? futureEventTournamentRecovery
            : activeTournamentRecovery;
          recovery = {
            duplicateResume: duplicateResumeRepair,
            duplicateArchive: duplicateArchiveRepair,
            fromBackups: backupRecovery,
            fromLiveSessions: liveRecovery,
            activeTournamentFromFutureEvent: futureEventTournamentRecovery,
            activeTournament: effectiveActiveTournamentRecovery,
            totalRepaired:
              duplicateResumeRepair.totalRepaired +
              duplicateArchiveRepair.totalRepaired +
              backupRecovery.totalRepaired +
              liveRecovery.totalRepaired +
              futureEventTournamentRecovery.totalRepaired +
              activeTournamentRecovery.totalRepaired,
          };
          if (recovery.totalRepaired > 0) {
            database.repairMatchDataQuality(); database.repairRankingPolicy();
            backupManager?.requestBackup?.("match-recovery");
            database.bumpStateRevision();
          }
        }

        const backup = url.searchParams.get("compact") === "1"
          ? database.createAdminBootstrap()
          : database.createBackup();
        backup.recovery = recovery;
        backup.serverRevision = database.getStateRevision();
        sendJson(response, 200, backup);
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/backup-stream`) {
        if (!requireAdminOrSync(request, response)) return;
        await streamBackupNdjson(response, database);
        return;
      }

      if (request.method === "POST" && pathname === `${API_PREFIX}/backup-upload/start`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const root = backupUploadRoot(database);
        cleanupBackupUploads(root);
        const uploadId = crypto.randomUUID();
        const directory = path.join(root, uploadId);
        fs.mkdirSync(directory, { recursive: true });
        fs.writeFileSync(
          path.join(directory, "upload.json"),
          JSON.stringify({ uploadId, createdAt: new Date().toISOString() })
        );
        sendJson(response, 200, {
          ok: true,
          uploadId,
          chunkSize: BACKUP_UPLOAD_CHUNK_BYTES,
          format: "cs-legacy-backup-stream-v1",
        });
        return;
      }

      const backupChunkRoute = pathname.match(/^\/api\/v1\/backup-upload\/([a-f0-9-]+)\/chunks\/(\d+)$/i);
      if (request.method === "PUT" && backupChunkRoute) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const uploadId = backupChunkRoute[1];
        const chunkIndex = Number(backupChunkRoute[2]);
        if (!validUploadId(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
          sendJson(response, 400, { error: "Invalid backup upload chunk path." });
          return;
        }
        const directory = path.join(backupUploadRoot(database), uploadId);
        if (!fs.existsSync(path.join(directory, "upload.json"))) {
          sendJson(response, 404, { error: "Backup upload session was not found or has expired." });
          return;
        }
        const body = await readBufferBody(request);
        fs.writeFileSync(path.join(directory, `chunk-${String(chunkIndex).padStart(8, "0")}.part`), body);
        sendJson(response, 200, { ok: true, uploadId, chunkIndex, bytes: body.length });
        return;
      }

      const backupFinishRoute = pathname.match(/^\/api\/v1\/backup-upload\/([a-f0-9-]+)\/finish$/i);
      if (request.method === "POST" && backupFinishRoute) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const uploadId = backupFinishRoute[1];
        if (!validUploadId(uploadId)) {
          sendJson(response, 400, { error: "Invalid backup upload session." });
          return;
        }
        const payload = await readJsonBody(request);
        const totalChunks = Number(payload?.totalChunks);
        const expectedBytes = Number(payload?.totalBytes);
        if (!Number.isInteger(totalChunks) || totalChunks <= 0 || totalChunks > 1000000) {
          sendJson(response, 400, { error: "Backup upload is missing a valid totalChunks value." });
          return;
        }

        const directory = path.join(backupUploadRoot(database), uploadId);
        if (!fs.existsSync(path.join(directory, "upload.json"))) {
          sendJson(response, 404, { error: "Backup upload session was not found or has expired." });
          return;
        }

        const assembledPath = path.join(directory, "assembled.ndjson");
        const output = fs.openSync(assembledPath, "w");
        let actualBytes = 0;
        try {
          for (let index = 0; index < totalChunks; index += 1) {
            const chunkPath = path.join(directory, `chunk-${String(index).padStart(8, "0")}.part`);
            if (!fs.existsSync(chunkPath)) {
              const error = new Error(`Backup upload is missing chunk ${index}.`);
              error.statusCode = 400;
              throw error;
            }
            const chunk = fs.readFileSync(chunkPath);
            fs.writeSync(output, chunk);
            actualBytes += chunk.length;
          }
        } finally {
          fs.closeSync(output);
        }

        if (Number.isFinite(expectedBytes) && expectedBytes >= 0 && actualBytes !== expectedBytes) {
          fs.rmSync(directory, { recursive: true, force: true });
          sendJson(response, 400, {
            error: `Backup upload byte count mismatch (${actualBytes} received, ${expectedBytes} expected).`,
          });
          return;
        }

        try {
          const result = await database.replaceBackupStream(assembledPath);
          database.repairLegacyStateReferences();
          database.repairMatchDataQuality(); database.repairRankingPolicy();
          database.repairTournamentAwards();
          result.revision = database.getStateRevision();
          backupManager?.createBackup?.("stream-restore");
          sendJson(response, 200, { ok: true, ...result });
        } finally {
          fs.rmSync(directory, { recursive: true, force: true });
        }
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/backup`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const payload = await readJsonBody(request);
        if (payload?.kind !== "cs-legacy-backup" || !payload?.data) {
          sendJson(response, 400, { error: "Expected a CS Match Tracker full backup payload." });
          return;
        }
        database.replaceBackup(payload);
        database.repairLegacyStateReferences();
          database.repairMatchDataQuality(); database.repairRankingPolicy();
          database.repairTournamentAwards();
        const recoverySnapshots = backupManager?.readBackupPayloads?.() || [];
        const backupRecovery = database.recoverMissingTournamentMatchesFromBackups(recoverySnapshots);
        const liveRecovery = database.recoverMissingTournamentMatchesFromLiveSessions();
        const duplicateResumeRepair = database.repairDuplicateResumedTournamentMaps();
        const duplicateArchiveRepair = database.repairDuplicateArchivedMatchFingerprints();
        const futureEventTournamentRecovery = database.recoverActiveTournamentFromFutureEventSessions(recoverySnapshots);
        const activeTournamentRecovery = database.recoverActiveTournamentFromBackups(recoverySnapshots);
        const effectiveActiveTournamentRecovery = futureEventTournamentRecovery.recovered > 0
          ? futureEventTournamentRecovery
          : activeTournamentRecovery;
        const recovery = {
          duplicateResume: duplicateResumeRepair,
          duplicateArchive: duplicateArchiveRepair,
          fromBackups: backupRecovery,
          fromLiveSessions: liveRecovery,
          activeTournamentFromFutureEvent: futureEventTournamentRecovery,
          activeTournament: effectiveActiveTournamentRecovery,
          totalRepaired: duplicateResumeRepair.totalRepaired + duplicateArchiveRepair.totalRepaired + backupRecovery.totalRepaired + liveRecovery.totalRepaired + futureEventTournamentRecovery.totalRepaired + activeTournamentRecovery.totalRepaired,
        };
        if (recovery.totalRepaired > 0) { database.repairMatchDataQuality(); database.repairRankingPolicy(); database.repairTournamentAwards({ force: true }); database.bumpStateRevision(); }
        backupManager?.requestBackup?.(recovery.totalRepaired > 0 ? "replace-backup-recovery" : "replace-backup");
        sendJson(response, 200, { ok: true, stats: database.getStats(), recovery, revision: database.getStateRevision() });
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/sync`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const payload = await readJsonBody(request);
        if (payload?.kind !== "cs-legacy-backup" || !payload?.data) {
          sendJson(response, 400, { error: "Expected a CS Match Tracker full backup payload." });
          return;
        }
        database.mergeBackup(payload);
        database.repairLegacyStateReferences();
          database.repairMatchDataQuality(); database.repairRankingPolicy();
          database.repairTournamentAwards();
        const recoverySnapshots = backupManager?.readBackupPayloads?.() || [];
        const backupRecovery = database.recoverMissingTournamentMatchesFromBackups(recoverySnapshots);
        const liveRecovery = database.recoverMissingTournamentMatchesFromLiveSessions();
        const duplicateResumeRepair = database.repairDuplicateResumedTournamentMaps();
        const duplicateArchiveRepair = database.repairDuplicateArchivedMatchFingerprints();
        const futureEventTournamentRecovery = database.recoverActiveTournamentFromFutureEventSessions(recoverySnapshots);
        const activeTournamentRecovery = database.recoverActiveTournamentFromBackups(recoverySnapshots);
        const effectiveActiveTournamentRecovery = futureEventTournamentRecovery.recovered > 0
          ? futureEventTournamentRecovery
          : activeTournamentRecovery;
        const recovery = {
          duplicateResume: duplicateResumeRepair,
          duplicateArchive: duplicateArchiveRepair,
          fromBackups: backupRecovery,
          fromLiveSessions: liveRecovery,
          activeTournamentFromFutureEvent: futureEventTournamentRecovery,
          activeTournament: effectiveActiveTournamentRecovery,
          totalRepaired: duplicateResumeRepair.totalRepaired + duplicateArchiveRepair.totalRepaired + backupRecovery.totalRepaired + liveRecovery.totalRepaired + futureEventTournamentRecovery.totalRepaired + activeTournamentRecovery.totalRepaired,
        };
        if (recovery.totalRepaired > 0) { database.repairMatchDataQuality(); database.repairRankingPolicy(); database.repairTournamentAwards({ force: true }); database.bumpStateRevision(); }
        backupManager?.requestBackup?.(recovery.totalRepaired > 0 ? "sync-recovery" : "sync");
        sendJson(response, 200, { ok: true, stats: database.getStats(), recovery, revision: database.getStateRevision() });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/live-match`) {
        const live = database.getLiveMatch();
        const trusted = openLocal || hasSyncAuthorization(request) || adminAuth.isAuthenticated(request);
        // Admin resumes its working match from this record, so it needs all of it.
        sendJson(response, 200, trusted ? live : withoutPrivateLiveData(live));
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/live-series`) {
        sendJson(response, 200, { series: getLiveSeries() });
        return;
      }

      const sessionMatch = pathname.match(/^\/api\/v1\/live-matches\/([^/]+)$/);
      if (request.method === "GET" && sessionMatch) {
        const sessionId = decodePathPart(sessionMatch[1]);
        const stored = database.getLiveMatch(sessionId);
        const trusted = openLocal || hasSyncAuthorization(request) || adminAuth.isAuthenticated(request);
        const result = trusted ? stored : withoutPrivateLiveData(stored);
        if (!result.liveMatch) {
          sendJson(response, 404, { error: "Live match session not found." });
          return;
        }
        sendJson(response, 200, result);
        return;
      }

      const sessionEvents = pathname.match(/^\/api\/v1\/live-events\/([^/]+)$/);
      if (request.method === "GET" && sessionEvents) {
        const sessionId = decodePathPart(sessionEvents[1]);
        const initial = withoutPrivateLiveData(database.getLiveMatch(sessionId));
        if (!initial.liveMatch) {
          sendJson(response, 404, { error: "Live match session not found." });
          return;
        }

        writeSseHeaders(response);
        const clients = getSessionClients(sessionId);
        clients.add(response);
        response.write(`event: live-match\ndata: ${JSON.stringify(initial)}\n\n`);
        request.on("close", () => {
          clients.delete(response);
          if (clients.size === 0) sessionClients.delete(sessionId);
        });
        return;
      }

      if (request.method === "PUT" && pathname === `${API_PREFIX}/live-match`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const rawPayload = await readJsonBody(request);
        if (rawPayload?.kind !== "cs-match-tracker-live-match" || !rawPayload?.match) {
          sendJson(response, 400, { error: "Expected a live match payload." });
          return;
        }
        const payload = canonicalizeLivePayload(rawPayload);
        // An open Admin page repeats what the companion sent, a moment later. An older copy must not take a kill back.
        const known = database.getLiveMatch();
        if (isOlderLiveCopy(payload, known)) {
          sendJson(response, 200, { ok: true, ignored: true, ...known });
          return;
        }
        const result = database.setLiveMatch(payload);

        // Keep the durable current-match singleton in lockstep with the live
        // payload. This removes a circular dependency where the desktop
        // companion needed currentMatch before it could parse, but currentMatch
        // was only refreshed after the companion had already parsed.
        database.setCurrentMatch({
          match: result.liveMatch?.match || payload.match,
          currentRoundIndex: payload.currentRoundIndex || 0,
          savedAt: payload.updatedAt || new Date().toISOString(),
        });
        if (payload.status === "completed") {
          database.archiveCompletedLiveMatch(result.liveMatch || payload);
          if (payload.match?.testMode || payload.match?.ratingProtected) {
            database.setCurrentMatch(null);
          }
        }

        broadcastLive(result);
        backupManager?.requestBackup?.(payload.status === "completed" ? "match-completed" : "live-match");
        sendJson(response, 200, { ok: true, ...result });
        return;
      }

      if (request.method === "DELETE" && pathname === `${API_PREFIX}/live-match`) {
        if (!requireAdminOrSync(request, response, { mutation: true })) return;
        const result = database.clearLiveMatch();
        broadcastLive(result);
        sendJson(response, 200, { ok: true, ...result });
        return;
      }

      if (request.method === "GET" && pathname === `${API_PREFIX}/live-events`) {
        writeSseHeaders(response);
        liveClients.add(response);
        response.write(`event: live-match\ndata: ${JSON.stringify(withoutPrivateLiveData(database.getLiveMatch()))}\n\n`);
        request.on("close", () => liveClients.delete(response));
        return;
      }

      const route = collectionRoute(pathname);
      if (request.method === "GET" && route) {
        if (!requireAdminOrSync(request, response)) return;
        if (route.id) {
          const item = database.getItem(route.collection, route.id);
          if (!item) {
            sendJson(response, 404, { error: "Not found." });
            return;
          }
          sendJson(response, 200, item);
          return;
        }

        const items = route.collection === "tournaments"
          ? database.getTournaments()
          : database.getCollection(route.collection);
        sendJson(response, 200, { items, count: items.length });
        return;
      }

      if (pathname.startsWith(`${API_PREFIX}/`) || pathname.startsWith("/api/csgo/")) {
        sendJson(response, 404, { error: "Unknown API route." });
        return;
      }

      if (serveFrontend(request, response, normalizedStaticDir, pathname,
        () => openLocal || hasSyncAuthorization(request) || adminAuth.isAuthenticated(request))) return;

      sendJson(response, 404, { error: "Not found." });
    } catch (error) {
      if (response.headersSent) {
        console.error("Request failed after the response started:", error?.message || error);
        response.destroy();
        return;
      }
      const statusCode = Number(error?.statusCode) || 500;
      sendJson(response, statusCode, {
        error: error?.message || "Backend request failed.",
      });
    }
  });

  return {
    server,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve({ host, port });
          // Prepare the public history now, so the first visitor does not wait for it.
          if (staticDir) setTimeout(() => getPublicDataCache().catch(() => {}), 250).unref?.();
        });
      });
    },
    close() {
      clearInterval(heartbeat);
      for (const client of liveClients) client.end();
      liveClients.clear();
      for (const client of gameStateClients) client.end();
      gameStateClients.clear();
      for (const clients of sessionClients.values()) {
        for (const client of clients) client.end();
      }
      sessionClients.clear();
      for (const client of companionClients) client.end();
      companionClients.clear();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
