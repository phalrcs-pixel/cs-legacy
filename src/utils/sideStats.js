import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "./playerStats.js";

export const SIDE_FILTERS = ["all", "ct", "t"];

export function normalizeSideFilter(value) {
  return SIDE_FILTERS.includes(value) ? value : "all";
}

export function oppositeSide(side) {
  if (side === "CT") return "TERRORIST";
  if (side === "TERRORIST") return "CT";
  return "";
}

// This runs for every round of every map, so it makes one pass without sorting or copying the rounds.
function getFirstKnownTeamSides(match) {
  let first = null;
  let firstNumber = Infinity;
  for (const round of match?.rounds || []) {
    const number = Number(round?.number || 0);
    if (first && number >= firstNumber) continue;
    const sides = round?.teamSides;
    if (!sides) continue;
    for (const teamId in sides) {
      if (sides[teamId] !== "CT" && sides[teamId] !== "TERRORIST") continue;
      first = sides;
      firstNumber = number;
      break;
    }
  }
  if (!first) return {};

  const known = Object.keys(first).filter((teamId) => first[teamId] === "CT" || first[teamId] === "TERRORIST");
  const teams = match?.teams || [];
  if (known.length !== 1 || teams.length !== 2) return first;
  const other = teams.find((team) => team.id !== known[0]);
  return other?.id ? { ...first, [other.id]: oppositeSide(first[known[0]]) } : first;
}

/**
 * The Source log emits team-switch messages after Round_End and before the
 * next Round_Start. Older tracker builds attached those switch messages to
 * the round that had just ended, which made round 15 look like the first
 * second-half round. Regulation sides are deterministic, so use the starting
 * assignment to repair that historical off-by-one issue for display/stats.
 *
 * Regulation: R1-R15 first-half sides, R16-R30 switched sides.
 * MR3 overtime: three rounds per side, starting with the second-half side. Teams
 * swap at the middle of each overtime but not between overtimes.
 */
export function getCorrectedTeamSide(match, round, teamId) {
  const roundNumber = Number(round?.number) || 0;
  const startingSides = getFirstKnownTeamSides(match);
  const startingSide = startingSides?.[teamId] || "";

  if (startingSide && roundNumber >= 1 && roundNumber <= 15) {
    return startingSide;
  }

  if (startingSide && roundNumber >= 16 && roundNumber <= 30) {
    return oppositeSide(startingSide);
  }

  if (startingSide && roundNumber >= 31) {
    const overtimeHalf = Math.floor((roundNumber - 31) / 3);
    return [0, 3].includes(overtimeHalf % 4)
      ? oppositeSide(startingSide)
      : startingSide;
  }

  return round?.teamSides?.[teamId] || "";
}

export function getCorrectedWinnerSide(match, round) {
  if (!round?.winnerTeamId) return round?.winnerSide || "";
  return (
    getCorrectedTeamSide(match, round, round.winnerTeamId) ||
    round?.winnerSide ||
    ""
  );
}

function makeEmptyRawStats() {
  return {
    totalKills: 0,
    totalAssists: 0,
    totalDeaths: 0,
    kasRounds: 0,
    twoKillRounds: 0,
    threeKillRounds: 0,
    fourKillRounds: 0,
    fiveKillRounds: 0,
    roundsPlayed: 0,
    openingKills: 0,
    openingDeaths: 0,
    openingRoundWins: 0,
    openingSuccessPercentage: 0,
    openingRoundWinPercentage: 0,
    tradeKills: 0,
    tradedDeaths: 0,
    clutchAttempts: 0,
    clutchesWon: 0,
    weaponKills: {},
    clutchDetails: [],
    bombPlants: 0,
    bombDefuses: 0,
    isLogTracked: false,
    rating3: null,
  };
}

function sideNameForFilter(filter) {
  if (filter === "ct") return "CT";
  if (filter === "t") return "TERRORIST";
  return "";
}

function buildFallbackSplitStats(player, filter) {
  const advanced = player?.advancedStats || {};
  const split = filter === "ct" ? advanced.ct : advanced.t;
  if (!split) return null;

  const raw = makeEmptyRawStats();
  raw.totalKills = Number(split.kills) || 0;
  raw.totalAssists = Number(split.assists) || 0;
  raw.totalDeaths = Number(split.deaths) || 0;
  raw.roundsPlayed = Number(split.rounds) || 0;
  raw.kasRounds = Number(split.kastRounds) || 0;
  raw.isLogTracked = advanced.source === "csgo-log";
  raw.rating3 = advanced.rating3?.[filter] ?? null;

  const adr = Number(split.adr) || (
    raw.roundsPlayed > 0 ? (Number(split.damage) || 0) / raw.roundsPlayed : 0
  );

  return finalizePlayerStats(raw, adr, raw.roundsPlayed > 0 ? 1 : 0);
}

export function buildPlayerStatsForSide(match, player, sideFilter = "all") {
  const filter = normalizeSideFilter(sideFilter);

  if (filter === "all") {
    const raw = calculatePlayerStats(match, player);
    const finalized = finalizePlayerStats(raw, Number(player?.adr) || 0, 1);
    const correctedCt = buildPlayerStatsForSide(match, player, "ct");
    const correctedT = buildPlayerStatsForSide(match, player, "t");

    return {
      ...finalized,
      ctSplit: correctedCt.ctSplit,
      tSplit: correctedT.tSplit,
    };
  }

  const targetSide = sideNameForFilter(filter);

  const summarized = match?.archiveCompact ? match.archiveSummary?.sides?.[player?.id]?.[filter] : null;
  if (summarized) return structuredClone(summarized);

  // Hosted Admin bootstrap intentionally omits per-round kill feeds and
  // per-round damage rows from historical matches. For those compact archive
  // objects, use the durable aggregate CT/T split stored on each player
  // instead of treating omitted detail as zero damage/trades.
  if (match?.archiveCompact && player?.advancedStats?.source === "csgo-log") {
    const fallback = buildFallbackSplitStats(player, filter);
    if (fallback) {
      const split = filter === "ct" ? player.advancedStats?.ct : player.advancedStats?.t;
      const selectedSplit = split ? {
        kills: Number(split.kills) || 0,
        assists: Number(split.assists) || 0,
        deaths: Number(split.deaths) || 0,
        damage: Number(split.damage) || 0,
        rounds: Number(split.rounds) || 0,
        kastRounds: Number(split.kastRounds) || 0,
        adr: Number(split.adr) || 0,
        kastPercentage: Number(split.kastPercentage) || 0,
      } : null;
      return {
        ...fallback,
        ctSplit: filter === "ct" ? selectedSplit : null,
        tSplit: filter === "t" ? selectedSplit : null,
        selectedSide: targetSide,
        selectedDamage: Number(split?.damage) || 0,
      };
    }
  }

  const raw = makeEmptyRawStats();
  let totalDamage = 0;
  let usableRoundStats = 0;
  let previousKills = 0;
  let previousAssists = 0;
  let previousDeaths = 0;

  const rounds = [...(match?.rounds || [])].sort(
    (a, b) => Number(a?.number || 0) - Number(b?.number || 0)
  );

  const teamByPlayer = new Map((match?.players || []).map((item) => [item.id, item.teamId]));
  const clutchByRound = new Map(
    (player?.advancedStats?.clutchDetails || []).map((detail) => [Number(detail.round), detail])
  );
  const matchFinished = Boolean(match?.logTracking?.gameOver) || Boolean(match?.archiveCompact);

  rounds.forEach((round) => {
    // A finished log can end with an opened round that was never played.
    if (matchFinished && !round?.winnerTeamId) return;
    const cumulative = round?.playerStats?.[player.id];
    const perRound = round?.playerRoundStats?.[player.id];

    let roundKills = 0;
    let roundAssists = 0;
    let roundDeaths = 0;

    if (perRound) {
      usableRoundStats += 1;
      roundKills = Number(perRound.kills) || 0;
      roundAssists = Number(perRound.assists) || 0;
      roundDeaths = Number(perRound.deaths) || 0;
    } else if (cumulative) {
      const cumulativeKills = Number(cumulative.kills) || 0;
      const cumulativeAssists = Number(cumulative.assists) || 0;
      const cumulativeDeaths = Number(cumulative.deaths) || 0;
      roundKills = cumulativeKills - previousKills;
      roundAssists = cumulativeAssists - previousAssists;
      roundDeaths = cumulativeDeaths - previousDeaths;
    }

    if (cumulative) {
      previousKills = Number(cumulative.kills) || 0;
      previousAssists = Number(cumulative.assists) || 0;
      previousDeaths = Number(cumulative.deaths) || 0;
    }

    const side = getCorrectedTeamSide(match, round, player.teamId);
    if (side !== targetSide) return;

    raw.roundsPlayed += 1;
    raw.totalKills += roundKills;
    raw.totalAssists += roundAssists;
    raw.totalDeaths += roundDeaths;

    const roundDamage = Number(perRound?.damage) || 0;
    totalDamage += roundDamage;

    const earnedKast =
      roundKills > 0 ||
      roundAssists > 0 ||
      roundDeaths === 0 ||
      Boolean(perRound?.wasTraded);
    if (earnedKast) raw.kasRounds += 1;

    if (roundKills === 2) raw.twoKillRounds += 1;
    else if (roundKills === 3) raw.threeKillRounds += 1;
    else if (roundKills === 4) raw.fourKillRounds += 1;
    else if (roundKills >= 5) raw.fiveKillRounds += 1;

    if (round?.openingKill?.killerId === player.id) {
      raw.openingKills += 1;
      if (round.winnerTeamId === player.teamId) raw.openingRoundWins += 1;
    }
    if (round?.openingKill?.victimId === player.id) raw.openingDeaths += 1;

    (round?.killFeed || []).forEach((kill) => {
      if (kill.killerId === player.id && teamByPlayer.get(kill.victimId) !== player.teamId) {
        if (kill.trade) raw.tradeKills += 1;
        const weapon = kill.weapon || "unknown";
        raw.weaponKills[weapon] = (raw.weaponKills[weapon] || 0) + 1;
      }
    });

    if (perRound?.wasTraded) raw.tradedDeaths += 1;

    // round.clutch only records clutches that were won. The player's own list
    // also has the lost attempts.
    const clutch = clutchByRound.get(Number(round.number)) ||
      (round?.clutch?.playerId === player.id ? round.clutch : null);
    if (clutch) {
      raw.clutchAttempts += 1;
      if (clutch.won) raw.clutchesWon += 1;
      raw.clutchDetails.push({
        round: round.number,
        opponents: Number(clutch.opponents) || 1,
        won: Boolean(clutch.won),
      });
    }

    if (round?.bomb?.planterId === player.id) raw.bombPlants += 1;
    if (round?.bomb?.defuserId === player.id) raw.bombDefuses += 1;
  });

  if (raw.roundsPlayed === 0) {
    return buildFallbackSplitStats(player, filter) ||
      finalizePlayerStats(raw, 0, 0);
  }

  const openingDuels = raw.openingKills + raw.openingDeaths;
  raw.openingSuccessPercentage =
    openingDuels > 0 ? (raw.openingKills / openingDuels) * 100 : 0;
  raw.openingRoundWinPercentage =
    raw.openingKills > 0
      ? (raw.openingRoundWins / raw.openingKills) * 100
      : 0;
  raw.isLogTracked =
    usableRoundStats > 0 || player?.advancedStats?.source === "csgo-log";

  const averageAdr = raw.roundsPlayed > 0
    ? totalDamage / raw.roundsPlayed
    : 0;
  raw.rating3 = player?.advancedStats?.rating3?.[filter] ?? null;
  const finalized = finalizePlayerStats(raw, averageAdr, 1);

  const selectedSplit = {
    kills: raw.totalKills,
    assists: raw.totalAssists,
    deaths: raw.totalDeaths,
    damage: totalDamage,
    rounds: raw.roundsPlayed,
    kastRounds: raw.kasRounds,
    adr: averageAdr,
    kastPercentage:
      raw.roundsPlayed > 0 ? (raw.kasRounds / raw.roundsPlayed) * 100 : 0,
  };

  return {
    ...finalized,
    ctSplit: filter === "ct" ? selectedSplit : null,
    tSplit: filter === "t" ? selectedSplit : null,
    selectedSide: targetSide,
    selectedDamage: totalDamage,
  };
}

// Stored CT/T splits from older companion builds put round 15 on the wrong side.
// Always derive them from the rounds, and only trust the stored split when a
// match has no per-round player rows at all.
export function getCorrectedSideSplits(match, player) {
  const stored = { ct: player?.advancedStats?.ct || null, t: player?.advancedStats?.t || null };
  const hasRoundRows = match?.archiveCompact
    ? Boolean(match.archiveSummary?.sides?.[player?.id])
    : (match?.rounds || []).some((round) => round?.playerRoundStats?.[player?.id]);
  if (!hasRoundRows) return stored;
  return {
    ct: buildPlayerStatsForSide(match, player, "ct").ctSplit,
    t: buildPlayerStatsForSide(match, player, "t").tSplit,
  };
}

export function getSideFilterLabel(filter) {
  if (filter === "ct") return "CT";
  if (filter === "t") return "T";
  return "Both";
}
