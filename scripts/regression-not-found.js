// A wrong address shows "Page not found" instead of the home page, and every real one keeps working.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSiteAddress, playerAtAddress, teamAtAddress } from "../src/utils/siteAddress.js";
import { buildSiteDirectory } from "../src/utils/siteLinks.js";
import { routePath } from "../src/utils/siteRoutes.js";

const source = readFileSync(new URL("../src/pages/PublicPortal.jsx", import.meta.url), "utf8");
const code = source.match(/function safeDecode[\s\S]*?(?=\nfunction findUpdatedSeries)/)[0];
const WRAPPED_TYPES = ["player", "team", "find"];
const route = (pathname) => new Function("window", "isSiteAddress", "WRAPPED_TYPES", `${code}; return routeFromLocation();`)({ location: { pathname } }, isSiteAddress, WRAPPED_TYPES);

// Every address the site itself makes opens the page it was made for.
const refs = { playerName: "é / 100%_2026", teamName: "Virtus.pro 2014", historyMatch: { id: "m 1" }, tournament: { id: "t1" }, place: 20 };
for (const page of ["home", "leaderboard", "player-profile", "team-leaderboard", "team-profile", "match-history", "history-summary", "tournament-history", "tournament-replay", "historical-tournament-stats", "tournament", "tournament-stats", "seasons", "records", "power-rankings", "compare", "news-feed", "top-20"]) {
  assert.equal(route(routePath(page, refs)).page, page);
  assert.equal(route(`${routePath(page, refs)}/`).page, page, "a slash at the end changes nothing");
}
assert.equal(route(routePath("player-profile", refs)).playerName, refs.playerName);
assert.equal(route("/index.html").page, "home");
assert.deepEqual(route("/top-20"), { page: "top-20", place: null });
for (const story of [{ type: "league" }, { type: "find" }, { type: "player", key: "a/b" }, { type: "team", key: "NAVI 2021" }]) {
  assert.deepEqual(route(routePath("wrapped", { story })), { page: "wrapped", story: { type: story.type, key: story.key || "" } });
}
console.log("✓ every real address still opens its page");

for (const path of ["/nope", "/player/x", "/players/a/b", "/teams/a/b", "/matches/a/b", "/tournaments/a/nope", "/tournaments/a/stats/b", "/tournament/nope", "/records/x", "/top-20/0", "/top-20/21", "/top-20/abc", "/wrapped/nope", "/constructor", "/%E0%A4%A"]) {
  assert.equal(route(path).page, "not-found", path);
}
console.log("✓ unknown addresses are not found");

const playerDatabase = [{ id: "p1", name: "s1mple_2021", canonicalName: "s1mple", displayName: "s1mple" }];
const directory = buildSiteDirectory({
  teamDatabase: [{ name: "Astralis 2018" }, { name: "NAVI 2021" }], playerDatabase,
  matchHistory: [{ id: "m1", matchName: "MLT - Final - Old Navi vs Astralis 2018 - Map 1", team1Name: "NAVI 2021", team2Name: "Astralis 2018" }],
});
assert.equal(teamAtAddress(directory, "navi 2021"), "NAVI 2021");
assert.equal(teamAtAddress(directory, "Old Navi"), "NAVI 2021", "a name from an old match title");
assert.equal(teamAtAddress(directory, "Astralis Prime"), "Astralis 2018", "a name from before a rename");
assert.equal(teamAtAddress(directory, "Nobody"), null);
assert.equal(playerAtAddress(directory, playerDatabase, "S1MPLE_2021"), "s1mple_2021");
assert.equal(playerAtAddress(directory, playerDatabase, "s1mple"), "s1mple", "a handle with only year versions");
assert.equal(playerAtAddress(directory, playerDatabase, "nobody"), null);
console.log("✓ old names still open their page; unknown players and teams do not");
