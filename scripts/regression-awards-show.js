// The season awards show: which season it is about, who is nominated, its moments, and its address.
import assert from "node:assert/strict";
import { buildAwardsShow, findShowSeason, seasonSlug } from "../src/awards/showData.js";
import { honorsOf, ordinal, rankStats } from "../src/awards/compare.js";
import { isSiteAddress } from "../src/utils/siteAddress.js";
import { routePath } from "../src/utils/siteRoutes.js";

// --- Which season ------------------------------------------------------------
const store = { seasons: [
  { id: "3", name: "Season 3", status: "Active" },
  { id: "2", name: "Season 2", status: "Completed", completedAt: "2027-01-02T20:00:00.000Z" },
  { id: "1", name: "Season 1", status: "Completed", completedAt: "2026-09-04T11:47:15.386Z" },
] };
assert.equal(findShowSeason(store).id, "2", "without an address the last season that ended");
assert.equal(findShowSeason(store, "season-1").id, "1");
assert.equal(findShowSeason(store, "season-3"), null, "a season still being played has no show");
assert.equal(findShowSeason({ seasons: [] }), null);
assert.equal(buildAwardsShow({ seasonStore: store }, "season-3"), null);
assert.equal(seasonSlug({ name: " Season 2 " }), "season-2");

// --- Its address -------------------------------------------------------------
assert.equal(routePath("season-awards", {}), "/awards");
assert.equal(routePath("season-awards", { awardSeason: "season-2" }), "/awards/season-2");
assert.ok(isSiteAddress(["awards"]) && isSiteAddress(["awards", "season-2"]));
assert.ok(!isSiteAddress(["awards", "season-2", "more"]) && !isSiteAddress(["awards", "a b"]));

// --- What it tells -----------------------------------------------------------
const player = (name, awardScore, more = {}) => ({ id: name, name, displayName: name, teamName: "Alpha", maps: 20, rating: 1.2, roundsPlayed: 500, adr: 80, awardScore, seasonScore: awardScore, openingKills: 50, openingDeaths: 40, openingSuccess: 55.6, ...more });
const race = [player("zed", 90), player("Bob", 89.5), player("amy", 80), player("Cat", 70), player("dan", 60)];
const rounds = (order) => [...order].map((letter) => ({ winnerTeamId: letter }));
const saved = (id, order, map = "Nuke") => {
  const won = [...order].filter((letter) => letter === "a").length;
  return { id, map, team1Name: "Alpha", team2Name: "Beta", team1Score: won, team2Score: order.length - won, tournamentId: "cup", tournamentName: "Cup", tournamentRound: "Final",
    match: { map, teams: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }], players: [], rounds: rounds(order) } };
};
const team = (name, elo, seed) => ({ id: name, name, elo, seed });
const cup = { id: "cup", name: "Cup", status: "Completed", completedAt: "1/1/2027, 9:06:10 PM", champion: { name: "Beta" }, mvp: player("Bob", 1), awardsLocked: true,
  rounds: [{ name: "Final", matches: [{ isChampionship: true, team1: team("Alpha", 70, 1), team2: team("Beta", 69, 4), winner: { name: "Beta" }, team1SeriesWins: 1, team2SeriesWins: 3, games: [
    { map: "Nuke", team1Score: 10, team2Score: 16, winner: "Beta" }, { map: "Cache", winner: null }] }] }] };
const finalAwards = { playerOfSeason: race[0], bestEntry: race[0], races: { entry: race, overall: race }, top20: race,
  teamOfSeason: { name: "Beta", points: 90 }, teamRace: [{ name: "Beta", points: 90 }, { name: "Alpha", points: 70 }], seasonLineup: [] };
const season = { ...store.seasons[1], tournamentIds: ["cup"], finalAwards };
const matches = [saved("back", `${"b".repeat(10)}${"a".repeat(16)}`), saved("lost", `${"a".repeat(12)}${"b".repeat(16)}`), saved("easy", "a".repeat(16)), saved("long", `${"ab".repeat(20)}aaaa`, "Ancient")];
const build = (more = {}) => buildAwardsShow({ seasonStore: { seasons: [{ ...season, finalAwards: { ...finalAwards, ...more } }] }, tournamentHistory: [cup], matchHistory: matches });
const show = build();

assert.deepEqual(show.awards.map((award) => award.type), ["entry"], "an award without a winner or a race is left out");
const [entry] = show.awards;
assert.deepEqual(entry.nominees.map((item) => item.player.name), ["amy", "Bob", "Cat", "zed"], "nominees are in name order, so the order does not give the winner away");
assert.equal(entry.winner.player.name, "zed");
assert.equal(entry.second.name, "Bob");
assert.ok(Math.abs(entry.margin - 0.5) < 1e-9);
assert.deepEqual(entry.winner.figures, [["Opening kills", "50"], ["Opening deaths", "40"], ["Opening duels won", "56%"]]);

// A winner chosen by hand stays the winner, also from outside the closest four.
const picked = build({ bestEntry: race[4], playerOfSeason: race[1] });
assert.equal(picked.awards[0].winner.player.name, "dan");
assert.ok(picked.awards[0].nominees.some((item) => item.player.name === "dan"));
assert.equal(picked.awards[0].nominees.length, 4);
assert.equal(picked.awards[0].margin, null, "no margin when the runner-up scored higher");
assert.equal(picked.playerOfSeason.isFirst, false, "then number one and the player of the season are two reveals");
assert.equal(show.playerOfSeason.isFirst, true);
assert.deepEqual(show.playerOfSeason.honors, ["Best entry"]);

assert.deepEqual(show.comebacks.map((item) => [item.winner, item.down, item.from.join("-"), item.score.join("-")]), [["Beta", 12, "0-12", "16-12"], ["Alpha", 10, "0-10", "16-10"]], "only the winner's deficit counts");
assert.deepEqual([show.longest.winner, show.longest.score, show.longest.map], ["Alpha", [24, 20], "Ancient"]);
assert.deepEqual(show.upsets, [], "a team that has barely played has no rating to go by");
// Ratings are the ones of the day, and a new team's starting rating does not make an upset.
const won = (id, day, team1, team2, score, elo, item = null) => ({ id, team1Name: team1, team2Name: team2, team1Score: score[0], team2Score: score[1], team1EloBefore: elo[0], team2EloBefore: elo[1], completedAt: `2026-10-${day}T10:00:00.000Z`,
  tournamentId: item ? "cup" : "warm", tournamentName: item ? "Cup" : "Warm", tournamentRound: item ? "Group A · Opening Match" : "", tournamentMatch: item && { id: item }, match: { teams: [{ name: team1 }, { name: team2 }], rounds: [], players: [] } });
const warm = ["Alpha", "Beta"].flatMap((name) => [1, 2, 3, 4, 5].map((day) => won(`${name}${day}`, `0${day}`, name, "Other", [16, 8], [50, 50])));
const upsetMaps = [...warm,
  won("u1", "10", "Alpha", "Beta", [16, 9], [75, 48], "one"), won("u2", "11", "Beta", "Alpha", [16, 9], [48, 75], "one"), won("u3", "12", "Beta", "Alpha", [16, 14], [48, 75], "one"),
  won("u4", "13", "Gamma", "Alpha", [16, 3], [50, 90], "two"), won("u5", "14", "Alpha", "Beta", [16, 3], [75, 48], "three")];
assert.deepEqual(buildAwardsShow({ seasonStore: { seasons: [season] }, tournamentHistory: [cup], matchHistory: upsetMaps }).upsets,
  [{ gap: 27, winner: "Beta", loser: "Alpha", ratings: [48, 75], score: [2, 1], stage: "Group A", event: "Cup" }]);
assert.deepEqual([show.final.winner, show.final.loser, show.final.score], ["Beta", "Alpha", [3, 1]]);
assert.deepEqual(show.final.maps, [{ map: "Nuke", score: [16, 10] }], "maps that were not played are left out");
assert.deepEqual(show.team.nominees.map((item) => item.name), ["Alpha", "Beta"]);
assert.equal(show.totals.teams, 2);
assert.equal(show.totals.maps, 4);
assert.equal(build({ teamOfSeason: null, teamRace: [] }).team, null, "older seasons have no team award");
assert.equal(build({ top20: [] }), null);

// --- Next to the others ------------------------------------------------------
assert.deepEqual(entry.compared.map((item) => [item.player.name, item.score]), [["zed", 90], ["Bob", 89.5], ["amy", 80], ["Cat", 70]], "the table is in the order they finished");
assert.equal(picked.awards[0].compared[0].player.name, "dan", "a winner picked by hand is still on top");
const line = (name, rating, adr, clutchesWon, maps) => ({ name, rating, adr, clutchesWon, maps, roundsPlayed: 500 });
const four = [line("a", 1.4, 80, 10, 20), line("b", 1.3, 99.94, 30, 20), line("c", 1.2, 99.91, 20, 40), line("d", 1.1, 70, 0, 10)];
assert.deepEqual(rankStats(four[2], four), [{ label: "Rating", value: "1.20", place: 3, tied: false }, { label: "Maps played", value: "40", place: 1, tied: false }, { label: "Damage per round", value: "99.9", place: 1, tied: true }],
  "rating first, then the best places; what looks equal is equal, and stats nobody has are left out");
assert.ok(!rankStats(four[3], four, 9).some((row) => row.label === "Clutches won"), "no place for a stat of zero");
assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 20, 21].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "20th", "21st"]);
assert.deepEqual(honorsOf({ titles: 1, tournamentMvps: 2 }), [["Title", 1], ["Event MVPs", 2], ["EVPs", 0], ["All-Stars", 0]]);

console.log("Season awards show regressions passed.");
