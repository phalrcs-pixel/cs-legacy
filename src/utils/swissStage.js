// The Swiss stage: every round, teams meet others with the same record until they have enough wins or losses.
// It is kept as one group, and the next round is added when the last one is decided.
export const SWISS_SIZES = [8, 16, 32, 64];

// Three wins or losses decide it. Eight teams only stay even with two.
export const swissTarget = (teamCount) => (Number(teamCount) === 8 ? 2 : 3);
export const isSwiss = (stage) => stage?.format === "Swiss";

// How many series each record plays, for example { "0-0": 8, "1-0": 4 }.
export function swissPools(teamCount) {
  const target = swissTarget(teamCount), at = new Map([["0-0", teamCount]]), series = new Map();
  for (let round = 0; round < target * 2 - 1; round += 1) {
    for (let wins = Math.min(round, target - 1); wins >= 0; wins -= 1) {
      const losses = round - wins, teams = at.get(`${wins}-${losses}`) || 0;
      if (losses >= target || !teams) continue;
      series.set(`${wins}-${losses}`, teams / 2);
      for (const next of [`${wins + 1}-${losses}`, `${wins}-${losses + 1}`]) at.set(next, (at.get(next) || 0) + teams / 2);
    }
  }
  return series;
}
export const swissSeriesCount = (teamCount) => [...swissPools(teamCount).values()].reduce((sum, count) => sum + count, 0);

const decided = (match) => match.status === "Completed" && match.winner && match.team1 && match.team2;
export const swissRoundStarted = (matches) => matches.some((match) => match.games?.length || match.winner || match.status === "Completed");

// Wins, losses, opponents, and how well those opponents did (their wins minus their losses).
export function swissRecords(group, matches = group.matches || []) {
  const records = new Map((group.teams || []).map((team) => [team.id, { team, wins: 0, losses: 0, opponents: [], opponentScore: 0 }]));
  for (const match of matches.filter(decided)) {
    const one = records.get(match.team1.id), two = records.get(match.team2.id);
    if (!one || !two) continue;
    const first = match.winner.id === match.team1.id;
    (first ? one : two).wins += 1; (first ? two : one).losses += 1;
    one.opponents.push(two.team.id); two.opponents.push(one.team.id);
  }
  for (const record of records.values()) record.opponentScore = record.opponents.reduce((sum, id) => sum + records.get(id).wins - records.get(id).losses, 0);
  return records;
}

const byStrength = (a, b) => b.opponentScore - a.opponentScore || (a.team.seed || 999) - (b.team.seed || 999);
export const swissOrder = (a, b) => b.wins - a.wins || a.losses - b.losses || byStrength(a, b);
export const swissState = (record, target) => (record.wins >= target ? "through" : record.losses >= target ? "out" : "playing");
export const swissDone = (group) => [...swissRecords(group).values()].every((record) => swissState(record, group.target) !== "playing");

// The strongest meets the weakest it has not played yet. A rematch is used only when nothing else fits.
function pairUp(pool, rematches = 0) {
  const search = (left, spare) => {
    if (!left.length) return [];
    const [first, ...others] = left;
    for (const wanted of spare ? [false, true] : [false]) {
      for (let index = others.length - 1; index >= 0; index -= 1) {
        const played = first.opponents.includes(others[index].team.id);
        if (played !== wanted) continue;
        const rest = search(others.filter((_, place) => place !== index), spare - (played ? 1 : 0));
        if (rest) return [[first, others[index]], ...rest];
      }
    }
    return null;
  };
  return search(pool, rematches) || pairUp(pool, rematches + 1);
}

// The pairings of a round, from everything that was decided before it.
export function swissPairings(group, round) {
  const records = [...swissRecords(group, (group.matches || []).filter((match) => match.swissRound < round)).values()];
  const seeded = [...records].sort((a, b) => (a.team.seed || 999) - (b.team.seed || 999));
  const half = seeded.length / 2;
  if (round === 1) return seeded.slice(0, half).map((record, index) => ({ team1: record.team, team2: seeded[index + half].team, record: "0-0", deciding: group.target === 1 }));
  const playing = new Map();
  for (const record of records.filter((item) => swissState(item, group.target) === "playing").sort(swissOrder)) {
    const key = `${record.wins}-${record.losses}`;
    playing.set(key, [...(playing.get(key) || []), record]);
  }
  return [...playing].flatMap(([record, pool]) => pairUp(pool).map(([one, two]) => ({
    team1: one.team, team2: two.team, record, deciding: one.wins === group.target - 1 || one.losses === group.target - 1,
  })));
}
