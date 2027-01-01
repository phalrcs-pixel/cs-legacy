import {RawLogArchive} from './rawLogArchive.js';
import { publicMatchStrength, publicTeamStrengths } from "../src/utils/lineupStrength.js";
import {archiveCtRoundRate, buildArchiveSummary, buildArchiveSwing} from '../src/utils/archiveSummary.js';
import { getBracketMapLinks, getMatchMvpName, getUpsetFields, reconcileTournamentProgress, withFinishDate } from '../src/utils/tournamentProgress.js';
import {recoverBotCalibration, snapshotBotProfileForMatch} from '../src/utils/botCalibration.js';
import {LEGACY_BOT_CALIBRATION_EVIDENCE} from '../src/data/legacyBotCalibrationEvidence.js';
import {applyRosterProfileRelease, CURRENT_ROSTER_RELEASE} from '../src/utils/rosterProfileRelease.js';
import { planSeasonTwoWorlds, WORLDS_SETUP_MARKER } from "./migrations/seasonTwoWorlds.js";
import { reconstructTournamentMapFromLog } from "../src/utils/tournamentLogRecovery.js";
import { createHash } from "node:crypto";
import { rankingTimestamp } from "../src/utils/rankingTime.js";
import { prepareRankingPolicy, RANKING_POLICY_VERSION } from "../src/utils/rankingPolicy.js";
import { auditSavedMatch, reusedCompletedLog, isQuarantinedMatch, mappedRoundScore, verifiedRecoveryCandidate } from "../src/utils/matchDataQuality.js";
import { createPowerRankingSnapshot, tournamentMatchesAfterEnd } from "../src/utils/competitiveBalance.js";
import { findOriginalSeasonOne, ORIGINAL_SEASON_ONE_ID } from "./migrations/originalSeasonOne.js";
import { SEASON_TWO_ID, SEASON_TWO_STATS_MARKER, recalculateSavedMatch } from "./migrations/seasonTwoStats.js";
import { SEASON_TWO_SIDES_MARKER, correctSidesAndTrades } from "./migrations/seasonTwoSides.js";
import { SEASON_TWO_RATING_MARKER, applySavedRatings } from "./migrations/seasonTwoRating.js";
import { lockedSeasonTournaments, lockTournamentAwards } from "../src/utils/seasonAwardLocks.js";
import { calculateTournamentSummary } from "../src/utils/seasonEngine.js";
import { tournamentAwardVersion } from "../src/utils/tournamentAwardRules.js";
import { repairSavedMatchReferences, findSavedLiveResult, reconcileCompletedLiveMatch } from "../src/utils/stateRepairs.js";
import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { calculateTeamElo } from "../src/utils/teamElo.js";
import { LAST_CHANCE_ID, LAST_CHANCE_SWAP_MARKER, swapLastChanceTeam } from "./migrations/lastChanceTeamSwap.js";
import { hasYearTeams, renameStoredTeams } from "./migrations/currentTeamNames.js";
import { renameTeams } from "../src/data/eraRosterCatalog.js";
import { qualificationHistory } from "../src/utils/qualificationEngine.js";
import { defaultTournamentRewards } from "../src/utils/tournamentRewards.js";
import {
  applyCompletedMapToTournament,
  createTournamentStructure,
  getTournamentSeries,
  seedTeams,
} from "../src/utils/tournamentEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

function json(value) {
  return JSON.stringify(value ?? null);
}

// Log file names contain the owner's network address, and a bot's difficulty and
// settings are Admin data. Visitors need neither.
export function withoutPrivateMatchData(match, botProfiles = []) {
  if (!match || typeof match !== "object") return match;
  const { botProfileSnapshot, logTracking, ...rest } = match;
  const strength = publicMatchStrength(match, botProfiles);
  if (strength !== null) rest.lineupStrength = strength;
  if (Array.isArray(rest.players)) {
    rest.players = rest.players.map((player) => {
      if (!player || typeof player !== "object") return player;
      const { botTier, botConfigSignature, ...shown } = player;
      return shown;
    });
  }
  if (logTracking) {
    const { fileName, ...tracking } = logTracking;
    rest.logTracking = tracking;
  }
  return rest;
}

// Test Lab matches are practice runs: visitors are told there is no live match.
export function withoutPrivateLiveData(result) {
  const match = result?.liveMatch?.match;
  if (!match) return result;
  if (match.testMode || match.ratingProtected) return { liveMatch: null, updatedAt: null };
  return { ...result, liveMatch: { ...result.liveMatch, match: withoutPrivateMatchData(result.liveMatch.match) } };
}

// Reads one line at a time without giving up the event loop, so nothing else can
// write into (or read from) a half-finished restore.
function* readLinesSync(filePath) {
  const descriptor = fs.openSync(filePath, "r");
  try {
    const decoder = new StringDecoder("utf8");
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let pending = "";
    for (;;) {
      const size = fs.readSync(descriptor, chunk, 0, chunk.length, null);
      pending += size ? decoder.write(chunk.subarray(0, size)) : decoder.end();
      const lines = pending.split("\n");
      pending = size ? lines.pop() : "";
      yield* lines;
      if (!size) return;
    }
  } finally {
    fs.closeSync(descriptor);
  }
}

function parseJson(value, fallback = null) {
  if (value == null || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

const archiveSummaryCache = new Map();

// Keyed by the stored text: an edited match always gets a fresh summary.
function cachedArchiveSummary(savedMatch, payload) {
  const digest = createHash("sha1").update(payload).digest("base64");
  const cached = archiveSummaryCache.get(savedMatch.id);
  if (cached?.digest === digest) return cached;
  const entry = { digest, summary: buildArchiveSummary(savedMatch.match), swingRate: null, swing: null };
  archiveSummaryCache.set(savedMatch.id, entry);
  return entry;
}

function compactArchivedSavedMatch(savedMatch, payload, matchHistory) {
  if (!savedMatch || typeof savedMatch !== "object") return savedMatch;
  const match = savedMatch.match;
  if (!match || !Array.isArray(match.rounds)) return savedMatch;

  const entry = cachedArchiveSummary(savedMatch, payload);
  const rate = archiveCtRoundRate(matchHistory, match);
  if (entry.swingRate !== rate) {
    entry.swing = buildArchiveSwing(match, rate);
    entry.swingRate = rate;
  }

  return {
    ...savedMatch,
    _archiveCompact: true,
    match: {
      ...match,
      archiveCompact: true,
      archiveSummary: { ...entry.summary, swing: entry.swing },
      rounds: match.rounds.map((round) => {
        if (!round || typeof round !== "object") return round;
        const { killFeed: _killFeed, playerRoundStats: _playerRoundStats, ...summaryRound } = round;
        return summaryRound;
      }),
    },
  };
}

function mergeCompactArchivedSavedMatch(existing, incoming) {
  const isCompact = Boolean(incoming?._archiveCompact || incoming?.match?.archiveCompact);
  if (!isCompact) return incoming;

  const existingMatch = existing?.match && typeof existing.match === "object"
    ? existing.match
    : null;
  const incomingMatch = incoming?.match && typeof incoming.match === "object"
    ? incoming.match
    : null;
  const merged = { ...(existing || {}), ...(incoming || {}) };

  if (incomingMatch) {
    merged.match = { ...(existingMatch || {}), ...incomingMatch };
    if (Array.isArray(existingMatch?.rounds)) {
      merged.match.rounds = existingMatch.rounds;
    }
    delete merged.match.archiveCompact;
    delete merged.match.archiveSummary;
  }
  delete merged._archiveCompact;
  return merged;
}

function makeDatabasePath() {
  const configured = String(process.env.CSMT_DB_PATH || "").trim();
  if (configured) return path.resolve(configured);

  const railwayVolume = String(process.env.RAILWAY_VOLUME_MOUNT_PATH || "").trim();
  if (railwayVolume) {
    return path.join(path.resolve(railwayVolume), "cs-match-tracker.sqlite");
  }

  return path.join(projectRoot, "data", "cs-match-tracker.sqlite");
}

function itemId(item, prefix, index) {
  const id = String(item?.id || "").trim();
  return id || `${prefix}-${index + 1}`;
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function parseTimestamp(value) {
  const parsed = Date.parse(String(value || "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function getMatchScores(match) {
  const rounds = Array.isArray(match?.rounds) ? match.rounds : [];
  return {
    team1Score: rounds.filter((round) => round?.winnerTeamId === "team-1").length,
    team2Score: rounds.filter((round) => round?.winnerTeamId === "team-2").length,
  };
}


function savedMatchDuplicateFingerprint(savedMatch) {
  const match = savedMatch?.match || savedMatch || {};
  const derived = getMatchScores(match);
  const team1Score = Number(savedMatch?.team1Score ?? derived.team1Score);
  const team2Score = Number(savedMatch?.team2Score ?? derived.team2Score);
  const teams = Array.isArray(match?.teams) ? match.teams : [];
  const killSignature = (match?.rounds || []).map((round) =>
    (round?.killFeed || []).map((kill) => [
      normalizeText(kill?.killerName),
      normalizeText(kill?.victimName),
      normalizeText(kill?.weapon),
    ].join(">" )).join(",")
  ).join("|");

  return [
    normalizeText(savedMatch?.tournamentId),
    normalizeText(match?.matchName || savedMatch?.matchName),
    normalizeText(match?.map || savedMatch?.map),
    normalizeText(teams[0]?.name || savedMatch?.team1Name),
    normalizeText(teams[1]?.name || savedMatch?.team2Name),
    team1Score,
    team2Score,
    Array.isArray(match?.rounds) ? match.rounds.length : 0,
    killSignature,
  ].join("::");
}

function getTournamentSeriesRefs(tournament) {
  const refs = [];

  (tournament?.groupStage?.groups || []).forEach((group, groupIndex) => {
    (group?.matches || []).forEach((series, matchIndex) => {
      refs.push({
        series,
        stageType: "group",
        stageName: group?.name || `Group ${groupIndex + 1}`,
        groupId: group?.id || null,
        groupIndex,
        roundIndex: null,
        matchIndex,
      });
    });
  });

  (tournament?.rounds || []).forEach((round, roundIndex) => {
    (round?.matches || []).forEach((series, matchIndex) => {
      refs.push({
        series,
        stageType: "bracket",
        stageName: round?.name || series?.bracket || `Round ${roundIndex + 1}`,
        groupId: null,
        groupIndex: null,
        roundIndex,
        matchIndex,
      });
    });
  });

  return refs;
}

function getActiveTournamentSeriesRef(tournament, activeRef) {
  if (!tournament || !activeRef) return null;
  const refs = getTournamentSeriesRefs(tournament);
  const matchId = String(activeRef.matchId || "").trim();
  if (matchId) {
    return refs.find((ref) => String(ref?.series?.id || "").trim() === matchId) || null;
  }

  if (activeRef.stageType === "group") {
    return refs.find((ref) =>
      ref.stageType === "group" &&
      (activeRef.groupId
        ? String(ref.groupId || "") === String(activeRef.groupId)
        : Number(ref.groupIndex) === Number(activeRef.groupIndex)) &&
      Number(ref.matchIndex) === Number(activeRef.matchIndex)
    ) || null;
  }

  return refs.find((ref) =>
    ref.stageType === "bracket" &&
    Number(ref.roundIndex) === Number(activeRef.roundIndex) &&
    Number(ref.matchIndex) === Number(activeRef.matchIndex)
  ) || null;
}

function activeTournamentLinkMatchesMatch(tournament, activeRef, match) {
  const ref = getActiveTournamentSeriesRef(tournament, activeRef);
  const series = ref?.series;
  if (!series?.team1 || !series?.team2 || !match?.teams?.[0] || !match?.teams?.[1]) {
    return false;
  }

  const currentTeam1Id = String(match.teams[0]?.databaseTeamId || "").trim();
  const currentTeam2Id = String(match.teams[1]?.databaseTeamId || "").trim();
  const expectedTeam1Id = String(series.team1.id || "").trim();
  const expectedTeam2Id = String(series.team2.id || "").trim();
  const idsAvailable = Boolean(
    currentTeam1Id && currentTeam2Id && expectedTeam1Id && expectedTeam2Id
  );

  const teamsMatch = idsAvailable
    ? currentTeam1Id === expectedTeam1Id && currentTeam2Id === expectedTeam2Id
    : normalizeText(match.teams[0]?.name) === normalizeText(series.team1.name) &&
      normalizeText(match.teams[1]?.name) === normalizeText(series.team2.name);
  if (!teamsMatch) return false;

  const expectedGameNumber = (series.games || []).length + 1;
  const linkedGameNumber = Number(activeRef.gameNumber || expectedGameNumber);
  if (linkedGameNumber !== expectedGameNumber) return false;

  const expectedMap = series.veto?.selectedMaps?.[linkedGameNumber - 1] || "";
  if (expectedMap && match.map && normalizeText(expectedMap) !== normalizeText(match.map)) {
    return false;
  }

  return true;
}

function buildRecoveredTournamentMatch(livePayload, tournament, ref, game) {
  const match = livePayload?.match;
  if (!match) return null;

  const { team1Score, team2Score } = getMatchScores(match);
  const winnerName = team1Score > team2Score
    ? match?.teams?.[0]?.name || ref.series?.team1?.name || ""
    : team2Score > team1Score
      ? match?.teams?.[1]?.name || ref.series?.team2?.name || ""
      : game?.winner || "Tie";

  return {
    tournamentName: tournament?.name || null,
    tournamentId: tournament?.id || null,
    id: String(game?.completedMatchId || livePayload?.sessionId || "").trim(),
    matchName: match?.matchName || "Recovered Match",
    map: match?.map || game?.map || "",
    team1Name: match?.teams?.[0]?.name || ref.series?.team1?.name || "Team 1",
    team2Name: match?.teams?.[1]?.name || ref.series?.team2?.name || "Team 2",
    team1Score,
    team2Score,
    winnerName,
    mvpName: "",
    completedAt: livePayload?.updatedAt || new Date().toISOString(),
    tournamentRound: ref.stageName || null,
    seriesBestOf: Number(ref.series?.bestOf) || null,
    tournamentMatch: {
      stageType: ref.stageType,
      stageName: ref.stageName,
      roundIndex: ref.roundIndex,
      groupIndex: ref.groupIndex,
      groupId: ref.groupId,
      matchIndex: ref.matchIndex,
      matchId: ref.series?.id || null,
      seriesBestOf: Number(ref.series?.bestOf) || 3,
      gameNumber: Number(game?.gameNumber) || 1,
    },
    recoveredFromLiveSession: true,
    match,
  };
}

function liveSessionMatchesTournamentGame(livePayload, tournament, ref, game) {
  const match = livePayload?.match;
  const series = ref?.series;
  if (!match || !series?.team1 || !series?.team2 || !game) return false;

  const expectedGameNumber = Number(game.gameNumber) || 1;
  const desiredId = String(game?.completedMatchId || "").trim();
  const sessionId = String(
    livePayload?.sessionId || match?.liveSessionToken || ""
  ).trim();

  const liveTeam1 = normalizeText(match?.teams?.[0]?.name);
  const liveTeam2 = normalizeText(match?.teams?.[1]?.name);
  const expectedTeam1 = normalizeText(series.team1.name);
  const expectedTeam2 = normalizeText(series.team2.name);
  const directTeams = liveTeam1 === expectedTeam1 && liveTeam2 === expectedTeam2;
  const reversedTeams = liveTeam1 === expectedTeam2 && liveTeam2 === expectedTeam1;
  if (!directTeams && !reversedTeams) return false;

  // If the tournament already points at this exact durable live session, that
  // identifier is stronger than historical display-name/stage formatting.
  // Still verify teams, map, and score below so a corrupted ID cannot attach
  // unrelated stats.
  const exactSession = Boolean(desiredId && sessionId && desiredId === sessionId);

  const liveMap = normalizeText(match?.map);
  const expectedMap = normalizeText(game?.map);
  if (liveMap && expectedMap && liveMap !== expectedMap) return false;

  const scores = getMatchScores(match);
  const scoreMatches = directTeams
    ? scores.team1Score === Number(game.team1Score || 0) &&
      scores.team2Score === Number(game.team2Score || 0)
    : scores.team1Score === Number(game.team2Score || 0) &&
      scores.team2Score === Number(game.team1Score || 0);
  if (!scoreMatches) return false;

  const parsedMapNumber = extractMapNumberFromName(match?.matchName || "");
  if (Number.isFinite(parsedMapNumber) && parsedMapNumber !== expectedGameNumber) {
    return false;
  }

  if (exactSession) return true;

  const expectedName = [
    tournament?.name,
    ref.stageName,
    `${series.team1.name} vs ${series.team2.name}`,
    `Map ${expectedGameNumber}`,
  ].filter(Boolean).join(" - ");

  // Prefer the original exact label when it survives, but tolerate older
  // tournament/stage naming formats. Team pair + map + score + map number are
  // sufficient to recover a missing map without depending on cosmetic text.
  if (normalizeText(match.matchName) === normalizeText(expectedName)) return true;

  return true;
}

function savedMatchMatchesTournamentGame(savedMatch, tournament, ref, game) {
  const series = ref?.series;
  const match = savedMatch?.match;
  if (!savedMatch || !series?.team1 || !series?.team2 || !game) return false;

  if (savedMatch?.tournamentId && tournament?.id && String(savedMatch.tournamentId) !== String(tournament.id)) {
    return false;
  }

  const storedSeriesId = String(savedMatch?.tournamentMatch?.matchId || "").trim();
  const expectedSeriesId = String(series?.id || "").trim();
  const storedGameNumber = Number(savedMatch?.tournamentMatch?.gameNumber);
  const expectedGameNumber = Number(game?.gameNumber) || 1;
  const exactSeriesLink = Boolean(
    storedSeriesId && expectedSeriesId && storedSeriesId === expectedSeriesId
  );
  if (
    exactSeriesLink &&
    Number.isFinite(storedGameNumber) &&
    storedGameNumber > 0 &&
    storedGameNumber !== expectedGameNumber
  ) {
    return false;
  }

  // v21.3: even a stable series ID must never override a roster mismatch.
  // This is the condition that allowed an unrelated resumed match to be
  // recovered as Heroic vs Fnatic in v21.2.
  const team1Name = savedMatch?.team1Name || match?.teams?.[0]?.name || "";
  const team2Name = savedMatch?.team2Name || match?.teams?.[1]?.name || "";
  if (normalizeText(team1Name) !== normalizeText(series.team1.name)) return false;
  if (normalizeText(team2Name) !== normalizeText(series.team2.name)) return false;

  const savedMap = savedMatch?.map || match?.map || "";
  if (savedMap && game?.map && normalizeText(savedMap) !== normalizeText(game.map)) return false;

  const embeddedScores = match ? getMatchScores(match) : { team1Score: 0, team2Score: 0 };
  const savedTeam1Score = Number.isFinite(Number(savedMatch?.team1Score))
    ? Number(savedMatch.team1Score)
    : embeddedScores.team1Score;
  const savedTeam2Score = Number.isFinite(Number(savedMatch?.team2Score))
    ? Number(savedMatch.team2Score)
    : embeddedScores.team2Score;

  if (savedTeam1Score !== Number(game.team1Score || 0) || savedTeam2Score !== Number(game.team2Score || 0)) {
    return false;
  }

  const savedStage = savedMatch?.tournamentRound || savedMatch?.tournamentMatch?.stageName || "";
  if (savedStage && ref.stageName && normalizeText(savedStage) !== normalizeText(ref.stageName)) return false;

  if (exactSeriesLink) return true;

  const expectedName = [
    tournament?.name,
    ref.stageName,
    `${series.team1.name} vs ${series.team2.name}`,
    `Map ${expectedGameNumber}`,
  ].filter(Boolean).join(" - ");

  const savedName = savedMatch?.matchName || match?.matchName || "";
  if (savedName && normalizeText(savedName) === normalizeText(expectedName)) return true;

  // Team pair + map + score + stage were all verified above, so older records
  // that predate stable IDs can still be recovered safely.
  return true;
}

function relinkSavedTournamentMatch(savedMatch, desiredId, tournament, ref, game) {
  return {
    ...savedMatch,
    id: desiredId,
    tournamentName: savedMatch?.tournamentName || tournament?.name || null,
    tournamentId: savedMatch?.tournamentId || tournament?.id || null,
    tournamentRound: savedMatch?.tournamentRound || ref.stageName || null,
    seriesBestOf: Number(savedMatch?.seriesBestOf || ref.series?.bestOf) || null,
    tournamentMatch: {
      ...(savedMatch?.tournamentMatch || {}),
      stageType: ref.stageType,
      stageName: ref.stageName,
      roundIndex: ref.roundIndex,
      groupIndex: ref.groupIndex,
      groupId: ref.groupId,
      matchIndex: ref.matchIndex,
      matchId: ref.series?.id || savedMatch?.tournamentMatch?.matchId || null,
      seriesBestOf: Number(ref.series?.bestOf) || Number(savedMatch?.seriesBestOf) || 3,
      gameNumber: Number(game?.gameNumber) || Number(savedMatch?.tournamentMatch?.gameNumber) || 1,
    },
    recoveredTournamentLink: true,
  };
}


function extractMapNumberFromName(value) {
  const match = String(value || "").match(/\bMap\s+(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

function hasDetailedMatchStats(savedMatch) {
  const match = savedMatch?.match;
  return Boolean(
    match &&
    Array.isArray(match.players) &&
    match.players.length >= 2 &&
    Array.isArray(match.rounds) &&
    match.rounds.length >= 1
  );
}

function recomputeSeriesFromGames(series) {
  series.team1SeriesWins = 0;
  series.team2SeriesWins = 0;

  (series.games || []).forEach((game) => {
    const team1Score = Number(game?.team1Score) || 0;
    const team2Score = Number(game?.team2Score) || 0;
    if (team1Score > team2Score) series.team1SeriesWins += 1;
    else if (team2Score > team1Score) series.team2SeriesWins += 1;
  });

  const requiredWins = Math.floor((Number(series.bestOf) || 3) / 2) + 1;
  if (series.team1SeriesWins >= requiredWins) {
    series.winner = series.team1 || null;
    series.status = "Completed";
  } else if (series.team2SeriesWins >= requiredWins) {
    series.winner = series.team2 || null;
    series.status = "Completed";
  } else {
    series.winner = null;
    series.status = (series.games || []).length > 0 ? "In Progress" : (series.team1 && series.team2 ? "Pending" : "Waiting");
  }
}

function hasStartedDependentSeries(tournament, sourceSeriesId) {
  return getTournamentSeriesRefs(tournament).some((ref) => {
    const series = ref.series;
    if (!series || series.id === sourceSeriesId) return false;
    const depends = series.team1Source?.matchId === sourceSeriesId || series.team2Source?.matchId === sourceSeriesId;
    if (!depends) return false;
    return (series.games || []).length > 0 || Boolean(series.winner);
  });
}

function clearUnplayedDependents(tournament, sourceSeriesId) {
  let changed = true;
  let guard = 0;
  while (changed && guard < 20) {
    changed = false;
    guard += 1;
    getTournamentSeriesRefs(tournament).forEach((ref) => {
      const series = ref.series;
      if (!series || (series.games || []).length > 0 || series.winner) return;

      if (series.team1Source?.matchId === sourceSeriesId && series.team1) {
        series.team1 = null;
        changed = true;
      }
      if (series.team2Source?.matchId === sourceSeriesId && series.team2) {
        series.team2 = null;
        changed = true;
      }

      series.status = series.team1 && series.team2 ? "Pending" : "Waiting";
    });
  }
}
// Admin shows a closed season with the names teams have now and sends that copy back.
// What the season was closed with stays, unless it was reopened and closed again.
function keepClosedSeasons(incoming, stored) {
  if (!incoming?.seasons) return incoming;
  const closed = new Map((stored?.seasons || []).filter((season) => season.status === "Completed" && season.finalSnapshot).map((season) => [season.id, season]));
  return { ...incoming, seasons: incoming.seasons.map((season) => {
    const saved = closed.get(season.id);
    return saved && season.status === "Completed" && season.completedAt === saved.completedAt
      ? { ...season, finalAwards: saved.finalAwards, finalSnapshot: saved.finalSnapshot } : season;
  }) };
}

function matchIdentity(saved, rowId) {
  const match = saved?.match;
  return {
    id: saved?.id,
    rowId,
    match: match && {
      liveSessionToken: match.liveSessionToken, matchName: match.matchName, map: match.map, teams: match.teams,
      players: (match.players || []).map(({ advancedStats: _stats, ...player }) => player),
      rounds: (match.rounds || []).map((round) => ({ winnerTeamId: round.winnerTeamId })),
      logTracking: match.logTracking && {
        gameOver: match.logTracking.gameOver, fileName: match.logTracking.fileName, gameOverDetails: match.logTracking.gameOverDetails,
        diagnostics: { eventCounters: match.logTracking.diagnostics?.eventCounters },
      },
    },
  };
}

const COMPANION_STORE_MS = 30000;

export class TrackerDatabase {
  constructor(databasePath = makeDatabasePath()) {
    this.databasePath = databasePath;
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;
      PRAGMA wal_autocheckpoint = 250;
      PRAGMA journal_size_limit = 16777216;
      PRAGMA busy_timeout = 5000;
    `);
    this.migrate();
    this.rawLogs=new RawLogArchive(this.db);
    // Notes every change to a saved match, so what was already read is only read again where it changed.
    this.db.exec(`
      CREATE TEMP TABLE match_changes(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL);
      CREATE TEMP TRIGGER match_added AFTER INSERT ON main.matches BEGIN INSERT INTO match_changes(id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER match_changed AFTER UPDATE ON main.matches BEGIN INSERT INTO match_changes(id) VALUES (NEW.id); END;
      CREATE TEMP TRIGGER match_removed AFTER DELETE ON main.matches BEGIN INSERT INTO match_changes(id) VALUES (OLD.id); END;
    `);
    this.identityCache = null;
    this.sharedHistory = null;
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tournaments (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS singletons (
        key TEXT PRIMARY KEY,
        payload TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS live_sessions (
        session_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'live',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_matches_live_token
        ON matches(json_extract(payload, '$.match.liveSessionToken'));
      CREATE INDEX IF NOT EXISTS idx_matches_full_name
        ON matches(json_extract(payload, '$.match.matchName'));
      CREATE INDEX IF NOT EXISTS idx_tournaments_active
        ON tournaments(is_active);

      -- Every visit asks when a match last changed. Without this, that reads all of them from the disk.
      CREATE INDEX IF NOT EXISTS idx_matches_updated ON matches(updated_at);

      CREATE INDEX IF NOT EXISTS idx_live_sessions_updated
        ON live_sessions(updated_at DESC);
    `);
  }

  // For reading on another thread, beside the server's own connection. It sets nothing up and cannot write.
  static openReadOnly(databasePath) {
    const database = Object.create(TrackerDatabase.prototype);
    database.databasePath = databasePath;
    database.readOnly = true;
    database.db = new DatabaseSync(databasePath, { readOnly: true });
    database.db.exec("PRAGMA busy_timeout = 5000;");
    return database;
  }

  // Once this runs, no request waits for the disk to finish. Without it, or if it stops, the server does it itself as before.
  checkpointInBackground(everyMs = 2000) {
    const worker = new Worker(new URL("./checkpointWorker.js", import.meta.url), { workerData: { databasePath: this.databasePath, everyMs } });
    worker.unref();
    worker.once("online", () => { if (this.db.isOpen) this.db.exec("PRAGMA wal_autocheckpoint = 4000;"); });
    worker.once("error", (error) => console.error("Background checkpoints stopped:", error?.message || error));
    const ended = new Promise((resolve) => worker.once("exit", () => {
      if (this.db.isOpen) this.db.exec("PRAGMA wal_autocheckpoint = 250;");
      resolve();
    }));
    return () => { worker.ref(); worker.postMessage("stop"); return ended; };
  }

  close() {
    this.storeCompanionSnapshot();
    this.db.close();
  }

  getMeta(key, fallback = null) {
    const row = this.db.prepare("SELECT value FROM app_meta WHERE key = ?").get(key);
    return row ? parseJson(row.value, fallback) : fallback;
  }

  setMeta(key, value, now = new Date().toISOString()) {
    this.db.prepare(`
      INSERT INTO app_meta(key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run(key, json(value), now);
  }

  getStateRevision() {
    return Math.max(0, Number(this.getMeta("stateRevision", 0)) || 0);
  }

  bumpStateRevision(now = new Date().toISOString()) {
    const nextRevision = this.getStateRevision() + 1;
    this.setMeta("stateRevision", nextRevision, now);
    return nextRevision;
  }

  replaceBackup(backup) {
    if (!backup?.data) {
      throw new Error("Backup payload is missing data.");
    }

    const data = backup.data;
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec(`
        DELETE FROM matches;
        DELETE FROM teams;
        DELETE FROM players;
        DELETE FROM tournaments;
        DELETE FROM singletons WHERE key IN ('currentMatch', 'activeTournamentMatch');
      `);

      const insertMatch = this.db.prepare(
        "INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)"
      );
      (data.matchHistory || []).forEach((item, index) => {
        insertMatch.run(itemId(item, "match", index), json(item), now);
      });

      const insertTeam = this.db.prepare(
        "INSERT INTO teams(id, payload, updated_at) VALUES (?, ?, ?)"
      );
      (data.teamDatabase || []).forEach((item, index) => {
        insertTeam.run(itemId(item, "team", index), json(item), now);
      });

      const insertPlayer = this.db.prepare(
        "INSERT INTO players(id, payload, updated_at) VALUES (?, ?, ?)"
      );
      (data.playerDatabase || []).forEach((item, index) => {
        insertPlayer.run(itemId(item, "player", index), json(item), now);
      });

      const insertTournament = this.db.prepare(`
        INSERT INTO tournaments(id, payload, is_active, updated_at)
        VALUES (?, ?, ?, ?)
      `);

      const activeTournamentId = data.tournament?.id || null;
      const tournamentIds = new Set();
      (data.tournamentHistory || []).forEach((item, index) => {
        const id = itemId(item, "tournament", index);
        tournamentIds.add(id);
        insertTournament.run(id, json(item), id === activeTournamentId ? 1 : 0, now);
      });

      if (data.tournament) {
        const activeId = itemId(data.tournament, "tournament-active", 0);
        if (tournamentIds.has(activeId)) {
          this.db.prepare(`
            UPDATE tournaments SET payload = ?, is_active = 1, updated_at = ? WHERE id = ?
          `).run(json(data.tournament), now, activeId);
        } else {
          insertTournament.run(activeId, json(data.tournament), 1, now);
        }
      }

      const insertSingleton = this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
      `);
      insertSingleton.run("currentMatch", json(data.currentMatch), now);
      insertSingleton.run(
        "activeTournamentMatch",
        json(data.activeTournamentMatch),
        now
      );

      const knownKeys = new Set([
        "currentMatch",
        "matchHistory",
        "teamDatabase",
        "playerDatabase",
        "tournament",
        "tournamentHistory",
        "activeTournamentMatch",
      ]);
      const extraBackupData = Object.fromEntries(
        Object.entries(data).filter(([key]) => !knownKeys.has(key))
      );

      for(const row of backup.rawLogArchives || [])this.rawLogs.importRecord(row);
      this.setMeta("extraBackupData", extraBackupData, now);
      this.setMeta("formatVersion", Number(backup.version || 1), now);
      this.setMeta("lastSyncedAt", now, now);
      this.setMeta("lastExportedAt", backup.exportedAt || null, now);
      this.bumpStateRevision(now);

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return this.getStats();
  }

  replaceActiveTournamentState({ tournament = null, activeTournamentMatch = null, seasonStore = undefined } = {}) {
    const now = new Date().toISOString();
    const nextId = String(tournament?.id || "").trim();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const activeRows = this.db.prepare(
        "SELECT id, payload FROM tournaments WHERE is_active = 1"
      ).all();

      activeRows.forEach((row) => {
        const current = parseJson(row.payload, null);
        const currentId = String(row.id || "").trim();
        if (nextId && currentId === nextId) return;
        if (current?.status === "Completed") {
          this.db.prepare("UPDATE tournaments SET is_active = 0, updated_at = ? WHERE id = ?")
            .run(now, currentId);
        } else {
          this.db.prepare("DELETE FROM tournaments WHERE id = ?").run(currentId);
        }
      });

      if (tournament && nextId) {
        this.db.prepare(`
          INSERT INTO tournaments(id, payload, is_active, updated_at)
          VALUES (?, ?, 1, ?)
          ON CONFLICT(id) DO UPDATE SET
            payload = excluded.payload,
            is_active = 1,
            updated_at = excluded.updated_at
        `).run(nextId, json(tournament), now);
      }

      this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at)
        VALUES ('activeTournamentMatch', ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(json(activeTournamentMatch), now);

      if (seasonStore !== undefined) {
        const extra = this.getMeta("extraBackupData", {}) || {};
        this.setMeta("extraBackupData", { ...extra, seasonStore: keepClosedSeasons(seasonStore, extra.seasonStore) }, now);
      }

      this.setMeta("lastSyncedAt", now, now);
      const revision = this.bumpStateRevision(now);
      this.db.exec("COMMIT");
      return { tournament, activeTournamentMatch, updatedAt: now, revision };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  mergeBackup(backup) {
    if (!backup?.data) {
      throw new Error("Backup payload is missing data.");
    }

    const data = backup.data;
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const upsertMatch = this.db.prepare(`
        INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      (data.matchHistory || []).forEach((item, index) => {
        upsertMatch.run(itemId(item, "match", index), json(item), now);
      });

      const upsertTeam = this.db.prepare(`
        INSERT INTO teams(id, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      (data.teamDatabase || []).forEach((item, index) => {
        upsertTeam.run(itemId(item, "team", index), json(item), now);
      });

      const upsertPlayer = this.db.prepare(`
        INSERT INTO players(id, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      (data.playerDatabase || []).forEach((item, index) => {
        upsertPlayer.run(itemId(item, "player", index), json(item), now);
      });

      const upsertTournament = this.db.prepare(`
        INSERT INTO tournaments(id, payload, is_active, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload = excluded.payload,
          is_active = excluded.is_active,
          updated_at = excluded.updated_at
      `);

      const activeTournamentId = data.tournament?.id || null;
      if (activeTournamentId) {
        this.db.prepare("UPDATE tournaments SET is_active = 0").run();
      }

      (data.tournamentHistory || []).forEach((item, index) => {
        const id = itemId(item, "tournament", index);
        upsertTournament.run(id, json(item), id === activeTournamentId ? 1 : 0, now);
      });

      if (data.tournament) {
        const activeId = itemId(data.tournament, "tournament-active", 0);
        upsertTournament.run(activeId, json(data.tournament), 1, now);
      }

      const upsertSingleton = this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      upsertSingleton.run("currentMatch", json(data.currentMatch), now);
      upsertSingleton.run("activeTournamentMatch", json(data.activeTournamentMatch), now);

      const knownKeys = new Set([
        "currentMatch",
        "matchHistory",
        "teamDatabase",
        "playerDatabase",
        "tournament",
        "tournamentHistory",
        "activeTournamentMatch",
      ]);
      const extraBackupData = Object.fromEntries(
        Object.entries(data).filter(([key]) => !knownKeys.has(key))
      );

      this.setMeta("extraBackupData", extraBackupData, now);
      this.setMeta("formatVersion", Number(backup.version || 1), now);
      this.setMeta("lastSyncedAt", now, now);
      this.setMeta("lastExportedAt", backup.exportedAt || null, now);
      this.bumpStateRevision(now);

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return this.getStats();
  }


  // The events these maps belong to, now or before this change. True when a map does not say: then it can be any.
  getEventsOfMaps(ids, incoming = []) {
    const events = incoming.map((item) => item?.tournamentId);
    const read = this.db.prepare("SELECT json_extract(payload, '$.tournamentId') AS event FROM matches WHERE id = ?");
    for (const id of ids) { const row = read.get(String(id || "")); if (row) events.push(row.event); }
    if (events.some((id) => !id)) return true;
    const changed = new Set(ids.map((id) => String(id || "")));
    for (const event of changed.size ? this.getTournaments() : []) if ([...getBracketMapLinks(event).keys()].some((id) => changed.has(id))) events.push(event.id);
    return new Set(events);
  }

  // One Admin save: store it, then check and update everything that depends on it.
  saveStateDelta(delta) {
    return this.shareHistory(() => {
      const change = delta?.collections?.matches || {};
      const upserts = change.upsert || [], removed = change.delete || [];
      const events = this.getEventsOfMaps([...upserts.map((item) => item?.id), ...removed], upserts);
      for (const event of delta?.collections?.tournaments?.upsert || []) if (events !== true) events.add(event?.id);
      const result = this.applyStateDelta(delta);
      this.repairMatchDataQuality();
      this.repairRankingPolicy();
      this.repairTournamentAwards({ force: delta?.replaceCollections?.includes("matches") ? true : events });
      result.revision = this.getStateRevision();
      return result;
    });
  }

  applyStateDelta(delta = {}) {
    const now = new Date().toISOString();
    const collections = delta?.collections || {};
    const activeTournamentId = String(delta?.activeTournamentId || "").trim();
    const hasActiveTournamentId = Object.prototype.hasOwnProperty.call(delta || {}, "activeTournamentId");
    const hasActiveTournamentMatch = Object.prototype.hasOwnProperty.call(delta || {}, "activeTournamentMatch");
    const hasCurrentMatch = Object.prototype.hasOwnProperty.call(delta || {}, "currentMatch");
    const extras = delta?.extras && typeof delta.extras === "object" ? delta.extras : null;
    const replaceCollections = new Set(
      (Array.isArray(delta?.replaceCollections) ? delta.replaceCollections : [])
        .map((name) => String(name || "").trim())
        .filter(Boolean)
    );

    const tableSpecs = [
      ["matches", "match"],
      ["teams", "team"],
      ["players", "player"],
      ["tournaments", "tournament"],
    ];

    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const [table, prefix] of tableSpecs) {
        const change = collections?.[table] || {};
        const removeIds = Array.isArray(change.delete) ? change.delete : [];
        const upserts = Array.isArray(change.upsert) ? change.upsert : [];

        if (replaceCollections.has(table)) {
          this.db.prepare(`DELETE FROM ${table}`).run();
        }

        const remove = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`);
        [...new Set(removeIds.map((id) => String(id || "").trim()).filter(Boolean))]
          .forEach((id) => remove.run(id));

        if (table === "tournaments") {
          const upsertTournament = this.db.prepare(`
            INSERT INTO tournaments(id, payload, is_active, updated_at)
            VALUES (?, ?, 0, ?)
            ON CONFLICT(id) DO UPDATE SET
              payload = excluded.payload,
              updated_at = excluded.updated_at
          `);
          upserts.forEach((item, index) => {
            const id = itemId(item, prefix, index);
            upsertTournament.run(id, json(item), now);
          });
        } else {
          const upsert = this.db.prepare(`
            INSERT INTO ${table}(id, payload, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
          `);
          const getExisting = table === "matches"
            ? this.db.prepare("SELECT payload FROM matches WHERE id = ?")
            : null;
          upserts.forEach((item, index) => {
            const id = itemId(item, prefix, index);
            let value = item;
            if (table === "matches" && (item?._archiveCompact || item?.match?.archiveCompact)) {
              const row = getExisting.get(id);
              const existing = row ? parseJson(row.payload, null) : null;
              value = mergeCompactArchivedSavedMatch(existing, item);
            }
            upsert.run(id, json(value), now);
          });
        }
      }

      if (hasActiveTournamentId) {
        this.db.prepare("UPDATE tournaments SET is_active = 0 WHERE is_active != 0").run();
        if (activeTournamentId) {
          const result = this.db.prepare(
            "UPDATE tournaments SET is_active = 1, updated_at = ? WHERE id = ?"
          ).run(now, activeTournamentId);
          if (Number(result?.changes || 0) === 0) {
            const error = new Error("Active tournament is missing from the incremental update.");
            error.statusCode = 409;
            throw error;
          }
        }
      }

      const upsertSingleton = this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      if (hasActiveTournamentMatch) {
        upsertSingleton.run("activeTournamentMatch", json(delta.activeTournamentMatch), now);
      }
      if (hasCurrentMatch) {
        upsertSingleton.run("currentMatch", json(delta.currentMatch), now);
      }

      if (extras) {
        const previousExtras = this.getMeta("extraBackupData", {}) || {};
        this.setMeta("extraBackupData", { ...previousExtras, ...extras, ...(extras.seasonStore && { seasonStore: keepClosedSeasons(extras.seasonStore, previousExtras.seasonStore) }) }, now);
      }

      this.setMeta("lastSyncedAt", now, now);
      const revision = this.bumpStateRevision(now);
      this.db.exec("COMMIT");
      return { updatedAt: now, revision, stats: this.getStats() };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }


  setCurrentMatch(currentMatch) {
    if (currentMatch?.match) {
      const reconciled = this.reconcileLivePayload({ match: currentMatch.match });
      if (reconciled?.status === "completed") currentMatch = null;
    }
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `).run("currentMatch", json(currentMatch), now);
    return { currentMatch, updatedAt: now };
  }

  // Cheap fingerprint of everything createPublicData() reads.
  getPublicDataVersion() {
    const tables = ["matches", "teams", "players", "tournaments"].map((table) => {
      const row = this.db.prepare(`SELECT COUNT(*) AS count, MAX(updated_at) AS latest FROM ${table}`).get();
      return `${row.count}:${row.latest || ""}`;
    });
    const extras = this.db.prepare("SELECT updated_at FROM app_meta WHERE key = 'extraBackupData'").get();
    return [this.getStateRevision(), extras?.updated_at || "", ...tables].join("|");
  }

  createPublicData() {
    const backup = this.createBackup({includeRawLogs:false});
    const botProfiles = backup.data.botProfileStore?.profiles || [];
    const sanitizeMatch = (item) => {
      if (!item || typeof item !== "object") return item;
      const { notes, favorite, ...rest } = item;
      if (rest.dataQuality?.fileName) rest.dataQuality = { ...rest.dataQuality, fileName: undefined };
      return rest.match ? { ...rest, match: withoutPrivateMatchData(rest.match, botProfiles) } : rest;
    };
    // Event recaps embed whole match records, but pages only show their scores.
    const recapMap = (item) => {
      if (!item?.match) return item;
      const saved = sanitizeMatch(item);
      return { ...saved, match: { map: saved.match.map, teams: saved.match.teams } };
    };
    const sanitizeTournament = (item) => item?.recap ? {
      ...item,
      recap: { ...item.recap, biggestBlowout: recapMap(item.recap.biggestBlowout), closestMatch: recapMap(item.recap.closestMatch) },
    } : item;
    const sanitizeSeason = (season) => season?.finalSnapshot?.tournaments ? {
      ...season,
      finalSnapshot: { ...season.finalSnapshot, tournaments: season.finalSnapshot.tournaments.map(sanitizeTournament) },
    } : season;
    const seasonStore = backup.data.seasonStore || { version: 22, activeSeasonId: null, seasons: [] };
    return {
      kind: "cs-match-tracker-public-data",
      version: 1,
      updatedAt: this.getMeta("lastSyncedAt", null),
      data: {
        matchHistory: (backup.data.matchHistory || []).filter(m=>!isQuarantinedMatch(m)).map(sanitizeMatch),
        dataQualityIssues: this.getDataQualityIssues(),
        teamDatabase: backup.data.teamDatabase || [],
        playerDatabase: backup.data.playerDatabase || [],
        tournament: sanitizeTournament(backup.data.tournament || null),
        tournamentHistory: (backup.data.tournamentHistory || []).map(sanitizeTournament),
        seasonStore: { ...seasonStore, seasons: (seasonStore.seasons || []).map(sanitizeSeason) },
        powerRankingSnapshots: backup.data.powerRankingSnapshots || [],
        calibrationRecovery: this.getMeta('botCalibrationRecovery261213', null),
        teamStrengths: publicTeamStrengths(backup.data.teamDatabase, backup.data.playerDatabase, botProfiles),
      },
    };
  }

  setLiveMatch(payload) {
    payload = this.reconcileLivePayload(payload);
    const now = new Date().toISOString();
    const sessionId = String(payload?.sessionId || "").trim();
    if (!sessionId) {
      throw new Error("Live match payload is missing sessionId.");
    }

    if(payload?.match?.logTracking?.source==='csgo-log') {
      const audit=auditSavedMatch({match:payload.match});
      const reused=reusedCompletedLog(payload.match,this.getMatchIdentities(),sessionId);
      if(!audit.valid || reused) {
        const error=new Error(reused ? 'This completed log already belongs to another match. Select the correct log.' : audit.issues.join(' '));
        error.statusCode=422;throw error;
      }
    }
    const priorRow=this.db.prepare('SELECT payload FROM live_sessions WHERE session_id = ?').get(sessionId);
    const prior=priorRow ? parseJson(priorRow.payload,null) : null;
    if (payload.match) {
      const snapshot=prior?.match?.botProfileSnapshot;
      if(snapshot)payload={...payload,match:{...payload.match,botProfileSnapshot:snapshot,botProfileRevisionId:snapshot.revisionId}};
      else if(!priorRow && payload.status!=='completed')payload={...payload,match:snapshotBotProfileForMatch(payload.match,this.getMeta('extraBackupData',{})?.botProfileStore)};
    }
    this.db.prepare(`
      INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `).run("liveMatch", json(payload), now);

    this.db.prepare(`
      INSERT INTO live_sessions(session_id, payload, status, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        payload = excluded.payload,
        status = excluded.status,
        updated_at = excluded.updated_at
    `).run(sessionId, json(payload), String(payload?.status || "live"), now);

    this.setMeta("liveMatchUpdatedAt", now, now);
    return { liveMatch: payload, sessionId, updatedAt: now };
  }

  reconcileLivePayload(payload) {
    if (!payload?.match) return payload;
    const token = String(payload.sessionId || payload.match.liveSessionToken || "");
    const exact = token ? this.getItem("matches", token) : null;
    const saved = exact ? [exact] : this.getMatchIdentities()
      .filter((item) => token ? item.match?.liveSessionToken === token : item.match?.matchName === String(payload.match.matchName || ""))
      .reverse().map((item) => this.getItem("matches", item.rowId)).filter(Boolean);
    return reconcileCompletedLiveMatch(payload, saved);
  }

  repairMatchDataQuality(backupSnapshots = []) {
    const history=this.getCollection('matches');
    const bad=history.filter(m=>isQuarantinedMatch(m) || !auditSavedMatch(m).valid);
    if(!bad.length)return {recovered:0,quarantined:0,changed:0};
    const tournaments=this.getTournaments();
    const originals=this.getMeta('quarantinedMatchOriginals',{}) || {};
    const candidates=backupSnapshots.flatMap(s=>(s?.payload || s)?.data?.matchHistory || []);
    candidates.push(...history);
    const sessions=this.getRecoverableLiveSessions();
    const updates=[];let recovered=0;
    for(const saved of bad){
      const liveCandidates=sessions.map(s=>({id:s.sessionId,status:s.status,match:s.liveMatch.match,completedAt:s.updatedAt,
        matchName:s.liveMatch.match?.matchName,map:s.liveMatch.match?.map}));
      const valid=[...candidates,...liveCandidates].find(c=>verifiedRecoveryCandidate(saved,c));
      if(valid){
        const score=mappedRoundScore(valid.match);
        const next={...saved,match:structuredClone(valid.match),team1Score:score.team1Score,team2Score:score.team2Score,
          winnerName:valid.match.teams[score.team1Score>score.team2Score?0:1].name,
          dataQuality:{status:'recovered',recoveredAt:new Date().toISOString(),source:'verified fixture and mapped rounds'}};
        originals[saved.id] ||= saved;
        updates.push(next);recovered++;continue;
      }
      if(isQuarantinedMatch(saved))continue;
      const audit=auditSavedMatch(saved);
      const event=tournaments.find(t=>t.id===saved.tournamentId || [...(t.groupStage?.groups || []).flatMap(g=>g.matches || []),...(t.rounds || []).flatMap(r=>r.matches || [])].some(s=>(s.games || []).some(g=>g.completedMatchId===saved.id)));
      const series=[...(event?.groupStage?.groups || []).flatMap(g=>g.matches || []),...(event?.rounds || []).flatMap(r=>r.matches || [])]
        .find(s=>(s.games || []).some(g=>g.completedMatchId===saved.id));
      const wrongLog=audit.issues.some(i=>i.includes('Log player identities') || i.includes('zero damage'));
      const confirmedWinner=!wrongLog && (series?.bestOf===1 || saved.seriesBestOf===1) ? series?.winner?.name || null : null;
      originals[saved.id] ||= saved;
      updates.push({...saved,...(wrongLog && event ? {tournamentId:event.id,tournamentName:event.name} : {}),dataQuality:{status:'quarantined',issues:audit.issues,confirmedWinner,
        message:'Score and player statistics unavailable; excluded from competitive calculations pending a verified matching log.',
        detectedAt:new Date().toISOString(),searchedBackups:backupSnapshots.length,searchedSessions:sessions.length}});
    }
    if(!updates.length)return {recovered:0,quarantined:bad.filter(isQuarantinedMatch).length,changed:0};
    const merged=history.map(m=>updates.find(n=>n.id===m.id)||m);
    const quarantined=merged.filter(isQuarantinedMatch);
    const blockedIds=new Set(quarantined.map(m=>m.id));
    const locked=lockedSeasonTournaments(this.getMeta('extraBackupData',{})?.seasonStore);
    const now=new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const update=this.db.prepare('UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?');
      updates.forEach(m=>update.run(json(m),now,m.id));
      this.setMeta('quarantinedMatchOriginals',originals,now);
      const updateTournament=this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?');
      for(const tournament of tournaments){
        if(locked.has(tournament.id))continue;
        const next=structuredClone(tournament);
        for(const series of [...(next.groupStage?.groups || []).flatMap(g=>g.matches || []),...(next.rounds || []).flatMap(r=>r.matches || [])]){
          for(const game of series.games || []){
            if(blockedIds.has(game.completedMatchId)){
              game.scoreUnavailable=true;
              const invalid=updates.find(m=>m.id===game.completedMatchId);
              if(invalid?.dataQuality?.issues?.some(i=>i.includes('Log player identities') || i.includes('zero damage'))){
                game.winner=null;
                series.winner=null;series.team1SeriesWins=0;series.team2SeriesWins=0;series.status='Waiting';
                series.dataReview={matchId:game.completedMatchId,message:'Wrong match log detected. Correct log required before this result can count.'};
              }
            }
            else if(updates.some(m=>m.id===game.completedMatchId&&m.dataQuality?.status==='recovered')){
              const saved=updates.find(m=>m.id===game.completedMatchId);game.team1Score=saved.team1Score;game.team2Score=saved.team2Score;delete game.scoreUnavailable;
            }
          }
        }
        if(JSON.stringify(next)!==JSON.stringify(tournament))updateTournament.run(json(next),now,next.id);
      }
      this.bumpStateRevision(now);this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    this.repairTournamentAwards({force:true});
    // Rebuild only unlocked event snapshots, using the unchanged ranking formula.
    const extras=this.getMeta('extraBackupData',{}) || {};
    const snapshots=[...(extras.powerRankingSnapshots || [])];
    const validHistory=merged.filter(m=>!isQuarantinedMatch(m));
    for(const t of this.getTournaments().filter(t=>t.status==='Completed'&&!locked.has(t.id)).sort((a,b)=>Date.parse(a.completedAt)-Date.parse(b.completedAt))){
      const previous=snapshots.filter(s=>Date.parse(s.completedAt)<Date.parse(t.completedAt)).sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt))[0] || null;
      const snapshot=createPowerRankingSnapshot({tournament:t,matchHistory:validHistory,teamDatabase:this.getCollection('teams'),previousSnapshot:previous});
      const index=snapshots.findIndex(s=>s.tournamentId===t.id);if(index>=0)snapshots[index]=snapshot;else snapshots.push(snapshot);
    }
    this.setMeta('extraBackupData',{...extras,powerRankingSnapshots:snapshots},now);
    return {recovered,quarantined:quarantined.length,changed:updates.length};
  }

  // Saved maps are the evidence for a bracket. If Admin could not store its own
  // bracket update, rebuild it here from those maps. Locked seasons are skipped.
  repairTournamentProgress({ bump = true, activeOnly = false } = {}) {
    const history = this.getCollection('matches');
    const locked = lockedSeasonTournaments(this.getMeta('extraBackupData', {})?.seasonStore);
    const tournaments = this.getTournaments({ activeOnly }).filter(t => t?.id && !locked.has(t.id));
    let merged = history;
    const changedTournaments = [];
    for (const tournament of tournaments) {
      const usable = merged.filter(m => !isQuarantinedMatch(m) && !m.testMode && !m.ratingProtected && !m.match?.testMode);
      const result = reconcileTournamentProgress(tournament, usable);
      if (JSON.stringify(result.tournament) !== JSON.stringify(tournament)) changedTournaments.push(result.tournament);
      const linked = new Map(result.matchHistory.filter((m, i) => m !== usable[i]).map(m => [m.id, m]));
      if (linked.size) merged = merged.map(m => linked.get(m.id) || m);
    }

    // Matches archived without Admin have no MVP or upset record yet.
    if (!activeOnly) {
      const ordered = merged.filter(m => !isQuarantinedMatch(m))
        .sort((a, b) => rankingTimestamp(a.completedAt) - rankingTimestamp(b.completedAt));
      const filled = new Map();
      ordered.forEach((m, index) => {
        if (!m.archivedByBackend || locked.has(m.tournamentId)) return;
        const next = {
          ...m,
          ...(m.mvpName ? {} : { mvpName: getMatchMvpName(m.match) }),
          ...(typeof m.isUpset === 'boolean' ? {} : getUpsetFields(m, ordered.slice(0, index))),
        };
        if (next.mvpName !== m.mvpName || next.isUpset !== m.isUpset) filled.set(m.id, next);
      });
      if (filled.size) merged = merged.map(m => filled.get(m.id) || m);
    }

    const changedMatches = merged.filter((m, i) => m !== history[i]);
    if (!changedMatches.length && !changedTournaments.length) return { matches: 0, tournaments: 0, completed: [] };
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const updateMatch = this.db.prepare('UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?');
      changedMatches.forEach(m => updateMatch.run(json(m), now, m.id));
      const updateTournament = this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?');
      changedTournaments.forEach(t => updateTournament.run(json(t), now, t.id));
      if (bump) this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return {
      matches: changedMatches.length,
      tournaments: changedTournaments.length,
      completed: changedTournaments.filter(t => t.status === 'Completed').map(t => t.name),
    };
  }

  // One time: trades, KAST and clutches of every Season 2 map, plus the event
  // awards and recaps that store copies of them. Locked seasons are never read.
  recalculateSeasonTwoStatsOnce() {
    return this.updateSeasonTwoMatchesOnce(SEASON_TWO_STATS_MARKER, (saved) => recalculateSavedMatch(saved));
  }

  applySeasonTwoRatingOnce(ratings) {
    return this.updateSeasonTwoMatchesOnce(SEASON_TWO_RATING_MARKER, (saved) => applySavedRatings(saved, ratings));
  }

  correctSeasonTwoSidesOnce() {
    return this.updateSeasonTwoMatchesOnce(SEASON_TWO_SIDES_MARKER, correctSidesAndTrades);
  }

  swapLastChanceTeamOnce() {
    if (this.getMeta(LAST_CHANCE_SWAP_MARKER, null)) return { applied: false, reason: 'already-applied' };
    const tournament = this.getTournaments({ activeOnly: true })[0];
    if (tournament?.id !== LAST_CHANCE_ID || tournament.status === 'Completed') return { applied: false, reason: 'not-running' };
    const now = new Date().toISOString();
    const next = swapLastChanceTeam({
      tournament, activeTournamentMatch: this.getSingleton('activeTournamentMatch'), teamDatabase: this.getCollection('teams'),
      playerDatabase: this.getCollection('players'), matchHistory: this.getCollection('matches'),
    }, now);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?').run(json(next), now, next.id);
      this.setMeta(LAST_CHANCE_SWAP_MARKER, { at: now, before: tournament }, now);
      this.setMeta('lastSyncedAt', now, now);
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return { applied: true, team: next.teams.find((team) => team.seed === 28)?.name };
  }

  updateSeasonTwoMatchesOnce(marker, recalculate) {
    if (this.getMeta(marker, null)) return { applied: false, reason: 'already-applied' };
    const seasonStore = this.getMeta('extraBackupData', {})?.seasonStore;
    const season = seasonStore?.seasons?.find(s => s.id === SEASON_TWO_ID);
    const locked = lockedSeasonTournaments(seasonStore);
    const ids = new Set((season?.tournamentIds || []).filter(id => !locked.has(id)));
    if (!ids.size) return { applied: false, reason: 'no-open-season-two' };

    const history = this.getCollection('matches');
    const skipped = [], changed = [];
    let mvps = 0;
    const merged = history.map(saved => {
      if (!ids.has(saved.tournamentId) || isQuarantinedMatch(saved)) return saved;
      const result = recalculate(saved);
      if (result.status !== 'recalculated') { skipped.push({ id: saved.id, reason: result.status }); return saved; }
      let next = result.savedMatch;
      const mvpName = getMatchMvpName(next.match);
      if (saved.mvpName && mvpName && mvpName !== saved.mvpName) { next = { ...next, mvpName }; mvps++; }
      changed.push(next);
      return next;
    });
    if (!changed.length) return { applied: false, reason: 'no-matches', skipped };

    const now = new Date().toISOString();
    const tournaments = [];
    for (const tournament of this.getTournaments()) {
      if (!ids.has(tournament.id) || tournament.status !== 'Completed' || tournament.awardsLocked) continue;
      const summary = calculateTournamentSummary(tournament, merged);
      if (!summary.awardPolicy) continue;
      const { mvp = null, allStarTeam = [], evps = [] } = tournament;
      tournaments.push({ ...tournament, mvp: summary.mvp, allStarTeam: summary.allStarTeam, evps: summary.evps,
        recap: summary.recap, awardPolicy: summary.awardPolicy,
        awardHistory: [...(tournament.awardHistory || []), { version: tournament.awardPolicy?.version || 1, mvp, allStarTeam, evps, replacedAt: now, reason: marker }] });
    }
    const report = { at: now, matches: changed.length, mvps, tournaments: tournaments.length, skipped };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const updateMatch = this.db.prepare('UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?');
      changed.forEach(m => updateMatch.run(json(m), now, m.id));
      const updateTournament = this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?');
      tournaments.forEach(t => updateTournament.run(json(t), now, t.id));
      this.setMeta(marker, report, now);
      this.setMeta('lastSyncedAt', now, now);
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return { applied: true, ...report };
  }

  // One time: rebuild saved rankings that left out their event's last map, and the
  // later ones whose rank movement is measured from them. Locked seasons stay as saved.
  repairPowerSnapshotsOnce() {
    const marker = 'powerSnapshotLastMap261225';
    if (this.getMeta(marker, null)) return { applied: false, reason: 'already-applied' };
    const extras = this.getMeta('extraBackupData', {}) || {};
    const locked = lockedSeasonTournaments(extras.seasonStore);
    const history = this.getCollection('matches');
    const snapshots = [...(extras.powerRankingSnapshots || [])];
    const completed = this.getTournaments().filter(t => t.status === 'Completed')
      .sort((a, b) => rankingTimestamp(a.completedAt || '') - rankingTimestamp(b.completedAt || ''));
    const rebuilt = [];
    let previousSnapshot = null;
    for (const tournament of completed) {
      const index = snapshots.findIndex(s => s.tournamentId === tournament.id);
      if (index < 0) continue;
      const missed = tournamentMatchesAfterEnd(tournament, history).length;
      if (!locked.has(tournament.id) && !tournament.awardsLocked && (missed || rebuilt.length)) {
        snapshots[index] = createPowerRankingSnapshot({ tournament, matchHistory: history, teamDatabase: this.getCollection('teams'), previousSnapshot });
        rebuilt.push({ tournament: tournament.name, missedMaps: missed });
      }
      previousSnapshot = snapshots[index];
    }
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (rebuilt.length) {
        this.setMeta('extraBackupData', { ...extras, powerRankingSnapshots: snapshots }, now);
        this.setMeta('lastSyncedAt', now, now);
        this.bumpStateRevision(now);
      }
      this.setMeta(marker, { at: now, rebuilt }, now);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return { applied: true, rebuilt };
  }

  hasShrunkSnapshots() {
    let teams = 0;
    return [...(this.getMeta('extraBackupData', {})?.powerRankingSnapshots || [])]
      .sort((a, b) => rankingTimestamp(a.completedAt || '') - rankingTimestamp(b.completedAt || ''))
      .some(snapshot => { const count = (snapshot.rankings || []).length, shrunk = count < teams; teams = Math.max(teams, count); return shrunk; });
  }

  // Teams never leave the rankings, so a saved ranking with fewer teams than an earlier one missed most results.
  repairShrunkSnapshots() {
    const extras = this.getMeta('extraBackupData', {}) || {};
    const locked = lockedSeasonTournaments(extras.seasonStore);
    const snapshots = [...(extras.powerRankingSnapshots || [])];
    const history = this.getCollection('matches'), repaired = [];
    const completed = this.getTournaments().filter(t => t.status === 'Completed')
      .sort((a, b) => rankingTimestamp(a.completedAt || '') - rankingTimestamp(b.completedAt || ''));
    let previousSnapshot = null, teams = 0;
    for (const tournament of completed) {
      const index = snapshots.findIndex(s => s.tournamentId === tournament.id);
      if (index < 0) continue;
      if (!locked.has(tournament.id) && (snapshots[index].rankings || []).length < teams) {
        const next = createPowerRankingSnapshot({ tournament, matchHistory: history, teamDatabase: this.getCollection('teams'), previousSnapshot });
        if (next.rankings.length > snapshots[index].rankings.length) {
          repaired.push({ tournament: tournament.name, before: snapshots[index].rankings.length, after: next.rankings.length });
          snapshots[index] = next;
        }
      }
      previousSnapshot = snapshots[index];
      teams = Math.max(teams, (previousSnapshot.rankings || []).length);
    }
    if (!repaired.length) return [];
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.setMeta('extraBackupData', { ...extras, powerRankingSnapshots: snapshots }, now);
      this.setMeta('lastSyncedAt', now, now);
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return repaired;
  }

  repairRankingPolicy({ bump = true } = {}) {
    const history=this.getCollection('matches'),tournaments=this.getTournaments();
    const extras=this.getMeta('extraBackupData',{}) || {};
    const locked=lockedSeasonTournaments(extras.seasonStore);
    const prepared=prepareRankingPolicy(history,tournaments.map(t=>withFinishDate(t,history)),this.getCollection('teams'),extras.seasonStore);
    const changedMatches=prepared.matchHistory.filter((m,i)=>m!==history[i]);
    const changedTournaments=prepared.tournaments.filter((t,i)=>t!==tournaments[i]);
    const signature=JSON.stringify(prepared.matchHistory.map(m=>[m.id,m.team1Score,m.team2Score,m.completedAt,m.tournamentId,m.tournamentMatch,m.rankingPolicy,m.dataQuality?.status]));
    const previousSignature=this.getMeta('rankingPolicyInput',null);
    const completed=prepared.tournaments.filter(t=>t.status==='Completed');
    const needsSnapshots=completed.some(t=>!locked.has(t.id) && !(extras.powerRankingSnapshots || []).some(s=>s.tournamentId===t.id && s.version===RANKING_POLICY_VERSION));
    if(!changedMatches.length&&!changedTournaments.length&&!needsSnapshots&&previousSignature===signature)return {matches:0,tournaments:0,snapshots:0};
    const snapshots=[...(extras.powerRankingSnapshots || [])];
    let rebuilt=0;
    for(const tournament of completed.sort((a,b)=>rankingTimestamp(a.completedAt)-rankingTimestamp(b.completedAt))){
      if(locked.has(tournament.id))continue;
      const previous=snapshots.filter(s=>rankingTimestamp(s.completedAt)<rankingTimestamp(tournament.completedAt)).sort((a,b)=>rankingTimestamp(b.completedAt)-rankingTimestamp(a.completedAt))[0] || null;
      const next=createPowerRankingSnapshot({tournament,matchHistory:prepared.matchHistory,teamDatabase:this.getCollection('teams'),previousSnapshot:previous});
      const index=snapshots.findIndex(s=>s.tournamentId===tournament.id);
      if(index<0)snapshots.push(next);else snapshots[index]=next;
      rebuilt++;
    }
    const now=new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const updateMatch=this.db.prepare('UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?');
      changedMatches.forEach(m=>updateMatch.run(json(m),now,m.id));
      const updateTournament=this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?');
      changedTournaments.forEach(t=>updateTournament.run(json(t),now,t.id));
      this.setMeta('extraBackupData',{...extras,powerRankingSnapshots:snapshots},now);
      this.setMeta('rankingPolicyInput',signature,now);
      if(bump)this.bumpStateRevision(now);this.db.exec('COMMIT');
    } catch(error){this.db.exec('ROLLBACK');throw error;}
    return {matches:changedMatches.length,tournaments:changedTournaments.length,snapshots:rebuilt};
  }

  restoreQuarantinedMatchFromLog(matchId, logText, fileName) {
    const history=this.getCollection('matches');
    const original=history.find(m=>m.id===matchId);
    if(!original || !isQuarantinedMatch(original))throw new Error('This match is not awaiting log restoration. Reload Admin.');
    const tournament=this.getTournaments().find(t=>t.id===original.tournamentId);
    if(!tournament)throw new Error('The linked tournament could not be found.');
    if(lockedSeasonTournaments(this.getMeta('extraBackupData',{})?.seasonStore).has(tournament.id))throw new Error('This tournament belongs to a frozen season.');
    const nextTournament=structuredClone(tournament);
    const ref=getTournamentSeriesRefs(nextTournament).find(r=>(r.series.games||[]).some(g=>g.completedMatchId===matchId));
    const game=ref?.series.games.find(g=>g.completedMatchId===matchId);
    if(!game)throw new Error('The original bracket map link could not be verified.');
    const expectedFile=original.match?.logTracking?.fileName;
    if(!original.dataQuality?.issues?.some(i=>i.includes('Log player identities') || i.includes('zero damage')) && expectedFile && String(fileName).toLowerCase()!==String(expectedFile).toLowerCase())throw new Error('Choose the original log file recorded for this match.');
    const result=reconstructTournamentMapFromLog({logText,fileName,selectedSeries:ref.series,game,tournament:nextTournament,matchHistory:history,playerDatabase:this.getCollection('players'),tournamentRef:ref,allowReplace:true});
    const recovered=result.completedMatch;
    const audit=auditSavedMatch(recovered);
    const duplicate=reusedCompletedLog(recovered.match,history,original.id);
    if(duplicate){
      const roster=m=>(m?.players || []).map(p=>normalizeText(p.name)).sort();
      const sameFixture=normalizeText(duplicate.matchName)===normalizeText(original.matchName) &&
        normalizeText(duplicate.map)===normalizeText(original.map) &&
        JSON.stringify(roster(duplicate.match))===JSON.stringify(roster(original.match)) &&
        auditSavedMatch(duplicate).valid;
      if(!sameFixture)throw new Error('This log already belongs to another match.');
    }
    if(!audit.valid || audit.unmappedRounds || !audit.completedRounds)throw new Error('The log does not contain complete mapped round results.');
    if(game.winner && normalizeText(recovered.winnerName)!==normalizeText(game.winner))throw new Error('The recovered winner disagrees with the confirmed bracket result.');
    const completion=rankingTimestamp(recovered.completedAt),saved=rankingTimestamp(original.completedAt);
    if(!Number.isFinite(completion)||!Number.isFinite(saved)||completion<saved-5*60*1000||completion>saved+2*60*60*1000)throw new Error('The log is outside this fixture’s time window; a later rematch cannot replace it.');
    this.rawLogs.archive(logText,fileName,'verified-recovery');
    const now=new Date().toISOString(),digest=createHash('sha256').update(logText).digest('hex');
    const restored={...original,...recovered,id:original.id,matchName:original.matchName,tournamentMatch:original.tournamentMatch,rankingPolicy:original.rankingPolicy,completedAt:new Date(completion).toISOString(),
      dataQuality:{status:'recovered',source:'original log verified against roster, map, winner and time',fileName,sha256:digest,recoveredAt:now}};
    restored.match.matchName=original.matchName;
    restored.match.liveSessionToken=original.match?.liveSessionToken || original.id;
    game.team1Score=restored.team1Score;game.team2Score=restored.team2Score;game.winner=restored.winnerName;delete game.scoreUnavailable;
    if(ref.series.dataReview){
      delete ref.series.dataReview;
      ref.series.team1SeriesWins=ref.series.games.filter(g=>g.winner===ref.series.team1.name && !g.scoreUnavailable).length;
      ref.series.team2SeriesWins=ref.series.games.filter(g=>g.winner===ref.series.team2.name && !g.scoreUnavailable).length;
      const needed=Math.floor((ref.series.bestOf || 1)/2)+1;
      ref.series.winner=ref.series.team1SeriesWins>=needed ? ref.series.team1 : ref.series.team2SeriesWins>=needed ? ref.series.team2 : null;
      ref.series.status=ref.series.winner ? 'Completed' : 'In Progress';
    }
    const originals=this.getMeta('quarantinedMatchOriginals',{})||{};originals[original.id] ||= original;
    if(duplicate)originals[duplicate.id] ||= duplicate;
    const sources=this.getMeta('matchRecoveryLogSources',{})||{};sources[original.id]={fileName,sha256:digest,logText,recoveredAt:now};
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?').run(json(restored),now,original.id);
      if(duplicate)this.db.prepare('DELETE FROM matches WHERE id = ?').run(duplicate.id);
      this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?').run(json(nextTournament),now,nextTournament.id);
      this.setMeta('quarantinedMatchOriginals',originals,now);this.setMeta('matchRecoveryLogSources',sources,now);
      this.bumpStateRevision(now);this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    this.repairTournamentAwards({force:true});this.repairRankingPolicy();
    return {id:restored.id,team1Score:restored.team1Score,team2Score:restored.team2Score,winnerName:restored.winnerName,rounds:audit.completedRounds,matchedPlayers:result.snapshot.diagnostics.matchedPlayers,revision:this.getStateRevision()};
  }

  recoverBotCalibrationOnce(backups = []) {
    if (this.getMeta('botCalibrationRecovery261213', null)) return {applied:false,reason:'already-applied'};
    const extras=this.getMeta('extraBackupData', {}) || {};
    if (!extras.botProfileStore) return {applied:false,reason:'no-profile'};
    const history=this.getCollection('matches');
    const prior=[this.getMeta('beforeRosterProfile261212', null), this.getMeta('beforeRosterProfile270101', null), this.getMeta('beforeRosterProfile270102', null), this.getMeta('beforeRosterProfile270103', null), ...backups.map(b=>(b.payload || b)?.data?.botProfileStore), ...LEGACY_BOT_CALIBRATION_EVIDENCE].filter(Boolean);
    const store=recoverBotCalibration(extras.botProfileStore,prior,history);
    const historical=this.getCollection('players').filter(p=>p.era && p.era!=='2026' && p.active!==false);
    const historicalCounts=historical.map(player=>{const e=store.calibration.players[String(player.name).toLowerCase()];return e?.periods.find(p=>p.id===e.currentPeriodId)?.recoveredMatchIds.length || 0;});
    const report={...store.calibration.recovery,players:Object.keys(store.calibration.players).length,historicalPlayersRecovered:historicalCounts.filter(n=>n>0).length,historicalPlayerMaps:historicalCounts.reduce((a,b)=>a+b,0)};
    const now=new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.setMeta('beforeBotCalibration261213', extras.botProfileStore, now);
      this.setMeta('extraBackupData', {...extras,botProfileStore:store}, now);
      this.setMeta('botCalibrationRecovery261213', report, now);
      this.setMeta('lastSyncedAt', now, now);this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch(error) {this.db.exec('ROLLBACK');throw error;}
    return {applied:true,...report};
  }

  // Runs whenever a team still has its old name, so also after an old backup is put back.
  hasYearTeamNames() { return hasYearTeams(this.getCollection("teams")); }

  renameYearTeams() {
    const tables = Object.fromEntries(["teams", "players", "matches", "tournaments"].map((table) => [table,
      this.db.prepare(`SELECT id, payload FROM ${table} ORDER BY rowid`).all().map((row) => ({ id: row.id, value: parseJson(row.payload, null) })).filter((row) => row.value)]));
    const values = (table) => tables[table].map((row) => row.value);
    const singletons = Object.fromEntries(this.db.prepare("SELECT key, payload FROM singletons").all().map((row) => [row.key, parseJson(row.payload, null)]));
    const sessions = this.db.prepare("SELECT session_id, payload FROM live_sessions").all();
    const extras = this.getMeta("extraBackupData", {}) || {};
    const next = renameStoredTeams({ teams: values("teams"), players: values("players"), matches: values("matches"), tournaments: values("tournaments"), singletons, extras });
    const now = new Date().toISOString(), changed = { sessions: 0 };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const table of ["teams", "players", "matches", "tournaments"]) {
        const before = new Map(tables[table].map((row) => [row.value, row.id]));
        const known = new Map(tables[table].map((row) => [String(row.value.id || row.id), row.id]));
        const update = this.db.prepare(`UPDATE ${table} SET payload = ?, updated_at = ? WHERE id = ?`);
        const insert = ["teams", "players"].includes(table) ? this.db.prepare(`INSERT INTO ${table}(id, payload, updated_at) VALUES(?, ?, ?)`) : null;
        changed[table] = 0;
        next[table].forEach((value, index) => {
          if (before.has(value)) return;
          const id = insert ? known.get(String(value.id)) : tables[table][index].id;
          if (id) update.run(json(value), now, id); else insert.run(value.id, json(value), now);
          changed[table] += 1;
        });
      }
      const setSingleton = this.db.prepare("UPDATE singletons SET payload = ?, updated_at = ? WHERE key = ?");
      for (const [key, value] of Object.entries(next.singletons)) if (value !== singletons[key]) setSingleton.run(json(value), now, key);
      const setSession = this.db.prepare("UPDATE live_sessions SET payload = ? WHERE session_id = ?");
      for (const row of sessions) {
        const payload = parseJson(row.payload, null), renamed = renameTeams(payload);
        if (renamed !== payload) { setSession.run(json(renamed), row.session_id); changed.sessions += 1; }
      }
      this.setMeta("extraBackupData", next.extras, now);
      this.setMeta("lastSyncedAt", now, now);
      this.bumpStateRevision(now);
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    return changed;
  }

  applyRosterProfileReleaseOnce(release = CURRENT_ROSTER_RELEASE) {
    const marker = `rosterProfile${release.version}`;
    if (this.getMeta(marker, null)) return {applied:false,reason:'already-applied'};
    const before = this.createBackup().data;
    if (!before.teamDatabase.length) return {applied:false,reason:'empty-database'};
    // Loaded matches carry their own saved lineup; update only the roster tables and profile.
    const now = new Date().toISOString();
    const next = applyRosterProfileRelease(before, now, release);
    const extras = this.getMeta('extraBackupData', {}) || {};
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [table, rows] of [['teams', next.teamDatabase], ['players', next.playerDatabase]]) {
        const upsert = this.db.prepare(`INSERT INTO ${table}(id,payload,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at`);
        for (const row of rows) upsert.run(row.id, json(row), now);
      }
      this.setMeta(`beforeRosterProfile${release.version}`, before.botProfileStore || null, now);
      this.setMeta('extraBackupData', {...extras, botProfileStore:next.botProfileStore}, now);
      this.setMeta(marker, {at:now,version:release.version}, now);
      this.setMeta('lastSyncedAt', now, now);
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch(error) {this.db.exec('ROLLBACK'); throw error;}
    return {applied:true,rosterReplacements:release.changes.length,teams:next.teamDatabase.length,profiles:next.botProfileStore.profiles.length};
  }

  createSeasonTwoWorldsOnce() {
    if(this.getMeta(WORLDS_SETUP_MARKER,null))return {created:false,reason:'already-applied'};
    const backup=this.createBackup().data;
    if(!backup.seasonStore?.futureTournaments?.some(e=>e.id==='ff191f12-0a93-4392-b2f9-f0f4c8dbdd2e'))return {created:false,reason:'not-applicable'};
    const plan=planSeasonTwoWorlds(backup);
    const now=new Date().toISOString(),extras=this.getMeta('extraBackupData',{})||{};
    this.db.exec('BEGIN IMMEDIATE');
    try{
      for(const tournament of plan.tournamentUpdates)this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?').run(json(tournament),now,tournament.id);
      this.db.prepare('UPDATE tournaments SET is_active = 0 WHERE is_active = 1').run();
      this.db.prepare('INSERT INTO tournaments(id,payload,is_active,updated_at) VALUES(?,?,1,?)').run(plan.tournament.id,json(plan.tournament),now);
      this.setMeta('extraBackupData',{...extras,seasonStore:plan.seasonStore},now);
      this.setMeta(WORLDS_SETUP_MARKER,plan.audit,now);
      this.setMeta('beforeWorldsRewardDefinitions',backup.tournamentHistory.filter(t=>plan.tournamentUpdates.some(u=>u.id===t.id)).map(t=>({id:t.id,rewardDefinition:t.rewardDefinition||null})),now);
      this.bumpStateRevision(now);this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    return {created:true,teams:32,rewardRepairs:plan.audit.rewardRepairs};
  }

  getDataQualityIssues() {
    const issue=m=>isQuarantinedMatch(m) ? {id:m.id,matchName:m.matchName,
      tournamentId:m.tournamentId,tournamentName:m.tournamentName,map:m.map,...m.dataQuality} : null;
    // A read-only copy does not note changes, and is only asked once.
    if(this.readOnly)return this.getCollection('matches').map(issue).filter(Boolean);
    const read=cache=>this.readMatches(cache,issue);
    const found=this.db.isTransaction ? read(null) : this.qualityCache=read(this.qualityCache);
    return found.list.filter(Boolean);
  }

  restoreOriginalSeasonOne(backupSnapshots = [], expectedDigest) {
    const marker = 'restoredOriginalSeasonOne26125';
    if (this.getMeta(marker, false)) return false;
    const extras = this.getMeta('extraBackupData', {}) || {};
    const current = extras.seasonStore?.seasons?.find(s => s.id === ORIGINAL_SEASON_ONE_ID);
    if (!current || current.status !== 'Completed') return false;
    const restored = findOriginalSeasonOne(backupSnapshots, expectedDigest);
    if (!restored) { console.warn("Verified original Season 1 snapshot not found in server backups; restoration was not applied."); return false; }
    const seasonStore = { ...extras.seasonStore,
      seasons: extras.seasonStore.seasons.map(s => s.id === restored.id ? restored : s) };
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.setMeta('extraBackupData', { ...extras, seasonStore }, now);
      this.setMeta(marker, true, now);
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch(error) { this.db.exec('ROLLBACK'); throw error; }
    return true;
  }

  // `force` recalculates every finished event, or only those with the given ids.
  repairTournamentAwards({ force = false } = {}) {
    const again = (id) => force instanceof Set ? force.has(id) : force;
    const tournaments = this.getTournaments();
    const extras = this.getMeta('extraBackupData', {}) || {};
    const locked = lockedSeasonTournaments(extras.seasonStore);
    const updates = [];
    let history;
    for (const tournament of tournaments) {
      let next = tournament;
      const frozen = locked.get(tournament.id);
      if (frozen) {
        // Snapshot awards are authoritative, even if an award list is absent or empty.
        next = lockTournamentAwards(tournament, frozen.tournament || tournament, frozen.seasonId);
      } else {
        const wasLocked = Boolean(tournament.awardsLocked);
        if (wasLocked) {
          next = { ...tournament };
          delete next.awardsLocked;
          delete next.lockedSeasonId;
        }
        if (next.status === 'Completed' && (again(tournament.id) || wasLocked || next.awardPolicy?.version !== tournamentAwardVersion(next))) {
          history ||= this.getCollection('matches');
          const summary = calculateTournamentSummary(next, history);
          if (summary.awardPolicy) {
            const now = new Date().toISOString();
            next = { ...next, mvp: summary.mvp, allStarTeam: summary.allStarTeam,
              evps: summary.evps, recap: summary.recap, awardPolicy: summary.awardPolicy,
              awardHistory: next.awardPolicy?.version !== tournamentAwardVersion(next)
                ? [...(next.awardHistory || []), { version: next.awardPolicy?.version || 1, mvp: next.mvp || null, allStarTeam: next.allStarTeam || [], evps: next.evps || [], replacedAt: now }]
                : next.awardHistory || [],
              previousAwards: next.previousAwards || { mvp: next.mvp || null, allStarTeam: next.allStarTeam || [], evps: next.evps || [], recalculatedAt: now } };
          }
        }
      }
      if (JSON.stringify(next) !== JSON.stringify(tournament)) updates.push(next);
    }
    if (!updates.length) return { tournaments: 0, seasons: 0 };
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const update = this.db.prepare('UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?');
      updates.forEach(t => update.run(json(t), now, t.id));
      this.bumpStateRevision(now);
      this.db.exec('COMMIT');
    } catch(error) { this.db.exec('ROLLBACK'); throw error; }
    return { tournaments: updates.length, seasons: 0 };
  }

  repairLegacyStateReferences() {
    const read = (table) => this.db.prepare(`SELECT payload FROM ${table}`).all()
      .map((row) => parseJson(row.payload, null)).filter(Boolean);
    const teams = read("teams"), players = read("players"), matches = read("matches");
    const now = new Date().toISOString();
    let repairedMatches = 0, clearedCurrentMatch = false;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const update = this.db.prepare("UPDATE matches SET payload = ?, updated_at = ? WHERE id = ?");
      for (const saved of matches) {
        const repaired = repairSavedMatchReferences(saved, teams, players);
        if (repaired !== saved) { update.run(json(repaired), now, saved.id); repairedMatches++; }
      }
      const current = this.getSingleton("currentMatch");
      if (current?.match && findSavedLiveResult({ match: current.match }, matches)) {
        this.db.prepare("UPDATE singletons SET payload = 'null', updated_at = ? WHERE key = 'currentMatch'").run(now);
        clearedCurrentMatch = true;
      }
      if (repairedMatches || clearedCurrentMatch) this.bumpStateRevision(now);
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    return { repairedMatches, clearedCurrentMatch };
  }

  getLiveMatch(sessionId = null) {
    if (sessionId) {
      const row = this.db.prepare(
        "SELECT payload, updated_at FROM live_sessions WHERE session_id = ?"
      ).get(String(sessionId));
      return {
        liveMatch: this.reconcileLivePayload(row ? parseJson(row.payload, null) : null),
        updatedAt: row?.updated_at || null,
      };
    }

    return {
      liveMatch: this.reconcileLivePayload(this.getSingleton("liveMatch")),
      updatedAt: this.getMeta("liveMatchUpdatedAt", null),
    };
  }

  getCompletedLiveSessions() {
    return this.db.prepare(
      "SELECT session_id, payload, updated_at FROM live_sessions WHERE status = 'completed' ORDER BY updated_at ASC"
    ).all().map((row) => ({
      sessionId: String(row.session_id || ""),
      liveMatch: parseJson(row.payload, null),
      updatedAt: row.updated_at || null,
    })).filter((row) => row.liveMatch?.match);
  }

  getRecoverableLiveSessions() {
    // A network interruption can leave the durable session row marked `live`
    // even though the tournament result was already committed in the browser.
    // Recovery verifies teams/map/score against a completed tournament game, so
    // it is safe to inspect every retained session instead of completed rows only.
    return this.db.prepare(
      "SELECT session_id, payload, status, updated_at FROM live_sessions ORDER BY updated_at ASC"
    ).all().map((row) => ({
      sessionId: String(row.session_id || ""),
      liveMatch: parseJson(row.payload, null),
      status: String(row.status || ""),
      updatedAt: row.updated_at || null,
    })).filter((row) => row.liveMatch?.match);
  }

  archiveCompletedLiveMatch(livePayload) {
    return this.shareHistory(() => this.archiveLiveMatch(livePayload));
  }

  archiveLiveMatch(livePayload) {
    if (!livePayload?.match || String(livePayload?.status || "") !== "completed") {
      return { archived: false, reason: "not-completed" };
    }

    const match = livePayload.match;

    // Test Lab sessions are intentionally durable only through the `testLab`
    // backup payload. Never insert them into competitive Match History, because
    // every rating/record/career calculation consumes the matches table.
    if (match?.testMode || match?.ratingProtected) {
      return { archived: false, reason: "test-mode" };
    }

    const sessionId = String(
      livePayload?.sessionId || match?.liveSessionToken || ""
    ).trim();
    if (!sessionId) return { archived: false, reason: "missing-session" };

    const existing = this.getCollection("matches");
    const alreadyStored = existing.some((savedMatch) =>
      String(savedMatch?.id || "").trim() === sessionId ||
      String(savedMatch?.match?.liveSessionToken || "").trim() === sessionId
    );
    if (alreadyStored) return { archived: false, reason: "already-stored", id: sessionId };

    const audit=auditSavedMatch({match});
    if(reusedCompletedLog(match,existing,sessionId))audit.issues.push('Completed log already belongs to another match.');
    audit.valid=audit.issues.length===0;
    if(!audit.valid){
      this.setMeta('lastArchiveValidation',{sessionId,issues:audit.issues,at:new Date().toISOString()});
      console.warn('Blocked inconsistent completed match archive:',sessionId,audit.issues);
      return {archived:false,reason:'inconsistent-match-data',issues:audit.issues};
    }
    const { team1Score, team2Score } = getMatchScores(match);
    const winnerName = team1Score > team2Score
      ? match?.teams?.[0]?.name || "Team 1"
      : team2Score > team1Score
        ? match?.teams?.[1]?.name || "Team 2"
        : "Tie";

    let activeTournamentMatch = this.getSingleton("activeTournamentMatch");
    let activeTournament = this.getTournaments({ activeOnly: true })[0] || null;

    // A stale singleton used to be enough for the backend to label an unrelated
    // completed session as a tournament map before the browser even pressed
    // End Match. Require the exact roster/map/game link here too.
    if (
      activeTournamentMatch &&
      !activeTournamentLinkMatchesMatch(activeTournament, activeTournamentMatch, match)
    ) {
      activeTournamentMatch = null;
      activeTournament = null;
      this.db.prepare("DELETE FROM singletons WHERE key = ?").run("activeTournamentMatch");
    }

    const savedMatch = {
      tournamentName: activeTournamentMatch ? activeTournament?.name || null : null,
      tournamentId: activeTournamentMatch ? activeTournament?.id || null : null,
      id: sessionId,
      matchName: match?.matchName || "Completed Match",
      map: match?.map || "",
      team1Name: match?.teams?.[0]?.name || "Team 1",
      team2Name: match?.teams?.[1]?.name || "Team 2",
      team1Score,
      team2Score,
      winnerName,
      mvpName: getMatchMvpName(match),
      completedAt: livePayload?.updatedAt || new Date().toISOString(),
      tournamentRound: activeTournamentMatch?.stageName || null,
      seriesBestOf: activeTournamentMatch?.seriesBestOf || null,
      tournamentMatch: activeTournamentMatch || null,
      archivedByBackend: true,
      match,
    };
    Object.assign(savedMatch, getUpsetFields(savedMatch, existing.filter(m => !isQuarantinedMatch(m))));

    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `).run(sessionId, json(savedMatch), now);
    this.setMeta("lastSyncedAt", now, now);
    // Admin saves its own copy of this result moments later, guarded by the
    // revision it loaded. Advancing the revision here made every one of those
    // saves fail with a conflict, so nothing after the first map was stored.
    this.repairTournamentProgress({ bump: false, activeOnly: true });
    this.repairRankingPolicy({ bump: false });
    return { archived: true, id: sessionId };
  }


  repairDuplicateArchivedMatchFingerprints() {
    const matches = this.getCollection("matches");
    const tournaments = this.getTournaments();
    const referencedMatchIds = new Set();

    tournaments.forEach((tournament) => {
      getTournamentSeriesRefs(tournament).forEach((ref) => {
        (ref?.series?.games || []).forEach((game) => {
          const id = String(game?.completedMatchId || "").trim();
          if (id) referencedMatchIds.add(id);
        });
      });
    });

    const groups = new Map();
    matches.forEach((savedMatch) => {
      const key = savedMatchDuplicateFingerprint(savedMatch);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(savedMatch);
    });

    const deleteMatch = this.db.prepare("DELETE FROM matches WHERE id = ?");
    const repaired = [];

    groups.forEach((group) => {
      if (group.length < 2) return;
      const archived = group.filter((item) => item?.archivedByBackend === true);
      const browserSaved = group.filter((item) => item?.archivedByBackend !== true);
      if (archived.length === 0 || browserSaved.length === 0) return;

      const referenced = group.filter((item) => referencedMatchIds.has(String(item?.id || "").trim()));
      let keep = referenced.find((item) => item?.archivedByBackend !== true) || referenced[0] || browserSaved[0];
      const keepId = String(keep?.id || "").trim();
      if (!keepId) return;

      archived.forEach((item) => {
        const removeId = String(item?.id || "").trim();
        if (!removeId || removeId === keepId || referencedMatchIds.has(removeId)) return;
        deleteMatch.run(removeId);
        repaired.push({
          removedMatchId: removeId,
          keptMatchId: keepId,
          tournamentId: item?.tournamentId || keep?.tournamentId || null,
          matchName: item?.matchName || item?.match?.matchName || keep?.matchName || "",
          reason: "duplicate-backend-archive",
        });
      });
    });

    if (repaired.length > 0) {
      const now = new Date().toISOString();
      this.setMeta("lastSyncedAt", now, now);
    }

    return {
      repaired: repaired.length,
      totalRepaired: repaired.length,
      matches: repaired,
    };
  }

  repairDuplicateResumedTournamentMaps() {
    const tournaments = this.getTournaments();
    const existingMatches = this.getCollection("matches");
    const matchById = new Map(
      existingMatches
        .map((savedMatch) => [String(savedMatch?.id || "").trim(), savedMatch])
        .filter(([id]) => Boolean(id))
    );
    const now = new Date().toISOString();
    const upsertMatch = this.db.prepare(`
      INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `);
    const deleteMatch = this.db.prepare("DELETE FROM matches WHERE id = ?");
    const updateTournament = this.db.prepare(`
      UPDATE tournaments SET payload = ?, updated_at = ? WHERE id = ?
    `);

    const repaired = [];

    tournaments.forEach((storedTournament) => {
      let tournament = structuredClone(storedTournament);
      let tournamentChanged = false;

      getTournamentSeriesRefs(tournament).forEach((ref) => {
        const series = ref.series;
        const games = Array.isArray(series?.games) ? series.games : [];
        if (!series || games.length < 2 || !series.team1 || !series.team2) return;

        for (let laterIndex = games.length - 1; laterIndex >= 1; laterIndex -= 1) {
          const laterGame = games[laterIndex];
          const laterId = String(laterGame?.completedMatchId || "").trim();
          const laterMatch = laterId ? matchById.get(laterId) : null;
          if (!laterMatch || !hasDetailedMatchStats(laterMatch)) continue;

          const savedName = laterMatch?.matchName || laterMatch?.match?.matchName || "";
          const savedNameMapNumber = extractMapNumberFromName(savedName);
          const storedGameNumber = Number(laterMatch?.tournamentMatch?.gameNumber);

          let earlierIndex = -1;
          if (Number.isFinite(savedNameMapNumber)) {
            earlierIndex = games.findIndex((game, index) =>
              index < laterIndex && Number(game?.gameNumber) === savedNameMapNumber
            );
          }
          if (earlierIndex < 0 && Number.isFinite(storedGameNumber)) {
            earlierIndex = games.findIndex((game, index) =>
              index < laterIndex && Number(game?.gameNumber) === storedGameNumber
            );
          }
          if (earlierIndex < 0) {
            earlierIndex = games.findIndex((game, index) => {
              if (index >= laterIndex) return false;
              const sameMap = normalizeText(game?.map) && normalizeText(game?.map) === normalizeText(laterGame?.map);
              const sameScore = Number(game?.team1Score || 0) === Number(laterGame?.team1Score || 0) &&
                Number(game?.team2Score || 0) === Number(laterGame?.team2Score || 0);
              return sameMap && sameScore;
            });
          }
          if (earlierIndex < 0) continue;

          const earlierGame = games[earlierIndex];
          const earlierId = String(earlierGame?.completedMatchId || "").trim();
          const earlierMatch = earlierId ? matchById.get(earlierId) : null;
          const earlierHasStats = hasDetailedMatchStats(earlierMatch);

          const duplicateNumberSignal = Number(laterGame?.gameNumber) === Number(earlierGame?.gameNumber);
          const savedNameSignal = savedNameMapNumber === Number(earlierGame?.gameNumber);
          const savedMetaSignal = storedGameNumber === Number(earlierGame?.gameNumber);
          const strongDuplicateSignal = duplicateNumberSignal || savedNameSignal || savedMetaSignal;
          if (!strongDuplicateSignal) continue;

          if (hasStartedDependentSeries(tournament, series.id)) continue;

          const desiredId = earlierId || laterId;
          const statsSource = earlierHasStats ? earlierMatch : laterMatch;
          const repairedMatch = relinkSavedTournamentMatch(
            statsSource,
            desiredId,
            tournament,
            ref,
            earlierGame
          );
          repairedMatch.recoveredFromDuplicateResume = true;
          repairedMatch.recoveredDuplicateResumeAt = now;
          repairedMatch.team1Score = Number(earlierGame?.team1Score) || Number(repairedMatch.team1Score) || 0;
          repairedMatch.team2Score = Number(earlierGame?.team2Score) || Number(repairedMatch.team2Score) || 0;
          repairedMatch.map = earlierGame?.map || repairedMatch.map || repairedMatch?.match?.map || "";

          if (repairedMatch.match) {
            repairedMatch.match = structuredClone(repairedMatch.match);
            repairedMatch.match.map = repairedMatch.map;
          }

          if (laterId && laterId !== desiredId) {
            deleteMatch.run(laterId);
            matchById.delete(laterId);
          }
          upsertMatch.run(desiredId, json(repairedMatch), now);
          matchById.set(desiredId, repairedMatch);

          series.games = games.filter((_, index) => index !== laterIndex);
          series.games[earlierIndex] = {
            ...earlierGame,
            completedMatchId: desiredId,
          };
          recomputeSeriesFromGames(series);
          clearUnplayedDependents(tournament, series.id);

          if (series.isChampionship && series.status !== "Completed") {
            tournament.champion = null;
          }
          if (series.status !== "Completed") tournament.status = "In Progress";

          repaired.push({
            tournamentId: tournament.id,
            seriesId: series.id,
            team1: series.team1?.name || "",
            team2: series.team2?.name || "",
            restoredGameNumber: Number(earlierGame?.gameNumber) || earlierIndex + 1,
            removedDuplicateGameNumber: Number(laterGame?.gameNumber) || laterIndex + 1,
            matchId: desiredId,
            seriesScore: `${series.team1SeriesWins}-${series.team2SeriesWins}`,
          });
          tournamentChanged = true;
          break;
        }
      });

      if (tournamentChanged) {
        updateTournament.run(json(tournament), now, String(tournament.id));
      }
    });

    if (repaired.length > 0) {
      // A completed match should never remain resumable. Clearing these
      // singletons also prevents a stale tournament map from being ended twice.
      this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES ('currentMatch', ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(json(null), now);
      this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES ('activeTournamentMatch', ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(json(null), now);
      this.setMeta("lastSyncedAt", now, now);
    }

    return {
      repaired: repaired.length,
      totalRepaired: repaired.length,
      matches: repaired,
    };
  }

  recoverActiveTournamentFromFutureEventSessions(backupSnapshots = []) {
    const activeTournament = this.getTournaments({ activeOnly: true })[0] || null;
    const activeName = normalizeText(activeTournament?.name);
    const activeCreatedAt = parseTimestamp(activeTournament?.createdAt);
    const extra = this.getMeta("extraBackupData", {}) || {};
    const seasonStore = extra?.seasonStore || null;
    const currentFutureEvents = Array.isArray(seasonStore?.futureTournaments)
      ? seasonStore.futureTournaments.filter((event) => event && event.status !== "Cancelled")
      : [];

    // v26.7.8: the stale hosted snapshot may no longer contain the future-event
    // record that was consumed when the newer tournament was created locally.
    // Automatic backups can still retain that announced-event definition even
    // when no full active-tournament backup ever succeeded. Include those
    // historical event definitions as recovery candidates, preferring the most
    // complete copy of an event when several snapshots contain it.
    const eventSources = currentFutureEvents.map((event) => ({
      event,
      source: "current",
      sourceAt: Number.MAX_SAFE_INTEGER,
    }));
    (Array.isArray(backupSnapshots) ? backupSnapshots : []).forEach((snapshot, snapshotIndex) => {
      const payload = snapshot?.payload || snapshot;
      const data = payload?.data || {};
      const historicalEvents = Array.isArray(data?.seasonStore?.futureTournaments)
        ? data.seasonStore.futureTournaments
        : [];
      const sourceAt = parseTimestamp(
        snapshot?.createdAt || payload?.backupMeta?.createdAt || payload?.exportedAt
      );
      historicalEvents.forEach((event) => {
        if (!event || event.status === "Cancelled") return;
        eventSources.push({
          event,
          source: snapshot?.name || `backup-${snapshotIndex + 1}`,
          sourceAt,
        });
      });
    });

    if (eventSources.length === 0) {
      return { recovered: 0, totalRepaired: 0, reason: "no-future-events" };
    }

    const history = this.getCollection("matches");
    const historyById = new Map(
      history.map((item) => [String(item?.id || "").trim(), item]).filter(([id]) => Boolean(id))
    );
    const evidence = [];

    history.forEach((savedMatch) => {
      const match = savedMatch?.match || null;
      if (!match?.tournamentContext || !match?.matchName) return;
      evidence.push({
        id: String(savedMatch?.id || match?.liveSessionToken || "").trim(),
        match,
        completedAt: savedMatch?.completedAt || "",
        updatedAt: savedMatch?.completedAt || "",
        liveStatus: "completed",
        savedMatch,
      });
    });

    this.getRecoverableLiveSessions().forEach((row) => {
      const live = row?.liveMatch || null;
      const match = live?.match || null;
      if (!match?.tournamentContext || !match?.matchName) return;
      const id = String(row?.sessionId || match?.liveSessionToken || "").trim();
      if (id && evidence.some((item) => item.id === id)) return;
      evidence.push({
        id,
        match,
        completedAt: live?.updatedAt || row?.updatedAt || "",
        updatedAt: live?.updatedAt || row?.updatedAt || "",
        liveStatus: live?.status || row?.status || "",
        savedMatch: id ? historyById.get(id) || null : null,
      });
    });

    const sameEventIdentity = (left, right) => {
      const leftId = String(left?.id || "").trim();
      const rightId = String(right?.id || "").trim();
      if (leftId && rightId) return leftId === rightId;
      return normalizeText(left?.name) === normalizeText(right?.name);
    };
    const sameTeamIdentity = (left, right) => {
      const leftId = String(left?.databaseTeamId || left?.id || "").trim();
      const rightId = String(right?.databaseTeamId || right?.id || "").trim();
      if (leftId && rightId && leftId === rightId) return true;
      const leftName = normalizeText(left?.name);
      const rightName = normalizeText(right?.name);
      return Boolean(leftName && rightName && leftName === rightName);
    };

    // v26.7.9: a consumed future event can survive only as incomplete snapshots
    // when the final field lock was part of the oversized browser backup that
    // never reached the hosted database. The played match payloads are durable
    // and contain the actual participating team identities. Rebuild the field
    // from actual match evidence first, then fill any still-unseen teams from
    // the newest retained copies of the same future event. Never guess from the
    // general team database: recovery proceeds only when exactly fieldSize
    // unique participant/qualification identities can be established.
    const recoverFutureEventField = (event, rows) => {
      const fieldSize = Number(event?.fieldSize || 0);
      const evidenceTeams = [];
      const addUnique = (list, team) => {
        if (!team?.name) return false;
        if (list.some((existing) => sameTeamIdentity(existing, team))) return false;
        list.push({
          id: String(team?.databaseTeamId || team?.id || normalizeText(team?.name)).trim(),
          name: String(team?.name || "").trim(),
        });
        return true;
      };

      rows.forEach((row) => {
        (row?.match?.teams || []).forEach((team) => addUnique(evidenceTeams, team));
      });

      const matchingSources = eventSources
        .filter((item) => sameEventIdentity(item.event, event))
        .sort((left, right) => {
          const leftCurrent = left.source === "current" ? 1 : 0;
          const rightCurrent = right.source === "current" ? 1 : 0;
          return rightCurrent - leftCurrent || right.sourceAt - left.sourceAt;
        });

      const qualifiedTeams = [];
      matchingSources.forEach((item) => {
        (item?.event?.slots || []).forEach((slot) => addUnique(qualifiedTeams, slot?.team));
      });

      const recoveredTeams = [];
      evidenceTeams.forEach((team) => addUnique(recoveredTeams, team));
      qualifiedTeams.forEach((team) => {
        if (recoveredTeams.length < fieldSize) addUnique(recoveredTeams, team);
      });

      return {
        fieldSize,
        evidenceTeams,
        qualifiedTeams,
        recoveredTeams,
        completeField: fieldSize > 0 && evidenceTeams.length <= fieldSize && recoveredTeams.length === fieldSize,
        overfullEvidence: fieldSize > 0 && evidenceTeams.length > fieldSize,
      };
    };

    const candidates = eventSources.map(({ event, source, sourceAt }) => {
      const eventName = String(event?.name || "").trim();
      const prefix = `${eventName} - `;
      const rows = evidence.filter((item) =>
        eventName && String(item?.match?.matchName || "").startsWith(prefix)
      );
      const latestAt = Math.max(0, ...rows.map((item) => parseTimestamp(item.completedAt || item.updatedAt)));
      const filledSlots = (event?.slots || []).filter((slot) => slot?.team?.name).length;
      const recoveredField = recoverFutureEventField(event, rows);
      return {
        event,
        rows,
        latestAt,
        source,
        sourceAt,
        filledSlots,
        fieldSize: recoveredField.fieldSize,
        completeField: recoveredField.completeField,
        recoveredField,
      };
    }).filter((candidate) => candidate.rows.length > 0)
      .sort((left, right) =>
        right.latestAt - left.latestAt ||
        Number(right.completeField) - Number(left.completeField) ||
        right.recoveredField.recoveredTeams.length - left.recoveredField.recoveredTeams.length ||
        right.filledSlots - left.filledSlots ||
        right.sourceAt - left.sourceAt
      );

    const candidate = candidates.find((item) => item.completeField) || candidates[0] || null;
    if (!candidate) {
      return { recovered: 0, totalRepaired: 0, reason: "no-future-event-session-evidence" };
    }

    const event = candidate.event;
    const eventName = String(event?.name || "").trim();
    if (normalizeText(eventName) === activeName) {
      return { recovered: 0, totalRepaired: 0, reason: "already-current-future-event", tournamentName: eventName };
    }
    if (activeCreatedAt && candidate.latestAt <= activeCreatedAt) {
      return { recovered: 0, totalRepaired: 0, reason: "future-event-evidence-not-newer", tournamentName: eventName };
    }

    const recoveredField = candidate.recoveredField;
    if (!recoveredField?.completeField) {
      return {
        recovered: 0,
        totalRepaired: 0,
        reason: recoveredField?.overfullEvidence
          ? "future-event-field-evidence-overfull"
          : "future-event-field-incomplete",
        tournamentName: eventName,
        fieldSize: Number(event?.fieldSize || 0),
        filledQualificationTeams: recoveredField?.qualifiedTeams?.length || 0,
        observedParticipantTeams: recoveredField?.evidenceTeams?.length || 0,
        recoverableFieldTeams: recoveredField?.recoveredTeams?.length || 0,
      };
    }

    const teams = this.getCollection("teams");
    const selectedTeamRefs = recoveredField.recoveredTeams;
    const selectedTeams = selectedTeamRefs.map((teamRef) =>
      teams.find((team) => String(team?.id || "") === String(teamRef?.id || "")) ||
      teams.find((team) => normalizeText(team?.name) === normalizeText(teamRef?.name)) ||
      { id: teamRef?.id || normalizeText(teamRef?.name), name: teamRef?.name }
    );
    if (selectedTeams.some((team) => !team?.id || !team?.name)) {
      return { recovered: 0, totalRepaired: 0, reason: "future-event-team-missing", tournamentName: eventName };
    }

    const evidenceIds = new Set(candidate.rows.map((row) => String(row.id || "").trim()).filter(Boolean));
    const preEventHistory = history.filter((savedMatch) =>
      !evidenceIds.has(String(savedMatch?.id || "").trim()) &&
      !String(savedMatch?.matchName || savedMatch?.match?.matchName || "").startsWith(`${eventName} - `)
    );
    const eloByTeam = {};
    calculateTeamElo(preEventHistory).forEach((team) => {
      eloByTeam[normalizeText(team.name)] = team.elo;
    });
    const seededTeams = seedTeams(selectedTeams, "elo", eloByTeam);

    const groupEvidence = candidate.rows.some((row) => row?.match?.tournamentContext?.stageType === "group");
    const gslEvidence = candidate.rows.some((row) => {
      const context = row?.match?.tournamentContext || {};
      const label = normalizeText(context.stageName);
      return context.stageType === "group" && (
        label.includes("opening match") ||
        label.includes("winners match") ||
        label.includes("elimination match") ||
        label.includes("decider match") ||
        /group-\d+-match-[0-4]$/.test(String(context.matchId || ""))
      );
    });
    const swissMatch = (row) => String(row?.match?.tournamentContext?.matchId || "").match(/^swiss-round-(\d+)-match-(\d+)$/);
    const format = candidate.rows.some(swissMatch) ? "swiss" : groupEvidence ? "groups-playoffs" : (event?.plannedFormat || "single-elimination");
    const settings = {
      earlyBestOf: 3,
      quarterfinalBestOf: 3,
      semifinalBestOf: 3,
      finalBestOf: 5,
      losersBestOf: 3,
      grandFinalBestOf: 5,
      groupBestOf: 1,
      groupOpeningBestOf: 1,
      groupWinnersBestOf: 1,
      groupEliminationBestOf: 3,
      groupDeciderBestOf: 3,
      groupFormat: gslEvidence ? "gsl" : "round-robin",
      playoffFormat: "single-elimination",
      groupSize: 4,
      advancePerGroup: 2,
    };

    if (format === "groups-playoffs" && selectedTeams.length % 4 === 0) {
      const groupCount = selectedTeams.length / 4;
      const selectedIds = new Set(seededTeams.map((team) => String(team.id)));
      const defaultGroups = Array.from({ length: groupCount }, () => []);
      seededTeams.forEach((team, index) => {
        const rowIndex = Math.floor(index / groupCount);
        const column = index % groupCount;
        const groupIndex = rowIndex % 2 === 0 ? column : groupCount - 1 - column;
        defaultGroups[groupIndex].push(String(team.id));
      });

      const observed = Array.from({ length: groupCount }, () => new Set());
      const positionHints = Array.from({ length: groupCount }, () => Array(4).fill(null));
      const teamIdFor = (team) => {
        const direct = String(team?.databaseTeamId || "").trim();
        if (direct && selectedIds.has(direct)) return direct;
        const found = seededTeams.find((candidateTeam) =>
          normalizeText(candidateTeam?.name) === normalizeText(team?.name)
        );
        return found ? String(found.id) : "";
      };

      candidate.rows.forEach((row) => {
        const context = row?.match?.tournamentContext || {};
        if (context.stageType !== "group") return;
        let groupIndex = Number.isInteger(Number(context.groupIndex)) ? Number(context.groupIndex) : -1;
        if (groupIndex < 0) {
          const match = String(context.groupId || context.matchId || "").match(/group-(\d+)/);
          if (match) groupIndex = Number(match[1]);
        }
        if (groupIndex < 0 || groupIndex >= groupCount) return;
        const team1Id = teamIdFor(row?.match?.teams?.[0]);
        const team2Id = teamIdFor(row?.match?.teams?.[1]);
        if (team1Id) observed[groupIndex].add(team1Id);
        if (team2Id) observed[groupIndex].add(team2Id);

        const matchIndexMatch = String(context.matchId || "").match(/match-(\d+)$/);
        const matchIndex = matchIndexMatch ? Number(matchIndexMatch[1]) : Number(context.matchIndex);
        if (gslEvidence && matchIndex === 0) {
          if (team1Id) positionHints[groupIndex][0] = team1Id;
          if (team2Id) positionHints[groupIndex][3] = team2Id;
        } else if (gslEvidence && matchIndex === 1) {
          if (team1Id) positionHints[groupIndex][1] = team1Id;
          if (team2Id) positionHints[groupIndex][2] = team2Id;
        }
      });

      const observedReserved = new Set(observed.flatMap((set) => [...set]));
      const manualGroups = Array.from({ length: groupCount }, () => Array(4).fill(null));
      const used = new Set();

      observed.forEach((set, groupIndex) => {
        if (set.size === 0) return;
        const hints = positionHints[groupIndex];
        hints.forEach((id, position) => {
          if (id && set.has(id) && !used.has(id)) {
            manualGroups[groupIndex][position] = id;
            used.add(id);
          }
        });
        const remaining = [...set]
          .filter((id) => !used.has(id))
          .sort((left, right) => {
            const leftSeed = seededTeams.find((team) => String(team.id) === left)?.seed || 999;
            const rightSeed = seededTeams.find((team) => String(team.id) === right)?.seed || 999;
            return leftSeed - rightSeed;
          });
        manualGroups[groupIndex] = manualGroups[groupIndex].map((id) => id || remaining.shift() || null);
        manualGroups[groupIndex].filter(Boolean).forEach((id) => used.add(id));
      });

      const allIds = seededTeams.map((team) => String(team.id));
      manualGroups.forEach((group, groupIndex) => {
        for (let position = 0; position < group.length; position += 1) {
          if (group[position]) continue;
          const preferred = defaultGroups[groupIndex].find((id) =>
            !used.has(id) && !observedReserved.has(id)
          );
          const fallback = allIds.find((id) => !used.has(id) && !observedReserved.has(id));
          const chosen = preferred || fallback || allIds.find((id) => !used.has(id));
          if (chosen) {
            group[position] = chosen;
            used.add(chosen);
          }
        }
      });

      const flattened = manualGroups.flat();
      if (flattened.length === selectedTeams.length && new Set(flattened).size === selectedTeams.length && flattened.every(Boolean)) {
        settings.manualGroupIds = manualGroups;
      }
    }

    // The first round of a Swiss stage shows how it was seeded, and every later round follows from that and the results.
    if (format === "swiss") {
      const half = seededTeams.length / 2, seats = Array(seededTeams.length).fill(null);
      candidate.rows.forEach((row) => {
        const [, round, index] = swissMatch(row) || [];
        if (round !== "1") return;
        [Number(index), Number(index) + half].forEach((seat, side) => {
          const played = row.match.teams?.[side];
          seats[seat] = seededTeams.find((team) => String(team.id) === String(played?.databaseTeamId || "")) || seededTeams.find((team) => normalizeText(team.name) === normalizeText(played?.name)) || null;
        });
      });
      const rest = seededTeams.filter((team) => !seats.includes(team));
      const order = seats.map((team) => team || rest.shift());
      if (order.every(Boolean) && new Set(order).size === seededTeams.length) seededTeams.splice(0, seededTeams.length, ...order.map((team, index) => ({ ...team, seed: index + 1 })));
    }

    const evidenceTimes = candidate.rows
      .map((row) => parseTimestamp(row.completedAt || row.updatedAt))
      .filter(Boolean);
    const recoveredCreatedAt = new Date(
      evidenceTimes.length > 0 ? Math.min(...evidenceTimes) : (candidate.latestAt || Date.now())
    ).toISOString();

    let recoveredTournament = createTournamentStructure({
      id: `recovered-${event.id}`,
      name: eventName,
      seededTeams,
      format,
      seedingMode: "elo",
      settings,
      tier: event?.tier || "B",
      createdAt: recoveredCreatedAt,
      rewardDefinition: defaultTournamentRewards(event?.tier || "B"),
    });
    recoveredTournament.futureEventId = event.id;
    recoveredTournament.seasonId = event?.seasonId || null;

    const matchingEventSources = eventSources
      .filter((item) => sameEventIdentity(item.event, event))
      .sort((left, right) => {
        const leftCurrent = left.source === "current" ? 1 : 0;
        const rightCurrent = right.source === "current" ? 1 : 0;
        return rightCurrent - leftCurrent || right.sourceAt - left.sourceAt;
      });
    const qualificationSlots = selectedTeamRefs.map((teamRef, index) => {
      let sourceSlot = null;
      for (const item of matchingEventSources) {
        sourceSlot = (item?.event?.slots || []).find((slot) => sameTeamIdentity(slot?.team, teamRef)) || null;
        if (sourceSlot) break;
      }
      return {
        ...(sourceSlot || {}),
        id: sourceSlot?.id || `recovered-slot-${index + 1}`,
        position: index + 1,
        team: { id: teamRef.id, name: teamRef.name },
        method: sourceSlot?.method || "Wildcard",
        source: sourceSlot?.source || "Recovered from played tournament evidence",
        earnedAt: sourceSlot?.earnedAt || null,
        note: sourceSlot?.note || (sourceSlot ? "" : "Recovered from durable tournament match evidence."),
        frozen: true,
      };
    });
    recoveredTournament.qualificationHistory = qualificationHistory({
      ...event,
      slots: qualificationSlots,
    });
    recoveredTournament.recoveredFromFutureEvent = true;

    const rows = [...candidate.rows].sort((left, right) =>
      parseTimestamp(left.completedAt || left.updatedAt) - parseTimestamp(right.completedAt || right.updatedAt)
    );
    const relinkedMatches = [];
    let latestContext = null;

    for (const row of rows) {
      const match = row.match;
      const context = match?.tournamentContext || null;
      if (!context) continue;
      const located = getTournamentSeries(recoveredTournament, context);
      if (!located?.series?.team1 || !located?.series?.team2) {
        return { recovered: 0, totalRepaired: 0, reason: "future-event-reconstruction-mismatch", tournamentName: eventName };
      }
      const team1Score = (match.rounds || []).filter((round) => round?.winnerTeamId === "team-1").length;
      const team2Score = (match.rounds || []).filter((round) => round?.winnerTeamId === "team-2").length;
      const winnerName = team1Score > team2Score
        ? match?.teams?.[0]?.name || located.series.team1.name
        : team2Score > team1Score
          ? match?.teams?.[1]?.name || located.series.team2.name
          : "Tie";
      const beforeGames = (located.series.games || []).length;
      const completedMatchId = String(row.id || match?.liveSessionToken || "").trim();
      const nextTournament = applyCompletedMapToTournament(recoveredTournament, context, {
        winnerName,
        team1Score,
        team2Score,
        completedMatchId,
        mapName: match?.map || "",
        team1Name: match?.teams?.[0]?.name || "",
        team2Name: match?.teams?.[1]?.name || "",
        team1Id: match?.teams?.[0]?.databaseTeamId || "",
        team2Id: match?.teams?.[1]?.databaseTeamId || "",
        gameNumber: Number(context?.gameNumber) || beforeGames + 1,
      });
      const after = getTournamentSeries(nextTournament, context);
      if ((after?.series?.games || []).length !== beforeGames + 1) {
        return { recovered: 0, totalRepaired: 0, reason: "future-event-reconstruction-mismatch", tournamentName: eventName };
      }
      recoveredTournament = nextTournament;
      latestContext = structuredClone(context);

      const existing = row.savedMatch || (completedMatchId ? historyById.get(completedMatchId) : null) || {};
      relinkedMatches.push({
        ...existing,
        id: completedMatchId,
        tournamentName: eventName,
        tournamentId: recoveredTournament.id,
        matchName: existing.matchName || match?.matchName || "Recovered Match",
        map: existing.map || match?.map || "",
        team1Name: existing.team1Name || match?.teams?.[0]?.name || located.series.team1.name,
        team2Name: existing.team2Name || match?.teams?.[1]?.name || located.series.team2.name,
        team1Score,
        team2Score,
        winnerName,
        mvpName: existing.mvpName || "",
        completedAt: existing.completedAt || row.completedAt || row.updatedAt || new Date().toISOString(),
        tournamentRound: context.stageName || located.stageName || null,
        seriesBestOf: Number(context.seriesBestOf || located.series.bestOf) || null,
        tournamentMatch: structuredClone(context),
        recoveredFromFutureEvent: true,
        match,
      });
    }

    const nextSeasonStore = {
      ...seasonStore,
      futureTournaments: currentFutureEvents.filter((item) => String(item?.id || "") !== String(event.id || "")),
    };
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const currentActives = this.db.prepare("SELECT id, payload FROM tournaments WHERE is_active = 1").all();
      currentActives.forEach((row) => {
        const current = parseJson(row.payload, null);
        if (current?.status === "Completed") {
          this.db.prepare("UPDATE tournaments SET is_active = 0, updated_at = ? WHERE id = ?").run(now, row.id);
        } else {
          this.db.prepare("DELETE FROM tournaments WHERE id = ?").run(row.id);
        }
      });
      this.db.prepare(`
        INSERT INTO tournaments(id, payload, is_active, updated_at)
        VALUES (?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, is_active = 1, updated_at = excluded.updated_at
      `).run(recoveredTournament.id, json(recoveredTournament), now);

      const upsertMatch = this.db.prepare(`
        INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      relinkedMatches.forEach((savedMatch) => upsertMatch.run(savedMatch.id, json(savedMatch), now));

      this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at)
        VALUES ('activeTournamentMatch', ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(json(latestContext), now);
      this.setMeta("extraBackupData", { ...extra, seasonStore: nextSeasonStore }, now);
      this.setMeta("lastSyncedAt", now, now);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return {
      recovered: 1,
      totalRepaired: 1 + relinkedMatches.length,
      fromTournamentId: activeTournament?.id || null,
      fromTournamentName: activeTournament?.name || null,
      toTournamentId: recoveredTournament.id,
      toTournamentName: recoveredTournament.name,
      relinkedMatches: relinkedMatches.length,
      evidenceMatches: rows.length,
      fieldSize: recoveredField.fieldSize,
      observedParticipantTeams: recoveredField.evidenceTeams.length,
      qualifiedSnapshotTeams: recoveredField.qualifiedTeams.length,
      recoveredFieldTeams: recoveredField.recoveredTeams.length,
      futureEventSource: candidate.source || "current",
      reason: candidate.source === "current"
        ? "restored-active-tournament-from-future-event-sessions"
        : "restored-active-tournament-from-historical-future-event-sessions",
    };
  }

  recoverActiveTournamentFromBackups(backupSnapshots = []) {
    const snapshots = Array.isArray(backupSnapshots) ? backupSnapshots : [];
    const activeTournament = this.getTournaments({ activeOnly: true })[0] || null;
    const activeTournamentId = String(activeTournament?.id || "").trim();

    if (!activeTournamentId || snapshots.length === 0) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId || null,
        toTournamentId: null,
        reason: snapshots.length === 0 ? "no-backups" : "no-active-tournament",
      };
    }

    const activeCreatedAt = parseTimestamp(activeTournament?.createdAt);
    if (!activeCreatedAt) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId,
        toTournamentId: null,
        reason: "active-created-at-unavailable",
      };
    }

    const latestTournamentMatch = this.getCollection("matches")
      .map((savedMatch) => ({
        savedMatch,
        tournamentId: String(savedMatch?.tournamentId || "").trim(),
        completedAt: parseTimestamp(savedMatch?.completedAt),
      }))
      .filter((item) => item.tournamentId && item.completedAt > 0)
      .sort((left, right) => right.completedAt - left.completedAt)[0] || null;

    if (!latestTournamentMatch) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId,
        toTournamentId: null,
        reason: "no-tournament-match-evidence",
      };
    }

    if (latestTournamentMatch.tournamentId === activeTournamentId) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId,
        toTournamentId: activeTournamentId,
        reason: "already-current",
      };
    }

    // A legitimately-created new tournament can exist before its first map is
    // played. Never replace it with the previous event merely because Match
    // History still ends on the older tournament.
    if (latestTournamentMatch.completedAt <= activeCreatedAt) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId,
        toTournamentId: latestTournamentMatch.tournamentId,
        reason: "active-tournament-is-newer",
      };
    }

    const candidates = [];

    snapshots.forEach((snapshot, snapshotIndex) => {
      const payload = snapshot?.payload || snapshot;
      const data = payload?.data || {};
      const backupCreatedAt = parseTimestamp(
        snapshot?.createdAt ||
          payload?.backupMeta?.createdAt ||
          payload?.exportedAt
      );
      const sourceTournaments = [
        { tournament: data.tournament, wasActive: true },
        ...(Array.isArray(data.tournamentHistory)
          ? data.tournamentHistory.map((tournament) => ({ tournament, wasActive: false }))
          : []),
      ];

      sourceTournaments.forEach(({ tournament, wasActive }) => {
        if (String(tournament?.id || "").trim() !== latestTournamentMatch.tournamentId) return;
        if (tournament?.status === "Completed") return;

        const candidateCreatedAt = parseTimestamp(tournament?.createdAt);
        if (!candidateCreatedAt || candidateCreatedAt <= activeCreatedAt) return;

        candidates.push({
          tournament,
          activeTournamentMatch: wasActive ? data.activeTournamentMatch || null : null,
          backupCreatedAt,
          backupName: snapshot?.name || `backup-${snapshotIndex + 1}`,
        });
      });
    });

    candidates.sort((left, right) => right.backupCreatedAt - left.backupCreatedAt);
    const candidate = candidates[0] || null;

    if (!candidate?.tournament) {
      return {
        recovered: 0,
        totalRepaired: 0,
        fromTournamentId: activeTournamentId,
        toTournamentId: latestTournamentMatch.tournamentId,
        reason: "newer-tournament-backup-not-found",
      };
    }

    const now = new Date().toISOString();
    const recoveredTournamentId = String(candidate.tournament.id || "").trim();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      // Replacing a tournament in the UI deletes the prior active event rather
      // than archiving it. Mirror that behavior during recovery so the stale
      // event does not reappear in Tournament History.
      this.db.prepare("DELETE FROM tournaments WHERE is_active = 1").run();

      this.db.prepare(`
        INSERT INTO tournaments(id, payload, is_active, updated_at)
        VALUES (?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload = excluded.payload,
          is_active = 1,
          updated_at = excluded.updated_at
      `).run(recoveredTournamentId, json(candidate.tournament), now);

      this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at)
        VALUES ('activeTournamentMatch', ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `).run(json(candidate.activeTournamentMatch), now);

      this.setMeta("lastSyncedAt", now, now);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return {
      recovered: 1,
      totalRepaired: 1,
      fromTournamentId: activeTournamentId,
      fromTournamentName: activeTournament?.name || null,
      toTournamentId: recoveredTournamentId,
      toTournamentName: candidate.tournament?.name || null,
      evidenceMatchId: latestTournamentMatch.savedMatch?.id || null,
      evidenceCompletedAt: latestTournamentMatch.savedMatch?.completedAt || null,
      backupName: candidate.backupName,
      reason: "restored-newer-active-tournament",
    };
  }

  recoverMissingTournamentMatchesFromBackups(backupSnapshots = []) {
    const snapshots = Array.isArray(backupSnapshots) ? backupSnapshots : [];
    if (snapshots.length === 0) {
      return { recovered: 0, totalRepaired: 0, matches: [], backupsScanned: 0 };
    }

    const existingMatches = this.getCollection("matches");
    const existingIds = new Set(existingMatches.map((item) => String(item?.id || "").trim()).filter(Boolean));
    const tournaments = this.getTournaments();
    const recovered = [];
    const now = new Date().toISOString();
    const upsertMatch = this.db.prepare(`
      INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `);

    const backupRows = snapshots.flatMap((snapshot, snapshotIndex) => {
      const payload = snapshot?.payload || snapshot;
      const history = Array.isArray(payload?.data?.matchHistory) ? payload.data.matchHistory : [];
      return history.map((savedMatch) => ({
        savedMatch,
        backupName: snapshot?.name || `backup-${snapshotIndex + 1}`,
        backupCreatedAt: snapshot?.createdAt || payload?.backupMeta?.createdAt || payload?.exportedAt || null,
      }));
    });

    tournaments.forEach((tournament) => {
      getTournamentSeriesRefs(tournament).forEach((ref) => {
        (ref.series?.games || []).forEach((game) => {
          const completedMatchId = String(game?.completedMatchId || "").trim();
          if (!completedMatchId || existingIds.has(completedMatchId)) return;

          let candidate = backupRows.find(({ savedMatch }) =>
            String(savedMatch?.id || "").trim() === completedMatchId
          );

          if (!candidate) {
            candidate = backupRows.find(({ savedMatch }) =>
              savedMatchMatchesTournamentGame(savedMatch, tournament, ref, game)
            );
          }

          if (!candidate?.savedMatch?.match) return;

          const restored = relinkSavedTournamentMatch(
            candidate.savedMatch,
            completedMatchId,
            tournament,
            ref,
            game
          );
          restored.recoveredFromBackup = true;
          restored.recoveredBackupName = candidate.backupName;
          restored.recoveredBackupCreatedAt = candidate.backupCreatedAt;

          upsertMatch.run(completedMatchId, json(restored), now);
          existingIds.add(completedMatchId);
          existingMatches.push(restored);
          recovered.push({
            id: completedMatchId,
            matchName: restored.matchName || restored.match?.matchName || "",
            backupName: candidate.backupName,
            backupCreatedAt: candidate.backupCreatedAt,
          });
        });
      });
    });

    if (recovered.length > 0) this.setMeta("lastSyncedAt", now, now);

    return {
      recovered: recovered.length,
      totalRepaired: recovered.length,
      matches: recovered,
      backupsScanned: snapshots.length,
    };
  }

  recoverMissingTournamentMatchesFromLiveSessions() {
    const existingMatches = this.getCollection("matches");
    const existingIds = new Set(existingMatches.map((item) => String(item?.id || "").trim()).filter(Boolean));
    const sessions = this.getRecoverableLiveSessions();
    const tournaments = this.getTournaments();
    const recovered = [];
    const relinked = [];
    const now = new Date().toISOString();
    const upsertMatch = this.db.prepare(`
      INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `);
    const deleteMatch = this.db.prepare("DELETE FROM matches WHERE id = ?");

    tournaments.forEach((tournament) => {
      getTournamentSeriesRefs(tournament).forEach((ref) => {
        (ref.series?.games || []).forEach((game) => {
          const completedMatchId = String(game?.completedMatchId || "").trim();
          if (!completedMatchId || existingIds.has(completedMatchId)) return;

          // v18 generated a random completedMatchId while the live relay used a
          // separate session id. If browser history was later lost, the durable
          // backend copy could survive under the live-session id. Relink that
          // existing full-stat record to the tournament's original id instead
          // of treating the live session as already consumed.
          const existingCandidateIndex = existingMatches.findIndex((savedMatch) =>
            savedMatchMatchesTournamentGame(savedMatch, tournament, ref, game)
          );

          if (existingCandidateIndex >= 0) {
            const existingCandidate = existingMatches[existingCandidateIndex];
            const previousId = String(existingCandidate?.id || "").trim();
            const repairedMatch = relinkSavedTournamentMatch(
              existingCandidate,
              completedMatchId,
              tournament,
              ref,
              game
            );

            if (previousId && previousId !== completedMatchId) {
              deleteMatch.run(previousId);
              existingIds.delete(previousId);
            }
            upsertMatch.run(completedMatchId, json(repairedMatch), now);
            existingIds.add(completedMatchId);
            existingMatches[existingCandidateIndex] = repairedMatch;
            relinked.push({
              id: completedMatchId,
              previousId: previousId || null,
              matchName: repairedMatch.matchName || repairedMatch.match?.matchName || "",
            });
            return;
          }

          // If no match-history row survived, rebuild it from the durable live
          // session. Exact match name, teams, map number, and final score make
          // this safe even when another history row happens to reference the
          // same session id.
          const candidate = sessions.find((session) =>
            liveSessionMatchesTournamentGame(
              { ...session.liveMatch, sessionId: session.sessionId },
              tournament,
              ref,
              game
            )
          );
          if (!candidate) return;

          const savedMatch = buildRecoveredTournamentMatch(
            {
              ...candidate.liveMatch,
              sessionId: candidate.sessionId,
              updatedAt: candidate.liveMatch?.updatedAt || candidate.updatedAt,
            },
            tournament,
            ref,
            game
          );
          if (!savedMatch?.id) return;

          // Remove a backend-archived alias under the live session id so Match
          // History contains one copy and Series Details can use completedMatchId.
          const sessionAlias = existingMatches.find((item) =>
            String(item?.id || "").trim() === candidate.sessionId ||
            String(item?.match?.liveSessionToken || "").trim() === candidate.sessionId
          );
          const sessionAliasId = String(sessionAlias?.id || "").trim();
          if (sessionAliasId && sessionAliasId !== savedMatch.id) {
            deleteMatch.run(sessionAliasId);
            existingIds.delete(sessionAliasId);
          }

          upsertMatch.run(savedMatch.id, json(savedMatch), now);
          existingIds.add(savedMatch.id);
          existingMatches.push(savedMatch);
          recovered.push({
            id: savedMatch.id,
            sessionId: candidate.sessionId,
            replacedAliasId: sessionAliasId && sessionAliasId !== savedMatch.id ? sessionAliasId : null,
            matchName: savedMatch.matchName,
          });
        });
      });
    });

    if (recovered.length > 0 || relinked.length > 0) {
      this.setMeta("lastSyncedAt", now, now);
    }

    return {
      recovered: recovered.length,
      relinked: relinked.length,
      totalRepaired: recovered.length + relinked.length,
      matches: recovered,
      relinkedMatches: relinked,
    };
  }

  clearLiveMatch() {
    this.db.prepare("DELETE FROM singletons WHERE key = ?").run("liveMatch");
    // Otherwise the deleted match opens again when Admin is refreshed.
    this.setCurrentMatch(null);
    const now = new Date().toISOString();
    this.setMeta("liveMatchUpdatedAt", now, now);
    return { liveMatch: null, updatedAt: now };
  }

  seedRawLogArchives() {
    let added=0;
    const snapshot=this.getCompanionSnapshot().snapshot;
    if(snapshot?.text)added+=this.rawLogs.archive(snapshot.text,snapshot.status?.fileName,'retained-companion');
    for(const saved of Object.values(this.getMeta('matchRecoveryLogSources',{}) || {}))
      if(saved?.logText)added+=this.rawLogs.archive(saved.logText,saved.fileName,'verified-recovery');
    return {added,...this.rawLogs.stats()};
  }

  // The companion sends the whole log several times a second. Only the newest one counts, so it is kept in memory
  // and written now and then: after a restart the companion sends it again.
  setCompanionSnapshot(payload) {
    const now = new Date().toISOString();
    const previous = this.getCompanionSnapshot().snapshot || {};
    const next = {
      ...previous,
      ...payload,
      status: payload?.status || previous.status || null,
      text: payload?.text !== undefined ? payload.text : previous.text,
      receivedAt: now,
    };

    // Archive raw evidence before parsed snapshots can be rejected or replaced.
    if(next.text!==previous.text)this.rawLogs.archive(next.text,next.status?.fileName);
    this.companion = { snapshot: next, updatedAt: now };
    if (Date.now() - (this.companionStoredAt || 0) >= COMPANION_STORE_MS) this.storeCompanionSnapshot();
    return this.companion;
  }

  storeCompanionSnapshot() {
    if (!this.companion) return;
    const { snapshot, updatedAt } = this.companion;
    this.companionStoredAt = Date.now();
    this.db.prepare(`
      INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `).run("companionSnapshot", json(snapshot), updatedAt);
    this.setMeta("companionUpdatedAt", updatedAt, updatedAt);
  }

  getCompanionSnapshot() {
    return this.companion || {
      snapshot: this.getSingleton("companionSnapshot"),
      updatedAt: this.getMeta("companionUpdatedAt", null),
    };
  }

  // Saved matches, newest first, each passed through `pick`. Returns what it read, to hand back in next time.
  readMatches(cache, pick = (saved) => saved) {
    const seq = Number(this.db.prepare("SELECT MAX(seq) AS seq FROM match_changes").get().seq) || 0;
    if (cache?.seq === seq) return cache;
    const add = (items, row) => items.set(row.id, { rowid: row.rowid, value: pick(parseJson(row.payload, {}), row.id) });
    const items = new Map(cache?.items);
    if (!cache) for (const row of this.db.prepare("SELECT rowid, id, payload FROM matches").iterate()) add(items, row);
    else {
      const read = this.db.prepare("SELECT rowid, id, payload FROM matches WHERE id = ?");
      for (const { id } of this.db.prepare("SELECT DISTINCT id FROM match_changes WHERE seq > ?").all(cache.seq)) {
        const row = read.get(id);
        if (row) add(items, row); else items.delete(id);
      }
    }
    return { seq, items, list: [...items.values()].sort((a, b) => b.rowid - a.rowid).map((item) => item.value) };
  }

  // Inside `work`, the match history is read from disk once. The steps must not change the records they are given.
  shareHistory(work) {
    if (this.sharedHistory) return work();
    this.sharedHistory = { cache: null };
    try { return work(); } finally { this.sharedHistory = null; }
  }

  // Only what tells saved matches apart: enough to recognise a live match or a log that is already saved.
  // A change that is not committed yet may still be undone, so it is never remembered.
  getMatchIdentities() {
    const read = (cache) => this.readMatches(cache, matchIdentity);
    if (this.db.isTransaction) return read(null).list;
    this.identityCache = read(this.identityCache);
    return this.identityCache.list;
  }

  getCollection(table) {
    const allowed = new Set(["matches", "teams", "players"]);
    if (!allowed.has(table)) throw new Error("Unknown collection.");
    if (table === "matches" && this.sharedHistory && !this.db.isTransaction) {
      this.sharedHistory.cache = this.readMatches(this.sharedHistory.cache);
      return [...this.sharedHistory.cache.list];
    }
    return this.db
      .prepare(`SELECT payload FROM ${table} ORDER BY rowid DESC`)
      .all()
      .map((row) => parseJson(row.payload, {}));
  }

  getTournaments({ activeOnly = false } = {}) {
    const sql = activeOnly
      ? "SELECT payload FROM tournaments WHERE is_active = 1 ORDER BY rowid DESC"
      : "SELECT payload FROM tournaments ORDER BY rowid DESC";
    return this.db.prepare(sql).all().map((row) => parseJson(row.payload, {}));
  }

  getItem(table, id) {
    const allowed = new Set(["matches", "teams", "players", "tournaments"]);
    if (!allowed.has(table)) throw new Error("Unknown collection.");
    const row = this.db.prepare(`SELECT payload FROM ${table} WHERE id = ?`).get(id);
    return row ? parseJson(row.payload, null) : null;
  }

  getSingleton(key) {
    const row = this.db.prepare("SELECT payload FROM singletons WHERE key = ?").get(key);
    return row ? parseJson(row.payload, null) : null;
  }

  createAdminBootstrap() {
    const active = this.getTournaments({ activeOnly: true })[0] || null;
    const tournaments = this.getTournaments();
    const activeId = active?.id || null;
    const history = tournaments.filter((item) => !activeId || item?.id !== activeId || item?.status === "Completed");
    const records = this.db
      .prepare("SELECT payload FROM matches ORDER BY rowid DESC")
      .all()
      .map((row) => ({ payload: row.payload, saved: parseJson(row.payload, {}) }))
      .filter(({ saved }) => !isQuarantinedMatch(saved));
    const fullHistory = records.map(({ saved }) => saved);
    const matchHistory = records.map(({ saved, payload }) => compactArchivedSavedMatch(saved, payload, fullHistory));
    const currentIds = new Set(fullHistory.map((saved) => saved?.id));
    for (const id of archiveSummaryCache.keys()) if (!currentIds.has(id)) archiveSummaryCache.delete(id);

    return {
      kind: "cs-match-tracker-admin-bootstrap",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        ...(this.getMeta("extraBackupData", {}) || {}),
        currentMatch: this.getSingleton("currentMatch"),
        matchHistory,
        dataQualityIssues: this.getDataQualityIssues(),
        teamDatabase: this.getCollection("teams"),
        playerDatabase: this.getCollection("players"),
        tournament: active,
        tournamentHistory: history,
        activeTournamentMatch: this.getSingleton("activeTournamentMatch"),
      },
    };
  }

  *iterateBackupStreamRecords() {
    const exportedAt = new Date().toISOString();
    const counts = Object.fromEntries(["matches", "teams", "players", "tournaments"].map((table) =>
      [table, Number(this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count)]));
    yield {
      type: "header",
      kind: "cs-legacy-backup-stream",
      version: 1,
      backupVersion: Number(this.getMeta("formatVersion", 1)) || 1,
      exportedAt,
    };
    yield {
      type: "extras",
      value: this.getMeta("extraBackupData", {}) || {},
    };
    yield { type: "singleton", key: "currentMatch", value: this.getSingleton("currentMatch") };
    yield { type: "singleton", key: "activeTournamentMatch", value: this.getSingleton("activeTournamentMatch") };

    for (const row of this.db.prepare("SELECT payload FROM matches ORDER BY rowid ASC").iterate()) {
      yield { type: "match", value: parseJson(row.payload, {}) };
    }
    for (const row of this.db.prepare("SELECT payload FROM teams ORDER BY rowid ASC").iterate()) {
      yield { type: "team", value: parseJson(row.payload, {}) };
    }
    for (const row of this.db.prepare("SELECT payload FROM players ORDER BY rowid ASC").iterate()) {
      yield { type: "player", value: parseJson(row.payload, {}) };
    }
    for (const row of this.db.prepare("SELECT payload, is_active FROM tournaments ORDER BY rowid ASC").iterate()) {
      yield {
        type: "tournament",
        active: Boolean(row.is_active),
        value: parseJson(row.payload, {}),
      };
    }
    for(const value of this.rawLogs.exportRecords())yield {type:"rawLogArchive",value};
    yield { type: "end", exportedAt, counts };
  }

  async replaceBackupStream(filePath) {
    const now = new Date().toISOString();
    let header = null;
    let extras = {};
    let currentMatch = null;
    let activeTournamentMatch = null;
    let sawCurrentMatch = false;
    let sawActiveTournamentMatch = false;
    let lineNumber = 0;
    const counts = { matches: 0, teams: 0, players: 0, tournaments: 0 };

    let end = null;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec(`
        DELETE FROM matches;
        DELETE FROM teams;
        DELETE FROM players;
        DELETE FROM tournaments;
        DELETE FROM singletons WHERE key IN ('currentMatch', 'activeTournamentMatch');
      `);

      const insertMatch = this.db.prepare("INSERT INTO matches(id, payload, updated_at) VALUES (?, ?, ?)");
      const insertTeam = this.db.prepare("INSERT INTO teams(id, payload, updated_at) VALUES (?, ?, ?)");
      const insertPlayer = this.db.prepare("INSERT INTO players(id, payload, updated_at) VALUES (?, ?, ?)");
      const insertTournament = this.db.prepare("INSERT INTO tournaments(id, payload, is_active, updated_at) VALUES (?, ?, ?, ?)");

      for (const rawLine of readLinesSync(filePath)) {
        lineNumber += 1;
        const line = String(rawLine || "").trim();
        if (!line) continue;

        let record;
        try {
          record = JSON.parse(line);
        } catch {
          throw new Error(`Backup stream line ${lineNumber} is not valid JSON.`);
        }

        if (record?.type === "header") {
          if (record.kind !== "cs-legacy-backup-stream" || Number(record.version) !== 1) {
            throw new Error("Unsupported streamed backup format.");
          }
          header = record;
          continue;
        }

        if (!header) {
          throw new Error("Backup stream is missing its header.");
        }

        if (record?.type === "extras") {
          extras = record.value && typeof record.value === "object" ? record.value : {};
        } else if (record?.type === "singleton") {
          if (record.key === "currentMatch") {
            currentMatch = record.value ?? null;
            sawCurrentMatch = true;
          } else if (record.key === "activeTournamentMatch") {
            activeTournamentMatch = record.value ?? null;
            sawActiveTournamentMatch = true;
          }
        } else if (record?.type === "match") {
          const item = record.value;
          insertMatch.run(itemId(item, "match", counts.matches), json(item), now);
          counts.matches += 1;
        } else if (record?.type === "team") {
          const item = record.value;
          insertTeam.run(itemId(item, "team", counts.teams), json(item), now);
          counts.teams += 1;
        } else if (record?.type === "player") {
          const item = record.value;
          insertPlayer.run(itemId(item, "player", counts.players), json(item), now);
          counts.players += 1;
        } else if (record?.type === "tournament") {
          const item = record.value;
          insertTournament.run(
            itemId(item, "tournament", counts.tournaments),
            json(item),
            record.active ? 1 : 0,
            now
          );
          counts.tournaments += 1;
        } else if (record?.type === "rawLogArchive") {
          this.rawLogs.importRecord(record.value);
        } else if (record?.type === "end") {
          end = record;
        } else {
          throw new Error(`Backup stream line ${lineNumber} has an unknown record type.`);
        }
      }

      if (!header) throw new Error("Backup stream is empty or missing its header.");
      // A cut-off download would otherwise replace everything with part of a backup.
      if (!end) throw new Error("This backup file is incomplete, so nothing was changed. Download it again.");
      for (const [name, expected] of Object.entries(end.counts || {})) {
        if (name in counts && counts[name] !== Number(expected)) {
          throw new Error(`This backup file is missing ${name}, so nothing was changed. Download it again.`);
        }
      }

      const insertSingleton = this.db.prepare(`
        INSERT INTO singletons(key, payload, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
      `);
      insertSingleton.run("currentMatch", json(sawCurrentMatch ? currentMatch : null), now);
      insertSingleton.run("activeTournamentMatch", json(sawActiveTournamentMatch ? activeTournamentMatch : null), now);

      this.setMeta("extraBackupData", extras, now);
      this.setMeta("formatVersion", Number(header.backupVersion || 1), now);
      this.setMeta("lastSyncedAt", now, now);
      this.setMeta("lastExportedAt", header.exportedAt || null, now);
      const revision = this.bumpStateRevision(now);
      this.db.exec("COMMIT");
      return {
        updatedAt: now,
        revision,
        counts,
        stats: this.getStats(),
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  createBackup({includeRawLogs=true}={}) {
    const active = this.getTournaments({ activeOnly: true })[0] || null;
    const tournaments = this.getTournaments();
    const activeId = active?.id || null;
    const history = tournaments.filter((item) => !activeId || item?.id !== activeId || item?.status === "Completed");

    return {
      kind: "cs-legacy-backup",
      ...(includeRawLogs ? {rawLogArchives:[...this.rawLogs.exportRecords()]} : {}),
      version: Number(this.getMeta("formatVersion", 1)) || 1,
      exportedAt: new Date().toISOString(),
      data: {
        ...(this.getMeta("extraBackupData", {}) || {}),
        currentMatch: this.getSingleton("currentMatch"),
        matchHistory: this.getCollection("matches"),
        teamDatabase: this.getCollection("teams"),
        playerDatabase: this.getCollection("players"),
        tournament: active,
        tournamentHistory: history,
        activeTournamentMatch: this.getSingleton("activeTournamentMatch"),
      },
    };
  }

  checkpointWal({ truncate = false } = {}) {
    try {
      const mode = truncate ? "TRUNCATE" : "PASSIVE";
      const result = this.db.prepare(`PRAGMA wal_checkpoint(${mode})`).get() || {};
      this.db.exec("PRAGMA optimize;");
      return { ok: true, mode, ...result };
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    }
  }

  getStorageStats() {
    const sizeOf = (filePath) => {
      try { return Number(fs.statSync(filePath).size) || 0; } catch { return 0; }
    };

    const databaseBytes = sizeOf(this.databasePath);
    const walBytes = sizeOf(`${this.databasePath}-wal`);
    const shmBytes = sizeOf(`${this.databasePath}-shm`);
    const liveRow = this.db.prepare(`
      SELECT COUNT(*) AS count,
             COALESCE(SUM(LENGTH(payload)), 0) AS bytes,
             COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
             COALESCE(SUM(CASE WHEN status != 'completed' THEN 1 ELSE 0 END), 0) AS live
      FROM live_sessions
    `).get() || {};
    const singletonRow = this.db.prepare(`
      SELECT COALESCE(SUM(LENGTH(payload)), 0) AS bytes FROM singletons
    `).get() || {};
    const matchesRow = this.db.prepare(`
      SELECT COALESCE(SUM(LENGTH(payload)), 0) AS bytes FROM matches
    `).get() || {};

    const root = path.dirname(this.databasePath);
    let volumeTotalBytes = 0;
    let volumeFreeBytes = 0;
    try {
      const statfs = fs.statfsSync(root);
      volumeTotalBytes = Number(statfs.blocks) * Number(statfs.bsize);
      volumeFreeBytes = Number(statfs.bavail ?? statfs.bfree) * Number(statfs.bsize);
    } catch {
      // Local filesystems without statfs support can still report database sizes.
    }
    const volumeUsedBytes = volumeTotalBytes > 0
      ? Math.max(0, volumeTotalBytes - volumeFreeBytes)
      : 0;
    const volumeUsedPercent = volumeTotalBytes > 0
      ? Math.min(100, (volumeUsedBytes / volumeTotalBytes) * 100)
      : null;
    const level = volumeUsedPercent == null
      ? "unknown"
      : volumeUsedPercent >= 95
        ? "critical"
        : volumeUsedPercent >= 85
          ? "high"
          : volumeUsedPercent >= 70
            ? "warning"
            : "healthy";

    return {
      volumeRoot: root,
      volumeTotalBytes,
      volumeFreeBytes,
      volumeUsedBytes,
      volumeUsedPercent,
      level,
      databaseBytes,
      walBytes,
      shmBytes,
      sqliteFilesBytes: databaseBytes + walBytes + shmBytes,
      matchPayloadBytes: Number(matchesRow.bytes || 0),
      liveSessionBytes: Number(liveRow.bytes || 0),
      liveSessionCount: Number(liveRow.count || 0),
      completedLiveSessions: Number(liveRow.completed || 0),
      activeOrStaleLiveSessions: Number(liveRow.live || 0),
      singletonBytes: Number(singletonRow.bytes || 0),
      lastMaintenance: this.getMeta("lastStorageMaintenance", null),
    };
  }

  pruneLiveSessions({ keepRecent = 12 } = {}) {
    const rows = this.db.prepare(`
      SELECT session_id, payload, status, updated_at
      FROM live_sessions
      ORDER BY updated_at DESC
    `).all();
    const currentSessionId = String(this.getSingleton("liveMatch")?.sessionId || "").trim();
    const currentMatchToken = String(this.getSingleton("currentMatch")?.match?.liveSessionToken || "").trim();
    const protectedRecent = new Set(
      rows.slice(0, Math.max(0, Number(keepRecent) || 0)).map((row) => String(row.session_id || ""))
    );
    // Only the saved maps of sessions that may go are read in full.
    const older = new Set(rows.map((row) => String(row.session_id || "").trim()).filter((id) => id && !protectedRecent.has(id)));
    const safeTokens = new Set();
    if (older.size) this.getMatchIdentities().forEach((saved) => {
      const names = [saved.id, saved.match?.liveSessionToken].map((value) => String(value || "").trim()).filter((value) => older.has(value));
      if (!names.length) return;
      const savedMatch = this.getItem("matches", saved.rowId);
      if (isQuarantinedMatch(savedMatch) || !hasDetailedMatchStats(savedMatch)) return;
      names.forEach((name) => safeTokens.add(name));
    });
    const deleted = [];
    const deleteStatement = this.db.prepare("DELETE FROM live_sessions WHERE session_id = ?");

    rows.forEach((row) => {
      const sessionId = String(row.session_id || "").trim();
      if (!sessionId) return;
      if (sessionId === currentSessionId || sessionId === currentMatchToken) return;
      if (protectedRecent.has(sessionId)) return;

      const livePayload = parseJson(row.payload, null);
      const isCompletedTestSession =
        String(row.status || "") === "completed" &&
        Boolean(livePayload?.match?.testMode || livePayload?.match?.ratingProtected);

      // Competitive sessions still require a verified detailed Match History
      // copy before deletion. Rating-safe Test Lab sessions intentionally never
      // enter Match History, so once they fall outside the newest recovery
      // window they can be pruned directly instead of accumulating forever.
      if (!safeTokens.has(sessionId) && !isCompletedTestSession) return;

      const bytes = Buffer.byteLength(String(row.payload || ""), "utf8");
      deleteStatement.run(sessionId);
      deleted.push({
        sessionId,
        status: String(row.status || ""),
        updatedAt: row.updated_at || null,
        bytes,
      });
    });

    return {
      deletedCount: deleted.length,
      freedPayloadBytes: deleted.reduce((sum, item) => sum + item.bytes, 0),
      keptCount: Math.max(0, rows.length - deleted.length),
      keepRecent: Number(keepRecent) || 0,
      deleted,
    };
  }

  runStorageMaintenance({ keepRecentSessions = 12 } = {}) {
    const before = this.getStorageStats();
    const liveSessions = this.pruneLiveSessions({ keepRecent: keepRecentSessions });
    const at = new Date().toISOString();
    this.setMeta("lastStorageMaintenance", {
      at,
      liveSessionsDeleted: liveSessions.deletedCount,
      liveSessionPayloadBytesFreed: liveSessions.freedPayloadBytes,
    }, at);
    const checkpoint = this.checkpointWal({ truncate: true });
    const after = this.getStorageStats();
    return { at, before, after, liveSessions, checkpoint };
  }

  getStats() {
    const count = (table) =>
      Number(this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count) || 0;

    return {
      matches: count("matches"),
      teams: count("teams"),
      players: count("players"),
      tournaments: count("tournaments"),
      hasCurrentMatch: Boolean(this.getSingleton("currentMatch")),
      hasLiveMatch: Boolean(this.getSingleton("liveMatch")),
      liveSessions: count("live_sessions"),
      hasCompanionRelay: Boolean(this.getCompanionSnapshot().snapshot),
      companionUpdatedAt: this.getCompanionSnapshot().updatedAt,
      stateRevision: this.getStateRevision(),
      lastSyncedAt: this.getMeta("lastSyncedAt", null),
      liveMatchUpdatedAt: this.getMeta("liveMatchUpdatedAt", null),
      databasePath: this.databasePath,
    };
  }
}
