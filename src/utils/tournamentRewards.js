import { getTournamentPlacement } from "./tournamentTier.js";

export const TOURNAMENT_POINT_PRESETS = Object.freeze({
  S: { champion: 150, runnerUp: 105, semifinal: 68, quarterfinal: 38, participation: 15 },
  A: { champion: 100, runnerUp: 70, semifinal: 45, quarterfinal: 25, participation: 10 },
  B: { champion: 50, runnerUp: 35, semifinal: 20, quarterfinal: 10, participation: 5 },
  C: { champion: 25, runnerUp: 15, semifinal: 8, quarterfinal: 4, participation: 2 },
});

export function defaultTournamentRewards(tier = "B") {
  return {
    version: 26,
    placementPoints: { ...(TOURNAMENT_POINT_PRESETS[String(tier).toUpperCase()] || TOURNAMENT_POINT_PRESETS.B) },
    seriesWin: 4,
    mapWin: 1,
    frozen: false,
  };
}

export function normalizeTournamentRewards(value, tier = "B") {
  const defaults = defaultTournamentRewards(tier);
  const raw = value && typeof value === "object" ? value : {};
  const safe = (candidate, fallback) => Number.isFinite(Number(candidate)) && Number(candidate) >= 0 ? Number(candidate) : fallback;
  return {
    ...defaults,
    ...raw,
    placementPoints: Object.fromEntries(Object.entries(defaults.placementPoints).map(([key, fallback]) => [key, safe(raw.placementPoints?.[key], fallback)])),
    seriesWin: safe(raw.seriesWin, defaults.seriesWin),
    mapWin: safe(raw.mapWin, defaults.mapWin),
    frozen: Boolean(raw.frozen),
  };
}

export function placementPointKey(placement = "") {
  const value = String(placement).toLowerCase();
  if (value === "champion") return "champion";
  if (value.includes("runner")) return "runnerUp";
  if (value.includes("3rd") || value.includes("4th") || value.includes("semi")) return "semifinal";
  if (value.includes("5th") || value.includes("8th") || value.includes("quarter")) return "quarterfinal";
  return "participation";
}

export function tournamentPlacementAwards(tournament = {}) {
  const rewards = normalizeTournamentRewards(tournament.rewardDefinition, tournament.tier);
  return (tournament.teams || []).map((team) => {
    const placement = getTournamentPlacement(tournament, team.name);
    const key = placementPointKey(placement);
    return { team, placement, points: rewards.placementPoints[key] || 0, key };
  });
}
