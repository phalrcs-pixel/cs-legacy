import assert from "node:assert/strict";
import { TrackerDatabase } from "../backend/database.js";
import { applyEraRosterCatalog, ERA_ROSTER_CATALOG, isCurrentTeam, isEraRosterCatalogCurrent, renameCatalogTeamName, renameTeams } from "../src/data/eraRosterCatalog.js";
import { playerPicture } from "../src/site/art.js";
import { createPlayerTeamVersion } from "../src/utils/playerIdentity.js";
import { normalizePublicTrackerData } from "../src/utils/publicData.js";
import { calculateTeamElo } from "../src/utils/teamElo.js";

// Teams of today have no year; line-ups of one year keep theirs. Every old name still leads to the team.
assert.equal(ERA_ROSTER_CATALOG.filter((entry) => isCurrentTeam(entry.name)).length, 38);
assert.ok(ERA_ROSTER_CATALOG.every((entry) => !/ 202[67]$/.test(entry.name)));
assert.equal(renameCatalogTeamName("Spirit 2026"), "Spirit");
assert.equal(renameCatalogTeamName("3DMAX 2026"), "Envy");
assert.equal(renameCatalogTeamName("FaZe 2018"), "FaZe 2018");
assert.equal(new Set(ERA_ROSTER_CATALOG.map((entry) => entry.name.toLowerCase())).size, ERA_ROSTER_CATALOG.length);
assert.equal(playerPicture("donk", "Spirit").from, null, "photos follow the new name");
assert.equal(playerPicture("donk", "Spirit 2026").file, playerPicture("donk", "Spirit").file, "Wrapped still finds them");

const text = { matchName: "Cup - Group A · Decider - The MongolZ 2026 vs BC.Game 2026 - Map 1", id: "era-team-spirit-2026", name: "NAF_2026", versionLabel: "2026 · Liquid", old: "2018 · Astralis", notes: "Spirit 2026 was great" };
assert.deepEqual(renameTeams(text), { ...text, matchName: "Cup - Group A · Decider - The MongolZ vs BC.Game - Map 1", versionLabel: "Liquid" });
const same = { a: [1, { b: "NAVI 2021" }] };
assert.equal(renameTeams(same), same);

// A saved site with the old names.
const fresh = applyEraRosterCatalog();
const was = (name) => (isCurrentTeam(name) ? `${name} 2026` : name);
const teams = fresh.teams.map((team) => ({ ...team, name: was(team.name), catalogKey: was(team.name), catalogVersion: 2216 }));
const players = fresh.players.map((player) => ({ ...player, catalogVersion: 2216, versionLabel: player.era === "2026" ? `2026 · ${player.versionLabel}` : player.versionLabel }));
players.push({ id: "gone", name: "gone_2026", displayName: "gone", canonicalName: "gone", era: "2026", versionLabel: "2026 · Spirit", active: false, teamId: "", archivedTeamName: "Spirit 2026" });
const id = (name) => teams.find((team) => team.name === name).id;
const map = (key, a, b, tournamentId) => ({ id: key, tournamentId, matchName: `Cup - Final - ${a} vs ${b} - Map 1`, map: "Nuke", team1Name: a, team2Name: b, team1Score: 13, team2Score: 5, winnerName: a, completedAt: "2026-12-01T10:00:00.000Z",
  match: { matchName: `Cup - Final - ${a} vs ${b} - Map 1`, teams: [{ id: "team-1", name: a, databaseTeamId: id(a) }, { id: "team-2", name: b, databaseTeamId: id(b) }], players: [], rounds: [] } });
const event = (key) => ({ id: key, name: key, status: "Completed", completedAt: "2026-12-02T10:00:00.000Z", teams: [{ id: id("Spirit 2026"), name: "Spirit 2026" }], rounds: [], mvp: { name: "donk", teamName: "Spirit 2026" }, allStarTeam: [], evps: [] });
const season = { id: "s1", name: "Season 1", status: "Completed", completedAt: "2026-12-03T10:00:00.000Z", tournamentIds: ["old"], finalAwards: { playerOfSeason: { name: "donk", teamName: "Spirit 2026" } }, finalSnapshot: { players: [{ name: "donk", teamName: "Spirit 2026" }], tournaments: [event("old")] } };
const data = { teamDatabase: teams, playerDatabase: players, matchHistory: [map("m1", "Spirit 2026", "NAVI 2021", "new"), map("m2", "Vitality 2026", "Spirit 2026", "new")], tournamentHistory: [event("old"), event("new")],
  seasonStore: { version: 22, activeSeasonId: null, futureTournaments: [{ id: "f", name: "Finals", slots: [{ id: "x", team: { id: id("Spirit 2026"), name: "Spirit 2026" } }] }], seasons: [season] },
  powerRankingSnapshots: [{ id: "p", tournamentId: "new", rankings: [{ teamId: id("Spirit 2026"), name: "Spirit 2026", rank: 1 }] }] };
const db = new TrackerDatabase(":memory:");
try {
  db.replaceBackup({ data });
  assert.ok(db.hasYearTeamNames());
  const revision = db.getStateRevision(), before = db.createBackup().data;
  const pages = calculateTeamElo(normalizePublicTrackerData(before).matchHistory);
  db.renameYearTeams();
  assert.ok(!db.hasYearTeamNames());
  assert.ok(db.getStateRevision() > revision, "an Admin page opened before this cannot save the old names");
  const after = db.createBackup().data;
  assert.ok(isEraRosterCatalogCurrent(after.teamDatabase));
  assert.deepEqual(after.teamDatabase.map((team) => team.id).sort(), before.teamDatabase.map((team) => team.id).sort(), "no copies");
  for (const player of before.playerDatabase) {
    const now = after.playerDatabase.find((item) => item.id === player.id);
    for (const key of ["name", "displayName", "teamId", "statsTeamId", "era", "active"]) assert.equal(now[key], player[key], `${player.name} ${key}`);
  }
  assert.equal(after.playerDatabase.find((player) => player.id === "gone").versionLabel, "Spirit");
  const won = after.matchHistory.find((saved) => saved.id === "m1");
  assert.deepEqual([won.team1Name, won.winnerName, won.match.teams[0].name, won.match.matchName], ["Spirit", "Spirit", "Spirit", "Cup - Final - Spirit vs NAVI 2021 - Map 1"]);
  assert.equal(won.match.teams[0].databaseTeamId, id("Spirit 2026"));
  assert.equal(after.seasonStore.futureTournaments[0].slots[0].team.name, "Spirit");
  assert.equal(after.powerRankingSnapshots[0].rankings[0].name, "Spirit");
  assert.equal(after.tournamentHistory.find((item) => item.id === "new").mvp.teamName, "Spirit");
  // The closed season keeps what it was closed with; its pages show the names of now.
  assert.deepEqual(after.seasonStore.seasons, before.seasonStore.seasons);
  const shown = normalizePublicTrackerData(after);
  assert.equal(shown.seasonStore.seasons[0].finalSnapshot.players[0].teamName, "Spirit");
  assert.ok(!JSON.stringify(shown).includes("Spirit 2026"));
  assert.deepEqual(calculateTeamElo(shown.matchHistory), pages, "the same ratings as before");
  // Admin sends the seasons back as it shows them. The archive does not change.
  db.applyStateDelta({ extras: { seasonStore: shown.seasonStore } });
  assert.deepEqual(db.createBackup().data.seasonStore.seasons[0].finalSnapshot, before.seasonStore.seasons[0].finalSnapshot);
  const reopened = structuredClone(shown.seasonStore); Object.assign(reopened.seasons[0], { completedAt: "2027-01-01T10:00:00.000Z", finalAwards: { playerOfSeason: null } });
  db.applyStateDelta({ extras: { seasonStore: reopened } });
  assert.equal(db.createBackup().data.seasonStore.seasons[0].finalAwards.playerOfSeason, null, "a season closed again gets its new awards");
} finally { db.close(); }

// A player who joins a team of today gets its plain name as label, and a bot name like the others.
const moved = createPlayerTeamVersion(fresh.players, fresh.players.find((player) => player.name === "donk").id, fresh.teams.find((team) => team.name === "Vitality"));
const joined = moved.at(-1);
assert.deepEqual([joined.versionLabel, joined.era, joined.name], ["Vitality", "2026", "donk_2026"]);
console.log("team names regression passed");
