import assert from "node:assert/strict";
import { parseCsgoLog } from "../shared/statEngine/csgoLogParser.js";
import { getPhaseMetadata } from "../src/utils/matchInsights.js";
import {
  buildPlayerStatsForSide,
  getCorrectedTeamSide,
  getCorrectedWinnerSide,
} from "../src/utils/sideStats.js";
import { buildTestLabPlayerStats } from "../src/utils/testLabStats.js";

const match = {
  teams: [
    { id: "team-1", name: "Alpha" },
    { id: "team-2", name: "Bravo" },
  ],
  players: [
    { id: "a", masterPlayerId: "a", name: "AlphaOne", teamId: "team-1", adr: 0 },
    { id: "b", masterPlayerId: "b", name: "BravoOne", teamId: "team-2", adr: 0 },
  ],
};

const log = [];
for (let round = 1; round <= 15; round += 1) {
  log.push(`L 08/15/2026 - 06:${String(round).padStart(2, "0")}:00: World triggered "Round_Start"`);
  log.push(`L 08/15/2026 - 06:${String(round).padStart(2, "0")}:05: "AlphaOne<1><STEAM_1:0:1><CT>" attacked "BravoOne<2><STEAM_1:0:2><TERRORIST>" with "m4a1" (damage "10") (damage_armor "0") (health "90") (armor "0")`);
  log.push(`L 08/15/2026 - 06:${String(round).padStart(2, "0")}:50: Team "CT" triggered "SFUI_Notice_CTs_Win"`);
  log.push(`L 08/15/2026 - 06:${String(round).padStart(2, "0")}:51: World triggered "Round_End"`);
}

// Source emits these after R15 has ended. They belong to R16, not R15.
log.push('L 08/15/2026 - 06:16:00: "AlphaOne<1><STEAM_1:0:1>" switched from team <CT> to <TERRORIST>');
log.push('L 08/15/2026 - 06:16:00: "BravoOne<2><STEAM_1:0:2>" switched from team <TERRORIST> to <CT>');
log.push('L 08/15/2026 - 06:16:01: World triggered "Round_Start"');
log.push('L 08/15/2026 - 06:16:05: "AlphaOne<1><STEAM_1:0:1><TERRORIST>" attacked "BravoOne<2><STEAM_1:0:2><CT>" with "ak47" (damage "20") (damage_armor "0") (health "80") (armor "0")');
log.push('L 08/15/2026 - 06:16:50: Team "TERRORIST" triggered "SFUI_Notice_Terrorists_Win"');
log.push('L 08/15/2026 - 06:16:51: World triggered "Round_End"');

const parsed = parseCsgoLog(log.join("\n"), match);
assert.equal(parsed.rounds.length, 16);
assert.equal(parsed.rounds[14].number, 15);
assert.equal(parsed.rounds[14].teamSides["team-1"], "CT", "R15 must retain first-half side");
assert.equal(parsed.rounds[15].teamSides["team-1"], "TERRORIST", "R16 must receive switched side");

const phases = getPhaseMetadata(parsed.rounds);
assert.equal(phases[14].marker, "", "halftime divider must not appear before R15");
assert.equal(phases[14].isPistol, false, "R15 is not a pistol round");
assert.equal(phases[15].marker, "HALFTIME", "halftime divider belongs before R16");
assert.equal(phases[15].isPistol, true, "R16 is the second-half pistol");

// Historical repair: simulate a v21.3.1 record where the post-R15 switch was
// already written into R15. The view/stat layer must still put R15 on CT.
const legacy = {
  ...structuredClone(match),
  rounds: structuredClone(parsed.rounds),
  players: match.players.map((player) => ({
    ...player,
    adr: parsed.players[player.id]?.adr || 0,
    advancedStats: parsed.players[player.id]?.advancedStats || null,
  })),
};
legacy.rounds[14].teamSides = { "team-1": "TERRORIST", "team-2": "CT" };
legacy.rounds[14].winnerSide = "TERRORIST";
legacy.rounds[14].playerRoundStats.a.side = "TERRORIST";
legacy.rounds[14].playerRoundStats.b.side = "CT";
assert.equal(getCorrectedTeamSide(legacy, legacy.rounds[14], "team-1"), "CT");
assert.equal(getCorrectedWinnerSide(legacy, legacy.rounds[14]), "CT");
assert.equal(getCorrectedTeamSide(legacy, legacy.rounds[15], "team-1"), "TERRORIST");

const alpha = legacy.players.find((player) => player.id === "a");
const alphaCt = buildPlayerStatsForSide(legacy, alpha, "ct");
const alphaT = buildPlayerStatsForSide(legacy, alpha, "t");
assert.equal(alphaCt.roundsPlayed, 15, "CT split must include R15");
assert.equal(alphaT.roundsPlayed, 1, "T split must start at R16");
assert.equal(Number(alphaCt.averageAdr).toFixed(1), "10.0");
assert.equal(Number(alphaT.averageAdr).toFixed(1), "20.0");

const lab = buildTestLabPlayerStats([{ match: legacy }], "ct");
const labAlpha = lab.find((player) => player.name === "AlphaOne");
assert.equal(labAlpha.roundsPlayed, 15);
assert.equal(labAlpha.averageAdr.toFixed(1), "10.0");

console.log("✓ halftime switch is applied to R16, never retroactively to R15");
console.log("✓ historical R15 side metadata is repaired for summaries and side splits");
console.log("✓ Testing Lab CT/T filters aggregate corrected side-only stats");
console.log("v21.4 side-split + halftime regression passed.");
