import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSiteDirectory } from "../src/utils/siteLinks.js";
import { packData, unpackData } from "../src/utils/packedData.js";
import { getCorrectedTeamSide } from "../src/utils/sideStats.js";
import { aggregatePlayers } from "../src/utils/seasonEngine.js";
import { DEFAULT_SETTINGS, TOURNAMENT_PRESETS, buildTournament, freeTournamentName, futureEventsAfterCreating, getTournamentPlan, openFutureEvents } from "../src/utils/tournamentPlan.js";
import { createFutureTournament, reserveFutureTournamentQualification, setPredeterminedField } from "../src/utils/qualificationEngine.js";
import { defaultTournamentRewards } from "../src/utils/tournamentRewards.js";
import { TOURNAMENT_TIERS } from "../src/utils/tournamentTier.js";
import { calculateMatchSwing, calculatePlayerRoundSwing } from "../src/utils/matchSwing.js";

// Ad blockers hide anything with a class like "ad-button": the admin's own buttons vanished in Chrome.
for (const file of fs.readdirSync(new URL("../src", import.meta.url), { recursive: true }).filter((name) => /\.(jsx|css)$/.test(name))) {
  const found = fs.readFileSync(new URL(`../src/${file.replaceAll("\\", "/")}`, import.meta.url), "utf8").match(/(?<![\w-])(ad|ads|advert|banner|sponsor)[-_][a-z]+/g);
  assert.equal(found, null, `${file} uses a class name ad blockers hide`);
}

// Creating a tournament.
{
  const field = Array.from({ length: 64 }, (_, index) => ({ id: `t${index}`, name: `Team ${index}` }));
  const make = (more) => buildTournament({ id: "new", name: " Cup ", tier: "B", teams: field.slice(0, 8), format: "single-elimination", seedingMode: "elo", settings: DEFAULT_SETTINGS, rewards: defaultTournamentRewards("B"), ...more });
  for (const preset of TOURNAMENT_PRESETS) {
    assert.ok(getTournamentPlan(preset.teams, preset.format, preset.settings).valid, preset.label);
    assert.ok(preset.teams >= TOURNAMENT_TIERS.find((tier) => tier.id === preset.tier).minimumTeams, `${preset.label} is big enough for its tier`);
    const made = make({ tier: preset.tier, teams: field.slice(0, preset.teams), format: preset.format, seedingMode: preset.seeding, settings: preset.settings, rewards: defaultTournamentRewards(preset.tier) });
    assert.equal(made.teams.length, preset.teams);
    const series = [...(made.groupStage?.groups || []), ...made.rounds].flatMap((stage) => stage.matches);
    // Swiss rounds are added as the event is played: regression-swiss.js counts them.
    if (!["double-elimination", "swiss"].includes(preset.format)) assert.equal(series.length, getTournamentPlan(preset.teams, preset.format, preset.settings).series, `${preset.label} promises the right number of series`);
    assert.equal(made.rewardDefinition.placementPoints.champion, defaultTournamentRewards(preset.tier).placementPoints.champion);
  }
  assert.equal(make({}).name, "Cup");
  assert.equal(freeTournamentName("CS Legacy Cup", ["cs legacy cup", "CS Legacy Cup 2"]), "CS Legacy Cup 3");
  const byHand = make({ format: "groups-playoffs", seedingMode: "manual-groups", teams: field.slice(0, 8).reverse() });
  assert.deepEqual(byHand.groupStage.groups[0].teams.map((team) => team.id).sort(), ["t4", "t5", "t6", "t7"], "groups set by hand stay as set");
  // An announced event: a swapped team is recorded, its places in the next event are kept, and it leaves the list.
  let planned = setPredeterminedField(createFutureTournament({ name: "Last Chance", tier: "B", fieldSize: 8, seasonId: "s2" }), field.slice(0, 8));
  const finals = reserveFutureTournamentQualification(createFutureTournament({ name: "Finals", tier: "B", fieldSize: 8, seasonId: "s2" }), planned, "top4");
  const swapped = [...field.slice(0, 7), field[20]];
  const made = make({ event: planned, futureTournaments: [planned, finals], teams: swapped });
  assert.equal(made.seasonId, "s2");
  assert.deepEqual(made.qualificationHistory.map((slot) => slot.team.id).sort(), swapped.map((team) => team.id).sort());
  assert.deepEqual([made.qualificationReward.targetTournamentId, made.qualificationReward.slotsAwarded], [finals.id, 4]);
  const left = futureEventsAfterCreating([planned, finals], made);
  assert.deepEqual(left.map((event) => event.name), ["Finals"]);
  assert.equal(left[0].slots.filter((slot) => slot.sourceTournamentId === made.id || slot.sourceFutureEventId === planned.id).length, 4, "no extra places are taken");
  assert.deepEqual(openFutureEvents([planned, finals], [{ futureEventId: planned.id }]).map((event) => event.name), ["Finals"], "a played event is not offered again");
}

// Names on the public site open their own page.
const event = { id: "worlds", name: "CS Legacy World Championship" };
const saved = { id: "m1", match: { teams: [{ name: "Virtus.pro 2014" }, { name: "NAVI 2021" }], players: [{ name: "guest" }] } };
const directory = buildSiteDirectory({ matchHistory: [saved], teamDatabase: [{ name: "NAVI" }, { name: "NAVI 2021" }], playerDatabase: [{ id: "ethan_2019", name: "Ethan_2019" }], tournamentHistory: [event] });
assert.equal(directory.find("team", " navi 2021 "), "NAVI 2021");
assert.equal(directory.find("team", "Virtus.pro 2014"), "Virtus.pro 2014", "a team known only from a match still has a page");
assert.equal(directory.find("player", "ethan_2019"), "Ethan_2019");
assert.equal(directory.find("player", "guest"), "guest");
assert.equal(directory.find("match", "m1"), saved);
assert.equal(directory.find("event", "worlds"), event);
assert.equal(directory.find("event", event.name), event);
for (const [type, value] of [["team", "Team 1"], ["player", ""], ["match", undefined], ["event", null], ["other", "NAVI"]]) assert.equal(directory.find(type, value), null);
assert.deepEqual("NAVI 2021 wins CS Legacy World Championship".split(directory.pattern), ["", "NAVI 2021", " wins ", "CS Legacy World Championship", ""], "the longest name wins");
assert.equal("NAVIgate".split(directory.pattern).length, 1, "part of a word is not a name");
assert.equal(buildSiteDirectory({}).pattern, null);

// Teams were renamed, but old match titles keep the name they were saved with.
{
  const old = (id, matchName, team1Name, team2Name) => ({ id, matchName, team1Name, team2Name, match: { teams: [{ name: team1Name }, { name: team2Name }] } });
  const names = buildSiteDirectory({ matchHistory: [
    old("a", "MLT - Grand Final - Astralis Prime vs Vitality - Map 3", "Astralis 2018", "Vitality 2026"),
    old("b", "Cup - Final - Shared vs Vitality", "NiP 2014", "Vitality 2026"), old("c", "Cup - Final - Shared vs Vitality", "NiP 2026", "Vitality 2026"),
    old("d", "Legacy vs Spirit", "Legacy 2026", "Spirit 2026"),
  ], seasonStore: { futureTournaments: [{ id: "next", name: "Season Finals", status: "Announced" }, { id: "off", name: "Dropped Cup", status: "Cancelled" }, { id: "planned", name: "Played Cup", status: "Field Locked" }] }, tournamentHistory: [{ id: "played", name: "Played Cup" }] });
  assert.equal(names.find("team", "Astralis Prime"), "Astralis 2018");
  assert.equal(names.find("team", "Shared"), null, "a name two teams have used is not guessed");
  assert.equal("CS Legacy beat 2023 · Spirit".split(names.pattern).length, 1, "the site name and line-up labels are not teams");
  assert.equal(names.find("event", "Season Finals").upcoming, true);
  assert.equal(names.find("event", "Dropped Cup"), null);
  assert.equal(names.find("event", "planned").id, "played", "a played event replaces its announcement");
}

// A link inside a button is invalid and cannot be tapped reliably: such rows use LinkRow.
for (const folder of ["pages", "top20", "wrapped"]) for (const file of fs.readdirSync(new URL(`../src/${folder}/`, import.meta.url)).filter((name) => name.endsWith(".jsx"))) {
  const source = fs.readFileSync(new URL(`../src/${folder}/${file}`, import.meta.url), "utf8").replace(/<button\b[^<]*?\/>/g, "");
  for (const block of source.match(/<button\b[\s\S]*?<\/button>/g) || []) assert.ok(!/<(TeamLink|PlayerLink|MatchLink|EventLink|LinkedText)\b/.test(block), `${file} has a link inside a button`);
}
{
  const bad = "<button type=\"button\"><TeamLink name={name} /></button>".replace(/<button\b[^<]*?\/>/g, "");
  assert.match(bad, /<button[\s\S]*TeamLink/, "the check above still sees a link inside a button");
}

// The smaller download must open to exactly the data it was made from, key order included.
{
  const data = { a: "", list: [[], {}, [1, -1, 0, 2.5], "same", "same", null, true, false], nested: { id: "same", kills: [{ id: "x", hs: false }, { id: "y", hs: true }, { hs: true, id: "x" }] }, gone: undefined, holes: [undefined, NaN], when: new Date(0), 7: "number key" };
  const plain = JSON.stringify(data);
  assert.equal(JSON.stringify(unpackData(JSON.parse(JSON.stringify(packData(data))))), plain);
}

// Starting sides come from the lowest numbered round that knows them, in whatever order rounds were saved.
{
  const teams = [{ id: "team-1" }, { id: "team-2" }];
  const match = { teams, rounds: [{ number: 16, teamSides: { "team-1": "CT", "team-2": "TERRORIST" } }, { number: 1, teamSides: {} }, { number: 2, teamSides: { "team-1": "TERRORIST" } }] };
  assert.deepEqual([1, 15, 16, 31, 34].map((number) => getCorrectedTeamSide(match, { number }, "team-2")), ["CT", "CT", "TERRORIST", "TERRORIST", "CT"]);
  assert.equal(getCorrectedTeamSide({ teams, rounds: [{ number: 1 }] }, { number: 1, teamSides: { "team-1": "CT" } }, "team-1"), "CT");
}

// Player totals skip the map win probabilities, but Round Swing must equal the full calculation on a match page.
{
  const players = ["team-1", "team-2"].flatMap((teamId) => [1, 2].map((n) => ({ id: `${teamId}-${n}`, name: `${teamId}-${n}`, teamId, advancedStats: { source: "csgo-log", roundsPlayed: 20 } })));
  const rounds = Array.from({ length: 20 }, (_, index) => {
    const winnerTeamId = index % 5 ? "team-1" : "team-2", loser = winnerTeamId === "team-1" ? "team-2" : "team-1";
    return { number: index + 1, winnerTeamId, playerRoundStats: {}, playerStats: {}, teamSides: { "team-1": index < 15 ? "CT" : "TERRORIST", "team-2": index < 15 ? "TERRORIST" : "CT" }, killFeed: [1, 2].map((n) => ({ killerId: `${winnerTeamId}-1`, victimId: `${loser}-${n}` })), bomb: { planted: index % 2 === 0 } };
  });
  const match = { map: "Mirage", teams: [{ id: "team-1", name: "A", score: 16 }, { id: "team-2", name: "B", score: 4 }], players, rounds };
  const history = [{ id: "m", map: "Mirage", team1Name: "A", team2Name: "B", team1Score: 16, team2Score: 4, match }];
  const full = calculatePlayerRoundSwing(match, calculateMatchSwing({ match, matchHistory: history }));
  const totals = aggregatePlayers(history, history);
  const list = Array.isArray(totals) ? totals : Object.values(totals);
  for (const player of full.players) assert.ok(Math.abs(list.find((item) => item.name === player.playerName).roundSwing - player.wpa * 100) < 1e-9, player.playerName);
  assert.ok(full.players.some((player) => player.wpa > 0));
}

// The admin shows the public site's own pages. Every control is added to them, and visitors never see one.
{
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /<SiteLinksContext\.Provider value=\{siteLinks\}>/, "every admin page gets the public look");
  assert.match(app, /<PublicHomePage\b/, "the admin home includes the public home page");
  const { createServer } = await import("vite");
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const vite = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), server: { middlewareMode: true }, appType: "custom" });
  try {
    const { SiteLinksContext } = await vite.ssrLoadModule("/src/components/SiteLinks.jsx");
    const load = async (name) => (await vite.ssrLoadModule(`/src/pages/${name}.jsx`)).default;
    const none = () => {};
    const show = (Page, props) => renderToString(React.createElement(SiteLinksContext.Provider, { value: { resolve: none, open: none } }, React.createElement(Page, { setPage: none, setSelectedSeries: none, setSeriesDetailsBackPage: none, setSelectedHistoryMatch: none, setSummaryBackPage: none, setSelectedPlayerName: none, setPlayerProfileBackPage: none, setSelectedTeamName: none, setTeamProfileBackPage: none, ...props }))).replaceAll("<!-- -->", "");
    const check = (name, visitor, admin, look, controls) => {
      for (const html of [visitor, admin]) assert.ok(html.includes(look), `${name} has the public look`);
      for (const text of controls) { assert.ok(admin.includes(text), `${name} admin control: ${text}`); assert.ok(!visitor.includes(text), `${name} hides from visitors: ${text}`); }
    };
    const teams = [{ id: "team-1", name: "A" }, { id: "team-2", name: "B" }];
    const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `Player${i}`, teamId: i < 5 ? "team-1" : "team-2", adr: 75 }));
    const rounds = [1, 2].map((number) => ({ number, finalized: true, winnerTeamId: "team-1", teamSides: { "team-1": "CT", "team-2": "TERRORIST" }, playerStats: {}, playerRoundStats: {}, killFeed: [] }));
    const match = { matchName: "A vs B", map: "Nuke", teams, players, rounds };
    const saved = { id: "m1", matchName: "A vs B", map: "Nuke", completedAt: "2026-12-16T20:00:00Z", team1Name: "A", team2Name: "B", team1Score: 2, team2Score: 0, winnerName: "A", match };
    const series = { id: "s1", team1: teams[0], team2: teams[1], bestOf: 3, status: "Pending", games: [] };
    const tournament = { id: "t1", name: "Cup", tier: "B", status: "In Progress", rounds: [{ id: "r1", name: "Final", matches: [series] }] };

    const History = await load("MatchHistoryPage"), history = { matchHistory: [saved], viewHistoryStats: none, viewHistorySeries: none };
    check("Matches", show(History, { ...history, readOnly: true }), show(History, history), "site-title", ["Favorites only", "Add a note", "Delete all matches", "ctl-match"]);
    const Events = await load("TournamentHistoryPage"), events = { tournamentHistory: [{ ...tournament, status: "Completed", champion: teams[0], completedAt: saved.completedAt }], matchHistory: [], viewTournamentReplay: none, viewTournamentStats: none };
    check("Tournaments", show(Events, { ...events, readOnly: true }), show(Events, events), "site-title", ["Delete all tournaments", ">Delete<"]);
    const Event = await load("TournamentPage"), event = { tournament, matchHistory: [], teamDatabase: teams, seasonStore: { seasons: [] }, setSeasonStore: none, tournamentHistory: [], backPage: "home" };
    check("Tournament", show(Event, { ...event, readOnly: true }), show(Event, event), "ev-hero", ["Start best of 3", "Create new tournament"]);
    // Seeds show beside the names, except for a draw that had none.
    const seeded = (mode) => { const [a, b] = teams.map((team, index) => ({ ...team, seed: index + 1 })); return show(Event, { ...event, readOnly: true, tournament: { ...tournament, seedingMode: mode, teams: [b, a] } }); };
    for (const mode of ["elo", "manual"]) for (const text of ['aria-label="Seed 1"', 'aria-label="Seed 2"', "<span>Seeds</span>"]) assert.ok(seeded(mode).includes(text), `${mode}: ${text}`);
    for (const mode of ["random", "manual-groups", undefined]) assert.ok(!seeded(mode).includes("ev-seed"), `${mode} has no seeds`);
    // Starting a new one asks on the page: a blocked browser pop-up made the button do nothing.
    const controls = fs.readFileSync(new URL("../src/pages/TournamentPage.jsx", import.meta.url), "utf8").split("function TournamentControls")[1].split("\nfunction ")[0];
    assert.ok(controls.includes("setAsking(true)") && !controls.includes("window.confirm("), "creating a tournament does not need a browser pop-up");
    const button = (props) => show(Event, { ...event, ...props }).match(/<button[^>]*>Create new tournament/)[0];
    const done = { ...tournament, status: "Completed" };
    assert.ok(button({ tournament: done, tournamentHistory: [done] }).includes("is-main"), "a finished, saved event is safe to replace");
    for (const props of [{}, { tournament: done, tournamentHistory: [] }]) assert.ok(button(props).includes("is-danger"), "an unfinished or unsaved event warns first");
    const Series = await load("SeriesDetailsPage"), one = { selectedSeries: { ...series, tournamentId: "t1", tournamentName: "Cup" }, matchHistory: [], teamDatabase: teams, playerDatabase: players };
    check("Series", show(Series, one), show(Series, { ...one, onUpdateVeto: none, onStartSeries: none }), "mx-hero", ["Series controls", "Generate Automatic Veto", "Save Manual Veto"]);
    const Seasons = await load("SeasonsPage"), seasons = { seasonStore: { activeSeasonId: "s", seasons: [{ id: "s", name: "Season 1", status: "Active", tournamentIds: [] }] }, setSeasonStore: none, tournamentHistory: [], matchHistory: [], teamDatabase: teams, playerDatabase: players };
    check("Seasons", show(Seasons, { ...seasons, readOnly: true }), show(Seasons, seasons), "Season 1", ["Season controls", "New season", "Complete Season"]);
    // The countdown shows every player's whole card.
    const countdown = fs.readFileSync(new URL("../src/top20/countdownSlides.jsx", import.meta.url), "utf8");
    assert.ok(countdown.includes("<Top20Card player={player}") && !countdown.includes("See the full card"));
    // A match leads the home page only while it is being played.
    const Home = await load("PublicHomePage"), playing = { sessionId: "x", status: "live", score: { team1: 1, team2: 0 }, match: { ...match, map: "Mirage" } };
    const home = (liveMatch) => show(Home, { matchHistory: [], tournamentHistory: [], seasonStore: { seasons: [] }, powerRankingSnapshots: [], liveMatch });
    assert.ok(home(playing).includes("Live now"));
    for (const over of [{ ...playing, status: "completed" }, { ...playing, match: { ...playing.match, logTracking: { gameOver: true } } }]) assert.ok(!home(over).includes("is-live"), "a finished match leaves the home page");
    const Summary = await load("SummaryPage"), summary = { match, setMatch: none, matchHistory: [], resetMatch: none, updatePlayerAdr: none };
    check("Match", show(Summary, { ...summary, readOnly: true }), show(Summary, summary), "mx-hero", ["Start new match", "Enter ADR by hand"]);
  } finally { await vite.close(); }
}

// Every portrait file exists, belongs to one team and year only, and is credited unless it comes from the game.
{
  const { OTHER_YEARS, PORTRAITS } = await import("../src/site/portraits.js"), { playerPicture } = await import("../src/site/art.js"), { PHOTO_CREDITS } = await import("../src/site/photoCredits.js");
  const used = [...Object.values(PORTRAITS).flatMap((players) => Object.values(players)), ...Object.values(OTHER_YEARS).flat()];
  assert.equal(new Set(used).size, used.length, "no picture is shared between two line-ups");
  // The exact line-up comes first, without a label. Otherwise the closest year, saying where it is from.
  assert.equal(playerPicture("NiKo", "G2 2023").from, null);
  assert.equal(playerPicture("NiKo", "Falcons 2026").from, "2022");
  assert.equal(playerPicture("device", "Astralis 2018").file, "device");
  assert.equal(playerPicture("device", "100 Thieves 2026").file, "device-2020");
  assert.equal(playerPicture("Nobody", "G2 2023"), null);
  const files = fs.readdirSync(new URL("../public/art/players", import.meta.url)).map((file) => file.replace(".webp", "")).sort();
  assert.deepEqual([...used].sort(), files, "every picture is used and every entry has its picture");
  for (const file of Object.keys(PHOTO_CREDITS)) assert.ok(used.includes(file), `credit without a picture: ${file}`);
  for (const credit of Object.values(PHOTO_CREDITS)) for (const field of ["player", "year", "by", "license", "licenseUrl", "source", "tone"]) assert.ok(credit[field], `${credit.player} ${field}`);
}
// How open spots are filled can change at any time; earned and promised places never move.
{
  const { finalizeAutomaticInvites, inviteMix, reserveQualificationSlots, setInviteMix, updateQualificationSlot } = await import("../src/utils/qualificationEngine.js");
  const field = Array.from({ length: 40 }, (_, index) => ({ id: `q${index}`, name: `Q${index}` }));
  let plan = createFutureTournament({ name: "Finals", tier: "S", fieldSize: 16, status: "Qualification Open" });
  const feeder = createFutureTournament({ name: "Feeder", tier: "B", fieldSize: 8 });
  plan = reserveFutureTournamentQualification(plan, feeder, "top4");
  for (const [method, count] of [["Season Standings invite", 10], ["Power Ranking invite", 1], ["Team Rating invite", 1]]) plan = reserveQualificationSlots(plan, method, count);
  plan = updateQualificationSlot(plan, plan.slots.find((slot) => slot.method === "Season Standings invite").id, { team: field[39], frozen: true });
  assert.equal(inviteMix(plan).total, 11);
  const wanted = { "Season Standings invite": 4, "Power Ranking invite": 3, "Team Rating invite": 3, Wildcard: 1 };
  const mixed = setInviteMix(plan, wanted);
  assert.deepEqual(inviteMix(mixed), { counts: { ...inviteMix(mixed).counts, ...wanted }, total: 11 });
  const kept = (event) => event.slots.filter((slot) => slot.team || slot.sourceFutureEventId);
  assert.equal(kept(plan).length, 5);
  assert.deepEqual(kept(mixed), kept(plan), "earned and promised places stay exactly as they were");
  const { openPlaces, plainSource } = await import("../src/site/events.js");
  assert.deepEqual(openPlaces(mixed).map(([source]) => plainSource(source)).slice(1), ["Season standings", "Power Rankings", "Team rating", "Wild card"]);
  assert.throws(() => setInviteMix(plan, { ...wanted, Wildcard: 0 }), /all 11 spots/);
  assert.throws(() => setInviteMix(plan, { "Season Standings invite": 2, Wildcard: 9 }), /at most 8/);
  assert.equal(inviteMix({ ...plan, status: "Field Locked" }).total, 0);
  // Once the feeder is done, the new mix fills the whole field with different teams.
  let ready = mixed;
  mixed.slots.filter((slot) => slot.sourceFutureEventId).forEach((slot, index) => { ready = updateQualificationSlot(ready, slot.id, { team: field[index] }); });
  const rows = field.map((team, index) => ({ team, rank: index + 1 }));
  const full = finalizeAutomaticInvites(ready, { seasonRows: rows, powerRows: rows, ratingRows: rows, teamDatabase: field, mapCounts: {} });
  assert.equal(new Set(full.slots.map((slot) => slot.team.id)).size, 16);
  assert.equal(full.slots.filter((slot) => slot.method === "Wildcard").length, 1);
}
console.log("v26.12.28 shared admin pages, name links, exact packed data, starting sides and Round Swing regression passed");
