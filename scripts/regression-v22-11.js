import assert from "node:assert/strict";
import {
  applyEraRosterCatalog,
  ERA_ROSTER_CATALOG,
  isEraRosterCatalogCurrent,
  migrateMatchHistoryTeamNames,
  migrateTournamentTeamNames,
} from "../src/data/eraRosterCatalog.js";
import { buildPlayerCareerLeaderboard } from "../src/utils/playerCareerStats.js";
import { getPlayerVersions } from "../src/utils/playerIdentity.js";

assert.equal(ERA_ROSTER_CATALOG.length, 64, "the default universe contains 64 teams");

const seeded = applyEraRosterCatalog([], []);
const activePlayers = seeded.players.filter((player) => player.active !== false);
assert.equal(seeded.teams.length, 64, "fresh databases receive all 64 teams");
assert.equal(activePlayers.length, 320, "every default team has five active player profiles");
assert.equal(new Set(activePlayers.map((player) => player.name.toLowerCase())).size, 320, "all internal bot names are unique");
assert.equal(isEraRosterCatalogCurrent([]), false, "an empty roster is not marked current");
assert.equal(isEraRosterCatalogCurrent(seeded.teams), true, "all 64 catalog teams are recognized from their saved data");
assert.equal(
  isEraRosterCatalogCurrent(seeded.teams.slice(0, 32)),
  false,
  "a stale 32-team backend snapshot is migrated even after a browser previously completed the upgrade"
);

const navi = seeded.teams.find((team) => team.name === "NAVI 2021");
const bcGame = seeded.teams.find((team) => team.name === "BC.Game 2026");
const naviSimple = activePlayers.find((player) => player.teamId === navi.id && player.displayName === "s1mple");
const bcSimple = activePlayers.find((player) => player.teamId === bcGame.id && player.displayName === "s1mple");
assert.equal(naviSimple.name, "s1mple", "the existing NAVI profile keeps its old log name");
assert.equal(bcSimple.name, "s1mple_2026", "the BC.Game era receives a separate log name");
assert.equal(getPlayerVersions(seeded.players, naviSimple).length, 2, "both s1mple eras are linked for profile navigation");

const existing = applyEraRosterCatalog(
  [{ id: "saved-navi", name: "NAVI 2021" }],
  [{ id: "saved-simple", name: "s1mple", teamId: "saved-navi" }]
);
assert.equal(existing.teams.find((team) => team.name === "NAVI 2021").id, "saved-navi", "existing team IDs are preserved");
assert.equal(existing.players.find((player) => player.name === "s1mple").id, "saved-simple", "existing player IDs are preserved");

const correctedRoster = (teamName) => {
  const team = seeded.teams.find((candidate) => candidate.name === teamName);
  return activePlayers.filter((player) => player.teamId === team.id).map((player) => player.displayName);
};
assert.deepEqual(correctedRoster("Liquid 2019"), ["Stewie2K", "NAF", "Twistzz", "EliGE", "nitr0"]);
assert.deepEqual(correctedRoster("Luminosity 2016"), ["FalleN", "fnx", "TACO", "fer", "coldzera"]);
assert.deepEqual(correctedRoster("Heroic 2021"), ["refrezh", "TeSeS", "sjuush", "stavn", "cadiaN"]);

const renamedHistory = migrateMatchHistoryTeamNames([{ match: { teams: [{ id: "a", name: "Astralis Prime" }, { id: "b", name: "G2" }] } }]);
assert.deepEqual(renamedHistory[0].match.teams.map((team) => team.name), ["Astralis 2018", "G2 2026"], "old match-history team names follow the renamed profiles");
const renamedTournament = migrateTournamentTeamNames({ name: "Legacy Cup", teams: [{ name: "Legacy" }], champion: { name: "Astralis Prime" } });
assert.equal(renamedTournament.name, "Legacy Cup", "tournament names are not rewritten");
assert.equal(renamedTournament.teams[0].name, "Legacy 2026");
assert.equal(renamedTournament.champion.name, "Astralis 2018");

function savedMatch(player, teamName, id) {
  return {
    match: {
      teams: [{ id: "team-1", name: teamName }],
      players: [{ ...player, id, masterPlayerId: player.id, teamId: "team-1", adr: 80 }],
      rounds: [{ number: 1, winnerTeamId: "team-1", playerStats: { [id]: { kills: 1, assists: 0, deaths: 0 } } }],
    },
  };
}

const leaderboard = buildPlayerCareerLeaderboard([
  savedMatch(naviSimple, "NAVI 2021", "match-simple-2021"),
  savedMatch(bcSimple, "BC.Game 2026", "match-simple-2026"),
]);
assert.equal(leaderboard.length, 2, "different eras occupy separate leaderboard rows");
assert.deepEqual(new Set(leaderboard.map((player) => player.versionLabel)), new Set(["2021 · NAVI", "2026 · BC.Game"]));

console.log("✓ v22.11 era rosters, identities, and separate leaderboard entries verified");
