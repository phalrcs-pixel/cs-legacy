import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeSeasonStore } from "../src/utils/seasonEngine.js";
import { buildAutomaticVeto } from "../src/utils/v21MatchIntelligence.js";
import { buildVetoSidePlan } from "../src/utils/vetoSideSelection.js";

const plannedWithTournament = normalizeSeasonStore({
  activeSeasonId: null,
  seasons: [
    { id: "s1", name: "Season 1", status: "Completed", tournamentIds: ["old"] },
    { id: "s2", name: "Season 2", status: "Planned", tournamentIds: ["open"] },
  ],
});
assert.equal(plannedWithTournament.activeSeasonId, "s2");
assert.equal(plannedWithTournament.seasons.find((season) => season.id === "s2")?.status, "Active");

const team1 = { id: "a", name: "Alpha" };
const team2 = { id: "b", name: "Bravo" };
const bo1 = buildAutomaticVeto({ team1, team2, bestOf: 1, matchHistory: [] });
const bo1Plan = buildVetoSidePlan({ veto: bo1, team1, team2, matchHistory: [] });
assert.equal(bo1Plan.length, 1);
assert.equal(bo1Plan[0].method, "coin-flip");

const teamProfile = fs.readFileSync(new URL("../src/pages/TeamProfilePage.jsx", import.meta.url), "utf8");
const playerProfile = fs.readFileSync(new URL("../src/pages/PlayerProfilePage.jsx", import.meta.url), "utf8");
const tournamentPage = fs.readFileSync(new URL("../src/pages/TournamentPage.jsx", import.meta.url), "utf8");
const seriesDetails = fs.readFileSync(new URL("../src/pages/SeriesDetailsPage.jsx", import.meta.url), "utf8");
const records = fs.readFileSync(new URL("../src/pages/RecordsPage.jsx", import.meta.url), "utf8");
const history = fs.readFileSync(new URL("../src/pages/TournamentHistoryPage.jsx", import.meta.url), "utf8");
const botCenter = fs.readFileSync(new URL("../src/pages/BotProfileCenterPage.jsx", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

assert.match(teamProfile, /teamMatches\.sort\(/);
assert.match(playerProfile, /matchResults\.sort\(/);
assert.match(tournamentPage, /compact-clickable-v266/);
assert.match(seriesDetails, /Auto Veto \+ Sides/);
assert.match(records, /Longest Series Win Streak/);
assert.match(history, /\[\.\.\.tournamentHistory\]\.sort/);
assert.match(botCenter, /All tiers/);
assert.match(botCenter, /Rifle \{/);
assert.match(app, /startTournamentMatch\(ref, undefined, false\)/);

console.log("✓ V26.6 profile, season, tournament, records, and admin workflow regression passed.");
