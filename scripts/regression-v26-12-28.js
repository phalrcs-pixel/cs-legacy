import assert from "node:assert/strict";
import fs from "node:fs";
import { buildSiteDirectory } from "../src/utils/siteLinks.js";

// Names on the public site open their own page.
const event = { id: "worlds", name: "CS Legacy World Championship" };
const saved = { id: "m1", match: { teams: [{ name: "Virtus.pro 2014" }, { name: "NAVI 2021" }], players: [{ name: "guest" }] } };
const directory = buildSiteDirectory({ matchHistory: [saved], teamDatabase: [{ name: "NAVI" }, { name: "NAVI 2021" }], playerDatabase: [{ id: "ethan_2019", name: "Ethan_2019" }], tournamentHistory: [event] });
assert.equal(directory.find("team", " navi 2021 "), "NAVI 2021");
assert.equal(directory.find("team", "Virtus.pro 2014"), "Virtus.pro 2014", "a team known only from a match still has a page");
assert.equal(directory.find("player", "ethan_2019"), "Ethan_2019");
assert.equal(directory.find("player", "guest"), "guest");
assert.equal(directory.find("match", "m1"), saved);
assert.equal(directory.find("event", "worlds"), event);
assert.equal(directory.find("event", event.name), event);
for (const [type, value] of [["team", "Team 1"], ["player", ""], ["match", undefined], ["event", null], ["other", "NAVI"]]) assert.equal(directory.find(type, value), null);
assert.deepEqual("NAVI 2021 wins CS Legacy World Championship".split(directory.pattern), ["", "NAVI 2021", " wins ", "CS Legacy World Championship", ""], "the longest name wins");
assert.equal("NAVIgate".split(directory.pattern).length, 1, "part of a word is not a name");
assert.equal(buildSiteDirectory({}).pattern, null);

// A link inside a button is invalid and cannot be tapped reliably: such rows use LinkRow.
for (const folder of ["pages", "top20"]) for (const file of fs.readdirSync(new URL(`../src/${folder}/`, import.meta.url)).filter((name) => name.endsWith(".jsx"))) {
  const source = fs.readFileSync(new URL(`../src/${folder}/${file}`, import.meta.url), "utf8").replace(/<button\b[^<]*?\/>/g, "");
  for (const block of source.match(/<button\b[\s\S]*?<\/button>/g) || []) assert.ok(!/<(TeamLink|PlayerLink|MatchLink|EventLink|LinkedText)\b/.test(block), `${file} has a link inside a button`);
}
{
  const bad = "<button type=\"button\"><TeamLink name={name} /></button>".replace(/<button\b[^<]*?\/>/g, "");
  assert.match(bad, /<button[\s\S]*TeamLink/, "the check above still sees a link inside a button");
}
console.log("v26.12.28 name links regression passed");
