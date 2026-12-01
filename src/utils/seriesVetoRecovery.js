import {
  V21_MAP_POOL,
  buildAutomaticVeto,
  getPredictionHistoryForSeries,
} from "./v21MatchIntelligence.js";

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeMap(value) {
  const raw = normalize(value).replace(/^de_/, "").replace(/[\s_-]+/g, "");
  const aliases = { dust2: "Dust II", dustii: "Dust II", cbble: "Cobblestone" };
  if (aliases[raw]) return aliases[raw];
  return V21_MAP_POOL.find((map) => normalize(map).replace(/[\s_-]+/g, "") === raw) || "";
}

function mapOrderFromVeto(veto, bestOf) {
  if (!veto) return [];
  const target = Math.max(1, Number(bestOf) || 3);
  const selected = (veto.selectedMaps || []).map(normalizeMap).filter(Boolean).slice(0, target);
  if (selected.length === target) return selected;

  const fromSteps = (veto.steps || [])
    .filter((step) => step?.type === "pick" || step?.type === "decider")
    .map((step) => normalizeMap(step?.map))
    .filter(Boolean)
    .slice(0, target);
  if (fromSteps.length === target) return fromSteps;

  const fromSidePlan = [...(veto.sidePlan || [])]
    .sort((a, b) => Number(a?.gameNumber || 0) - Number(b?.gameNumber || 0))
    .map((entry) => normalizeMap(entry?.map))
    .filter(Boolean)
    .slice(0, target);
  return fromSidePlan.length === target ? fromSidePlan : [];
}

function seriesTeamsMatch(savedMatch, series) {
  const saved1 = normalize(savedMatch?.team1Name || savedMatch?.match?.teams?.[0]?.name);
  const saved2 = normalize(savedMatch?.team2Name || savedMatch?.match?.teams?.[1]?.name);
  const team1 = normalize(series?.team1?.name);
  const team2 = normalize(series?.team2?.name);
  return (saved1 === team1 && saved2 === team2) || (saved1 === team2 && saved2 === team1);
}

function sameSeriesSavedMatches(series, matchHistory) {
  const seriesId = String(series?.id || "");
  const tournamentId = String(series?.tournamentId || "");
  return (matchHistory || []).filter((savedMatch) => {
    if (String(savedMatch?.tournamentMatch?.matchId || "") !== seriesId) return false;
    if (!seriesTeamsMatch(savedMatch, series)) return false;
    if (tournamentId && savedMatch?.tournamentId && String(savedMatch.tournamentId) !== tournamentId) return false;
    return true;
  });
}

function playedMapsForSeries(series, savedMatches) {
  const fromGames = (series?.games || []).map((game) => normalizeMap(game?.map)).filter(Boolean);
  if (fromGames.length) return fromGames;
  return [...savedMatches]
    .sort((a, b) => Number(a?.tournamentMatch?.gameNumber || 0) - Number(b?.tournamentMatch?.gameNumber || 0))
    .map((savedMatch) => normalizeMap(savedMatch?.map || savedMatch?.match?.map))
    .filter(Boolean);
}

function prefixMatches(candidateMaps, playedMaps) {
  if (!playedMaps.length || candidateMaps.length < playedMaps.length) return false;
  return playedMaps.every((map, index) => normalizeMap(candidateMaps[index]) === normalizeMap(map));
}

export function recoverSeriesVeto({ series, matchHistory = [] } = {}) {
  if (!series) return { veto: null, source: "none" };
  const bestOf = Math.max(1, Number(series.bestOf) || 3);

  const directMaps = mapOrderFromVeto(series.veto, bestOf);
  if (directMaps.length === bestOf) {
    return {
      veto: { ...structuredClone(series.veto || {}), selectedMaps: directMaps },
      source: "series",
    };
  }

  const savedMatches = sameSeriesSavedMatches(series, matchHistory);
  for (const savedMatch of savedMatches) {
    const snapshot = savedMatch?.tournamentMatch?.seriesVeto;
    const snapshotMaps = mapOrderFromVeto(snapshot, bestOf);
    if (snapshotMaps.length === bestOf) {
      return {
        veto: { ...structuredClone(snapshot), selectedMaps: snapshotMaps },
        source: "history-snapshot",
      };
    }
  }

  const playedMaps = playedMapsForSeries(series, savedMatches);
  if (!playedMaps.length) return { veto: null, source: "none" };

  // Legacy repair for series that started before veto snapshots were stored.
  // Automatic veto generation is deterministic for a series ID and the exact
  // pre-series history. Only accept the reconstruction when every already-
  // played map matches the regenerated veto prefix, so we never silently
  // replace a clearly different manual veto.
  const predictionHistory = getPredictionHistoryForSeries(series, matchHistory);
  const automatic = buildAutomaticVeto({
    matchHistory: predictionHistory,
    team1: series.team1,
    team2: series.team2,
    bestOf,
    seedKey: series.id || `${series.team1?.name || "team1"}|${series.team2?.name || "team2"}`,
  });
  if (prefixMatches(automatic.selectedMaps || [], playedMaps)) {
    return {
      veto: {
        ...automatic,
        recoveredLegacyVeto: true,
        recoveredAt: new Date().toISOString(),
      },
      source: "automatic-recovery",
    };
  }

  return { veto: null, source: "none" };
}
