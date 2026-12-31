// Scores the match forecasts against saved results. Each map is forecast from only the maps before it.
// Usage: node scripts/score-forecasts.js public-data.json [inputs.json]
import fs from "node:fs";
import { compareLineups } from "../src/utils/lineupStrength.js";
import { sortMatchesChronologically } from "../src/utils/matchOrdering.js";
import { buildSeriesPrediction } from "../src/utils/v21MatchIntelligence.js";

const WARM_UP = 60;
const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const { matchHistory, teamDatabase, playerDatabase, lineupProfiles } = raw.data || raw;
const history = sortMatchesChronologically(matchHistory).filter((saved) => !saved.testMode)
  .map((saved) => ({ ...saved, match: { ...saved.match, rounds: [] } }));

const rows = history.flatMap((saved, index) => {
  if (index < WARM_UP || saved.team1Score === saved.team2Score) return [];
  const [team1Name, team2Name] = saved.match.teams.map((team) => team.name);
  const shared = { matchHistory: history.slice(0, index), team1Name, team2Name, teamDatabase, playerDatabase, playedMatch: saved.match };
  const forecast = buildSeriesPrediction({ ...shared, bestOf: 1, maps: [saved.match.map], lineupProfiles });
  const lineups = compareLineups({ ...shared, profiles: lineupProfiles });
  const [map] = forecast.mapPredictions;
  return [{ won: Number(saved.team1Score > saved.team2Score), chance: forecast.team1SeriesProbability, recorded: Boolean(saved.match.botProfileSnapshot),
    team: forecast.team1Rating - forecast.team2Rating, map: map.team1MapRating - map.team2MapRating,
    strength: lineups?.strengthDifference ?? null, players: lineups?.ratingDifference ?? null }];
});

const right = (list) => list.filter((row) => (row.chance > 0.5) === Boolean(row.won)).length / list.length;
const score = (label, list) => list.length && console.log(`${label}: ${list.length} maps, winner picked ${(right(list) * 100).toFixed(1)}%, Brier ${(list.reduce((sum, row) => sum + (row.chance - row.won) ** 2, 0) / list.length).toFixed(4)}`);
score("All", rows);
score("Settings recorded with the match", rows.filter((row) => row.recorded));
for (const [low, high] of [[0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1]]) {
  const band = rows.filter((row) => { const favourite = Math.max(row.chance, 1 - row.chance); return favourite >= low && favourite < high; });
  if (band.length) console.log(`  favourite at ${low * 100}-${high * 100}%: ${band.length} maps, won ${(right(band) * 100).toFixed(0)}%`);
}
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rows));
