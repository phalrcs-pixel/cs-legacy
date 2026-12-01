import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateSeasonAwards, createFinalSeasonAwards, getPlayerSeasonHonors } from "../src/utils/seasonEngine.js";
import { buildCsBotConsoleCommand, buildCsBotConsoleCommandGroups, getPlannedTeamOneSide } from "../src/utils/csConsoleSetup.js";
import { applyEraRosterCatalog } from "../src/data/eraRosterCatalog.js";

function player(id, maps, rating, adr, kd, kast) {
  return {
    id,
    name: id,
    displayName: id,
    teamName: `${id} Team`,
    role: "Rifler",
    maps,
    roundsPlayed: maps * 20,
    rating,
    adr,
    kd,
    kast,
    kills: maps * 15,
    openingAttempts: 0,
    clutchAttempts: 0,
    ratingStdDev: 0.08,
    mapsAboveOne: maps,
    mapsAbove115: Math.floor(maps / 2),
  };
}

const previousPlayers = [
  player("Alpha", 10, 1.00, 70, 1.00, 68),
  player("Bravo", 10, 1.10, 78, 1.08, 72),
  player("LowSample", 2, 0.80, 55, 0.70, 60),
];
const currentPlayers = [
  player("Alpha", 10, 1.25, 88, 1.30, 77),
  player("Bravo", 10, 1.15, 80, 1.12, 73),
  player("NewStar", 10, 1.40, 95, 1.50, 82),
  player("LowSample", 10, 1.30, 90, 1.40, 80),
];

const awards = calculateSeasonAwards(currentPlayers, [], [], { players: previousPlayers, seasonName: "Season 1" });
assert.equal(awards.mostImproved.name, "Alpha", "the largest qualified year-over-year improvement wins");
assert.equal(awards.mostImproved.previousRating, 1);
assert.equal(awards.mostImproved.ratingGain, 0.25);
assert.equal(awards.mostImprovedEligibleCount, 2, "new players and low-sample baselines are excluded");
assert.ok(!awards.races.improved.some((candidate) => candidate.name === "NewStar"));
assert.ok(!awards.races.improved.some((candidate) => candidate.name === "LowSample"));

const finalAwards = createFinalSeasonAwards(awards);
assert.equal(finalAwards.mostImproved.name, "Alpha");
assert.equal(finalAwards.previousSeasonName, "Season 1");
assert.equal(finalAwards.races.improved.length, 2);

const honors = getPlayerSeasonHonors("Alpha", {
  seasons: [{ id: "season-2", name: "Season 2", status: "Completed", finalAwards }],
});
assert.ok(honors.some((honor) => honor.label === "Most Improved"), "Most Improved appears on player profiles");

const consoleMatch = {
  hostTimescale: 2,
  teams: [{ name: "Liquid 2019" }, { name: "Cloud9 2018" }],
  players: [
    { teamId: "team-1", name: "Stewie2K_2019" },
    { teamId: "team-1", name: "NAF" },
    { teamId: "team-1", name: "Twistzz" },
    { teamId: "team-1", name: "EliGE" },
    { teamId: "team-1", name: "nitr0" },
    { teamId: "team-2", name: "Stewie2K_2018" },
    { teamId: "team-2", name: "tarik" },
    { teamId: "team-2", name: "autimatic" },
    { teamId: "team-2", name: "RUSH" },
    { teamId: "team-2", name: "Skadoodle" },
  ],
  tournamentStartingSides: { ctStartTeamName: "Cloud9 2018" },
};
assert.equal(getPlannedTeamOneSide(consoleMatch), "t");
const consoleCommand = buildCsBotConsoleCommand(consoleMatch, "t");
assert.ok(consoleCommand.startsWith("mp_autoteambalance 0; mp_limitteams 0; mp_defuser_allocation 2; bot_allow_grenades 0"));
assert.ok(!consoleCommand.includes("bot_kick"));
assert.ok(consoleCommand.includes("bot_add_t Stewie2K_2019"));
assert.ok(consoleCommand.includes("bot_add_ct Stewie2K_2018"));

const consoleCommandGroups = buildCsBotConsoleCommandGroups(consoleMatch, "t");
assert.deepEqual(consoleCommandGroups.map((group) => group.id), ["settings", "bots"]);
assert.ok(consoleCommandGroups.every((group) => group.command.length < 255), "every paste block stays below the console input limit");
assert.ok(consoleCommandGroups[0].command.includes("mp_overtime_enable 1"));
assert.ok(consoleCommandGroups[0].command.includes("host_timescale 2"));
assert.equal((consoleCommandGroups[1].command.match(/bot_add_ct/g) || []).length, 5, "all five CT bots are included");
assert.equal((consoleCommandGroups[1].command.match(/bot_add_t/g) || []).length, 5, "all five T bots are included");
assert.ok(consoleCommandGroups[1].command.includes("bot_add_ct Stewie2K_2018"));
assert.ok(consoleCommandGroups[1].command.includes("bot_add_t Stewie2K_2019"));

const catalog = applyEraRosterCatalog([], []);
catalog.teams.forEach((teamOne, teamOneIndex) => {
  catalog.teams.slice(teamOneIndex + 1).forEach((teamTwo) => {
    const players = [
      ...catalog.players.filter((candidate) => candidate.teamId === teamOne.id).map((candidate) => ({ ...candidate, teamId: "team-1" })),
      ...catalog.players.filter((candidate) => candidate.teamId === teamTwo.id).map((candidate) => ({ ...candidate, teamId: "team-2" })),
    ];
    const botGroup = buildCsBotConsoleCommandGroups({ players }, "ct").find((group) => group.id === "bots");
    assert.ok(botGroup.command.length < 255, `${teamOne.name} vs ${teamTwo.name} exceeds the console input limit`);
  });
});

const tournamentSource = fs.readFileSync(new URL("../src/pages/TournamentPage.jsx", import.meta.url), "utf8");
assert.ok(tournamentSource.includes("8-Team C-Tier Open Cup"));
assert.ok(tournamentSource.includes("16-Team B-Tier Challenger"));
assert.ok(tournamentSource.includes('setTournamentTier("C")'));
assert.ok(tournamentSource.includes('setTournamentTier("B")'));

console.log("✓ v22.13 C/B presets, Most Improved award, overtime settings, and combined bot command verified");
