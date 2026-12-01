import assert from "node:assert/strict";
import fs from "node:fs";
import { newsPriority, sortNewsStories } from "../src/utils/newsStories.js";

const stories = sortNewsStories([
  { id: "milestone", type: "milestone", date: "2026-09-03T12:01:00Z" },
  { id: "champion", type: "championship", date: "2026-09-03T12:00:00Z" },
  { id: "series", type: "series-result", date: "2026-09-03T11:59:00Z" },
]);
assert.equal(stories[0].id, "champion", "championships should outrank routine milestones in the recent editorial window");
assert.ok(newsPriority({ type: "record-breaker" }) > newsPriority({ type: "milestone" }));

const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const center = fs.readFileSync(new URL("../src/pages/SeriesDetailsPage.jsx", import.meta.url), "utf8");
const feed = fs.readFileSync(new URL("../src/pages/NewsFeedPage.jsx", import.meta.url), "utf8");
const seasons = fs.readFileSync(new URL("../src/pages/SeasonsPage.jsx", import.meta.url), "utf8");
const seasonEngine = fs.readFileSync(new URL("../src/utils/seasonEngine.js", import.meta.url), "utf8");
const publicPortal = fs.readFileSync(new URL("../src/pages/PublicPortal.jsx", import.meta.url), "utf8");
const home = fs.readFileSync(new URL("../src/pages/HomePage.jsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
assert.match(app, /directToTracker \? "live-match" : "new-match"/);
assert.match(center, /Start Map/);
assert.match(feed, /Top Headlines/);
assert.match(feed, /NEWS_CATEGORIES/);
assert.match(seasons, /Round Swing rank/);
assert.match(seasons, /PROVISIONAL/);
assert.match(seasons, /Top .* comparison/);
assert.match(seasons, /View individual eligibility/);
assert.match(seasons, /Editorial lineup · not an award/);
assert.match(seasons, /manualOverrides/);
assert.match(seasonEngine, /AWP impact/);
assert.match(seasonEngine, /Opening-kill rate/);
assert.match(seasonEngine, /Clutch difficulty/);
assert.match(seasonEngine, /seasonLineup/);
assert.match(publicPortal, /public-mobile-menu-v26/);
assert.match(publicPortal, /Search players or teams/);
assert.equal((publicPortal.match(/\["tournament-history", "Tournaments"\]/g) || []).length, 1);
assert.match(home, /hasSavedMatch \? \(/);
assert.match(home, /home-search-top-v26/);
assert.match(css, /\.public-nav-links-v17\.open/);
assert.match(css, /V25\.2 public mobile UI/);
assert.match(publicPortal, /public-footer-admin-v26/);
assert.doesNotMatch(publicPortal.match(/<nav[\s\S]*?<\/nav>/)?.[0] || "", /href="\/admin"/);
assert.match(css, /V25\.2\.1 denser public mobile layout/);
assert.match(css, /public-news-preview-v17\{display:none\}/);
assert.match(css, /V25\.2\.2 compact every public route/);
assert.match(css, /leaderboard-podium-section\{display:none\}/);
assert.match(css, /season-awards-grid\{display:flex;overflow-x:auto/);
assert.match(css, /player-achievement-list,.season-profile-honor-list,.player-match-list/);

console.log("✓ v25 headlines, Match Center launch, specialized awards, overrides, eligibility, and season lineup verified");
