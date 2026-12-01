import assert from "node:assert/strict";
import { parseCsgoLog } from "../shared/statEngine/csgoLogParser.js";
import { sameLiveMatchIdentity } from "../shared/statEngine/liveMatchIdentity.js";

const current = {
  liveSessionToken: "session-current",
  teams: [
    { id: "team-1", name: "Fnatic 2015" },
    { id: "team-2", name: "The MongolZ" },
  ],
  players: [
    "pronax", "olofmeister", "flusha", "JW", "KRIMZ",
    "bLitz", "Techno", "Senzu", "mzinho", "910",
  ].map((name, index) => ({
    id: `${index < 5 ? "team-1" : "team-2"}-${index}`,
    teamId: index < 5 ? "team-1" : "team-2",
    name,
  })),
};

const stale = {
  ...current,
  teams: [
    { id: "team-1", name: "Vitality" },
    { id: "team-2", name: "ENCE 2019" },
  ],
  players: current.players.map((player, index) => ({
    ...player,
    name: `old-player-${index}`,
  })),
};

assert.equal(sameLiveMatchIdentity(current, stale), false, "stale roster must be rejected even with same session token");
assert.equal(sameLiveMatchIdentity(current, structuredClone(current)), true, "identical live roster should be accepted");

const unicodeRoster = structuredClone(current);
unicodeRoster.players[0].name = "\u200Bpronax\uFEFF";
assert.equal(sameLiveMatchIdentity(current, unicodeRoster), true, "invisible Unicode must not break roster identity");

const log = [
  'L 08/09/2026 - 12:00:00: World triggered "Round_Start"',
  'L 08/09/2026 - 12:00:10: "pronax<1><STEAM_1:0:1><CT>" attacked "bLitz<6><STEAM_1:0:6><TERRORIST>" with "m4a1" (damage "50") (damage_armor "0") (health "50") (armor "0")',
  'L 08/09/2026 - 12:00:20: "pronax<1><STEAM_1:0:1><CT>" killed "bLitz<6><STEAM_1:0:6><TERRORIST>" with "m4a1"',
  'L 08/09/2026 - 12:01:00: Team "CT" triggered "SFUI_Notice_CTs_Win"',
  'L 08/09/2026 - 12:01:01: World triggered "Round_End"',
].join("\n");

const parsed = parseCsgoLog(log, current);
assert.equal(parsed.diagnostics.matchedPlayers, 2, "current roster should match raw log names");
assert.equal(parsed.diagnostics.winnersDetected, 1, "winner should resolve once roster sides are recognized");
assert.equal(parsed.rounds[0].winnerTeamId, "team-1", "CT winner should map to Fnatic team from recognized side");

console.log("v19.6 regression passed: stale roster guard + raw-log player/winner matching.");
