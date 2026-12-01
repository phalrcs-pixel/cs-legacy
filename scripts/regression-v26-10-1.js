import { resolveSeriesGameMatch } from "../src/utils/seriesMatchResolver.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function savedMatch({ id, tournamentId, tournamentName, seriesId, gameNumber, roundName, map, team1, team2, score1, score2 }) {
  return {
    id,
    tournamentId,
    tournamentName,
    tournamentRound: roundName,
    map,
    team1Name: team1,
    team2Name: team2,
    team1Score: score1,
    team2Score: score2,
    tournamentMatch: {
      matchId: seriesId,
      gameNumber,
      stageName: roundName,
      stageType: "bracket",
    },
    match: {
      matchName: `${tournamentName} - ${roundName} - ${team1} vs ${team2} - Map ${gameNumber}`,
      map,
      teams: [
        { id: "team-1", name: team1 },
        { id: "team-2", name: team2 },
      ],
      rounds: [],
    },
  };
}

const reusedSeriesId = "group-playoff-round-2-match-1";
const heritageSeries = {
  id: reusedSeriesId,
  tournamentId: "heritage-cup",
  tournamentName: "Legacy Heritage Cup",
  roundName: "Semifinals",
  team1: { name: "Virtus.pro 2014" },
  team2: { name: "Luminosity 2016" },
};
const heritageMap1 = {
  gameNumber: 1,
  map: "Anubis",
  team1Score: 14,
  team2Score: 16,
  completedMatchId: "heritage-map-1",
};

const wrongOlderTournament = savedMatch({
  id: "challengers-map-1",
  tournamentId: "challengers-s1",
  tournamentName: "Challengers Summit Season 1",
  seriesId: reusedSeriesId,
  gameNumber: 1,
  roundName: "Semifinals",
  map: "Inferno",
  team1: "FURIA 2026",
  team2: "MOUZ 2024",
  score1: 16,
  score2: 5,
});
const correctHeritageMap = savedMatch({
  id: "heritage-map-1",
  tournamentId: "heritage-cup",
  tournamentName: "Legacy Heritage Cup",
  seriesId: reusedSeriesId,
  gameNumber: 1,
  roundName: "Semifinals",
  map: "Anubis",
  team1: "Virtus.pro 2014",
  team2: "Luminosity 2016",
  score1: 14,
  score2: 16,
});

// Put the wrong tournament first to reproduce the production failure caused by
// reusable bracket ids plus database row ordering after restore/bootstrap.
const resolved = resolveSeriesGameMatch(
  [wrongOlderTournament, correctHeritageMap],
  heritageSeries,
  heritageMap1
);
assert(resolved?.id === "heritage-map-1", "Series map resolver must not cross-link the same bracket slot from another tournament.");

// Keep the v19.3 wrong-id recovery behavior: if the canonical completedMatchId
// is absent, matching tournament/teams/map/round metadata can still reconnect it.
const wrongIdButCorrectMap = { ...correctHeritageMap, id: "live-session-alias" };
const recovered = resolveSeriesGameMatch([wrongIdButCorrectMap], heritageSeries, heritageMap1);
assert(recovered?.id === "live-session-alias", "Metadata fallback must still recover a correct map stored under a non-canonical id.");

// Even without tournamentId on an older selected-series object, team/map/round
// identity must prevent cross-tournament bracket-id collisions.
const legacySeriesWithoutTournamentId = { ...heritageSeries };
delete legacySeriesWithoutTournamentId.tournamentId;
const legacyResolved = resolveSeriesGameMatch(
  [wrongOlderTournament, correctHeritageMap],
  legacySeriesWithoutTournamentId,
  heritageMap1
);
assert(legacyResolved?.id === "heritage-map-1", "Legacy series objects must be protected by team/map/round identity when tournamentId is unavailable.");

console.log("v26.10.1 regression checks passed");
console.log("✓ reusable bracket ids cannot cross-link different tournaments");
console.log("✓ historical series map clicks resolve the intended saved map");
console.log("✓ wrong-id durable-match fallback remains supported");
