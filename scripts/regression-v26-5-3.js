import assert from "node:assert/strict";
import fs from "node:fs";
import {
  dedupeFeaturedStories,
  selectTopHeadlines,
} from "../src/utils/newsStories.js";

const stories = [
  {
    id: "record-sh1ro",
    type: "record-breaker",
    recordKey: "single-map-rating",
    date: "2026-09-01T10:00:00Z",
    headline: "sh1ro breaks the single-map Rating record",
  },
  {
    id: "record-monesy",
    type: "record-breaker",
    recordKey: "single-map-rating",
    date: "2026-09-02T10:00:00Z",
    headline: "m0NESY breaks the single-map Rating record",
  },
  {
    id: "record-flamez",
    type: "record-breaker",
    recordKey: "single-map-rating",
    date: "2026-09-03T10:00:00Z",
    headline: "flameZ breaks the single-map Rating record",
  },
  {
    id: "champion",
    type: "championship",
    date: "2026-09-03T12:00:00Z",
    headline: "Spirit wins a tournament",
  },
  {
    id: "mvp",
    type: "tournament-mvp",
    date: "2026-09-03T12:00:00Z",
    headline: "sh1ro wins MVP",
  },
];

const featured = dedupeFeaturedStories(stories);
assert.equal(featured.filter((story) => story.type === "record-breaker").length, 1);
assert.equal(featured.find((story) => story.type === "record-breaker")?.id, "record-flamez");

const headlines = selectTopHeadlines(stories, 5);
assert.equal(headlines.filter((story) => story.type === "record-breaker").length, 1);
assert.equal(headlines.find((story) => story.type === "record-breaker")?.id, "record-flamez");

// The complete feed must still retain every historical record story.
assert.equal(stories.filter((story) => story.type === "record-breaker").length, 3);

const newsFeedSource = fs.readFileSync(new URL("../src/pages/NewsFeedPage.jsx", import.meta.url), "utf8");
assert.match(newsFeedSource, /formatNewsRating\(tournament\.mvp\.rating\)/);
assert.match(newsFeedSource, /formatNewsCount\(tournament\.mvp\.kills\)/);
assert.doesNotMatch(newsFeedSource, /`\$\{tournament\.mvp\.rating\} Rating/);

console.log("v26.5.3 regression passed");
