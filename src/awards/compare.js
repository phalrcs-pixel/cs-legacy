// How a player compares with the others on the same list: only awards and stats, no reasoning.
const num = (value) => Number(value) || 0;
const per = (value, count) => num(value) / Math.max(1, num(count));

const STATS = [
  ["Rating", (p) => num(p.rating), 2],
  ["Damage per round", (p) => num(p.adr), 1],
  ["KAST", (p) => num(p.kast), 1, "%"],
  ["Round Swing", (p) => num(p.roundSwing), 1, "%"],
  ["AWP kills a round", (p) => per(p.awpKills, p.roundsPlayed), 2],
  ["Rifle kills a round", (p) => per(p.rifleKills, p.roundsPlayed), 2],
  ["Opening kills", (p) => num(p.openingKills), 0],
  ["Opening duels won", (p) => num(p.openingSuccess), 0, "%"],
  ["Clutches won", (p) => num(p.clutchesWon), 0],
  ["Maps played", (p) => num(p.maps), 0],
];

export function ordinal(value) {
  const tens = value % 100;
  return `${value}${tens > 10 && tens < 14 ? "th" : ["th", "st", "nd", "rd"][value % 10] || "th"}`;
}

// Rating first, then the stats this player ranks highest in. Equal as shown is an equal place.
export function rankStats(player, list, amount = 3) {
  const rows = STATS.map(([label, read, digits, unit = ""]) => {
    const shown = (item) => Number(read(item).toFixed(digits));
    const own = shown(player);
    const known = list.filter((item) => shown(item) > 0).length;
    if (!(own > 0) || known < list.length / 2) return null;
    const place = 1 + list.filter((item) => shown(item) > own).length;
    return { label, value: `${own.toFixed(digits)}${unit}`, place, tied: list.filter((item) => shown(item) === own).length > 1 };
  }).filter(Boolean);
  const first = rows.filter((row) => row.label === "Rating");
  const others = rows.filter((row) => row.label !== "Rating").sort((a, b) => a.place - b.place || Number(a.tied) - Number(b.tied));
  return [...first, ...others].slice(0, amount);
}

export const honorsOf = (player) => [
  [player.titles === 1 ? "Title" : "Titles", num(player.titles)], [player.tournamentMvps === 1 ? "Event MVP" : "Event MVPs", num(player.tournamentMvps)],
  [player.evps === 1 ? "EVP" : "EVPs", num(player.evps)], [player.allStarSelections === 1 ? "All-Star" : "All-Stars", num(player.allStarSelections)],
];
