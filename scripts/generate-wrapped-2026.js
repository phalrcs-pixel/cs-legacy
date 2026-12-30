// Freezes the 2026 Wrapped. Usage:
//   node scripts/generate-wrapped-2026.js <public-data.json> [output.json]
// The page reads only the frozen file, so later matches or rating changes
// never alter it.
import fs from "node:fs";
import { aggregatePlayers, buildSeasonSnapshot, calculateSeasonAwards } from "../src/utils/seasonEngine.js";
import { buildPlayerStatsForSide, getCorrectedWinnerSide } from "../src/utils/sideStats.js";
import { getCanonicalPlayerKey } from "../src/utils/playerCareerStats.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "../src/utils/playerIdentity.js";
import { calculateTeamElo, getExpectedWinProbability } from "../src/utils/teamElo.js";
import { normalizePublicTrackerData } from "../src/utils/publicData.js";

const [input, output = "src/data/wrapped2026.json"] = process.argv.slice(2);
const data = normalizePublicTrackerData(JSON.parse(fs.readFileSync(input, "utf8")));
const time = (item) => Date.parse(item.completedAt) || 0;
const matches = data.matchHistory
  .filter((item) => !item.testMode && !item.archiveQuarantined && new Date(time(item)).getFullYear() === 2026)
  .sort((a, b) => time(a) - time(b));
const events = [...new Map([data.tournament, ...data.tournamentHistory].filter(Boolean).map((item) => [item.id, item])).values()]
  .filter((item) => item.status === "Completed" && new Date(time(item)).getFullYear() === 2026)
  .sort((a, b) => time(a) - time(b));

// The brackets are the only complete record of which maps form a series.
const seriesOf = new Map();
const collect = (node, event) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node.games)) node.games.forEach((game) => { if (game?.completedMatchId) seriesOf.set(game.completedMatchId, `${event.id}|${node.id}`); });
  Object.values(node).forEach((child) => collect(child, event));
};
events.forEach((event) => collect(event, event));

const fixed = (value, digits = 2) => Number((Number(value) || 0).toFixed(digits));
const add = (object, key, value = 1) => { object[key] = (object[key] || 0) + value; };
const top = (object) => Object.entries(object).sort((a, b) => b[1] - a[1]);
const max = (list, value) => list.reduce((best, item) => (!best || value(item) > value(best) ? item : best), null);
const day = (item) => new Date(time(item)).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const WEAPONS = {
  ak47: "AK-47", m4a1: "M4A4", m4a1_silencer: "M4A1-S", awp: "AWP", famas: "FAMAS", galilar: "Galil AR", glock: "Glock-18",
  hkp2000: "USP-S / P2000", deagle: "Desert Eagle", p250: "P250", knife: "Knife", knife_t: "Knife", inferno: "Molotov",
};
const weaponName = (weapon) => WEAPONS[weapon] || weapon;
const side = (match, index) => ({ name: index ? match.team2Name : match.team1Name, score: Number(index ? match.team2Score : match.team1Score) });

// ---------- walk every map once ----------
const totals = { maps: matches.length, rounds: 0, kills: 0, damage: 0, plants: 0, defuses: 0, aces: 0, clutches: 0, knives: 0, overtimeMaps: 0 };
const weapons = {}, maps = {}, days = {}, sides = { CT: 0, T: 0 };
const people = new Map(), teams = new Map(), seriesMap = new Map();
const performances = [], comebacks = [], bigClutches = [], aceLog = {};

const person = (player, teamName) => {
  const key = getCanonicalPlayerKey(player);
  if (!people.has(key)) people.set(key, { key, games: [], weapons: {}, maps: {}, victims: {}, killers: {}, teams: {}, feedKills: 0, clutchBest: 0, mvps: 0 });
  const entry = people.get(key);
  entry.name = getPlayerDisplayName(player);
  entry.label = getPlayerVersionLabel(player, teamName);
  return entry;
};
const squad = (name) => {
  if (!teams.has(name)) teams.set(name, { name, maps: 0, mapWins: 0, series: 0, seriesWins: 0, roundsWon: 0, roundsLost: 0, byMap: {}, opponents: {}, players: {}, ct: [0, 0], t: [0, 0], pistols: [0, 0], comebacks: 0, overtime: [0, 0], results: [], upsets: 0 });
  return teams.get(name);
};

for (const saved of matches) {
  const match = saved.match;
  const rounds = match.rounds.filter((round) => round.winnerTeamId);
  const names = Object.fromEntries(match.teams.map((team) => [team.id, team.name]));
  const byId = new Map(match.players.map((player) => [player.id, player]));
  const winner = side(saved, 0).score > side(saved, 1).score ? 0 : 1;
  const winnerName = side(saved, winner).name, loserName = side(saved, 1 - winner).name;
  const score = `${side(saved, winner).score}-${side(saved, 1 - winner).score}`;
  const context = { event: saved.tournamentName || "CS Legacy", stage: saved.tournamentRound || "", map: saved.map, date: day(saved), id: saved.id };
  totals.rounds += rounds.length;
  add(maps, saved.map);
  add(days, day(saved));
  if (rounds.length > 30) totals.overtimeMaps += 1;

  const running = Object.fromEntries(match.teams.map((team) => [team.id, 0]));
  let deficit = 0, deficitScore = "";
  const winnerId = match.teams[winner].id, loserId = match.teams[1 - winner].id;
  rounds.forEach((round, index) => {
    // Saved teamSides can flip a round early at half-time, so use the site's correction.
    const isCt = getCorrectedWinnerSide(match, round) === "CT";
    sides[isCt ? "CT" : "T"] += 1;
    match.teams.forEach((team) => {
      const won = team.id === round.winnerTeamId;
      const bucket = squad(team.name)[(won ? isCt : !isCt) ? "ct" : "t"];
      bucket[won ? 0 : 1] += 1;
      if (index === 0 || index === 15) squad(team.name).pistols[won ? 0 : 1] += 1;
    });
    running[round.winnerTeamId] += 1;
    if (running[loserId] - running[winnerId] > deficit) {
      deficit = running[loserId] - running[winnerId];
      deficitScore = `${running[winnerId]}-${running[loserId]}`;
    }
    if (round.bomb?.planterId) totals.plants += 1;
    if (round.bomb?.defuserId) totals.defuses += 1;
    (round.killFeed || []).forEach((kill) => {
      const killer = byId.get(kill.killerId), victim = byId.get(kill.victimId);
      if (!killer || !victim || killer.teamId === victim.teamId) return;
      totals.kills += 1;
      add(weapons, weaponName(kill.weapon));
      if (/^knife/.test(kill.weapon)) totals.knives += 1;
      const k = person(killer, names[killer.teamId]), v = person(victim, names[victim.teamId]);
      k.feedKills += 1;
      add(k.weapons, weaponName(kill.weapon));
      add(k.victims, v.key);
      add(v.killers, k.key);
    });
  });
  if (deficit >= 6) comebacks.push({ ...context, winner: winnerName, loser: loserName, score, deficit, from: deficitScore });

  const lines = [];
  match.players.forEach((player) => {
    const entry = person(player, names[player.teamId]);
    const stats = buildPlayerStatsForSide(match, player, "all");
    const won = names[player.teamId] === winnerName;
    const opponent = won ? loserName : winnerName;
    const game = { ...context, team: names[player.teamId], opponent, won, score, rating: Number(stats.playerRating) || 0, classic: Number(stats.classicRating) || 0, kills: stats.totalKills, deaths: stats.totalDeaths, adr: fixed(player.adr, 1) };
    entry.games.push(game);
    lines.push({ entry, rating: game.rating });
    add(entry.teams, names[player.teamId]);
    performances.push({ ...game, player: entry.key });
    totals.damage += Number(player.advancedStats?.totalDamage) || 0;
    if (stats.fiveKillRounds) { totals.aces += stats.fiveKillRounds; add(aceLog, entry.key, stats.fiveKillRounds); }
    (stats.clutchDetails || []).filter((item) => item.won).forEach((item) => {
      totals.clutches += 1;
      entry.clutchBest = Math.max(entry.clutchBest, item.opponents);
      if (item.opponents >= 4) bigClutches.push({ ...context, player: entry.key, opponents: item.opponents, round: item.round, opponent, won });
    });
    const team = squad(names[player.teamId]);
    (team.players[entry.key] ||= []).push(game.rating);
  });

  // Same rule as the player leaderboard: the highest rating on the map.
  max(lines, (line) => line.rating).entry.mvps += 1;

  [winner, 1 - winner].forEach((index) => {
    const team = squad(side(saved, index).name), won = index === winner;
    team.maps += 1; team.mapWins += won ? 1 : 0;
    team.roundsWon += side(saved, index).score; team.roundsLost += side(saved, 1 - index).score;
    const record = (team.byMap[saved.map] ||= [0, 0]); record[won ? 0 : 1] += 1;
    if (rounds.length > 30) team.overtime[won ? 0 : 1] += 1;
    if (won && deficit >= 6) team.comebacks += 1;
    team.results.push({ ...context, won, score, opponent: side(saved, 1 - index).name, margin: Math.abs(side(saved, 0).score - side(saved, 1).score), length: rounds.length });
  });

  const key = seriesOf.get(saved.id);
  if (!key) continue; // one imported map belongs to no event, so it is no series
  if (!seriesMap.has(key)) seriesMap.set(key, []);
  seriesMap.get(key).push(saved);
}

// ---------- series ----------
const series = [...seriesMap.values()].map((games) => {
  const first = games[0], names = [first.team1Name, first.team2Name], wins = [0, 0];
  let rounds = 0, margin = 0;
  games.forEach((game) => {
    wins[names.indexOf(side(game, 0).score > side(game, 1).score ? game.team1Name : game.team2Name)] += 1;
    rounds += Number(game.team1Score) + Number(game.team2Score);
    margin += Math.abs(game.team1Score - game.team2Score);
  });
  const index = wins[0] > wins[1] ? 0 : 1;
  // Saved ratings come from two retired scales. Working all of them out again with
  // today's formula, from the matches played before, makes every chance comparable.
  const prior = new Map(calculateTeamElo(matches.slice(0, matches.indexOf(first))).map((team) => [team.name, team.elo]));
  const before = names.map((name) => Number(prior.get(name) ?? 50));
  const widest = Math.max(...games.map((game) => Math.abs(game.team1Score - game.team2Score)));
  return { event: first.tournamentName, stage: first.tournamentRound || "", date: day(first), at: time(games.at(-1)), winner: names[index], loser: names[1 - index],
    score: `${wins[index]}-${wins[1 - index]}`, maps: games.map((game) => ({ map: game.map, score: game.team1Name === names[index] ? `${game.team1Score}-${game.team2Score}` : `${game.team2Score}-${game.team1Score}` })), games: games.length,
    rounds, margin, widest, decided: wins[0] !== wins[1], chance: getExpectedWinProbability(before[index], before[1 - index]) };
}).filter((item) => item.decided).sort((a, b) => a.at - b.at);

// A team needs five earlier series before its rating means much (the site's own limit).
const played = {};
series.forEach((item) => {
  item.settled = Math.min(played[item.winner] || 0, played[item.loser] || 0) >= 5;
  add(played, item.winner); add(played, item.loser);
});

const rivals = {}, streak = {}, bestStreak = {};
series.forEach((item) => {
  const pair = [item.winner, item.loser].sort().join("|");
  (rivals[pair] ||= []).push(item);
  streak[item.winner] = [...(streak[item.winner] || []), item];
  if (streak[item.winner].length > (bestStreak[item.winner]?.length || 0)) bestStreak[item.winner] = streak[item.winner];
  streak[item.loser] = [];
  for (const [name, won] of [[item.winner, true], [item.loser, false]]) {
    const team = squad(name), other = won ? item.loser : item.winner;
    team.series += 1; team.seriesWins += won ? 1 : 0;
    (team.opponents[other] ||= [0, 0])[won ? 0 : 1] += 1;
    if (won && item.settled && item.chance < 0.35) team.upsets += 1;
  }
});

// ---------- awards: the site's own season rules, run over the whole year ----------
const rows = aggregatePlayers(matches, matches);
const awards = calculateSeasonAwards(rows, events, matches, {});
const seasonTwo = data.seasonStore.seasons.find((season) => season.name === "Season 2");
const improved = buildSeasonSnapshot(seasonTwo, data.tournamentHistory, data.matchHistory, data.seasonStore, data.tournament).awards.races.improved;
const rowByKey = new Map(rows.map((row) => [row.id, row]));
const ref = (key) => ({ key, name: people.get(key).name, label: people.get(key).label });
const trophyFor = (event) => event.champion?.name;
const eventMvps = {};
events.forEach((event) => { if (event.mvp) add(eventMvps, getCanonicalPlayerKey(event.mvp)); });
const awardCard = (row, extra) => row && ({ ...ref(row.id), rating: fixed(row.rating), maps: row.maps, adr: fixed(row.adr, 1), kd: fixed(row.kd), ...extra });

// ---------- rankings used by the personal stories ----------
const QUALIFY = 10;
const metric = {
  rating: ["Rating", (row) => row.rating, 2], adr: ["ADR", (row) => row.adr, 1], kd: ["K/D", (row) => row.kd, 2], kast: ["KAST", (row) => row.kast, 1],
  opening: ["opening kills per map", (row) => row.openingKills / row.maps, 2], clutch: ["clutches per map", (row) => row.clutchesWon / row.maps, 2],
  trades: ["trade kills per map", (row) => row.tradeKills / row.maps, 2], awp: ["AWP kills per map", (row) => row.awpKills / row.maps, 2],
  assists: ["assists per map", (row) => row.assists / row.maps, 2], multi: ["multi-kill rounds per map", (row) => (row.threeKillRounds + row.fourKillRounds + row.aces) / row.maps, 2],
  plants: ["bomb plants per map", (row) => row.bombPlants / row.maps, 2],
};
const pool = rows.filter((row) => row.maps >= QUALIFY);
const ranks = Object.fromEntries(Object.entries(metric).map(([id, [, value]]) => {
  const sorted = [...pool].sort((a, b) => value(b) - value(a));
  return [id, new Map(sorted.map((row, index) => [row.id, index + 1]))];
}));
const TITLES = {
  awp: ["The Sniper", "One shot, one highlight."], opening: ["Door Kicker", "First in, first blood."], clutch: ["The Closer", "Calm when everyone else is dead."],
  trades: ["The Avenger", "Nobody dies for free."], multi: ["The Highlight Reel", "Why stop at one?"],
  assists: ["The Setup Artist", "Every star needs one."], plants: ["The Bomb Courier", "Always delivers."], adr: ["The Damage Dealer", "Nobody leaves at full health."],
  kast: ["The Rock", "Shows up every round."], kd: ["The Survivor", "Very hard to get rid of."], rating: ["The Main Character", "It is their server."],
};
const titleFor = (row) => {
  if (ranks.rating.get(row.id) <= 5) return TITLES.rating;
  if (row.maps < QUALIFY) return ["The Cameo", "A short year, but on the record."];
  const best = Object.keys(TITLES).filter((id) => id !== "awp" || row.role === "AWPer").map((id) => [id, ranks[id].get(row.id)]).sort((a, b) => a[1] - b[1])[0];
  return best[1] <= pool.length * 0.4 ? TITLES[best[0]] : ["The Team Player", "Does the work nobody clips."];
};

const playerStories = Object.fromEntries([...people.values()].map((entry) => {
  const row = rowByKey.get(entry.key);
  const best = max(entry.games, (game) => game.classic), worstRival = top(entry.killers)[0], victim = top(entry.victims)[0];
  entry.games.forEach((game) => (entry.maps[game.map] ||= []).push(game));
  const average = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const mapPool = Object.entries(entry.maps).map(([map, list]) => ({ map, maps: list.length, wins: list.filter((game) => game.won).length, rating: fixed(average(list.map((game) => game.rating))), classic: average(list.map((game) => game.classic)) }));
  const favourite = max(mapPool.filter((item) => item.maps >= Math.min(3, Math.max(...mapPool.map((other) => other.maps)))), (item) => item.classic);
  const [weapon, weaponKills] = top(entry.weapons)[0] || ["–", 0];
  const [title, tagline] = titleFor(row);
  const placed = row.maps >= QUALIFY ? Object.keys(metric).filter((id) => id !== "awp" || row.role === "AWPer").map((id) => ({ label: metric[id][0], value: fixed(metric[id][1](row), metric[id][2]), rank: ranks[id].get(entry.key) }))
    .sort((a, b) => a.rank - b.rank).slice(0, 4) : [];
  const { id: _id, player: _player, classic: _classic, ...bestGame } = { ...best };
  return [entry.key, { ...ref(entry.key), team: top(entry.teams)[0][0], role: row.role, title, tagline, maps: row.maps, wins: entry.games.filter((game) => game.won).length,
    kills: row.kills, deaths: row.deaths, assists: row.assists, rounds: row.roundsPlayed, damage: Math.round(row.totalDamage), rating: fixed(row.rating), adr: fixed(row.adr, 1), kd: fixed(row.kd), kast: fixed(row.kast, 1),
    aces: row.aces, clutches: row.clutchesWon, clutchBest: entry.clutchBest, mvps: entry.mvps, eventMvps: eventMvps[entry.key] || 0,
    trophies: events.filter((event) => entry.games.some((game) => game.event === event.name && game.team === trophyFor(event))).map((event) => event.name),
    ratingRank: ranks.rating.get(entry.key) || null, ranks: placed, best: bestGame, matchId: best.id, map: { map: favourite.map, maps: favourite.maps, wins: favourite.wins, rating: favourite.rating }, weapon: { name: weapon, kills: weaponKills, share: Math.round(100 * weaponKills / Math.max(1, entry.feedKills)) },
    victim: victim && { ...ref(victim[0]), kills: victim[1] }, nemesis: worstRival && { ...ref(worstRival[0]), kills: worstRival[1] } }];
}));

const elo = new Map(calculateTeamElo(matches).map((team, index) => [team.name, { rating: team.elo, rank: index + 1 }]));
const ratioRank = (value) => { const sorted = [...teams.values()].filter((team) => team.maps >= QUALIFY).sort((a, b) => value(b) - value(a)); return new Map(sorted.map((team, index) => [team.name, index + 1])); };
const share = (pair) => pair[0] / Math.max(1, pair[0] + pair[1]);
const teamRanks = { win: ratioRank((team) => team.mapWins / team.maps), ct: ratioRank((team) => share(team.ct)), t: ratioRank((team) => share(team.t)), pistols: ratioRank((team) => share(team.pistols)) };
const teamTitle = (team, trophies) => {
  if (trophies.length >= 2) return ["The Dynasty", "One trophy was never enough."];
  if (trophies.length) return ["The Champions", "Nobody can take it away."];
  if (team.maps < QUALIFY) return ["The Visitors", "In, out, on the record."];
  if (team.upsets >= 3) return ["The Giant Killers", "Rankings are only a suggestion."];
  if (teamRanks.pistols.get(team.name) <= 6) return ["Pistol Specialists", "Fast starts, every half."];
  if (teamRanks.ct.get(team.name) <= 8) return ["The Fortress", "Good luck taking a site."];
  if (teamRanks.t.get(team.name) <= 8) return ["The Battering Ram", "Every site is open."];
  if (team.comebacks >= 2) return ["Never Say Die", "It is not over at 0-6."];
  if (team.overtime[0] + team.overtime[1] >= 4) return ["Overtime Addicts", "Thirty rounds are not enough."];
  return team.mapWins / team.maps >= 0.5 ? ["The Contenders", "Always in the conversation."] : ["The Rebuild", "Next year. Definitely next year."];
};
const teamStories = Object.fromEntries([...teams.values()].map((team) => {
  const trophies = events.filter((event) => trophyFor(event) === team.name).map((event) => event.name);
  const mapList = Object.entries(team.byMap).map(([map, record]) => ({ map, wins: record[0], losses: record[1] }));
  const enough = mapList.filter((item) => item.wins + item.losses >= 3);
  const byRate = [...(enough.length ? enough : mapList)].sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses) || b.wins - a.wins);
  const roster = Object.entries(team.players).map(([key, list]) => ({ ...ref(key), maps: list.length, rating: fixed(list.reduce((a, b) => a + b, 0) / list.length) })).sort((a, b) => b.maps - a.maps).slice(0, 5).sort((a, b) => b.rating - a.rating);
  const opponents = Object.entries(team.opponents).map(([name, record]) => ({ name, wins: record[0], losses: record[1] }));
  const wins = team.results.filter((item) => item.won);
  const [title, tagline] = teamTitle(team, trophies);
  return [team.name, { name: team.name, title, tagline, trophies, maps: team.maps, mapWins: team.mapWins, series: team.series, seriesWins: team.seriesWins, roundsWon: team.roundsWon, roundsLost: team.roundsLost,
    elo: elo.get(team.name)?.rating ?? null, eloRank: elo.get(team.name)?.rank ?? null, ct: Math.round(100 * share(team.ct)), t: Math.round(100 * share(team.t)), pistols: Math.round(100 * share(team.pistols)),
    ranks: Object.fromEntries(Object.entries(teamRanks).map(([id, list]) => [id, list.get(team.name) || null])), bestMap: byRate[0], worstMap: byRate.length > 1 ? byRate.at(-1) : null, roster,
    prey: max(opponents.filter((item) => item.wins), (item) => item.wins * 10 - item.losses), nemesis: max(opponents.filter((item) => item.losses), (item) => item.losses * 10 - item.wins),
    bestWin: max(wins, (item) => item.margin), comebacks: team.comebacks, overtime: team.overtime, upsets: team.upsets, streak: bestStreak[team.name]?.length || 0 }];
}));

// ---------- league story ----------
const teamList = Object.values(teamStories);
const rivalry = max(Object.entries(rivals), ([, list]) => list.length * 1000 + 100 * Math.min(...[0, 1].map((i) => list.filter((item) => item.winner === [item.winner, item.loser].sort()[i]).length)) + list.reduce((sum, item) => sum + item.games, 0));
const [rivalA, rivalB] = rivalry[0].split("|");
const streakBest = max(Object.entries(bestStreak), ([, list]) => list.length);
const mapNames = top(maps).filter(([, count]) => count >= 10).map(([map]) => map);
const tidy = ({ at: _at, decided: _decided, settled: _settled, widest: _widest, ...item }) => ({ ...item, chance: Math.round(item.chance * 100) });
const pick = ({ id, player, ...item }) => ({ ...item, matchId: id, ...ref(player) });
const league = {
  totals: { ...totals, series: series.length, players: people.size, teams: teams.size, events: events.length },
  maps: top(maps).map(([name, count]) => ({ name, count })), sides: { ct: fixed(100 * sides.CT / (sides.CT + sides.T), 1), t: fixed(100 * sides.T / (sides.CT + sides.T), 1) },
  weapons: top(weapons).slice(0, 6).map(([name, kills]) => ({ name, kills })), busiest: { date: top(days)[0][0], maps: top(days)[0][1], days: Object.keys(days).length },
  trophies: events.map((event) => ({ name: event.name, date: day(event), champion: event.champion?.name, mvp: event.mvp ? { ...(people.has(getCanonicalPlayerKey(event.mvp)) ? ref(getCanonicalPlayerKey(event.mvp)) : { name: getPlayerDisplayName(event.mvp) }) } : null })),
  // The league's own decision: the world champions and the only two-time winners share it.
  teamsOfYear: ["NAVI 2021", "Astralis 2018"], topTeams: [...teamList].sort((a, b) => (a.eloRank || 99) - (b.eloRank || 99)).slice(0, 5).map((team) => team.name),
  rivalry: { teams: [rivalA, rivalB], wins: [rivalry[1].filter((item) => item.winner === rivalA).length, rivalry[1].filter((item) => item.winner === rivalB).length], meetings: rivalry[1].map(tidy) },
  streak: { team: streakBest[0], length: streakBest[1].length, from: streakBest[1][0].date, to: streakBest[1].at(-1).date },
  blowouts: matches.filter((item) => Math.min(item.team1Score, item.team2Score) === 0).map((item) => {
    const winner = side(item, 0).score > side(item, 1).score ? 0 : 1;
    return { winner: side(item, winner).name, loser: side(item, 1 - winner).name, score: `${side(item, winner).score}-0`, map: item.map, event: item.tournamentName, matchId: item.id };
  }),
  mapKings: mapNames.map((map) => { const king = teamList.map((team) => ({ team: team.name, record: teams.get(team.name).byMap[map] || [0, 0] })).filter((item) => item.record[0] + item.record[1] >= 5).sort((a, b) => share(b.record) - share(a.record) || b.record[0] - a.record[0])[0]; return king && { map, team: king.team, wins: king.record[0], losses: king.record[1], tied: teamList.map((team) => team.name).filter((name) => name !== king.team && String(teams.get(name).byMap[map]) === String(king.record)) }; }).filter(Boolean),
  performances: [...performances].sort((a, b) => b.classic - a.classic).slice(0, 5).map(pick),
  upsets: series.filter((item) => item.settled).sort((a, b) => a.chance - b.chance).slice(0, 5).map(tidy),
  longest: [...matches].sort((a, b) => (Number(b.team1Score) + Number(b.team2Score)) - (Number(a.team1Score) + Number(a.team2Score))).slice(0, 1).map((item) => ({ teams: [item.team1Name, item.team2Name], score: [item.team1Score, item.team2Score], map: item.map, event: item.tournamentName, stage: item.tournamentRound, rounds: Number(item.team1Score) + Number(item.team2Score) }))[0],
  closest: tidy(series.filter((item) => item.games >= 3).sort((a, b) => a.margin / a.games - b.margin / b.games || b.rounds - a.rounds || a.widest - b.widest)[0]),
  comeback: (({ id, ...item }) => ({ ...item, matchId: id }))([...comebacks].sort((a, b) => b.deficit - a.deficit)[0]),
  aces: { total: totals.aces, leaders: top(aceLog).filter(([, count], _index, list) => count >= list[Math.min(2, list.length - 1)][1]).map(([key, count]) => ({ ...ref(key), count })) },
  clutches: { total: totals.clutches, big: { four: bigClutches.filter((item) => item.opponents === 4).length, five: bigClutches.filter((item) => item.opponents === 5).length }, best: bigClutches.filter((item) => item.opponents === 5).slice(-5).reverse().map(pick) },
  awards: {
    awper: awardCard(awards.bestAWPer, { stat: "AWP kills", value: awards.bestAWPer.awpKills }), rifler: awardCard(awards.bestRifler, { stat: "rifle kills", value: awards.bestRifler.rifleKills }),
    entry: awardCard(awards.bestEntry, { stat: "opening kills", value: awards.bestEntry.openingKills }), clutcher: awardCard(awards.bestClutcher, { stat: "clutches won", value: awards.bestClutcher.clutchesWon }),
    improved: improved[0] && { ...ref(improved[0].id), from: fixed(improved[0].previousRating), to: fixed(improved[0].comparisonRating), adrGain: fixed(improved[0].adrGain, 1) },
    mvps: [...people.values()].sort((a, b) => b.mvps - a.mvps).slice(0, 5).map((entry) => ({ ...ref(entry.key), count: entry.mvps })), eventMvps: top(eventMvps).slice(0, 3).map(([key, count]) => ({ ...ref(key), count })),
    minimumMaps: awards.minimumMaps,
  },
  lineup: awards.seasonLineup.map(({ label, player }) => ({ role: label, ...awardCard(player) })),
  playerOfYear: awards.top20.slice(0, 5).map((row) => ({ ...awardCard(row), kills: row.kills, mvps: people.get(row.id).mvps, eventMvps: eventMvps[row.id] || 0, trophies: playerStories[row.id].trophies.length, score: fixed(row.seasonScore, 1) })),
};
fs.writeFileSync(output, `${JSON.stringify({ year: 2026, lockedAt: new Date(time(matches.at(-1))).toISOString(), qualify: QUALIFY, ranked: { players: pool.length, teams: teamRanks.win.size }, league, players: playerStories, teams: teamStories })}\n`);
console.log(`2026 Wrapped: ${matches.length} maps, ${people.size} players, ${teams.size} teams, ${(fs.statSync(output).size / 1024).toFixed(0)} KB`);
