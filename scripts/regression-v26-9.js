import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v269-"));
const sourcePath = path.join(tempRoot, "source.sqlite");
const restoredPath = path.join(tempRoot, "restored.sqlite");
const streamPath = path.join(tempRoot, "backup.ndjson");

const fullMatch = {
  id: "match-1",
  matchName: "Scale Test",
  map: "Mirage",
  team1Name: "Alpha",
  team2Name: "Beta",
  team1Score: 1,
  team2Score: 0,
  winnerName: "Alpha",
  favorite: false,
  notes: "",
  completedAt: "2026-09-24T00:00:00.000Z",
  match: {
    matchName: "Scale Test",
    map: "Mirage",
    teams: [
      { id: "team-1", name: "Alpha" },
      { id: "team-2", name: "Beta" },
    ],
    players: [
      {
        id: "p1",
        name: "A",
        teamId: "team-1",
        adr: 100,
        advancedStats: {
          source: "csgo-log",
          roundsPlayed: 1,
          kastRounds: 1,
          ct: { kills: 1, assists: 0, deaths: 0, damage: 100, rounds: 1, kastRounds: 1, adr: 100, kastPercentage: 100 },
          t: { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0, kastRounds: 0, adr: 0, kastPercentage: 0 },
        },
      },
    ],
    rounds: [
      {
        number: 1,
        winnerTeamId: "team-1",
        winnerSide: "CT",
        teamSides: { "team-1": "CT", "team-2": "TERRORIST" },
        playerStats: { p1: { kills: 1, assists: 0, deaths: 0 } },
        playerRoundStats: { p1: { kills: 1, assists: 0, deaths: 0, damage: 100, wasTraded: false, side: "CT" } },
        killFeed: [{ killerId: "p1", killerName: "A", victimId: "p2", victimName: "B", weapon: "ak47" }],
        finalized: true,
      },
    ],
  },
};

const backup = {
  kind: "cs-legacy-backup",
  version: 1,
  exportedAt: "2026-09-24T00:00:00.000Z",
  data: {
    currentMatch: null,
    matchHistory: [fullMatch],
    teamDatabase: [{ id: "team-a", name: "Alpha" }],
    playerDatabase: [{ id: "player-a", name: "A", teamId: "team-a" }],
    tournament: null,
    tournamentHistory: [],
    activeTournamentMatch: null,
    seasonStore: { version: 22, activeSeasonId: null, seasons: [] },
  },
};

const source = new TrackerDatabase(sourcePath);
source.replaceBackup(backup);

const bootstrap = source.createAdminBootstrap();
assert.equal(bootstrap.kind, "cs-match-tracker-admin-bootstrap");
assert.equal(bootstrap.data.matchHistory.length, 1);
assert.equal(bootstrap.data.matchHistory[0]._archiveCompact, true);
assert.equal(bootstrap.data.matchHistory[0].match.archiveCompact, true);
assert.equal(bootstrap.data.matchHistory[0].match.rounds[0].killFeed, undefined);
assert.equal(bootstrap.data.matchHistory[0].match.rounds[0].playerRoundStats, undefined);
assert.deepEqual(bootstrap.data.matchHistory[0].match.rounds[0].playerStats, { p1: { kills: 1, assists: 0, deaths: 0 } });

const compactEdit = {
  ...bootstrap.data.matchHistory[0],
  favorite: true,
  notes: "edited from compact admin history",
};
source.applyStateDelta({
  collections: { matches: { upsert: [compactEdit], delete: [] } },
});

const merged = source.getItem("matches", "match-1");
assert.equal(merged.favorite, true);
assert.equal(merged.notes, "edited from compact admin history");
assert.equal(merged._archiveCompact, undefined);
assert.equal(merged.match.archiveCompact, undefined);
assert.equal(merged.match.rounds[0].killFeed[0].weapon, "ak47");
assert.equal(merged.match.rounds[0].playerRoundStats.p1.damage, 100);

fs.writeFileSync(
  streamPath,
  [...source.iterateBackupStreamRecords()].map((record) => JSON.stringify(record)).join("\n") + "\n"
);

const restored = new TrackerDatabase(restoredPath);
const restoreResult = await restored.replaceBackupStream(streamPath);
assert.equal(restoreResult.stats.matches, 1);
assert.equal(restoreResult.stats.teams, 1);
assert.equal(restoreResult.stats.players, 1);
assert.equal(restored.getItem("matches", "match-1").match.rounds[0].killFeed[0].weapon, "ak47");
assert.equal(restored.createBackup().data.seasonStore.version, 22);

source.close();
restored.close();
fs.rmSync(tempRoot, { recursive: true, force: true });

const historySource = fs.readFileSync("src/pages/MatchHistoryPage.jsx", "utf8");
const dataCenterSource = fs.readFileSync("src/pages/DataCenterPage.jsx", "utf8");
const adminSource = fs.readFileSync("src/pages/AdminPortal.jsx", "utf8");
const backendClientSource = fs.readFileSync("src/services/backendClient.js", "utf8");
const syncSource = fs.readFileSync("src/hooks/useBackendSync.js", "utf8");

assert.match(historySource, /HISTORY_PAGE_SIZE = 25/);
assert.match(historySource, /pagedEntries\.map/);
assert.match(historySource, /Page \{safePage\} of \{totalPages\}/);
assert.match(dataCenterSource, /restoreBackendBackupStream/);
assert.match(dataCenterSource, /application\/x-ndjson/);
assert.match(adminSource, /getBackendBootstrap/);
assert.match(backendClientSource, /backup-upload\/start/);
assert.match(syncSource, /authoritativeBackend[\s\S]*enqueueStateDelta/);

console.log("✓ V26.9.0 compact archive, paginated history, merge-safe deltas, and streamed backup regression passed.");
