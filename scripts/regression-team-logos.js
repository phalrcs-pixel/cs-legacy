import assert from "node:assert/strict";
import fs from "node:fs";
import { ERA_ROSTER_CATALOG } from "../src/data/eraRosterCatalog.js";
import { teamLogo } from "../src/site/art.js";

const NO_LOGO = ["BC.Game 2026", "HOTU 2026", "Inner Circle 2026", "JiJieHao 2026", "magic 2026"];
for (const { name } of ERA_ROSTER_CATALOG) {
  const logo = teamLogo(name);
  if (NO_LOGO.includes(name)) { assert.equal(logo, null, `${name} has a logo now: take it off this list`); continue; }
  assert.ok(logo && fs.existsSync(new URL(`../public${logo}`, import.meta.url)), `${name} has no logo file`);
}
const different = [["NiP 2014", "NiP 2021"], ["FaZe 2018", "FaZe 2026"], ["Gambit 2017", "Gambit 2021"], ["Heroic 2021", "HEROIC 2026"], ["GamerLegion 2023", "GamerLegion 2026"], ["Liquid 2016", "Liquid 2019"], ["mousesports 2019", "MOUZ 2026"], ["Fnatic 2015", "fnatic 2026"]];
for (const [older, newer] of different) assert.notEqual(teamLogo(older), teamLogo(newer), `${older} keeps its own logo`);
console.log("Team logos: passed");
