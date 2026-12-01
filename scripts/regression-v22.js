import assert from "node:assert/strict";
import { createSeason, normalizeSeasonStore, calculateTournamentSummary } from "../src/utils/seasonEngine.js";

const season = createSeason("Season 1", 1);
assert.equal(season.name, "Season 1");
assert.equal(season.status, "Active");

const normalized = normalizeSeasonStore({
  activeSeasonId: season.id,
  seasons: [{ ...season, tournamentIds: ["a", "a", "b"] }],
});
assert.deepEqual(normalized.seasons[0].tournamentIds, ["a", "b"]);
assert.equal(normalized.seasons[0].pointsConfig.tournamentTitle, 100);

const emptySummary = calculateTournamentSummary({ id: "t1", name: "Test", champion: { name: "A" } }, []);
assert.equal(emptySummary.mvp, null);
assert.deepEqual(emptySummary.allStarTeam, []);

console.log("✓ seasons normalize without duplicate tournament membership");
console.log("✓ tournament award fallback handles legacy history safely");
console.log("v22 seasons & legacy regression passed.");
