// Tournament awards from 2027 on: who can be picked, what a deep run is worth, and that older events keep theirs.
import assert from "node:assert/strict";
import { lastEight, selectTournamentAwards, tournamentAwardVersion } from "../src/utils/tournamentAwardRules.js";
import { buildSeasonSnapshot, calculateSeasonAwards, calculateTeamOfSeason, createFinalSeasonAwards, getSeasonAwardsArchive, getTeamSeasonHonors } from "../src/utils/seasonEngine.js";
import { buildCompetitionNewsStories, newsPriority } from "../src/utils/newsStories.js";
import { TrackerDatabase } from "../backend/database.js";

const match = (team1, team2, more = {}) => ({ team1: { name: team1 }, team2: { name: team2 }, ...more });
const event = { id: "cup", name: "Cup", teamCount: 32, champion: { name: "A" }, completedAt: "1/1/2027, 3:40:00 AM", rounds: [
  { name: "Round of 16", matches: ["A", "B", "C", "D", "E", "F", "G", "H"].map((name) => match(name, `${name}2`)) },
  { name: "Quarterfinals", matches: [match("A", "E"), match("B", "F"), match("C", "G"), match("D", "H")] },
  { name: "Semifinals", matches: [match("A", "C"), match("B", "D")] },
  { name: "Final", matches: [match("A", "B", { isChampionship: true })] },
] };
const maps = [{ tournamentId: "cup", tournamentRound: "Final", tournamentMatch: { stageType: "bracket" } }];
const player = (id, teamName, count, rating, late = rating, more = {}) => ({ id, name: id, teamName, maps: count, rating, playoffMaps: count, playoffRating: rating, lateMaps: 2, lateRating: late, kills: 100, role: "Rifler", ...more });
const names = (list) => list.map((item) => item.id);

// --- The last eight ---------------------------------------------------------
assert.deepEqual([...lastEight(event).teams].sort(), ["a", "b", "c", "d", "e", "f", "g", "h"]);
assert.deepEqual([...lastEight(event).rounds], ["final", "semifinals", "quarterfinals"]);
assert.equal(lastEight({ rounds: event.rounds.slice(2) }).teams.size, 4, "a small event has fewer");
assert.equal(lastEight({}).teams.size, 0);
// Double elimination: every round of an eight-team bracket counts, the winners bracket as well.
const double = [
  { name: "Winners Quarterfinals", matches: [match("A", "H"), match("D", "E"), match("B", "G"), match("C", "F")] },
  { name: "Winners Semifinals", matches: [match("A", "D"), match("B", "C")] },
  { name: "Winners Final", matches: [match("A", "B")] },
  { name: "Losers Round 1", matches: [match("H", "E"), match("G", "F")] },
  { name: "Losers Round 2", matches: [match("E", "C"), match("F", "D")] },
  { name: "Losers Round 3", matches: [match("C", "D")] },
  { name: "Losers Final", matches: [match("C", "B")] },
  { name: "Grand Final", matches: [match("A", "B", { isChampionship: true })] },
];
assert.equal(lastEight({ rounds: double }).teams.size, 8);
assert.deepEqual([...lastEight({ rounds: double }).rounds].sort(), double.map((round) => round.name.toLowerCase()).sort());
// A bigger one: the opening round has teams that were out before the last eight.
const opening = { name: "Winners Round 1", matches: ["A", "B", "C", "D", "E", "F", "G", "H"].map((name) => match(name, `${name}2`)) };
assert.ok(!lastEight({ rounds: [opening, ...double] }).rounds.has("winners round 1"));
assert.ok(lastEight({ rounds: [opening, ...double] }).rounds.has("winners quarterfinals"));

// --- Who is picked ------------------------------------------------------------
const field = (finalMaps) => [
  player("champ", "A", finalMaps, 1.25), player("champ2", "A", finalMaps, 1.2), player("runner", "B", finalMaps, 1.24), player("quarter", "E", 4, 1.6, 1.3), player("awper", "C", 6, 1.1, 1.1, { role: "AWPer" }),
  player("awper2", "D", 6, 1.05, 1.05, { role: "AWPer" }), player("early", "A2", 2, 2), player("sub", "E", 1, 2.5), player("third", "G", 4, 1.22),
];
const awards = selectTournamentAwards(event, field(10), maps);
assert.equal(awards.awardPolicy.version, 4);
assert.equal(awards.mvp.id, "champ");
assert.equal(names(awards.allStarTeam)[0], "quarter", "a great quarterfinalist is no longer shut out");
assert.ok(names(awards.allStarTeam).includes("champ"), "the MVP is always an All-Star");
assert.equal(awards.allStarTeam.length, 5);
assert.equal(awards.allStarTeam.filter((item) => item.role === "AWPer").length, 1);
assert.ok(!names(awards.allStarTeam).includes("early"), "out before the last eight");
assert.ok(!names(awards.evps).includes("sub"), "one of four maps is not enough");
assert.ok(!names(awards.evps).includes("champ")); assert.equal(awards.evps.length, 6);
for (const length of [9, 12, 13]) assert.deepEqual(names(selectTournamentAwards(event, field(length), maps).allStarTeam), names(awards.allStarTeam), "a longer final does not change who can be picked");

// --- A deep run ----------------------------------------------------------------
const pair = selectTournamentAwards(event, [player("winner", "A", 10, 1.2), player("loser", "E", 4, 1.23), player("faded", "F", 4, 1.3, 1.0), player("same", "B", 10, 1.2)], maps);
assert.deepEqual(names(pair.awardCandidates), ["winner", "same", "loser", "faded"], "title, final and later rounds count");
const sniper = selectTournamentAwards(event, [player("ace", "A", 10, 1.5, 1.5, { role: "AWPer" }), player("second", "B", 10, 1.4, 1.4, { role: "AWPer" }), ...["E", "F", "G", "H"].map((team, index) => player(`r${index}`, team, 4, 1.1))], maps);
assert.deepEqual(names(sniper.allStarTeam), ["ace", "r0", "r1", "r2", "r3"], "an AWPer MVP takes the AWPer place");
assert.equal(sniper.evps[0].id, "second", "EVPs go by score alone");

// --- Older events ----------------------------------------------------------------
assert.equal(tournamentAwardVersion({ completedAt: "12/29/2026, 2:30:03 PM" }), 3);
assert.equal(tournamentAwardVersion({ completedAt: "1/1/2027, 3:40:00 AM" }), 4); assert.equal(tournamentAwardVersion({}), 4, "an event that is just being finished");
const db = new TrackerDatabase(":memory:");
const oldAwards = { mvp: { name: "kept" }, allStarTeam: [{ name: "kept" }], evps: [], recap: {}, awardPolicy: { version: 3 } };
db.replaceBackup({ version: 1, data: { matchHistory: [], teamDatabase: [], playerDatabase: [], tournament: null, tournamentHistory: [{ id: "old", name: "Old", status: "Completed", completedAt: "12/29/2026, 2:30:03 PM", rounds: [], ...oldAwards }] } });
assert.equal(db.repairTournamentAwards().tournaments, 0, "a start of the server leaves older awards alone");
db.close();
// --- The season --------------------------------------------------------------------
const seasonPlayer = (id, rating, role, more = {}) => ({ id, name: id, teamName: "T", role, maps: 20, rating, classicRating: rating, adr: rating * 75, kd: rating, kast: 70, kills: 400, roundsPlayed: 500, awpKills: role === "AWPer" ? 200 : 0, rifleKills: role === "AWPer" ? 100 : 300,
  openingAttempts: 90, openingKills: role === "AWPer" ? 70 : 50, openingDeaths: 20, openingSuccess: role === "AWPer" ? 78 : 70, clutchAttempts: 20, clutchesWon: 5, clutchSuccess: 25, clutchDifficultyPoints: 8, roundSwingRounds: 500, roundSwing: rating - 1, ratingSamples: [rating], ...more });
const nowSeason = [seasonPlayer("awp1", 1.5, "AWPer"), seasonPlayer("awp2", 1.4, "AWPer"), seasonPlayer("awp3", 1.38, "AWPer"), ...[1.3, 1.25, 1.2, 1.15].map((rating, index) => seasonPlayer(`rifle${index}`, rating, "Rifler")), seasonPlayer("struggler", 0.75, "Rifler")];
const before = nowSeason.map((item) => ({ ...item, rating: item.id === "struggler" ? 0.4 : item.rating - 0.05, classicRating: item.id === "struggler" ? 0.4 : item.rating - 0.05, adr: 30 }));
const season = calculateSeasonAwards(nowSeason, [], [], { players: before });
assert.equal(season.bestEntry.id, "rifle0", "an AWPer does not win best entry"); assert.ok(season.races.entry.every((item) => item.role !== "AWPer"));
assert.ok(season.races.improved.length > 0 && season.races.improved.every((item) => item.rating >= 1), "a weak season is never the most improved");
assert.equal(season.seasonLineup.length, 5); assert.equal(season.seasonLineup.filter((slot) => slot.player.role === "AWPer").length, 1);
assert.equal(calculateSeasonAwards(nowSeason.slice(0, 5), [], []).seasonLineup.length, 5, "AWPers fill places nobody else can");
// --- Team of the season ------------------------------------------------------------
const series = (one, two) => ({ status: "Completed", team1: one, team2: two, winner: one, isChampionship: true });
const [red, blue] = [{ id: "r", name: "Red" }, { id: "b", name: "Blue" }];
const played = ["cup1", "cup2"].map((id) => ({ id, name: id, tier: "B", status: "Completed", teams: [blue, red], champion: red, rounds: [{ name: "Final", matches: [series(red, blue)] }] }));
const running = { id: "s2", name: "Season 2", status: "Active", tournamentIds: ["cup1", "cup2"] };
const snapshot = buildSeasonSnapshot(running, played, []);
assert.equal(snapshot.awards.teamOfSeason.name, "Red"); assert.equal(snapshot.awards.teamOfSeason.titles, 2);
assert.equal(snapshot.awards.teamOfSeason.points, snapshot.teams[0].points, "the award and the standings agree");
assert.deepEqual(snapshot.awards.teamRace.map((team) => team.name), snapshot.teams.filter((team) => team.points > 0).map((team) => team.name));
assert.equal(calculateTeamOfSeason([{ name: "Red", points: 0 }]).teamOfSeason, null, "nobody wins it before there are points");
const finished = { ...running, status: "Completed", completedAt: "2027-01-02T10:00:00.000Z", finalAwards: createFinalSeasonAwards(snapshot.awards) };
assert.equal(finished.finalAwards.teamOfSeason.name, "Red", "it is saved when the season is closed"); assert.ok(finished.finalAwards.teamRace.length > 0);
assert.deepEqual(getTeamSeasonHonors("Red", { seasons: [finished] }).map((honor) => honor.label), ["Team of the Season"]);
assert.equal(getTeamSeasonHonors("Blue", { seasons: [finished] }).length, 0);
assert.equal(getTeamSeasonHonors("Red", { seasons: [running] }, played).length, 0, "a season still being played has no winner yet");
assert.ok(buildCompetitionNewsStories([], { seasons: [finished] }).some((story) => story.target === "team" && story.teamName === "Red" && /Team of the Season/.test(story.headline)));
assert.ok(newsPriority({ type: "season-award" }) > newsPriority({ type: "tournament-mvp" }), "season awards are not buried under match news");
assert.equal(getTeamSeasonHonors("Red", { seasons: [{ ...finished, finalAwards: { playerOfSeason: null, teamOfSeason: null } }] }, played).length, 0, "a season closed before the award existed stays as it was");
const frozen = { playerOfSeason: { name: "kept" }, bestEntry: { name: "kept" } };
assert.equal(getSeasonAwardsArchive({ id: "s", status: "Completed", finalAwards: frozen }).bestEntry.name, "kept", "a finished season keeps its awards");
console.log("✓ awards 2027: eligibility, deep runs, roles, MVP and older events verified");
