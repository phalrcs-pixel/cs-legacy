// Freezes the Top 20 players of 2026. Usage:
//   node scripts/generate-top20-2026.js <public-data.json> [output.json]
// The order uses the parts of the site's Season Top 20 score over the whole year,
// with its own weights: the biggest events count for more, maps played for less.
import fs from "node:fs";
import { aggregatePlayers, calculateSeasonAwards } from "../src/utils/seasonEngine.js";
import { buildPlayerStatsForSide } from "../src/utils/sideStats.js";
import { getCanonicalPlayerKey } from "../src/utils/playerCareerStats.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../src/utils/playerIdentity.js";
import { calculateTeamElo, getExpectedWinProbability } from "../src/utils/teamElo.js";
import { getTournamentPlacement, inferTournamentTier, tournamentResumeWeight } from "../src/utils/tournamentTier.js";
import { getTournamentStageMetadata } from "../src/utils/statScopes.js";
import { normalizePublicTrackerData } from "../src/utils/publicData.js";

const [input, output = "src/data/top20of2026.json"] = process.argv.slice(2);
const MVP_MINIMUM = 20; // Event MVPs qualify from here; everyone else needs half of the busiest player's maps.
const data = normalizePublicTrackerData(JSON.parse(fs.readFileSync(input, "utf8")));
const time = (item) => Date.parse(item.completedAt) || 0;
const inYear = (item) => new Date(time(item)).getFullYear() === 2026;
const matches = data.matchHistory.filter((item) => !item.testMode && !item.archiveQuarantined && inYear(item)).sort((a, b) => time(a) - time(b));
const events = [...new Map([data.tournament, ...data.tournamentHistory].filter(Boolean).map((item) => [item.id, item])).values()]
  .filter((item) => item.status === "Completed" && inYear(item)).sort((a, b) => time(a) - time(b));
const fixed = (value, digits = 2) => Number((Number(value) || 0).toFixed(digits));
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
const eventById = new Map(events.map((event) => [event.id, event]));

const rows = aggregatePlayers(matches, matches);
const eventMvps = new Set(events.map((event) => event.mvp && getCanonicalPlayerKey(event.mvp)));
const alsoEligible = new Set(rows.filter((row) => row.maps >= MVP_MINIMUM && eventMvps.has(row.id)).map((row) => row.id));
const awards = calculateSeasonAwards(rows, events, matches, { alsoEligible });
const BIG_EVENT_MAPS = 5; // Fewer maps than this at S and A tier events scores nothing for that part.
const bigEventIds = new Set(events.filter((event) => ["S", "A"].includes(inferTournamentTier(event))).map((event) => event.id));
const bigEventRating = new Map(aggregatePlayers(matches.filter((item) => bigEventIds.has(item.tournamentId)), matches).filter((row) => row.maps >= BIG_EVENT_MAPS).map((row) => [row.id, row.rating]));
const bigRatings = awards.ranked.map((row) => bigEventRating.get(row.id) || 0);
// Only individual awards count here, not team trophies, and by how much was won.
// The square root keeps one huge year from flattening everyone else.
const honours = (row) => events.reduce((sum, event) => {
  const has = (list) => (list || []).some((item) => getCanonicalPlayerKey(item) === row.id);
  return sum + tournamentResumeWeight(event) * ((has([event.mvp].filter(Boolean)) ? 7 : 0) + (has(event.evps) ? 2.5 : 0) + (has(event.allStarTeam) ? 1 : 0));
}, 0);
const mostHonours = Math.max(...awards.ranked.map(honours));
const pool = awards.ranked.map((row) => {
  const own = bigEventRating.get(row.id) || 0;
  // Same percentile method as the other parts, from seasonEngine.js.
  const ties = bigRatings.filter((value) => value === own).length - 1;
  const bigEvents = own ? 100 * (bigRatings.filter((value) => value < own).length + ties / 2) / (bigRatings.length - 1) : 0;
  const individualAwards = 100 * Math.sqrt(honours(row) / mostHonours);
  const { performance, longevity, playoff, schedule } = row.seasonScoreBreakdown;
  return { ...row, score: performance * 0.45 + bigEvents * 0.15 + individualAwards * 0.20 + playoff * 0.10 + longevity * 0.05 + schedule * 0.05 };
}).sort((a, b) => b.score - a.score || b.rating - a.rating);

// Written by hand from the numbers below.
const REASONS = {
  s1mple: "MVP of the World Championship with a 1.63 rating over 13 maps, the best anyone managed there. A second MVP at the CS Legacy Open made it the biggest year of all.",
  m0nesy: "The highest average rating of everyone who qualified, and MVP of Breakthrough with a 1.69. The only thing missing was a trophy.",
  sh1ro: "Three EVP awards, the Breakthrough title and, on average, one clutch won on every map.",
  device: "Two trophies and two event MVPs, at MLT and the Masters. Nobody who qualified survived a bigger share of rounds.",
  electronic: "World champion, with EVP awards at the Open and the Masters. Rated 1.46 over 12 maps at the Masters.",
  coldzera: "MVP as Luminosity won the Legacy Heritage Cup, with a 1.57 rating over 12 maps.",
  get_right: "Rated 1.00 or better on 80% of maps, more often than anyone who qualified. Earned three EVP awards without playing in a final.",
  pashabiceps: "Won PLG, reached the World Championship final, and added EVP awards at MLT and the Masters.",
  ethan_2019: "MVP of the Global Challenge even though NRG lost the final. Won 70% of opening duels, the best rate of everyone who qualified.",
  molodoy: "MVP as FURIA won Challengers Summit, then an EVP at the World Championship with a 1.36 rating.",
  stavn: "MVP of SCC, the first trophy of the year. Averaged at least 1.13 at every event with three or more maps.",
  donk: "A Breakthrough winner with 95.7 damage per round, one of the highest averages of the year.",
  kscerato: "Saved the best for the biggest stage: a 1.39 rating and an EVP at the World Championship, after winning Challengers Summit.",
  b1t: "World champion with four aces across the year. Rated 1.24 over 12 maps at the Masters.",
  fer: "Played one of the maps of the year: 28 kills and 5 deaths in a 16-0 win over North 2018. Also won the Legacy Heritage Cup.",
  elige: "An EVP at the CS Legacy Open with a 1.34 rating, and a PLG final with Liquid.",
  twistzz: "Rated 1.00 or better on 77% of maps, with a 1.23 rating at the World Championship.",
  zywoo: "Won more clutches per map than anyone who qualified, and took Vitality to the MLT final.",
  fallen_2016: "A Legacy Heritage Cup winner who won 60% of opening duels.",
  flamez: "An EVP at the Masters with a 1.33 rating over 6 maps, and an MLT final with Vitality.",
};

// ---------- one line per player and map, with the context of that map ----------
// Team strength is worked out from earlier matches only, once per series start.
// Two early events did not save a series id on every map. Teams met once there, so
// the pair of teams names the series.
const missingIds = new Set(matches.filter((item) => item.tournamentId && !item.tournamentMatch?.matchId).map((item) => item.tournamentId));
const seriesKey = (item) => `${item.tournamentId}|${!item.tournamentId ? item.id : missingIds.has(item.tournamentId) ? [item.team1Name, item.team2Name].sort().join("|") : item.tournamentMatch.matchId}`;
const firstOfSeries = new Map();
matches.forEach((item) => { const key = seriesKey(item); if (!firstOfSeries.has(key)) firstOfSeries.set(key, matches.indexOf(item)); });
const strength = new Map();
const strengthAt = (index) => {
  if (!strength.has(index)) {
    const table = calculateTeamElo(matches.slice(0, index)).sort((a, b) => b.elo - a.elo);
    strength.set(index, new Map(table.map((team, place) => [team.name, { elo: Number(team.elo), rank: place + 1 }])));
  }
  return strength.get(index);
};
const lines = new Map(pool.map((row) => [row.id, []]));
matches.forEach((saved) => {
  const { match } = saved;
  const event = eventById.get(saved.tournamentId);
  const before = strengthAt(firstOfSeries.get(seriesKey(saved)));
  match.players.forEach((player) => {
    const list = lines.get(getCanonicalPlayerKey(player));
    if (!list) return;
    const own = match.teams.find((team) => team.id === player.teamId).name;
    const other = match.teams.find((team) => team.id !== player.teamId).name;
    const all = buildPlayerStatsForSide(match, player, "all");
    const side = (id) => { const stats = buildPlayerStatsForSide(match, player, id); return stats.playerRating === "N/A" ? null : Number(stats.playerRating); };
    list.push({ rating: Number(all.playerRating) || 0, ct: side("ct"), t: side("t"), map: saved.map, event: event?.name, tier: event && inferTournamentTier(event),
      playoff: getTournamentStageMetadata(saved).isPlayoff, opponentRank: before.size >= 20 ? before.get(other)?.rank ?? null : null,
      chance: before.has(own) && before.has(other) ? getExpectedWinProbability(before.get(own).elo, before.get(other).elo) : NaN, kills: all.totalKills, deaths: all.totalDeaths, opponent: other, id: saved.id,
      pair: [saved.team1Name, saved.team2Name], score: [saved.team1Score, saved.team2Score], own });
  });
});

// ---------- stats and where each player ranks among everyone who qualified ----------
const rate = (filter, minimum) => (row) => { const list = lines.get(row.id).filter(filter); return list.length >= minimum ? mean(list.map((line) => line.rating)) : null; };
const byGroup = (row, field, minimum) => Object.entries(Object.groupBy(lines.get(row.id).filter((line) => line[field]), (line) => line[field]))
  .filter(([, list]) => list.length >= minimum).map(([name, list]) => ({ name, value: mean(list.map((line) => line.rating)), maps: list.length }));
const perRound = (field) => (row) => row[field] / row.roundsPlayed;
const STATS = {
  top10: ["rating vs top 10 teams", rate((line) => line.opponentRank && line.opponentRank <= 10, 8), 2],
  playoffs: ["playoff rating", rate((line) => line.playoff, 5), 2],
  even: ["rating in even matches", rate((line) => line.chance >= 0.4 && line.chance <= 0.6, 8), 2],
  underdog: ["rating as underdog", rate((line) => line.chance < 0.4, 8), 2],
  worlds: ["World Championship rating", rate((line) => line.tier === "S", 3), 2],
  big: ["big event rating", rate((line) => ["S", "A"].includes(line.tier), 8), 2],
  ct: ["CT side rating", (row) => mean(lines.get(row.id).filter((line) => line.ct !== null).map((line) => line.ct)), 2],
  t: ["T side rating", (row) => mean(lines.get(row.id).filter((line) => line.t !== null).map((line) => line.t)), 2],
  solid: ["of maps rated 1.00 or better", (row) => 100 * row.mapsAboveOne / row.maps, 0, "%"],
  worst: ["worst event rating", (row) => { const list = byGroup(row, "event", 3); return list.length >= 2 ? Math.min(...list.map((item) => item.value)) : null; }, 2],
  opening: ["opening kills per map", (row) => row.openingKills / row.maps, 2],
  openingWon: ["of opening duels won", (row) => row.openingSuccess, 0, "%"],
  clutches: ["clutches won per map", (row) => row.clutchesWon / row.maps, 2],
  trades: ["trade kills per map", (row) => row.tradeKills / row.maps, 2],
  aces: ["aces", (row) => row.aces, 0],
  awp: ["AWP kills per map", (row) => (row.role === "AWPer" ? row.awpKills / row.maps : null), 1],
};
const rankings = Object.fromEntries(Object.entries(STATS).map(([id, [, value, digits]]) => {
  // Players shown with the same number share a place.
  const list = pool.map((row) => ({ id: row.id, value: value(row) })).filter((item) => item.value !== null && Number.isFinite(item.value)).map((item) => ({ ...item, value: fixed(item.value, digits) }));
  return [id, new Map(list.map((item) => [item.id, { value: item.value, rank: 1 + list.filter((other) => other.value > item.value).length, tied: list.filter((other) => other.value === item.value).length > 1, of: list.length }]))];
}));
const BARS = [
  ["KPR", perRound("kills"), 2, ""], ["Surviving", (row) => 100 * (1 - row.deaths / row.roundsPlayed), 1, "%"], ["ADR", (row) => row.adr, 1, ""],
  ["Multi-kills", (row) => 100 * (row.twoKillRounds + row.threeKillRounds + row.fourKillRounds + row.aces) / row.roundsPlayed, 1, "%"],
  ["KAST", (row) => row.kast, 1, "%"], ["Round swing", (row) => row.roundSwing, 2, "%"], ["Rating", (row) => row.rating, 2, ""],
].map(([label, value, digits, unit]) => { const list = pool.map(value); return { label, value, digits, unit, average: mean(list), low: Math.min(...list), high: Math.max(...list) }; });

const players = pool.slice(0, 20).map((row, index) => {
  const source = matches.findLast((item) => item.match.players.some((player) => getCanonicalPlayerKey(player) === row.id)).match.players.find((player) => getCanonicalPlayerKey(player) === row.id);
  const played = events.filter((event) => lines.get(row.id).some((line) => line.event === event.name));
  const placed = (...names) => played.filter((event) => names.includes(getTournamentPlacement(event, row.teamName))).map((event) => event.name);
  const has = (list) => (list || []).some((item) => getCanonicalPlayerKey(item) === row.id);
  const maps = byGroup(row, "map", 6).sort((a, b) => b.value - a.value);
  const form = byGroup(row, "event", 3).sort((a, b) => b.value - a.value);
  const best = lines.get(row.id).reduce((top, line) => (line.rating > top.rating ? line : top));
  const mine = best.pair[0] === best.own ? best.score : [...best.score].reverse();
  const mapRanks = maps[0] && pool.map((other) => byGroup(other, "map", 6).find((item) => item.name === maps[0].name)).filter(Boolean);
  const notable = Object.entries(STATS).map(([id, [label, , , unit = ""]]) => ({ id, label, unit, digits: STATS[id][2], ...rankings[id].get(row.id) })).filter((item) => item.rank && (item.id === "aces" ? item.value >= 2 : item.id === "awp" ? item.rank <= item.of / 2 : item.value > 0));
  if (maps[0]) notable.push({ id: "map", label: `rating on ${maps[0].name}`, unit: "", digits: 2, value: fixed(maps[0].value), rank: 1 + mapRanks.filter((item) => fixed(item.value) > fixed(maps[0].value)).length, tied: mapRanks.filter((item) => fixed(item.value) === fixed(maps[0].value)).length > 1, of: mapRanks.length });
  return {
    place: index + 1, key: row.id, name: getPlayerDisplayName(source), label: getPlayerVersionLabel(source, row.teamName), team: row.teamName, role: row.role, maps: row.maps, score: fixed(row.score, 1),
    reason: REASONS[row.id], kills: row.kills, mvps: played.filter((event) => event.mvp && getCanonicalPlayerKey(event.mvp) === row.id).map((event) => event.name), evps: played.filter((event) => has(event.evps)).map((event) => event.name),
    first: placed("Champion"), second: placed("Runner-Up"), third: placed("3rd", "3rd-4th"),
    bars: BARS.map((bar) => { const value = bar.value(row); return { label: bar.label, value: fixed(value, bar.digits), digits: bar.digits, unit: bar.unit, fill: Math.round(value >= bar.average ? 50 + 50 * (value - bar.average) / (bar.high - bar.average) : 50 * (value - bar.low) / (bar.average - bar.low)) }; }),
    averages: BARS.map((bar) => fixed(bar.average, bar.digits)),
    notable: notable.sort((a, b) => a.rank - b.rank || a.of - b.of).filter((item, position) => position < 6 || (position < 10 && item.rank <= 25)).map(({ id: _id, of: _of, ...item }) => item),
    bestEvent: form[0] && { name: form[0].name, rating: fixed(form[0].value), maps: form[0].maps },
    bestMap: { map: best.map, rating: fixed(best.rating), kills: best.kills, deaths: best.deaths, opponent: best.opponent, score: mine.join("-"), event: best.event, matchId: best.id },
  };
});
fs.writeFileSync(output, `${JSON.stringify({ year: 2026, minimumMaps: awards.minimumMaps, mvpMinimumMaps: MVP_MINIMUM, qualified: pool.length, players })}\n`);
console.log(`Top 20 of 2026: ${pool.length} qualified, ${(fs.statSync(output).size / 1024).toFixed(0)} KB`);
