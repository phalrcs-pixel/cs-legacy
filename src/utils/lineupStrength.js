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

function strengthOf(players, recorded, tiers) {
  const strengths = players.map((player) =>
    TIER_STRENGTH[recorded[norm(player.name)]?.tier || player.botTier || tiers.get(norm(player.name))]).filter(Number.isFinite);
  return strengths.length ? average(strengths) : null;
}

const tiersByName = (profiles) => new Map((profiles || []).map((profile) => [norm(profile.name), profile.tier]));

// Visitors never get a bot's difficulty, only how whole lineups compare. Each value counts from the
// average team, so forecasts on the public pages match Admin.
export function publicTeamStrengths(teamDatabase, playerDatabase, profiles) {
  const tiers = tiersByName(profiles);
  const strengths = (teamDatabase || [])
    .map((team) => ({ name: team.name, strength: strengthOf(lineupFor(team.name, null, [team], playerDatabase), {}, tiers) }))
    .filter((team) => team.strength !== null);
  const middle = strengths.length ? average(strengths.map((team) => team.strength)) : 0;
  return strengths.map((team) => ({ name: team.name, strength: team.strength - middle }));
}

// How much stronger the first team's lineup was set than the second's, in one saved match.
export function publicMatchStrength(match, profiles) {
  const tiers = tiersByName(profiles);
  const [first, second] = [0, 1].map((side) => match?.teams?.[side]
    ? strengthOf((match.players || []).filter((player) => player.teamId === match.teams[side].id), match.botProfileSnapshot?.profiles || {}, tiers)
    : null);
  return first === null || second === null ? null : first - second;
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
  teamStrengths = null,
}) {
  const tiers = tiersByName(profiles);
  const shared = new Map((teamStrengths || []).map((team) => [norm(team.name), team.strength]));
  const sides = [team1Name, team2Name].map((name) => (playedMatch?.teams || []).findIndex((team) => norm(team?.name) === norm(name)));
  const played = Number.isFinite(playedMatch?.lineupStrength) && sides[0] + sides[1] === 1 && sides[0] >= 0 && sides[1] >= 0;
  const recorded = playedMatch?.botProfileSnapshot?.profiles || {};
  const ratings = playerRatings(matchHistory);
  const [team1, team2] = [team1Name, team2Name].map((name) => {
    const players = lineupFor(name, playedMatch, teamDatabase, playerDatabase);
    const results = players.map((player) => {
      const { sum = 0, maps = 0 } = ratings.get(norm(player.name)) || {};
      return (sum + SETTLING_MAPS) / (maps + SETTLING_MAPS);
    });
    const strength = teamStrengths ? shared.get(norm(name)) ?? null : strengthOf(players, recorded, tiers);
    return { strength, rating: results.length ? average(results) : null };
  });
  if (!played && (team1.strength === null || team2.strength === null)) return null;
  return {
    strengthDifference: played ? (sides[0] === 0 ? 1 : -1) * playedMatch.lineupStrength : team1.strength - team2.strength,
    ratingDifference: team1.rating - team2.rating,
    team1Rating: team1.rating,
    team2Rating: team2.rating,
  };
}
