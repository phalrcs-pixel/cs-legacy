import assert from "node:assert/strict";
import fs from "node:fs";
import {
  applyEraRosterCatalog,
  ERA_ROSTER_CATALOG,
  ROSTER_CATALOG_VERSION,
} from "../src/data/eraRosterCatalog.js";
import { analyzeBotProfileStore, parseBotProfile } from "../src/utils/botProfileCenter.js";

assert.equal(ROSTER_CATALOG_VERSION, 2212, "roster catalog migration version advances");
assert.equal(ERA_ROSTER_CATALOG.length, 64, "the 64-team universe remains intact");

const expectedRosters = {
  "paiN 2026": ["snow", "saffee", "Rkzinho", "biguzera", "Tatu"],
  "PARIVISION 2026": ["FL1T", "Jame", "xiELO", "zweih", "HObbit"],
  "NiP 2026": ["stavn", "sjuush", "adamb", "xKacpersky", "Krimbo"],
  "BC.Game 2026": ["s1mple", "asap", "Magisk", "Senzu", "mzinho"],
  "The MongolZ 2026": ["910", "mzinho", "Senzu", "Techno", "bLitz"],
};

const seeded = applyEraRosterCatalog([], []);
const teamByName = new Map(seeded.teams.map((team) => [team.name, team]));
for (const [teamName, expected] of Object.entries(expectedRosters)) {
  const team = teamByName.get(teamName);
  assert.ok(team, `${teamName} exists`);
  const roster = seeded.players
    .filter((player) => player.teamId === team.id && player.active !== false)
    .map((player) => player.displayName);
  assert.deepEqual(roster, expected, `${teamName} active five is current`);
}

const oldRosters = {
  "paiN 2026": ["snow", "saffee", "piriajr", "biguzera", "vsm"],
  "PARIVISION 2026": ["FL1T", "Jame", "xiELO", "zweih", "slaxejezzz"],
  "NiP 2026": ["stavn", "sjuush", "n0te", "xKacpersky", "Krimbo"],
  "BC.Game 2026": ["s1mple", "electroNic", "Magisk", "Senzu", "mzinho"],
};
const teamIds = {
  "paiN 2026": "pain",
  "PARIVISION 2026": "pari",
  "NiP 2026": "nip",
  "BC.Game 2026": "bc",
};
const legacyTeams = Object.entries(teamIds).map(([name, id]) => ({ id, name, catalogVersion: 2211 }));
const legacyPlayers = [];
for (const [teamName, roster] of Object.entries(oldRosters)) {
  const teamId = teamIds[teamName];
  for (const displayName of roster) {
    const expansion = teamName !== "paiN 2026";
    const internalName = expansion ? `${displayName}_2026` : displayName;
    legacyPlayers.push({
      id: `saved-${teamId}-${displayName.toLowerCase()}`,
      name: internalName,
      displayName,
      canonicalName: displayName,
      era: "2026",
      teamId,
      active: true,
      catalogVersion: 2211,
    });
  }
}
const legacyIdByTeamAndName = new Map(legacyPlayers.map((player) => [`${player.teamId}:${player.displayName}`, player.id]));
const migrated = applyEraRosterCatalog(legacyTeams, legacyPlayers);

// Four supplied teams contributed 20 saved records. Five outgoing records stay
// archived, five replacements are added, and the other 60 teams contribute 300
// fresh active records: 325 records total, 320 active.
assert.equal(migrated.players.length, 325, "catalog refresh does not duplicate unchanged expansion-team players");
assert.equal(migrated.players.filter((player) => player.active !== false).length, 320, "exactly 320 players remain active");

const unchanged = {
  "paiN 2026": ["snow", "saffee", "biguzera"],
  "PARIVISION 2026": ["FL1T", "Jame", "xiELO", "zweih"],
  "NiP 2026": ["stavn", "sjuush", "xKacpersky", "Krimbo"],
  "BC.Game 2026": ["s1mple", "Magisk", "Senzu", "mzinho"],
};
for (const [teamName, names] of Object.entries(unchanged)) {
  const teamId = teamIds[teamName];
  for (const displayName of names) {
    const player = migrated.players.find((candidate) => candidate.teamId === teamId && candidate.displayName === displayName && candidate.active !== false);
    assert.ok(player, `${teamName} keeps ${displayName}`);
    assert.equal(player.id, legacyIdByTeamAndName.get(`${teamId}:${displayName}`), `${displayName} keeps the same database player ID`);
  }
}

for (const [displayName, id, teamName] of [
  ["piriajr", "saved-pain-piriajr", "paiN 2026"],
  ["vsm", "saved-pain-vsm", "paiN 2026"],
  ["slaxejezzz", "saved-pari-slaxejezzz", "PARIVISION 2026"],
  ["n0te", "saved-nip-n0te", "NiP 2026"],
  ["electroNic", "saved-bc-electronic", "BC.Game 2026"],
]) {
  const player = migrated.players.find((candidate) => candidate.id === id);
  assert.ok(player, `${displayName} is preserved`);
  assert.equal(player.teamId, "", `${displayName} is detached from the active team`);
  assert.equal(player.active, false, `${displayName} is inactive rather than deleted`);
  assert.equal(player.archivedTeamName, teamName, `${displayName} keeps its former team label`);
}

const active = migrated.players.filter((player) => player.active !== false);
for (const name of ["Rkzinho", "Tatu", "HObbit", "adamb", "asap"]) {
  assert.ok(active.some((player) => player.displayName === name), `${name} is now an active roster player`);
}

const profileText = fs.readFileSync(new URL("../public/private/botprofile-v64-era-2026-form.db", import.meta.url), "utf8");
const profileStore = parseBotProfile(profileText, "botprofile-v64-era-2026-form.db");
const fresh = applyEraRosterCatalog([], []);
const botAnalysis = analyzeBotProfileStore(profileStore, fresh.players, []);
assert.equal(profileStore.profiles.length, 320, "included bot profile still contains one profile per active player");
assert.equal(botAnalysis.matched, 320, "all active players have a matching bot profile");
assert.equal(botAnalysis.missingProfiles.length, 0, "no new active player is missing a bot profile");
assert.equal(botAnalysis.extraProfiles.length, 0, "outgoing players are not left in the active bot profile set");
assert.equal(botAnalysis.duplicateNames.length, 0, "new bot names remain unique");

console.log("✓ v26.10.2 modern roster migration and archived-player preservation verified");
