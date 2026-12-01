import { calculatePlayerScheduleStats } from "./competitiveBalance.js";
import { seasonMatches } from "./seasonEngine.js";

const TIERS = ["Elite", "Expert", "VeryHard", "Hard", "Tough"];

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

export function getBotProfileCalibrationMatches(
  store,
  seasonStore = null,
  tournamentHistory = [],
  matchHistory = []
) {
  const activeSeasonId = seasonStore?.activeSeasonId || "";
  const scope = store?.calibrationScope || (activeSeasonId ? `season:${activeSeasonId}` : "activation");
  if (scope === "all") return matchHistory || [];
  if (scope.startsWith("season:")) {
    const seasonId = scope.slice("season:".length);
    const season = (seasonStore?.seasons || []).find((item) => item.id === seasonId);
    return season ? seasonMatches(season, tournamentHistory, matchHistory) : [];
  }
  const cutoff = Date.parse(store?.activatedAt || store?.importedAt || "");
  if (!Number.isFinite(cutoff)) return [];
  return (matchHistory || []).filter((savedMatch) => {
    const timestamp = Date.parse(savedMatch?.completedAt || savedMatch?.match?.completedAt || "");
    return Number.isFinite(timestamp) && timestamp >= cutoff;
  });
}

export function parseBotProfile(text, fileName = "botprofile.db") {
  const activatedAt = new Date().toISOString();
  const sourceText = String(text || "");
  const calibratedMarker = sourceText.indexOf("// ERA-CALIBRATED 64-TEAM PROFILES");
  const archivedMarker = sourceText.indexOf("// Archived custom profiles", calibratedMarker);
  // The included database keeps Valve's stock bots and archived aliases for
  // compatibility. Only the active 64-team block belongs in roster validation.
  const analysisText = calibratedMarker >= 0
    ? sourceText.slice(calibratedMarker, archivedMarker >= 0 ? archivedMarker : undefined)
    : sourceText;
  const profiles = [];
  const duplicateNames = new Set();
  const seen = new Set();
  const declaration = /^(Elite|Expert|VeryHard|Hard|Tough)([A-Za-z0-9_+.-]*)\s+([^\r\n]+)$/gm;
  let match;

  while ((match = declaration.exec(analysisText)) !== null) {
    const tier = match[1];
    const template = `${match[1]}${match[2]}`;
    const name = match[3].trim();
    const key = norm(name);
    if (seen.has(key)) duplicateNames.add(name);
    seen.add(key);
    profiles.push({
      name,
      tier,
      role: /awp|sniper/i.test(template) ? "AWPer" : "Rifler",
      template,
    });
  }

  if (!profiles.length) {
    throw new Error("No Elite, Expert, VeryHard, Hard, or Tough player profiles were found.");
  }

  return {
    version: 24,
    revisionId: globalThis.crypto?.randomUUID?.() || `profile-${Date.now()}`,
    fileName,
    importedAt: activatedAt,
    activatedAt,
    sourceText,
    profiles,
    duplicateNames: [...duplicateNames],
  };
}

function performanceLabel(delta, maps, baselineCount) {
  if (maps < 10 || baselineCount < 3) return { id: "sample", label: "Insufficient sample" };
  let status;
  if (delta >= 0.15) status = { id: "strong-over", label: "Strongly overperforming" };
  else if (delta >= 0.07) status = { id: "over", label: "Overperforming" };
  else if (delta <= -0.15) status = { id: "strong-under", label: "Strongly underperforming" };
  else if (delta <= -0.07) status = { id: "under", label: "Underperforming" };
  else status = { id: "expected", label: "Performing as expected" };
  return maps < 15 ? { ...status, label: `Early: ${status.label.toLowerCase()}` } : status;
}

export function analyzeBotProfileStore(
  store,
  playerDatabase = [],
  matchHistory = []
) {
  const profiles = Array.isArray(store?.profiles) ? store.profiles : [];
  const activePlayers = (playerDatabase || []).filter((player) => player.active !== false);
  const playerByName = new Map(activePlayers.map((player) => [norm(player.name), player]));
  const profileByName = new Map(profiles.map((profile) => [norm(profile.name), profile]));
  const statsByName = new Map(
    calculatePlayerScheduleStats(matchHistory, playerDatabase)
      .map((stats) => [norm(stats.internalName), stats])
  );

  const matched = profiles
    .map((profile) => {
      const player = playerByName.get(norm(profile.name));
      if (!player) return null;
      const stats = statsByName.get(norm(player.name));
      return {
        ...profile,
        playerId: player.id,
        displayName: player.displayName || player.name,
        versionLabel: player.versionLabel || "",
        teamId: player.teamId || "",
        maps: stats?.maps || 0,
        rating: stats?.rating ?? null,
        adjustedRating: stats?.adjustedRating ?? null,
        opponentAverage: stats?.opponentAverage ?? null,
      };
    })
    .filter(Boolean);

  const baselineBuckets = new Map();
  matched.forEach((row) => {
    if (row.adjustedRating == null || row.maps <= 0) return;
    const key = `${row.tier}|${row.role}`;
    if (!baselineBuckets.has(key)) baselineBuckets.set(key, []);
    baselineBuckets.get(key).push(row.adjustedRating);
  });

  const rows = matched.map((row) => {
    const bucket = baselineBuckets.get(`${row.tier}|${row.role}`) || [];
    const tierAverage = bucket.length
      ? bucket.reduce((sum, value) => sum + value, 0) / bucket.length
      : null;
    const delta = row.adjustedRating == null || tierAverage == null
      ? null
      : row.adjustedRating - tierAverage;
    const status = delta == null
      ? { id: "sample", label: "Insufficient sample" }
      : performanceLabel(delta, row.maps, bucket.length);
    return {
      ...row,
      tierAverage: tierAverage == null ? null : round(tierAverage, 2),
      delta: delta == null ? null : round(delta, 2),
      status,
    };
  });

  const tierCounts = Object.fromEntries(TIERS.map((tier) => [
    tier,
    profiles.filter((profile) => profile.tier === tier).length,
  ]));

  return {
    rows,
    matched: matched.length,
    missingProfiles: activePlayers.filter((player) => !profileByName.has(norm(player.name))),
    extraProfiles: profiles.filter((profile) => !playerByName.has(norm(profile.name))),
    duplicateNames: store?.duplicateNames || [],
    tierCounts,
  };
}
