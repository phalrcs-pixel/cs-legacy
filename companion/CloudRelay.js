import fs from "node:fs";
import path from "node:path";
import { parseCsgoLog } from "../shared/statEngine/csgoLogParser.js";
import { projectCsgoSnapshotToMatch } from "../shared/statEngine/matchProjection.js";

const DEFAULT_HEARTBEAT_MS = 5000;
const MAX_RETRY_MS = 60_000;

function cleanOrigin(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^https?:\/\/https?:\/\//i.test(text)) {
    throw new Error("Cloud backend URL contains http:// or https:// twice.");
  }
  const url = new URL(text);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Cloud backend URL must use http:// or https://.");
  }
  if (["http", "https"].includes(url.hostname.toLowerCase())) {
    throw new Error("Cloud backend URL is malformed.");
  }
  return url.origin;
}

function stableMatchSignature(currentMatch) {
  const match = currentMatch?.match;
  if (!match) return "";
  return JSON.stringify({
    token: match.liveSessionToken || "",
    matchName: match.matchName || "",
    map: match.map || "",
    teams: (match.teams || []).map((team) => [team.id, team.name]),
    players: (match.players || []).map((player) => [player.id, player.teamId, player.name]),
    manualRoundOverrides: match.manualRoundOverrides || null,
  });
}

function scoreFor(match) {
  return {
    team1: (match?.rounds || []).filter((round) => round.winnerTeamId === "team-1").length,
    team2: (match?.rounds || []).filter((round) => round.winnerTeamId === "team-2").length,
  };
}

function readPending(filePath) {
  if (!filePath) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function writePending(filePath, payload) {
  if (!filePath) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(payload)}\n`, "utf8");
  fs.renameSync(tempPath, filePath);
}

function deletePending(filePath) {
  if (!filePath) return;
  try { fs.unlinkSync(filePath); } catch { /* nothing queued */ }
}

export class CloudRelay {
  constructor({
    service,
    backendUrl,
    syncToken,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    queuePath = "",
    gameControl = null,
  }) {
    this.service = service;
    this.gameControl = gameControl;
    this.backendOrigin = cleanOrigin(backendUrl);
    this.syncToken = String(syncToken || "").trim();
    this.heartbeatMs = heartbeatMs;
    this.queuePath = queuePath;
    this.timer = null;
    this.running = false;
    this.pending = false;
    this.lastFileSignature = "";
    this.lastMatchSignature = "";
    this.lastConnectionState = "";
    this.lastSuccessAt = "";
    this.lastAttemptAt = "";
    this.lastRecoveredAt = "";
    this.lastError = "";
    this.lastLogError = "";
    this.refusedAt = 0;
    this.lastParsedAt = "";
    this.lastParsedSessionId = "";
    this.consecutiveFailures = 0;
    this.nextRetryAt = "";
    this.cachedMatchConfig = null;
    this.pendingUpload = readPending(queuePath);
    this.gameOverArmedSessions = new Set();
    this.handleServiceChange = () => this.queuePush(true);
  }

  get enabled() {
    return Boolean(this.backendOrigin && this.syncToken);
  }

  headers() {
    return {
      "Content-Type": "application/json",
      "X-CSMT-Sync-Token": this.syncToken,
    };
  }

  async getMatchConfig() {
    const response = await fetch(`${this.backendOrigin}/api/v1/companion/match-config`, {
      headers: this.headers(),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.status === 404) return null;
      let message = `Could not load match configuration (${response.status}).`;
      try {
        const body = await response.json();
        if (body?.error) message = body.error;
      } catch {
        // Keep status message.
      }
      throw new Error(message);
    }
    return response.json();
  }

  buildParsedState(text, status, currentMatch) {
    const match = currentMatch?.match;
    const sessionId = String(match?.liveSessionToken || "").trim();
    if (!match || !sessionId || !status.hasLog || typeof text !== "string") return null;

    const parsedSnapshot = parseCsgoLog(text, match);
    if (!parsedSnapshot.gameOver) this.gameOverArmedSessions.add(sessionId);
    const gameOverAccepted = parsedSnapshot.gameOver && this.gameOverArmedSessions.has(sessionId);
    const effectiveSnapshot = gameOverAccepted
      ? parsedSnapshot
      : parsedSnapshot.gameOver
        ? { ...parsedSnapshot, gameOver: false, gameOverDetails: null }
        : parsedSnapshot;

    const parsedMatch = projectCsgoSnapshotToMatch(match, effectiveSnapshot, status.fileName || "");
    const currentRoundIndex = Math.max(0, (parsedMatch?.rounds?.length || 1) - 1);
    const parsedLiveMatch = {
      kind: "cs-match-tracker-live-match",
      version: 1,
      sessionId,
      status: effectiveSnapshot.gameOver ? "completed" : "live",
      updatedAt: new Date().toISOString(),
      currentRoundIndex,
      score: scoreFor(parsedMatch),
      match: parsedMatch,
      source: "desktop-companion",
    };

    this.lastParsedAt = parsedLiveMatch.updatedAt;
    this.lastParsedSessionId = sessionId;
    return { parsedSnapshot: effectiveSnapshot, parsedLiveMatch };
  }

  savePending(payload) {
    if (!payload) return;
    this.pendingUpload = {
      queuedAt: new Date().toISOString(),
      payload,
    };
    try { writePending(this.queuePath, this.pendingUpload); } catch { /* diagnostics still shows memory queue */ }
  }

  clearPending() {
    this.pendingUpload = null;
    deletePending(this.queuePath);
  }

  retryDelayMs() {
    if (this.consecutiveFailures <= 0) return 0;
    return Math.min(MAX_RETRY_MS, 2500 * (2 ** Math.min(this.consecutiveFailures - 1, 5)));
  }

  async sendSnapshot(payload) {
    const response = await fetch(`${this.backendOrigin}/api/v1/companion/snapshot`, {
      method: "PUT",
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      let message = `Cloud relay failed (${response.status}).`;
      try {
        const body = await response.json();
        if (body?.error) message = body.error;
      } catch {
        // Keep status-based message.
      }
      throw new Error(message);
    }
    return response;
  }

  async push({ includeText = false, force = false } = {}) {
    if (!this.enabled || this.running) {
      if (this.running) this.pending = this.pending || includeText;
      return;
    }

    if (!force && this.nextRetryAt && Date.now() < new Date(this.nextRetryAt).getTime()) return;

    this.running = true;
    this.lastAttemptAt = new Date().toISOString();
    let payload = null;
    try {
      const status = this.service.getStatus();
      const fileSignature = [status.filePath, status.size, status.modifiedAt].join("|");

      let config;
      try {
        config = await this.getMatchConfig();
        this.cachedMatchConfig = config || this.cachedMatchConfig;
        this.gameControl?.handleMatchConfig(config);
      } catch (error) {
        config = this.cachedMatchConfig;
        if (!config) throw error;
      }

      const currentMatch = config?.currentMatch || null;
      const matchSignature = stableMatchSignature(currentMatch);
      // A log the server refused is offered again now and then: what was wrong may have been corrected there.
      const offerAgain = this.refusedAt > 0 && Date.now() - this.refusedAt >= MAX_RETRY_MS;
      const shouldIncludeText = includeText || offerAgain || Boolean(this.pendingUpload) || fileSignature !== this.lastFileSignature;
      const shouldParse = Boolean(status.hasLog && currentMatch?.match?.liveSessionToken) &&
        (shouldIncludeText || matchSignature !== this.lastMatchSignature);

      let text;
      if (status.hasLog && (shouldIncludeText || shouldParse)) text = this.service.getSnapshot().text;
      let parsed = null;
      let logError = "";
      if (shouldParse) {
        // A log that cannot be read is not a lost connection, so the rest is still sent.
        try { parsed = this.buildParsedState(text ?? this.service.getSnapshot().text, status, currentMatch); }
        catch (error) { logError = `Could not read the log: ${error?.message || error}`; }
      }

      payload = {
        kind: "cs-match-tracker-companion-snapshot",
        version: 3,
        sentAt: new Date().toISOString(),
        status: this.gameControl ? { ...status, gameControl: this.gameControl.getStatus() } : status,
        fileSignature,
        ...(text !== undefined ? { text } : {}),
        ...(parsed || {}),
        recovery: {
          queuedBeforeSend: Boolean(this.pendingUpload),
          previousFailures: this.consecutiveFailures,
        },
      };

      if (shouldIncludeText || parsed) this.savePending(payload);
      const answer = await this.sendSnapshot(payload);
      const refused = String((await answer.json().catch(() => null))?.rejected || "");
      logError ||= refused;
      if (refused) this.refusedAt = Date.now();
      else if (payload.parsedLiveMatch || !currentMatch) this.refusedAt = 0;

      this.lastFileSignature = fileSignature;
      this.lastMatchSignature = matchSignature;
      this.lastSuccessAt = new Date().toISOString();
      if (this.consecutiveFailures > 0) this.lastRecoveredAt = this.lastSuccessAt;
      this.consecutiveFailures = 0;
      this.nextRetryAt = "";
      this.lastError = "";
      this.lastLogError = logError || (payload.parsedLiveMatch || !currentMatch ? "" : this.lastLogError);
      this.clearPending();
      if (this.lastConnectionState !== "connected") {
        console.log(`Cloud relay connected: ${this.backendOrigin}`);
        this.lastConnectionState = "connected";
      }
    } catch (error) {
      if (payload) this.savePending(payload);
      this.consecutiveFailures += 1;
      this.lastError = String(error?.message || error);
      this.nextRetryAt = new Date(Date.now() + this.retryDelayMs()).toISOString();
      const nextState = this.consecutiveFailures >= 3 ? "offline" : "reconnecting";
      if (this.lastConnectionState !== nextState) {
        console.error(`Cloud relay ${nextState}: ${this.lastError}`);
        this.lastConnectionState = nextState;
      }
    } finally {
      this.running = false;
      if (this.pending) {
        const includePendingText = this.pending;
        this.pending = false;
        setTimeout(() => this.push({ includeText: includePendingText }), 50).unref?.();
      }
    }
  }

  getStatus() {
    const log = this.service.getStatus();
    const logModified = log?.modifiedAt ? new Date(log.modifiedAt).getTime() : NaN;
    const logAgeMs = Number.isFinite(logModified) ? Math.max(0, Date.now() - logModified) : null;
    return {
      enabled: this.enabled,
      backendOrigin: this.backendOrigin,
      connectionState: !this.enabled ? "not-configured" : this.lastConnectionState || "connecting",
      lastSuccessAt: this.lastSuccessAt,
      lastAttemptAt: this.lastAttemptAt,
      lastRecoveredAt: this.lastRecoveredAt,
      lastError: this.lastError,
      lastLogError: this.lastLogError,
      consecutiveFailures: this.consecutiveFailures,
      nextRetryAt: this.nextRetryAt || null,
      pendingUpload: Boolean(this.pendingUpload),
      pendingSavedAt: this.pendingUpload?.queuedAt || null,
      parserLocation: "desktop-companion",
      lastParsedAt: this.lastParsedAt,
      lastParsedSessionId: this.lastParsedSessionId,
      logAgeMs,
      logStale: Boolean(log?.hasLog && logAgeMs != null && logAgeMs > 5 * 60 * 1000),
    };
  }

  queuePush(includeText = false) {
    void this.push({ includeText });
  }

  start() {
    if (!this.enabled || this.timer) return;
    this.service.on("change", this.handleServiceChange);
    this.push({ includeText: true, force: true });
    this.timer = setInterval(() => this.queuePush(false), this.heartbeatMs);
    this.timer.unref?.();
  }

  stop() {
    this.service.off("change", this.handleServiceChange);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
