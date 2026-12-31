const TIER_STRENGTH = Object.freeze({
  Elite: 96,
  Expert: 94,
  VeryHard: 89,
  Hard: 84,
  Tough: 79,
});

// Ten average maps are added to every player, so a few hot or cold maps do not decide a forecast.
const SETTLING_MAPS = 10;

const norm = (value) => String(value || "").trim().toLowerCase();
const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function playerRatings(matchHistory) {
  const totals = new Map();
  for (const savedMatch of matchHistory || []) {
    if (savedMatch?.testMode) continue;
    for (const player of (savedMatch?.match || savedMatch)?.players || []) {
      const rating = player.advancedStats?.rating3?.rating;
      if (!Number.isFinite(rating)) continue;
      const entry = totals.get(norm(player.name)) || { sum: 0, maps: 0 };
      totals.set(norm(player.name), { sum: entry.sum + rating, maps: entry.maps + 1 });
    }
  }
  return totals;
}

// The players who played, for a saved match. Otherwise the team's current roster.
function lineupFor(teamName, playedMatch, teamDatabase, playerDatabase) {
  const played = (playedMatch?.teams || []).find((team) => norm(team?.name) === norm(teamName));
  const players = played ? (playedMatch.players || []).filter((player) => player.teamId === played.id) : [];
  if (players.length) return players;
  const team = (teamDatabase || []).find((candidate) => norm(candidate?.name) === norm(teamName));
  return team ? (playerDatabase || []).filter((player) => player.teamId === team.id && player.active !== false) : [];
}

// How two lineups compare: the strength each player was set to, and how each has played so far.
// A saved match uses the settings recorded with it, so later changes do not move old forecasts.
export function compareLineups({
  team1Name,
  team2Name,
  matchHistory = [],
  teamDatabase = [],
  playerDatabase = [],
  profiles = [],
  playedMatch = null,
}) {
  const tiers = new Map(profiles.map((profile) => [norm(profile.name), profile.tier]));
  const recorded = playedMatch?.botProfileSnapshot?.profiles || {};
  const ratings = playerRatings(matchHistory);
  const [team1, team2] = [team1Name, team2Name].map((name) => {
    const players = lineupFor(name, playedMatch, teamDatabase, playerDatabase);
    const strengths = players.map((player) =>
      TIER_STRENGTH[recorded[norm(player.name)]?.tier || player.botTier || tiers.get(norm(player.name))]).filter(Number.isFinite);
    const results = players.map((player) => {
      const { sum = 0, maps = 0 } = ratings.get(norm(player.name)) || {};
      return (sum + SETTLING_MAPS) / (maps + SETTLING_MAPS);
    });
    return { strength: strengths.length ? average(strengths) : null, rating: results.length ? average(results) : null };
  });
  if (team1.strength === null || team2.strength === null) return null;
  return {
    strengthDifference: team1.strength - team2.strength,
    ratingDifference: team1.rating - team2.rating,
    team1Rating: team1.rating,
    team2Rating: team2.rating,
  };
}
