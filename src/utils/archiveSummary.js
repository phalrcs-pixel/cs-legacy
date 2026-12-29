import { buildPlayerStatsForSide } from "./sideStats.js";
import { calculatePlayerRoundSwing, historicalCtRoundRate } from "./matchSwing.js";

// Admin receives historical matches without kill feeds or per-round player rows.
// This summary is calculated from the full record with the same functions the
// public site uses, so both sites show identical numbers for the same match.
export function buildArchiveSummary(match) {
  const sides = {};
  (match?.players || []).forEach((player) => {
    sides[player.id] = {
      ct: buildPlayerStatsForSide(match, player, "ct"),
      t: buildPlayerStatsForSide(match, player, "t"),
    };
  });

  const duels = [];
  (match?.rounds || []).forEach((round) => {
    (round?.killFeed || []).forEach((kill) => {
      if (!kill?.killerId || !kill?.victimId) return;
      const flags = (kill.opening ? 1 : 0) | (kill.headshot ? 2 : 0) | (kill.trade ? 4 : 0);
      duels.push([kill.killerId, kill.victimId, kill.weapon || "unknown", flags]);
    });
  });

  return { sides, duels };
}

export function buildArchiveSwing(match, ctRoundRate) {
  if (!match?.rounds?.some((round) => round?.winnerTeamId)) return null;
  const swing = calculatePlayerRoundSwing(match, { ctRoundRate });
  return {
    roundsPlayed: swing.roundsPlayed,
    players: swing.players.map((player) => ({ playerId: player.playerId, totalSwing: player.totalSwing })),
  };
}

export function archiveCtRoundRate(matchHistory, match) {
  return historicalCtRoundRate(matchHistory, match?.map).rate;
}

// Kill events in the shape getPlayerMatchups reads, for full or compact matches.
export function matchKillEvents(match) {
  if (match?.archiveCompact) {
    return (match.archiveSummary?.duels || []).map(([killerId, victimId, weapon, flags]) => ({
      killerId,
      victimId,
      weapon,
      opening: Boolean(flags & 1),
      headshot: Boolean(flags & 2),
      trade: Boolean(flags & 4),
    }));
  }
  return (match?.rounds || []).flatMap((round) => round?.killFeed || []);
}
