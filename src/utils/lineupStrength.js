import { getExpectedWinProbability } from "./teamElo.js";

const TIER_STRENGTH = Object.freeze({
  Elite: 96,
  Expert: 94,
  VeryHard: 89,
  Hard: 84,
  Tough: 79,
});

const norm = (value) => String(value || "").trim().toLowerCase();

function teamMapCount(matchHistory, teamName) {
  const key = norm(teamName);
  return (matchHistory || []).filter((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    return (match?.teams || []).some((team) => norm(team?.name) === key);
  }).length;
}

function lineupForTeam(teamName, teamDatabase, playerDatabase, profileByName) {
  const team = (teamDatabase || []).find((candidate) => norm(candidate?.name) === norm(teamName));
  if (!team) return { score: 50, covered: 0, total: 0 };
  const roster = (playerDatabase || []).filter((player) => player.teamId === team.id && player.active !== false);
  const strengths = roster.map((player) => TIER_STRENGTH[profileByName.get(norm(player.name))?.tier]).filter(Number.isFinite);
  return {
    score: strengths.length ? strengths.reduce((sum, value) => sum + value, 0) / strengths.length : 50,
    covered: strengths.length,
    total: roster.length,
  };
}

export function calculateLineupEdge({
  team1Name,
  team2Name,
  teamDatabase = [],
  playerDatabase = [],
  profiles = [],
  profileMatchHistory = [],
}) {
  if (!profiles.length) return null;
  const profileByName = new Map(profiles.map((profile) => [norm(profile.name), profile]));
  const team1 = lineupForTeam(team1Name, teamDatabase, playerDatabase, profileByName);
  const team2 = lineupForTeam(team2Name, teamDatabase, playerDatabase, profileByName);
  if (!team1.total || !team2.total || !team1.covered || !team2.covered) return null;

  const maps1 = teamMapCount(profileMatchHistory, team1Name);
  const maps2 = teamMapCount(profileMatchHistory, team2Name);
  const sampleMaps = Math.min(maps1, maps2);
  const coverage = Math.min(team1.covered / team1.total, team2.covered / team2.total);
  const weight = 0.25 * Math.max(0, 1 - Math.min(sampleMaps, 20) / 20) * coverage;
  const difference = team1.score - team2.score;

  return {
    team1Score: Number(team1.score.toFixed(1)),
    team2Score: Number(team2.score.toFixed(1)),
    difference: Number(difference.toFixed(1)),
    edgeTeamName: Math.abs(difference) < 0.05 ? null : difference > 0 ? team1Name : team2Name,
    edgeAmount: Number(Math.abs(difference).toFixed(1)),
    team1Probability: getExpectedWinProbability(team1.score, team2.score),
    weight,
    weightPercent: Number((weight * 100).toFixed(1)),
    sampleMaps,
    team1Maps: maps1,
    team2Maps: maps2,
  };
}
