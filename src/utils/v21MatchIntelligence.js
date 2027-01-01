import { rankingTimestamp } from "./rankingTime.js";
import { calculateTeamElo, getExpectedWinProbability } from "./teamElo.js";
import { sortMatchesChronologically } from "./matchOrdering.js";
import { compareLineups } from "./lineupStrength.js";

export const V21_MAP_POOL = [
  "Ancient",
  "Anubis",
  "Cache",
  "Cobblestone",
  "Dust II",
  "Inferno",
  "Mirage",
  "Nuke",
  "Overpass",
  "Train",
  "Vertigo",
];

const MAP_STARTING_RATING = 50;
const MAP_EXPECTATION_SPREAD = 15;

const V21_FALLBACK_ACTIVE_POOL = [
  "Mirage",
  "Inferno",
  "Nuke",
  "Overpass",
  "Dust II",
  "Ancient",
  "Anubis",
];

export function getActiveMapPool(matchHistory = []) {
  const usage = new Map();
  matchHistory.forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const mapName = normalizeMap(match?.map || savedMatch?.map);
    if (!V21_MAP_POOL.includes(mapName)) return;
    usage.set(mapName, (usage.get(mapName) || 0) + 1);
  });

  const ordered = [...usage.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([mapName]) => mapName);
  V21_FALLBACK_ACTIVE_POOL.forEach((mapName) => {
    if (!ordered.includes(mapName)) ordered.push(mapName);
  });
  V21_MAP_POOL.forEach((mapName) => {
    if (!ordered.includes(mapName)) ordered.push(mapName);
  });
  return ordered.slice(0, 7);
}

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeMap(value) {
  const raw = normalize(value).replace(/^de_/, "").replace(/[\s_-]+/g, "");
  const aliases = {
    dust2: "Dust II",
    dustii: "Dust II",
    cbble: "Cobblestone",
    cobblestone: "Cobblestone",
  };
  if (aliases[raw]) return aliases[raw];
  const found = V21_MAP_POOL.find((map) => normalize(map).replace(/[\s_-]+/g, "") === raw);
  return found || String(value || "Unknown Map").replace(/^de_/i, "");
}

function scoreFor(savedMatch, completedMatch, index) {
  return Number(index === 0
    ? savedMatch?.team1Score ?? completedMatch?.team1Score ?? 0
    : savedMatch?.team2Score ?? completedMatch?.team2Score ?? 0) || 0;
}

function mapExpected(rating, opponentRating) {
  return 1 / (1 + Math.pow(10, (Number(opponentRating) - Number(rating)) / MAP_EXPECTATION_SPREAD));
}

function mapK(events) {
  if (events < 5) return 4.5;
  if (events < 15) return 3.25;
  return 2.25;
}

export function getMapRatingGrade(rating) {
  const value = Number(rating) || MAP_STARTING_RATING;
  if (value >= 70) return "S";
  if (value >= 62) return "A";
  if (value >= 55) return "B";
  if (value >= 47.5) return "C";
  if (value >= 40) return "D";
  return "F";
}

export function calculateMapTeamRatings(matchHistory = []) {
  const teams = new Map();

  function getTeam(name) {
    const key = normalize(name);
    if (!key) return null;
    if (!teams.has(key)) {
      teams.set(key, { name, maps: {} });
    }
    return teams.get(key);
  }

  function getMapEntry(team, mapName) {
    const name = normalizeMap(mapName);
    if (!team.maps[name]) {
      team.maps[name] = {
        name,
        rating: MAP_STARTING_RATING,
        peakRating: MAP_STARTING_RATING,
        lowRating: MAP_STARTING_RATING,
        events: 0,
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        roundsWon: 0,
        roundsLost: 0,
      };
    }
    return team.maps[name];
  }

  sortMatchesChronologically(matchHistory).forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    if (!match?.teams || match.teams.length < 2) return;

    const team1 = getTeam(match.teams[0]?.name || savedMatch?.team1Name);
    const team2 = getTeam(match.teams[1]?.name || savedMatch?.team2Name);
    if (!team1 || !team2) return;

    const mapName = normalizeMap(match.map || savedMatch?.map);
    const entry1 = getMapEntry(team1, mapName);
    const entry2 = getMapEntry(team2, mapName);
    const team1Score = scoreFor(savedMatch, match, 0);
    const team2Score = scoreFor(savedMatch, match, 1);

    entry1.matches += 1;
    entry2.matches += 1;
    entry1.roundsWon += team1Score;
    entry1.roundsLost += team2Score;
    entry2.roundsWon += team2Score;
    entry2.roundsLost += team1Score;

    let result1 = 0.5;
    if (team1Score > team2Score) {
      entry1.wins += 1;
      entry2.losses += 1;
      result1 = 1;
    } else if (team2Score > team1Score) {
      entry2.wins += 1;
      entry1.losses += 1;
      result1 = 0;
    } else {
      entry1.ties += 1;
      entry2.ties += 1;
    }

    const expected1 = mapExpected(entry1.rating, entry2.rating);
    const sharedK = (mapK(entry1.events) + mapK(entry2.events)) / 2;
    const roundDiff = Math.abs(team1Score - team2Score);
    const quality = 1 + Math.min(roundDiff / 16, 1) * 0.16;
    const change = sharedK * quality * (result1 - expected1);

    entry1.rating += change;
    entry2.rating -= change;
    entry1.events += 1;
    entry2.events += 1;
    entry1.peakRating = Math.max(entry1.peakRating, entry1.rating);
    entry2.peakRating = Math.max(entry2.peakRating, entry2.rating);
    entry1.lowRating = Math.min(entry1.lowRating, entry1.rating);
    entry2.lowRating = Math.min(entry2.lowRating, entry2.rating);
  });

  return Object.fromEntries(
    [...teams.entries()].map(([key, team]) => [
      key,
      {
        ...team,
        maps: Object.fromEntries(
          Object.entries(team.maps).map(([mapName, entry]) => {
            const rating = Number(entry.rating.toFixed(1));
            return [mapName, {
              ...entry,
              rating,
              peakRating: Math.round(entry.peakRating),
              lowRating: Math.round(entry.lowRating),
              grade: getMapRatingGrade(rating),
              winPercentage: entry.matches ? (entry.wins / entry.matches) * 100 : 0,
              roundDifference: entry.roundsWon - entry.roundsLost,
              provisional: entry.events < 5,
            }];
          })
        ),
      },
    ])
  );
}

export function getTeamMapPool(matchHistory, teamName) {
  const all = calculateMapTeamRatings(matchHistory);
  const team = all[normalize(teamName)] || { maps: {} };
  return V21_MAP_POOL.map((mapName) => team.maps[mapName] || {
    name: mapName,
    rating: MAP_STARTING_RATING,
    peakRating: MAP_STARTING_RATING,
    lowRating: MAP_STARTING_RATING,
    grade: "C",
    events: 0,
    matches: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    roundsWon: 0,
    roundsLost: 0,
    roundDifference: 0,
    winPercentage: 0,
    provisional: true,
  }).sort((a, b) => b.rating - a.rating || b.matches - a.matches || a.name.localeCompare(b.name));
}

function recentForm(matchHistory, teamName, limit = 5) {
  const key = normalize(teamName);
  const matches = sortMatchesChronologically(matchHistory).filter((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    return match?.teams?.some((team) => normalize(team.name) === key);
  }).slice(-limit);

  if (!matches.length) return 0.5;
  let points = 0;
  matches.forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const teamIndex = match.teams.findIndex((team) => normalize(team.name) === key);
    const score = scoreFor(savedMatch, match, teamIndex);
    const opponentScore = scoreFor(savedMatch, match, teamIndex === 0 ? 1 : 0);
    if (score > opponentScore) points += 1;
    else if (score === opponentScore) points += 0.5;
  });
  return points / matches.length;
}

function teamRating(matchHistory, teamName) {
  return calculateTeamElo(matchHistory).find((team) => normalize(team.name) === normalize(teamName))?.elo || 50;
}

function ratingForMap(mapRatings, teamName, mapName) {
  return mapRatings[normalize(teamName)]?.maps?.[normalizeMap(mapName)]?.rating || MAP_STARTING_RATING;
}

export function getMapWinProbability(matchHistory, team1Name, team2Name, mapName) {
  const overall1 = teamRating(matchHistory, team1Name);
  const overall2 = teamRating(matchHistory, team2Name);
  const mapRatings = calculateMapTeamRatings(matchHistory);
  const map1 = ratingForMap(mapRatings, team1Name, mapName);
  const map2 = ratingForMap(mapRatings, team2Name, mapName);
  const overallProbability = getExpectedWinProbability(overall1, overall2);
  const mapProbability = mapExpected(map1, map2);
  const form1 = recentForm(matchHistory, team1Name);
  const form2 = recentForm(matchHistory, team2Name);
  const formProbability = form1 + form2 === 0 ? 0.5 : form1 / (form1 + form2);
  const blended = overallProbability * 0.42 + mapProbability * 0.48 + formProbability * 0.10;
  return Math.min(0.95, Math.max(0.05, blended));
}

function likelyScore(bestOf, probabilities, initialWins1 = 0, initialWins2 = 0, startIndex = 0) {
  const needed = Math.floor(Number(bestOf || 3) / 2) + 1;
  const outcomes = new Map();

  function walk(index, wins1, wins2, chance) {
    if (wins1 >= needed || wins2 >= needed) {
      const key = `${wins1}-${wins2}`;
      outcomes.set(key, (outcomes.get(key) || 0) + chance);
      return;
    }
    const p = probabilities[index] ?? probabilities[probabilities.length - 1] ?? 0.5;
    walk(index + 1, wins1 + 1, wins2, chance * p);
    walk(index + 1, wins1, wins2 + 1, chance * (1 - p));
  }

  walk(startIndex, initialWins1, initialWins2, 1);
  return [...outcomes.entries()]
    .map(([score, probability]) => ({ score, probability }))
    .sort((a, b) => b.probability - a.probability)[0] || {
      score: `${initialWins1}-${initialWins2}`,
      probability: 1,
    };
}

// Fitted on Season 1 and 2 maps, each forecast only from the maps before it. Rerun
// scripts/score-forecasts.js before changing them.
export const FORECAST_WEIGHTS = Object.freeze({
  lineups: Object.freeze({ teamRating: 0.016, mapRating: 0.01, strength: 0.28, playerRating: 8 }),
  teamsOnly: Object.freeze({ teamRating: 0.051, mapRating: 0.042 }),
});

export function forecastProbability({ teamRating: rating, mapRating, lineups }) {
  const weights = lineups ? FORECAST_WEIGHTS.lineups : FORECAST_WEIGHTS.teamsOnly;
  const edge = rating * weights.teamRating + mapRating * weights.mapRating
    + (lineups ? lineups.strengthDifference * weights.strength + lineups.ratingDifference * weights.playerRating : 0);
  return Math.min(0.95, Math.max(0.05, 1 / (1 + Math.exp(-edge))));
}

export function buildSeriesPrediction({
  matchHistory = [],
  team1Name,
  team2Name,
  bestOf = 3,
  maps = [],
  currentTeam1Wins = 0,
  currentTeam2Wins = 0,
  startMapIndex = null,
  teamDatabase = [],
  playerDatabase = [],
  lineupProfiles = [],
  teamStrengths = null,
  playedMatch = null,
}) {
  const elo = calculateTeamElo(matchHistory);
  const ratingOf = (name) => elo.find((team) => normalize(team.name) === normalize(name))?.elo || 50;
  const overall1 = ratingOf(team1Name);
  const overall2 = ratingOf(team2Name);
  const mapRatings = calculateMapTeamRatings(matchHistory);
  const selectedMaps = maps.length ? maps.slice(0, bestOf) : Array.from({ length: bestOf }, (_, index) => `Map ${index + 1}`);
  const lineups = compareLineups({ team1Name, team2Name, matchHistory, teamDatabase, playerDatabase, profiles: lineupProfiles, teamStrengths, playedMatch });
  const probabilityFor = (mapDifference) => forecastProbability({ teamRating: overall1 - overall2, mapRating: mapDifference, lineups });
  const overallProbability = probabilityFor(0);
  const mapPredictions = selectedMaps.map((mapName) => {
    const knownMap = V21_MAP_POOL.includes(normalizeMap(mapName));
    const probability = probabilityFor(knownMap
      ? ratingForMap(mapRatings, team1Name, mapName) - ratingForMap(mapRatings, team2Name, mapName)
      : 0);
    const team1MapRating = knownMap ? ratingForMap(mapRatings, team1Name, mapName) : MAP_STARTING_RATING;
    const team2MapRating = knownMap ? ratingForMap(mapRatings, team2Name, mapName) : MAP_STARTING_RATING;
    return {
      map: mapName,
      team1Probability: probability,
      team2Probability: 1 - probability,
      team1MapRating,
      team2MapRating,
      team1Grade: getMapRatingGrade(team1MapRating),
      team2Grade: getMapRatingGrade(team2MapRating),
    };
  });

  const probabilities = mapPredictions.map((map) => map.team1Probability);
  const initialWins1 = Math.max(0, Number(currentTeam1Wins) || 0);
  const initialWins2 = Math.max(0, Number(currentTeam2Wins) || 0);
  const completedMaps = initialWins1 + initialWins2;
  const predictionStartIndex = startMapIndex === null
    ? completedMaps
    : Math.max(0, Number(startMapIndex) || 0);
  const mostLikely = likelyScore(
    bestOf,
    probabilities,
    initialWins1,
    initialWins2,
    predictionStartIndex
  );

  // Sum terminal outcome probabilities from the current series score.
  const needed = Math.floor(Number(bestOf || 3) / 2) + 1;
  let team1SeriesProbability = 0;
  function seriesWalk(index, wins1, wins2, chance) {
    if (wins1 >= needed) { team1SeriesProbability += chance; return; }
    if (wins2 >= needed) return;
    const p = probabilities[index] ?? overallProbability;
    seriesWalk(index + 1, wins1 + 1, wins2, chance * p);
    seriesWalk(index + 1, wins1, wins2 + 1, chance * (1 - p));
  }
  seriesWalk(predictionStartIndex, initialWins1, initialWins2, 1);

  const explanations = [];
  if (lineups && Math.abs(lineups.ratingDifference) >= 0.03) {
    const [better, worse] = [lineups.team1Rating, lineups.team2Rating].sort((a, b) => b - a);
    explanations.push(`${lineups.ratingDifference > 0 ? team1Name : team2Name}'s players have the better ratings so far (${better.toFixed(2)} vs ${worse.toFixed(2)}).`);
  }
  const ratingDiff = overall1 - overall2;
  if (Math.abs(ratingDiff) >= 8) {
    explanations.push(`${ratingDiff > 0 ? team1Name : team2Name} has the stronger overall team rating (${Math.max(overall1, overall2)} vs ${Math.min(overall1, overall2)}).`);
  } else {
    explanations.push(`The team ratings are close (${overall1} vs ${overall2}).`);
  }

  const knownMaps = mapPredictions.filter((map) => V21_MAP_POOL.includes(normalizeMap(map.map)));
  const strongerOn = (sign) => knownMaps.filter((map) => (map.team1MapRating - map.team2MapRating) * sign >= 4).map((map) => map.map);
  for (const [name, edges] of [[team1Name, strongerOn(1)], [team2Name, strongerOn(-1)]]) {
    if (edges.length) explanations.push(`${name} rates higher on ${edges.join(", ")}.`);
  }

  return {
    team1Name,
    team2Name,
    team1Rating: overall1,
    team2Rating: overall2,
    team1SeriesProbability,
    team2SeriesProbability: 1 - team1SeriesProbability,
    mapPredictions,
    mostLikelyScore: mostLikely.score,
    mostLikelyScoreProbability: mostLikely.probability,
    explanations: explanations.slice(0, 5),
  };
}

function stableUnitInterval(value) {
  // Deterministic pseudo-random value used only to break low-information veto ties.
  // This keeps a saved/previewed veto stable while preventing every unrated team
  // from defaulting to the first map in the active pool.
  let hash = 2166136261;
  const text = String(value || "");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function mapEvidence(matchHistory, teamName, mapName) {
  const mapRatings = calculateMapTeamRatings(matchHistory);
  return Number(mapRatings[normalize(teamName)]?.maps?.[normalizeMap(mapName)]?.matches || 0);
}

function bestMapForTeam(matchHistory, teamName, opponentName, available, preferHigh = true, seedKey = "", decisionIndex = 0) {
  const scored = available.map((map) => {
    const probability = getMapWinProbability(matchHistory, teamName, opponentName, map);
    const teamEvidence = mapEvidence(matchHistory, teamName, map);
    const opponentEvidence = mapEvidence(matchHistory, opponentName, map);
    const weakestEvidence = Math.min(teamEvidence, opponentEvidence);

    // With little/no map history, a calculated 50/50 is not meaningful enough to
    // dictate every BO1 veto. Add a small matchup-specific deterministic jitter.
    // It fades out quickly once both teams have real map samples.
    const uncertainty = weakestEvidence <= 0 ? 1 : weakestEvidence === 1 ? 0.65 : weakestEvidence <= 3 ? 0.35 : 0;
    const jitter = (stableUnitInterval(`${seedKey}|${decisionIndex}|${teamName}|${opponentName}|${map}`) - 0.5)
      * 0.18
      * uncertainty;

    return {
      map,
      probability,
      score: probability + jitter,
      evidence: teamEvidence + opponentEvidence,
    };
  });

  scored.sort((a, b) => {
    const scoreDifference = preferHigh ? b.score - a.score : a.score - b.score;
    if (Math.abs(scoreDifference) > 0.000001) return scoreDifference;
    // If two maps are still tied, prefer the one with more real evidence before
    // falling back to a deterministic matchup-specific order.
    if (b.evidence !== a.evidence) return b.evidence - a.evidence;
    return stableUnitInterval(`${seedKey}|tie|${decisionIndex}|${a.map}`)
      - stableUnitInterval(`${seedKey}|tie|${decisionIndex}|${b.map}`);
  });
  return scored[0]?.map || available[0];
}

export function buildAutomaticVeto({ matchHistory = [], team1, team2, bestOf = 3, mapPool = null, seedKey = "" }) {
  const team1Name = team1?.name || "Team 1";
  const team2Name = team2?.name || "Team 2";
  const sourcePool = Array.isArray(mapPool) && mapPool.length ? mapPool : getActiveMapPool(matchHistory);
  const target = Math.min(Number(bestOf) || 3, sourcePool.length);
  const available = [...new Set(sourcePool.map(normalizeMap))];
  const steps = [];
  let turn = 0;

  while (available.length > target) {
    const actor = turn % 2 === 0 ? team1 : team2;
    const actorName = actor?.name || (turn % 2 === 0 ? team1Name : team2Name);
    const opponentName = turn % 2 === 0 ? team2Name : team1Name;
    const ban = bestMapForTeam(matchHistory, actorName, opponentName, available, false, seedKey || `${team1Name}|${team2Name}`, turn);
    steps.push({ type: "ban", teamId: actor?.id || null, teamName: actorName, map: ban });
    available.splice(available.indexOf(ban), 1);
    turn += 1;
  }

  const remaining = [...available];
  const selectedMaps = [];
  if (target === 1) {
    selectedMaps.push(remaining[0]);
    steps.push({ type: "decider", teamId: null, teamName: "Decider", map: remaining[0] });
  } else {
    while (remaining.length > 1) {
      const actor = selectedMaps.length % 2 === 0 ? team1 : team2;
      const actorName = actor?.name || (selectedMaps.length % 2 === 0 ? team1Name : team2Name);
      const opponentName = selectedMaps.length % 2 === 0 ? team2Name : team1Name;
      const pick = bestMapForTeam(matchHistory, actorName, opponentName, remaining, true, seedKey || `${team1Name}|${team2Name}`, 100 + selectedMaps.length);
      selectedMaps.push(pick);
      steps.push({ type: "pick", teamId: actor?.id || null, teamName: actorName, map: pick });
      remaining.splice(remaining.indexOf(pick), 1);
    }
    selectedMaps.push(remaining[0]);
    steps.push({ type: "decider", teamId: null, teamName: "Decider", map: remaining[0] });
  }

  return {
    mode: "automatic",
    completed: true,
    selectedMaps,
    steps,
    generatedAt: new Date().toISOString(),
  };
}

export function buildManualVeto({ team1, team2, bestOf = 3, selectedMaps = [] }) {
  const target = Number(bestOf) || 3;
  const cleaned = selectedMaps.slice(0, target).map(normalizeMap);
  if (cleaned.length !== target || cleaned.some((map) => !V21_MAP_POOL.includes(map))) {
    throw new Error(`Choose ${target} valid maps before saving the manual veto.`);
  }
  if (new Set(cleaned).size !== cleaned.length) {
    throw new Error("Each map can only appear once in a series veto.");
  }

  const steps = cleaned.map((map, index) => {
    const isDecider = index === cleaned.length - 1 && cleaned.length > 1;
    const actor = index % 2 === 0 ? team1 : team2;
    return {
      type: isDecider ? "decider" : "pick",
      teamId: isDecider ? null : actor?.id || null,
      teamName: isDecider ? "Decider" : actor?.name || `Team ${index % 2 + 1}`,
      map,
    };
  });

  return {
    mode: "manual",
    completed: true,
    selectedMaps: cleaned,
    steps,
    generatedAt: new Date().toISOString(),
  };
}

function completedAtTimestamp(savedMatch) {
  const raw = savedMatch?.completedAt ?? savedMatch?.match?.completedAt ?? "";
  const timestamp = rankingTimestamp(raw);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function firstSeriesTimestamp(selectedSeries, matchHistory) {
  const ids = new Set((selectedSeries?.games || []).map((game) => game.completedMatchId).filter(Boolean));
  const timestamps = matchHistory
    .filter((savedMatch) => ids.has(savedMatch.id))
    .map(completedAtTimestamp)
    .filter((timestamp) => timestamp !== null);
  return timestamps.length ? Math.min(...timestamps) : null;
}

export function getPredictionHistoryForSeries(selectedSeries, matchHistory = []) {
  const seriesMatchIds = new Set(
    (selectedSeries?.games || []).map((game) => game.completedMatchId).filter(Boolean)
  );
  const cutoff = firstSeriesTimestamp(selectedSeries, matchHistory);
  if (cutoff === null) return matchHistory;

  // Reconstruct the exact pre-series history after Map 1 is saved. Dates in
  // Match History are locale strings, so compare parsed timestamps rather than
  // raw strings. Raw lexicographic comparison can discard unrelated old maps
  // (for example "8/9/..." sorts after "8/15/..." as text).
  return matchHistory.filter((savedMatch) => {
    if (seriesMatchIds.has(savedMatch.id)) return false;
    const timestamp = completedAtTimestamp(savedMatch);
    return timestamp === null || timestamp < cutoff;
  });
}

export function getSeriesUpsetScore(selectedSeries, matchHistory = [], displayedPrediction = null) {
  if (!selectedSeries?.winner?.name) return null;
  const history = getPredictionHistoryForSeries(selectedSeries, matchHistory);
  const maps = selectedSeries?.veto?.selectedMaps?.length
    ? selectedSeries.veto.selectedMaps
    : (selectedSeries.games || []).map((game) => game.map).filter(Boolean);
  // Score the same forecast the page shows, so the two never disagree.
  const prediction = displayedPrediction || buildSeriesPrediction({
    matchHistory: history,
    team1Name: selectedSeries.team1?.name,
    team2Name: selectedSeries.team2?.name,
    bestOf: selectedSeries.bestOf || 3,
    maps,
  });
  const winnerIsTeam1 = normalize(selectedSeries.winner.name) === normalize(selectedSeries.team1?.name);
  const winnerChance = winnerIsTeam1 ? prediction.team1SeriesProbability : prediction.team2SeriesProbability;
  const winnerWins = winnerIsTeam1 ? selectedSeries.team1SeriesWins : selectedSeries.team2SeriesWins;
  const loserWins = winnerIsTeam1 ? selectedSeries.team2SeriesWins : selectedSeries.team1SeriesWins;
  const sweepBonus = loserWins === 0 && (selectedSeries.bestOf || 3) > 1 ? 0.7 : 0;
  const surprise = Math.max(0, 0.5 - winnerChance) / 0.5;
  const score = Math.min(10, 3 + surprise * 6.3 + sweepBonus);
  const label = score >= 9 ? "Historic Upset" : score >= 8 ? "Major Upset" : score >= 6.5 ? "Upset" : score >= 5 ? "Minor Upset" : "Expected Result";
  return {
    score: Number(score.toFixed(1)),
    label,
    winnerChance,
    prediction,
    seriesScore: `${winnerWins}-${loserWins}`,
  };
}

export function getBiggestUpsets(matchHistory = []) {
  const teamRatings = calculateTeamElo(matchHistory);
  const winners = [];
  teamRatings.forEach((team) => {
    (team.ratingHistory || []).forEach((event) => {
      if (Number(event.result) !== 1 || Number(event.expectedWinProbability) >= 50) return;
      const chance = Number(event.expectedWinProbability) / 100;
      const surprise = Math.max(0, 0.5 - chance) / 0.5;
      const score = Math.min(10, 3 + surprise * 6.3 + (Number(event.qualityMultiplier || 1) - 1) * 1.5);
      winners.push({
        winner: team.name,
        opponent: event.opponent,
        score: Number(score.toFixed(1)),
        winChance: Number(event.expectedWinProbability),
        stage: event.stage,
        date: event.date,
        description: event.description,
        seriesKey: event.seriesKey,
      });
    });
  });

  const seen = new Set();
  return winners
    .sort((a, b) => b.score - a.score || a.winChance - b.winChance)
    .filter((entry) => {
      const key = `${entry.seriesKey || entry.date || entry.description}::${normalize(entry.winner)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
