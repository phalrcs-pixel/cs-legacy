// 3.0-style rating. HLTV does not publish its formula: these constants were
// fitted to its published ratings for 50 player-maps from five pro demos.
//
// A round is { side: {playerId: "CT"|"T"}, equip: {playerId: {value, tier}},
// winner: "CT"|"T", events: [{ time, type: "kill"|"plant", killerId, victimId,
// damage: {playerId: hp}, tradedId }], damage: [{ by, to, hp }] }.
// tradedId is the teammate whose death the kill avenged.

export const EQUIP_TIER = { pistol: 0, light: 1, full: 2 };

// [attacker tier][victim tier]: beating better equipment is worth more.
const KILL_VALUE = [[1.05, 1.18, 1.6], [0.7, 0.89, 1.16], [0.58, 0.91, 1.03]];
const DAMAGE_VALUE = [[1.03, 0.79, 1.32], [0.8, 0.94, 1.12], [0.73, 0.86, 1]];

const SWING = {
  ctBias: 0.29, alive: 0.69, equipment: 0.27, plant: 0.93, damageShare: 0.36,
  tradeShare: 0.42, endFloor: 0.05, lateRound: 1.27, saverPenalty: 0.58,
};
const WEIGHTS = { base: 0.419, kills: 0.329, deaths: -0.001, damage: 0.228, kast: 0.058, swing: 0.03 };
const CURVE = 0.5;
// Bots put up bigger numbers than pros. This fixed shift makes the average
// Season 2 map 1.00, as on HLTV. Keep it fixed so old ratings never move.
export const LEAGUE_SHIFT = -0.103;
export const RATING_VERSION = 1;

const other = (side) => (side === "CT" ? "T" : "CT");
const logistic = (value) => 1 / (1 + Math.exp(-value));

// Every player's share of how much each event moved the round's win chance.
export function calculateRoundSwing(round) {
  const ids = Object.keys(round.side);
  const alive = { CT: new Set(), T: new Set() };
  ids.forEach((id) => alive[round.side[id]].add(id));
  const credit = Object.fromEntries(ids.map((id) => [id, 0]));
  let planted = false;

  const averageEquip = (side) => [...alive[side]].reduce(
    (sum, id) => sum + Math.min(6000, round.equip[id]?.value || 0), 0,
  ) / 1000 / Math.max(1, alive[side].size);
  const ctChance = () => {
    const ct = alive.CT.size;
    const t = alive.T.size;
    if (!ct) return 0;
    if (!t && !planted) return 1;
    return logistic(
      SWING.ctBias
      + SWING.alive * (ct - t) * (1 + SWING.lateRound * (10 - ct - t) / 8)
      + SWING.equipment * (averageEquip("CT") - averageEquip("T"))
      - (planted ? SWING.plant : 0),
    );
  };

  let chance = ctChance();
  for (const event of round.events) {
    if (event.afterEnd) break;
    if (event.type === "plant") {
      planted = true;
      chance = ctChance();
      continue;
    }
    alive[round.side[event.victimId]]?.delete(event.victimId);
    const next = ctChance();
    const gain = Math.abs(next - chance);
    chance = next;
    credit[event.victimId] -= gain;
    if (!event.killerId) continue;

    let remaining = gain;
    if (event.tradedId) {
      credit[event.tradedId] += remaining * SWING.tradeShare;
      remaining *= 1 - SWING.tradeShare;
    }
    const damage = event.damage || {};
    const total = Object.values(damage).reduce((sum, hp) => sum + hp, 0) || 1;
    let assisted = 0;
    for (const id of Object.keys(damage)) {
      if (id === event.killerId) continue;
      const share = damage[id] / total;
      credit[id] += remaining * SWING.damageShare * share;
      assisted += share;
    }
    credit[event.killerId] += remaining * (1 - SWING.damageShare * assisted);
  }

  // The chance still open at the end goes to the winners and comes off the losers.
  const open = round.winner === "CT" ? 1 - chance : chance;
  for (const [side, sign] of [[round.winner, 1], [other(round.winner), -1]]) {
    const members = ids.filter((id) => round.side[id] === side);
    const shares = members.map((id) => SWING.endFloor + Math.max(0, sign * credit[id])
      + (sign < 0 && alive[side].has(id) ? SWING.saverPenalty : 0));
    const total = shares.reduce((sum, value) => sum + value, 0) || 1;
    members.forEach((id, index) => { credit[id] += sign * open * shares[index] / total; });
  }
  return credit;
}

export function calculateRating3(rounds, shift = LEAGUE_SHIFT) {
  const totals = {};
  const bucket = (id, side) => {
    totals[id] ??= {};
    return (totals[id][side] ??= { rounds: 0, kills: 0, deaths: 0, ecoKills: 0, ecoDeaths: 0, damage: 0, ecoDamage: 0, kast: 0, swing: 0 });
  };

  rounds.forEach((round) => {
    const tier = (id) => round.equip[id]?.tier ?? EQUIP_TIER.full;
    const swing = calculateRoundSwing(round);
    const contributed = new Set(Object.keys(round.side));
    round.events.forEach((event) => { if (event.type === "kill") contributed.delete(event.victimId); });

    round.events.forEach((event) => {
      if (event.type !== "kill") return;
      const victim = bucket(event.victimId, round.side[event.victimId]);
      victim.deaths += 1;
      if (event.tradedId) contributed.add(event.tradedId);
      if (event.assistId) contributed.add(event.assistId);
      if (!event.killerId) return;
      const killer = bucket(event.killerId, round.side[event.killerId]);
      const value = KILL_VALUE[tier(event.killerId)][tier(event.victimId)];
      killer.kills += 1;
      killer.ecoKills += value;
      victim.ecoDeaths += value;
      contributed.add(event.killerId);
    });
    round.damage.forEach(({ by, to, hp }) => {
      const attacker = bucket(by, round.side[by]);
      attacker.damage += hp;
      attacker.ecoDamage += hp * DAMAGE_VALUE[tier(by)][tier(to)];
    });
    Object.keys(round.side).forEach((id) => {
      const player = bucket(id, round.side[id]);
      player.rounds += 1;
      player.swing += swing[id];
      if (contributed.has(id)) player.kast += 1;
    });
  });

  return Object.fromEntries(Object.entries(totals).map(([id, sides]) => {
    let weighted = 0;
    let played = 0;
    const result = {};
    for (const [side, total] of Object.entries(sides)) {
      const n = total.rounds;
      if (!n) continue;
      const score = WEIGHTS.base + shift
        + WEIGHTS.kills * total.ecoKills / n
        + WEIGHTS.deaths * total.ecoDeaths / n
        + WEIGHTS.damage * total.ecoDamage / n / 100
        + WEIGHTS.kast * total.kast / n
        + WEIGHTS.swing * total.swing / n * 100;
      const rating = Math.max(0, (Math.exp(CURVE * score) - 1) / CURVE);
      result[side] = { ...total, rating, swing: total.swing / n * 100 };
      weighted += rating * n;
      played += n;
    }
    const swing = Object.values(result).reduce((sum, side) => sum + side.swing * side.rounds, 0);
    return [id, { rating: weighted / played, rounds: played, swing: swing / played, sides: result }];
  }));
}

// The compact form saved on each player: whole map, CT half and T half.
export function toStoredRating(result) {
  const round = (value) => (Number.isFinite(value) ? Math.round(value * 10000) / 10000 : null);
  if (!result?.rounds) return null;
  return { version: RATING_VERSION, rating: round(result.rating), ct: round(result.sides.CT?.rating), t: round(result.sides.T?.rating) };
}
