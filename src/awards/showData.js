// What a season's awards show tells. Everything comes from the locked season, so the show always matches the Seasons page.
import { calculateTournamentSummary, getSeasonAwardsArchive, seasonMatches, seasonTournaments } from "../utils/seasonEngine.js";
import { getPlayerDisplayName } from "../utils/playerIdentity.js";
import { honorsOf, rankStats } from "./compare.js";

const num = (value) => Number(value) || 0;
const key = (value) => String(value ?? "").trim().toLowerCase();
const when = (value) => Date.parse(value) || 0;
const same = (one, two) => Boolean(one && two) && (key(one.id) === key(two.id) || key(one.name) === key(two.name));
const per = (value, rounds) => num(value) / Math.max(1, num(rounds));
const whole = (value) => num(value).toLocaleString("en-US");
const signed = (value, digits) => `${num(value) >= 0 ? "+" : ""}${num(value).toFixed(digits)}`;

export const seasonSlug = (season) => key(season?.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// The season at this address, or the last one that ended. Only an ended season has a show.
export function findShowSeason(seasonStore, slug = "") {
  const ended = (seasonStore?.seasons || []).filter((season) => season.status === "Completed")
    .sort((a, b) => when(b.completedAt) - when(a.completedAt));
  return (slug ? ended.find((season) => seasonSlug(season) === key(slug)) : ended[0]) || null;
}

// In the order they are handed out. Each has the numbers that decide it, most telling first.
const AWARDS = [
  { type: "breakthrough", field: "breakthroughPlayer", title: "Breakthrough player", about: "The best player who was new this season",
    figures: (p) => [["Rating", num(p.rating).toFixed(2)], ["Maps", whole(p.maps)], ["Titles", whole(p.titles)]] },
  { type: "improved", field: "mostImproved", title: "Most improved player", about: "The biggest step up by a player with enough maps in both seasons",
    figures: (p) => [["Rating gained", signed(p.ratingGain, 2)], ["Last season", num(p.previousRating).toFixed(2)], ["This season", num(p.comparisonRating ?? p.rating).toFixed(2)]] },
  { type: "entry", field: "bestEntry", title: "Best entry", about: "Who wins the first fight of the round",
    figures: (p) => [["Opening kills", whole(p.openingKills)], ["Opening deaths", whole(p.openingDeaths)], ["Opening duels won", `${num(p.openingSuccess).toFixed(0)}%`]] },
  { type: "clutcher", field: "bestClutcher", title: "Best clutcher", about: "Who wins rounds as the last one alive",
    figures: (p) => [["Clutches won", whole(p.clutchesWon)], ["Clutches played", whole(p.clutchAttempts)], ["Won", `${num(p.clutchSuccess).toFixed(0)}%`]] },
  { type: "impact", field: "impactPlayer", title: "Impact player", about: "Who changed their team's chance of winning a round the most",
    figures: (p) => [["Round Swing", `${signed(p.roundSwing, 1)}%`], ["Rating", num(p.rating).toFixed(2)], ["Maps", whole(p.maps)]] },
  { type: "rifler", field: "bestRifler", title: "Best rifler", about: "The best player with a rifle",
    figures: (p) => [["Rifle kills a round", per(p.rifleKills, p.roundsPlayed).toFixed(2)], ["Rating", num(p.rating).toFixed(2)], ["Damage per round", num(p.adr).toFixed(1)]] },
  { type: "awper", field: "bestAWPer", title: "Best AWPer", about: "The best player with the AWP",
    figures: (p) => [["AWP kills a round", per(p.awpKills, p.roundsPlayed).toFixed(2)], ["Rating", num(p.rating).toFixed(2)], ["AWP kills", whole(p.awpKills)]] },
];

const byName = (one, two) => getPlayerDisplayName(one).localeCompare(getPlayerDisplayName(two), "en", { sensitivity: "base" });
const scoreOf = (player) => num(player?.awardScore ?? player?.seasonScore);

// The winner and the three closest, by name, so the order gives nothing away.
function buildAward(definition, awards) {
  const winner = awards[definition.field];
  const race = awards.races?.[definition.type] || [];
  const others = race.filter((player) => !same(player, winner)).slice(0, 3);
  if (!winner || !others.length) return null;
  const withFigures = (player) => ({ player, figures: definition.figures(player) });
  const second = others[0];
  // A winner picked by hand can have a lower score than the runner-up. Then no margin is shown.
  const margin = scoreOf(winner) - scoreOf(second);
  return { type: definition.type, title: definition.title, about: definition.about, winner: withFigures(winner),
    nominees: [winner, ...others].sort(byName).map(withFigures), second, margin: margin >= 0 ? margin : null,
    // The winner first, then the others in the order they finished.
    compared: [winner, ...others].map((player) => ({ ...withFigures(player), score: scoreOf(player) })) };
}

const sides = (saved) => {
  const scores = [num(saved.team1Score), num(saved.team2Score)];
  const names = [saved.team1Name || saved.match?.teams?.[0]?.name, saved.team2Name || saved.match?.teams?.[1]?.name];
  const first = scores[0] >= scores[1] ? 0 : 1;
  return { id: saved.id, winner: names[first], loser: names[1 - first], score: [scores[first], scores[1 - first]], map: saved.map || saved.match?.map || "", event: saved.tournamentName || "" };
};

function comebackOf(saved) {
  const teams = saved.match?.teams || [];
  const winner = teams[num(saved.team1Score) > num(saved.team2Score) ? 0 : 1];
  let own = 0, other = 0, down = 0, from = null;
  (saved.match?.rounds || []).forEach((round) => {
    if (!round.winnerTeamId) return;
    if (round.winnerTeamId === winner?.id) own += 1; else other += 1;
    if (other - own > down) { down = other - own; from = [own, other]; }
  });
  return from && num(saved.team1Score) !== num(saved.team2Score) ? { ...sides(saved), down, from } : null;
}

// Who won a series against a team that was rated much higher on the day. A new team starts on the same rating as
// every other new team, so its rating says nothing until it has played a few maps.
const SETTLED_MAPS = 5;
function findUpsets(events, matchHistory) {
  const names = new Map(events.map((event) => [String(event.id), event.name]));
  const played = new Map(), series = new Map();
  const timeline = matchHistory.filter((saved) => !saved.testMode).map((saved) => ({ saved, at: when(saved.completedAt) })).sort((a, b) => a.at - b.at);
  for (const { saved } of timeline) {
    const teams = [saved.team1Name, saved.team2Name];
    const item = saved.tournamentMatch;
    if (names.has(String(saved.tournamentId)) && teams.every(Boolean)) {
      const id = `${saved.tournamentId}|${item?.id || item?.matchId || `${saved.tournamentRound}|${[...teams].map(key).sort().join("|")}`}`;
      if (!series.has(id)) series.set(id, { teams, elo: [num(saved.team1EloBefore), num(saved.team2EloBefore)], settled: teams.every((name) => (played.get(key(name)) || 0) >= SETTLED_MAPS),
        wins: [0, 0], stage: String(saved.tournamentRound || "").split(" · ")[0], event: names.get(String(saved.tournamentId)) });
      const entry = series.get(id), winner = num(saved.team1Score) > num(saved.team2Score) ? teams[0] : teams[1];
      entry.wins[key(entry.teams[0]) === key(winner) ? 0 : 1] += 1;
    }
    teams.forEach((name) => played.set(key(name), (played.get(key(name)) || 0) + 1));
  }
  return [...series.values()].filter((item) => item.settled && item.elo.every(Boolean) && item.wins[0] !== item.wins[1]).map(({ teams, elo, wins, stage, event }) => {
    const first = wins[0] > wins[1] ? 0 : 1;
    const pick = (list) => [list[first], list[1 - first]];
    return { gap: pick(elo)[1] - pick(elo)[0], winner: pick(teams)[0], loser: pick(teams)[1], ratings: pick(elo), score: pick(wins), stage, event };
  }).filter((item) => item.gap > 0).sort((a, b) => b.gap - a.gap);
}

function finalSeries(event) {
  const all = (event.rounds || []).flatMap((round) => round.matches || []);
  const final = all.find((item) => item.isChampionship) || (event.rounds || []).at(-1)?.matches?.at(-1);
  if (!final?.winner?.name) return null;
  const first = key(final.winner.name) === key(final.team1?.name);
  const pick = (one, two) => (first ? [num(one), num(two)] : [num(two), num(one)]);
  return { winner: final.winner.name, loser: (first ? final.team2 : final.team1)?.name || "", score: pick(final.team1SeriesWins, final.team2SeriesWins),
    maps: (final.games || []).filter((game) => game.winner).map((game) => ({ map: game.map, score: pick(game.team1Score, game.team2Score) })) };
}

const totalsOf = (season, tournaments, matches) => ({
  events: season.finalSnapshot?.tournamentCount ?? tournaments.length,
  maps: season.finalSnapshot?.matchCount ?? matches.length,
  rounds: matches.reduce((sum, saved) => sum + num(saved.team1Score) + num(saved.team2Score), 0),
  teams: new Set(matches.flatMap((saved) => [saved.team1Name, saved.team2Name]).filter(Boolean).map(key)).size,
});

export function buildAwardsShow({ seasonStore, tournamentHistory = [], matchHistory = [], tournament = null }, slug = "") {
  const season = findShowSeason(seasonStore, slug);
  const awards = season && getSeasonAwardsArchive(season, tournamentHistory, matchHistory);
  if (!awards?.playerOfSeason || !awards.top20?.length) return null;
  const load = (item) => {
    const events = seasonTournaments(item, tournamentHistory, tournament);
    return { events, matches: seasonMatches(item, tournamentHistory, matchHistory, tournament) };
  };
  const { events, matches } = load(season);
  const before = (seasonStore.seasons || []).filter((item) => item.status === "Completed" && when(item.completedAt) < when(season.completedAt))
    .sort((a, b) => when(b.completedAt) - when(a.completedAt))[0];
  const earlier = before && load(before);

  const played = events.filter((event) => event.champion).sort((a, b) => when(a.completedAt) - when(b.completedAt));
  const champions = played.map((event) => ({ id: event.id, name: event.name, champion: event.champion.name || event.champion,
    mvp: calculateTournamentSummary(event, matchHistory).mvp || event.mvp || null }));
  const last = played.at(-1);

  const longest = [...matches].sort((a, b) => num(b.team1Score) + num(b.team2Score) - num(a.team1Score) - num(a.team2Score))[0];
  const top20 = awards.top20.slice(0, 20);
  const honors = (player) => AWARDS.filter((award) => same(awards[award.field], player)).map((award) => award.title);
  const teamRace = (awards.teamRace || []).slice(0, 4);

  return {
    name: season.name, slug: seasonSlug(season),
    totals: totalsOf(season, events, matches),
    previous: before ? { name: before.name, totals: totalsOf(before, earlier.events, earlier.matches) } : null,
    champions, final: last ? { event: last.name, id: last.id, ...finalSeries(last) } : null,
    awards: AWARDS.map((definition) => buildAward(definition, awards)).filter(Boolean),
    longest: longest ? sides(longest) : null,
    comebacks: matches.map(comebackOf).filter(Boolean).sort((a, b) => b.down - a.down).slice(0, 3),
    upsets: findUpsets(events, matchHistory).slice(0, 3),
    team: awards.teamOfSeason && teamRace.length > 1
      ? { winner: awards.teamOfSeason, second: teamRace.find((team) => key(team.name) !== key(awards.teamOfSeason.name)), nominees: [...teamRace].sort((a, b) => a.name.localeCompare(b.name)) } : null,
    lineup: awards.seasonLineup || [],
    top20: top20.map((player, index) => ({ place: index + 1, player, honors: honors(player), record: honorsOf(player), ranks: rankStats(player, top20) })),
    playerOfSeason: { player: awards.playerOfSeason, honors: honors(awards.playerOfSeason), isFirst: same(awards.playerOfSeason, top20[0]),
      record: honorsOf(awards.playerOfSeason), ranks: rankStats(awards.playerOfSeason, top20, 4) },
  };
}
