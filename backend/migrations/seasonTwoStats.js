import { SEASON_TWO_DECIDED_KILLS } from "./seasonTwoDecidedKills.js";

// Season 2 maps were parsed with a five second trade window at 2x/3x speed and
// counted kills made after the round was decided towards clutches. Everything
// needed to apply today's parser rules is stored in the saved kill feed.
export const SEASON_TWO_ID = "bb3dc2d2-6690-4668-9b98-5f4d8b46b490";
export const SEASON_TWO_STATS_MARKER = "seasonTwoStats261220";
const BASE_TRADE_WINDOW_SECONDS = 4;

const seconds = (time) => {
  const parts = /^(\d+):(\d+):(\d+)$/.exec(time || "");
  return parts ? Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) : null;
};

// Breakthrough started at 2x before the speed was saved; all other maps without
// a saved speed ran at 3x. Both were confirmed from the original server logs.
export function savedMatchTimescale(savedMatch) {
  return Number(savedMatch?.match?.hostTimescale) ||
    (savedMatch?.tournamentName === "CS Legacy Breakthrough" ? 2 : 3);
}

function decidedKillCount(round, exact) {
  const feed = round.killFeed || [];
  if (Number.isInteger(round.killsBeforeDecision)) return round.killsBeforeDecision;
  if (Number.isInteger(exact)) return exact;
  const defused = round.bomb?.defused ? seconds(round.bomb.defuseTime) : null;
  if (defused === null) return feed.length;
  const late = feed.findIndex((kill) => seconds(kill.time) > defused);
  return late < 0 ? feed.length : late;
}

// Mirrors the trade, KAST and clutch rules in shared/statEngine/csgoLogParser.js.
// Until v26.12.31 one kill could only trade the latest teammate, not two.
export function replaySavedMatch(match, tradeWindow, decidedKills = {}, tradeEveryDeath = true) {
  const teamOf = new Map(match.players.map((player) => [player.id, player.teamId]));
  const teams = [...new Set(teamOf.values())];
  const totals = Object.fromEntries(match.players.map((player) => [player.id, {
    tradeKills: 0, tradedDeaths: 0, kastRounds: 0, ct: 0, t: 0, clutchDetails: [],
  }]));
  const rounds = match.rounds.map((round) => {
    const alive = Object.fromEntries(teams.map((team) => [team, new Set(
      match.players.filter((player) => player.teamId === team).map((player) => player.id)
    )]));
    const decidedAt = decidedKillCount(round, decidedKills[round.number]);
    const recent = [], traded = new Set(), trades = [], attempts = {};
    (round.killFeed || []).forEach((kill, index) => {
      const killerTeam = teamOf.get(kill.killerId), victimTeam = teamOf.get(kill.victimId);
      const time = seconds(kill.time);
      trades[index] = false;
      if (killerTeam && victimTeam && killerTeam !== victimTeam) {
        const avenged = recent.filter((item) =>
          item.killerId === kill.victimId && teamOf.get(item.victimId) === killerTeam)
          .slice(tradeEveryDeath ? 0 : -1)
          .filter((item) => !(time !== null && item.time !== null && time - item.time > tradeWindow));
        if (avenged.length) {
          trades[index] = true;
          totals[kill.killerId].tradeKills += 1;
          for (const { victimId } of avenged) {
            if (traded.has(victimId)) continue;
            traded.add(victimId);
            totals[victimId].tradedDeaths += 1;
          }
        }
        recent.push({ killerId: kill.killerId, victimId: kill.victimId, time });
      }
      if (!victimTeam || index >= decidedAt) return;
      alive[victimTeam].delete(kill.victimId);
      for (const team of teams) {
        const opponents = alive[teams.find((other) => other !== team)]?.size || 0;
        if (alive[team].size === 1 && opponents > 0 && !attempts[team]) {
          attempts[team] = { playerId: [...alive[team]][0], opponents };
        }
      }
    });
    let clutch = null;
    for (const team of teams) {
      const attempt = attempts[team];
      if (!attempt) continue;
      const won = round.winnerTeamId === team && alive[team].has(attempt.playerId);
      totals[attempt.playerId].clutchDetails.push({ round: round.number, opponents: attempt.opponents, won });
      if (won) clutch = {
        playerId: attempt.playerId,
        playerName: match.players.find((player) => player.id === attempt.playerId)?.name || attempt.playerId,
        opponents: attempt.opponents, won: true,
      };
    }
    for (const player of match.players) {
      const stats = round.playerRoundStats?.[player.id];
      if (!stats) continue;
      if (stats.kills > 0 || stats.assists > 0 || stats.deaths === 0 || traded.has(player.id)) {
        totals[player.id].kastRounds += 1;
        const playedSide = stats.side || round.teamSides?.[player.teamId];
        if (playedSide === "CT") totals[player.id].ct += 1;
        else if (playedSide === "TERRORIST") totals[player.id].t += 1;
      }
    }
    return { trades, traded, clutch, decidedAt };
  });
  return { totals, rounds };
}

function matchesStored(match, tradeWindow, tradeEveryDeath) {
  const { totals } = replaySavedMatch(match, tradeWindow, {}, tradeEveryDeath);
  return match.players.every(({ id, advancedStats: stats }) =>
    totals[id].kastRounds === stats.kastRounds && totals[id].tradeKills === stats.tradeKills &&
    totals[id].tradedDeaths === stats.tradedDeaths);
}

export function recalculateSavedMatch(savedMatch, decidedKills = SEASON_TWO_DECIDED_KILLS[savedMatch?.id]) {
  const match = savedMatch?.match;
  const storedWindow = Number(match?.logTracking?.tradeWindowSeconds);
  if (!storedWindow || !match.players?.length || !match.rounds?.length) return { status: "unsupported" };
  if (match.players.some((player) => player.advancedStats?.source !== "csgo-log")) return { status: "unsupported" };

  // Only touch a map whose stored numbers can be reproduced exactly first.
  if (![false, true].some((everyDeath) => matchesStored(match, storedWindow, everyDeath))) return { status: "not-reproducible" };

  const timescale = savedMatchTimescale(savedMatch);
  const tradeWindowSeconds = BASE_TRADE_WINDOW_SECONDS / timescale;
  const { totals, rounds } = replaySavedMatch(match, tradeWindowSeconds, decidedKills);
  const percent = (part, whole) => (whole ? (part / whole) * 100 : 0);
  const side = (stats, kastRounds) => stats && { ...stats, kastRounds, kastPercentage: percent(kastRounds, stats.rounds) };
  const next = {
    ...match,
    players: match.players.map((player) => {
      const stats = player.advancedStats, total = totals[player.id];
      return { ...player, advancedStats: {
        ...stats,
        kastRounds: total.kastRounds,
        kastPercentage: percent(total.kastRounds, stats.roundsPlayed),
        tradeKills: total.tradeKills,
        tradedDeaths: total.tradedDeaths,
        clutchAttempts: total.clutchDetails.length,
        clutchesWon: total.clutchDetails.filter((item) => item.won).length,
        clutchDetails: total.clutchDetails,
        ct: side(stats.ct, total.ct),
        t: side(stats.t, total.t),
      } };
    }),
    rounds: match.rounds.map((round, index) => ({
      ...round,
      clutch: rounds[index].clutch,
      killsBeforeDecision: rounds[index].decidedAt,
      killFeed: (round.killFeed || []).map((kill, i) => ({ ...kill, trade: rounds[index].trades[i] })),
      playerRoundStats: Object.fromEntries(Object.entries(round.playerRoundStats || {}).map(([id, stats]) =>
        [id, { ...stats, wasTraded: rounds[index].traded.has(id) }])),
    })),
    logTracking: { ...match.logTracking, tradeWindowSeconds, baseTradeWindowSeconds: BASE_TRADE_WINDOW_SECONDS, hostTimescale: timescale },
  };
  return { status: "recalculated", savedMatch: { ...savedMatch, match: next } };
}
