// What the live page needs besides the live map itself: the series so far, the odds before each map,
// and every player's numbers from the maps already played.
import { buildPlayerStatsForSide, getCorrectedTeamSide, getCorrectedWinnerSide } from "./sideStats.js";
import { buildSeriesPrediction } from "./v21MatchIntelligence.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const logit = (value) => Math.log(value / (1 - value));
const logistic = (value) => 1 / (1 + Math.exp(-value));
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

export const seriesPlayerKey = (team, player) => `${team}|${player}`;

// First to 16, then overtimes of six rounds that a team wins with four.
export function mapWinner(score1, score2) {
  const high = Math.max(score1, score2), low = Math.min(score1, score2);
  const leader = score1 > score2 ? 1 : 2;
  if (high === low) return 0;
  if (low < 15) return high >= 16 ? leader : 0;
  const start = 15 + 3 * Math.floor((low - 15) / 3);
  return high >= start + 4 ? leader : 0;
}

const mapKey = (name) => String(name || "").toLowerCase().replace(/^de_/, "").replace(/[\s_-]+/g, "");

// How often CT wins a round on this map, leaning on every map until this one has enough rounds.
// T wins about two rounds in three here, so a rate held near even would misread every half-time lead.
export function ctRoundRate(matchHistory, mapName) {
  const wanted = mapKey(mapName), all = [0, 0], here = [0, 0];
  for (const saved of matchHistory || []) {
    const match = saved?.match, same = mapKey(saved?.map || match?.map) === wanted;
    for (const round of match?.rounds || []) {
      const side = round.winnerTeamId && getCorrectedWinnerSide(match, round);
      if (!side) continue;
      const column = side === "CT" ? 0 : 1;
      all[column] += 1;
      if (same) here[column] += 1;
    }
  }
  const overall = (all[0] + 100) / (all[0] + all[1] + 200);
  return clamp((here[0] + overall * 300) / (here[0] + here[1] + 300), 0.2, 0.8);
}

// Team 1's chance to win the map from this score. `sideOf(roundNumber)` is team 1's side.
function chanceFrom(score1, score2, strength, sideOf, ctRate) {
  const memo = new Map();
  const walk = (a, b) => {
    const winner = mapWinner(a, b);
    if (winner) return winner === 1 ? 1 : 0;
    // Overtime repeats itself, so a level second overtime is an even fight at the teams' own strength.
    if (a === b && a >= 21) return logistic(strength * 2);
    const key = a * 100 + b;
    if (!memo.has(key)) {
      const side = sideOf(a + b + 1);
      const edge = side === "CT" ? logit(ctRate) : side === "TERRORIST" ? -logit(ctRate) : 0;
      const p = clamp(logistic(strength + edge), 0.05, 0.95);
      memo.set(key, p * walk(a + 1, b) + (1 - p) * walk(a, b + 1));
    }
    return memo.get(key);
  };
  return walk(score1, score2);
}

// The round strength is the one that gives the map's odds at 0-0, so the chance starts where the forecast was.
export function liveMapChance({ score1 = 0, score2 = 0, mapChance = 0.5, ctRate = 0.5, sideOf = () => "" }) {
  const wanted = clamp(Number(mapChance) || 0.5, 0.02, 0.98);
  let low = -1.5, high = 1.5;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (chanceFrom(0, 0, middle, sideOf, ctRate) < wanted) low = middle; else high = middle;
  }
  return chanceFrom(score1, score2, (low + high) / 2, sideOf, ctRate);
}

// Team 1's chance to win the series when it stands at wins1-wins2 and the next maps have these chances.
export function seriesChance(wins1, wins2, needed, chances) {
  if (wins1 >= needed) return 1;
  if (wins2 >= needed) return 0;
  const [chance = 0.5, ...rest] = chances;
  return chance * seriesChance(wins1 + 1, wins2, needed, rest) + (1 - chance) * seriesChance(wins1, wins2 + 1, needed, rest);
}

// "9-6, 7-7" the way the map was played, from team 1's view.
export function halfScores(match, flipped = false) {
  const halves = [];
  (match?.rounds || []).filter((round) => round.winnerTeamId).forEach((round, index) => {
    const half = index < 30 ? Math.floor(index / 15) : 2;
    halves[half] ||= [0, 0];
    halves[half][(round.winnerTeamId === "team-1") !== flipped ? 0 : 1] += 1;
  });
  return halves.filter(Boolean);
}

export function findLiveSeries(tournament, context) {
  if (!tournament || !context?.matchId) return null;
  const stages = [...(tournament.groupStage?.groups || []), ...(tournament.rounds || [])];
  return stages.flatMap((stage) => stage.matches || []).find((item) => item.id === context.matchId) || null;
}

// Saving the last map of a tournament ends it, so its final is then found by the map that was played.
export function liveTournament(tournaments, active, match) {
  if (active && findLiveSeries(active, match?.tournamentContext)) return active;
  const token = match?.liveSessionToken;
  return (token && (tournaments || []).find((item) => findLiveSeries(item, match.tournamentContext)?.games?.some((game) => game.completedMatchId === token))) || null;
}

const inProgress = (match) => (match?.rounds || []).some((round) => round.winnerTeamId);

export function buildLiveSeries({ match, tournament = null, matchHistory = [], teamDatabase = [], playerDatabase = [], lineupProfiles = [] }) {
  const [team1, team2] = (match?.teams || []).map((team) => team.name);
  if (!team1 || !team2) return null;
  const context = match.tournamentContext || {};
  const found = findLiveSeries(tournament, context);
  const series = found && [found.team1?.name, found.team2?.name].every((name) => [team1, team2].some((team) => sameName(team, name))) ? found : null;
  const gameNumber = Number(context.gameNumber) || 1;
  const bestOf = Number(series?.bestOf || context.seriesBestOf) || 1;
  const saved = new Map(matchHistory.map((item) => [item.id, item]));
  // Once the live map is saved it is in both places, so the live copy is the one that counts here.
  const played = (series?.games || []).filter((game) => Number(game.gameNumber) !== gameNumber && saved.has(game.completedMatchId));
  const flipped = Boolean(series) && !sameName(series.team1?.name, team1);

  const names = series?.veto?.selectedMaps?.length ? series.veto.selectedMaps.slice(0, bestOf) : [];
  const count = Math.max(bestOf, gameNumber);
  const maps = Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const game = played.find((item) => Number(item.gameNumber) === number);
    const plan = series?.veto?.sidePlan?.find((item) => Number(item.gameNumber) === number);
    const base = { gameNumber: number, map: number === gameNumber ? match.map : game?.map || names[index] || "", pickedBy: plan?.method === "coin-flip" ? "" : plan?.pickedByTeamName || "", ctStart: plan?.ctStartTeamName || "" };
    if (!game) return { ...base, status: number === gameNumber ? "live" : number < gameNumber ? "played" : "next" };
    const match1 = saved.get(game.completedMatchId);
    const away = !sameName(match1.team1Name, team1);
    const scores = away ? [match1.team2Score, match1.team1Score] : [match1.team1Score, match1.team2Score];
    return { ...base, status: "played", matchId: match1.id, scores: scores.map(Number), halves: halfScores(match1.match, away) };
  });

  const wins = [0, 1].map((side) => maps.filter((map) => map.scores && map.scores[side] > map.scores[1 - side]).length);
  // The live map must not help predict itself once it has been saved.
  const before = matchHistory.filter((item) => !(series?.games || []).some((game) => Number(game.gameNumber) === gameNumber && game.completedMatchId === item.id));
  const prediction = buildSeriesPrediction({ matchHistory: before, team1Name: team1, team2Name: team2, bestOf: count, maps: maps.map((map) => map.map || "TBD"), teamDatabase, playerDatabase, lineupProfiles });

  const players = {};
  for (const game of played) {
    const old = saved.get(game.completedMatchId).match;
    const rounds = (old?.rounds || []).filter((round) => round.winnerTeamId).length;
    for (const player of old?.players || []) {
      const team = old.teams.find((item) => item.id === player.teamId)?.name;
      const stats = buildPlayerStatsForSide(old, player, "all");
      const total = players[seriesPlayerKey(team, player.name)] ||= { kills: 0, assists: 0, deaths: 0, rounds: 0, damage: 0, kast: 0, rating: 0, maps: 0 };
      total.kills += Number(stats.totalKills) || 0;
      total.assists += Number(stats.totalAssists) || 0;
      total.deaths += Number(stats.totalDeaths) || 0;
      total.rounds += rounds;
      total.damage += (Number(player.adr) || 0) * rounds;
      total.kast += (Number(stats.kasPercentage) || 0) * rounds;
      total.rating += (Number(stats.playerRating) || 0) * rounds;
      total.maps += 1;
    }
  }

  return {
    teams: [team1, team2],
    bestOf,
    gameNumber,
    stage: series ? context.stageName || "" : "",
    tournamentName: series ? tournament.name || "" : "",
    flipped,
    wins,
    maps: maps.map((map, index) => ({ ...map, chance: prediction.mapPredictions[index]?.team1Probability ?? 0.5 })),
    ctRate: ctRoundRate(before, match.map),
    players,
  };
}

// Both chances for what the page shows right now.
export function liveChances(match, series, scores) {
  if (!series) return null;
  const sideOf = (number) => getCorrectedTeamSide(match, { number }, "team-1");
  const current = series.maps.find((map) => map.status === "live");
  if (!current) return null;
  const map = liveMapChance({ score1: scores[0], score2: scores[1], mapChance: current.chance, ctRate: series.ctRate, sideOf });
  const needed = Math.floor(series.bestOf / 2) + 1;
  const later = series.maps.filter((item) => item.gameNumber > series.gameNumber).map((item) => item.chance);
  return { map, series: seriesChance(series.wins[0], series.wins[1], needed, [map, ...later]), started: inProgress(match) };
}
