// Visitors never receive a bot's difficulty or settings, and their forecasts still match Admin's.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase, withoutPrivateMatchData } from "../backend/database.js";
import { createBackendServer } from "../backend/httpApi.js";
import { normalizePublicTrackerData } from "../src/utils/publicData.js";
import { buildSeriesPrediction } from "../src/utils/v21MatchIntelligence.js";

const TIERS = ["Elite", "Expert", "VeryHard", "Hard", "Tough"];
const teams = ["Alpha", "Bravo", "Charlie"].map((name, index) => ({ id: `t${index}`, name }));
const players = teams.flatMap((team, t) => [0, 1, 2, 3, 4].map((n) => ({ id: `p${t}${n}`, name: `${team.name}${n}`, teamId: team.id, active: true })));
const profiles = players.map((player, index) => ({ name: player.name, tier: TIERS[(index * index + Math.floor(index / 5)) % 5], role: "Rifler", configSignature: "settings-v1:secret" }));
const savedMatch = (id, a, b, recorded) => {
  const rows = [a, b].flatMap((team, side) => players.filter((player) => player.teamId === `t${team}`)
    .map((player, n) => ({ id: player.id, name: player.name, teamId: `side${side}`, ...(recorded === "row" ? { botTier: TIERS[(n + side) % 5], botConfigSignature: "settings-v1:secret" } : {}) })));
  const snapshot = recorded === "snapshot" ? { revisionId: "r", recordedAt: "2026-12-20T00:00:00Z", profiles: Object.fromEntries(rows.map((row, n) => [row.name.toLowerCase(), { tier: TIERS[(n * 2) % 5], configSignature: "settings-v1:secret" }])) } : undefined;
  return { id, completedAt: `2026-12-2${id.length}T00:00:00Z`, team1Name: teams[a].name, team2Name: teams[b].name, team1Score: 16, team2Score: 9,
    match: { matchName: id, map: "Mirage", teams: [{ id: "side0", name: teams[a].name }, { id: "side1", name: teams[b].name }], players: rows, rounds: [], ...(snapshot ? { botProfileSnapshot: snapshot } : {}) } };
};
const matchHistory = [savedMatch("m", 0, 1, "row"), savedMatch("mm", 1, 2, "snapshot"), savedMatch("mmm", 2, 0, "none")];

const db = new TrackerDatabase(":memory:");
db.replaceBackup({ data: { matchHistory, teamDatabase: teams, playerDatabase: players, tournamentHistory: [] } });
db.setMeta("extraBackupData", { botProfileStore: { profiles } });
const payload = db.createPublicData();
const text = JSON.stringify(payload);
for (const secret of ["botTier", "botConfigSignature", "configSignature", "settings-v1", "lineupProfiles", "botProfileSnapshot", ...TIERS]) {
  assert.ok(!text.includes(secret), `visitors never receive ${secret}`);
}
assert.ok(!JSON.stringify(withoutPrivateMatchData(matchHistory[1].match)).includes("settings-v1"), "nor does a live match carry it");

const shown = { matchHistory: payload.data.matchHistory, teamDatabase: teams, playerDatabase: players, teamStrengths: payload.data.teamStrengths };
const admin = { matchHistory, teamDatabase: teams, playerDatabase: players, lineupProfiles: profiles };
let uneven = 0;
for (const [a, b] of [[0, 1], [1, 0], [1, 2], [2, 1], [2, 0], [0, 2]]) {
  const ask = { team1Name: teams[a].name, team2Name: teams[b].name, bestOf: 3, maps: ["Mirage", "Nuke", "Inferno"] };
  for (const index of [-1, 0, 1, 2]) {
    const names = matchHistory[index]?.match.teams.map((team) => team.name) || [];
    if (index >= 0 && !(names.includes(ask.team1Name) && names.includes(ask.team2Name))) continue;
    const mine = buildSeriesPrediction({ ...admin, ...ask, playedMatch: matchHistory[index] || null }).team1SeriesProbability;
    const theirs = buildSeriesPrediction({ ...shown, ...ask, playedMatch: payload.data.matchHistory[index] || null }).team1SeriesProbability;
    assert.ok(Math.abs(mine - theirs) < 1e-9, `${ask.team1Name} v ${ask.team2Name}: ${mine} and ${theirs}`);
    if (Math.abs(mine - 0.5) > 0.02) uneven += 1;
  }
}
assert.ok(uneven > 4, "the lineups really do move these forecasts");
assert.equal(normalizePublicTrackerData(payload).teamStrengths.length, 3);

const site = fs.mkdtempSync(path.join(os.tmpdir(), "private-bots-"));
fs.mkdirSync(path.join(site, "assets", "private"), { recursive: true });
fs.mkdirSync(path.join(site, "private"));
fs.writeFileSync(path.join(site, "index.html"), "<html></html>");
fs.writeFileSync(path.join(site, "assets", "index-1.js"), "open");
fs.writeFileSync(path.join(site, "assets", "private", "App-1.js"), "secret");
fs.writeFileSync(path.join(site, "private", "bots.db"), "secret");
const backend = createBackendServer({ database: db, host: "127.0.0.1", port: 0, staticDir: site, syncToken: "private-bots-test" });
await backend.listen();
const base = `http://127.0.0.1:${backend.server.address().port}`;
try {
  assert.equal((await fetch(`${base}/assets/index-1.js`)).status, 200);
  for (const file of ["/private/bots.db", "/assets/private/App-1.js", "/%70rivate/bots.db", "/assets/..%2Fprivate/bots.db", "/assets//private/App-1.js"]) {
    const refused = await fetch(base + file);
    assert.ok(!(await refused.text()).includes("secret"), `${file} needs a login`);
    assert.notEqual(refused.headers.get("cache-control"), "public, max-age=31536000, immutable");
  }
  const allowed = await fetch(`${base}/private/bots.db`, { headers: { Authorization: "Bearer private-bots-test" } });
  assert.equal(allowed.status, 200);
  assert.match(allowed.headers.get("cache-control"), /private/);
  assert.equal(await allowed.text(), "secret");
} finally {
  await backend.close();
  db.close();
  fs.rmSync(site, { recursive: true, force: true });
}
console.log("✓ bot difficulty and settings stay in Admin; public forecasts match");
