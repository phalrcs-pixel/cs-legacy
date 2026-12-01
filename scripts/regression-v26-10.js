import assert from "node:assert/strict";
import fs from "node:fs";
import {
  getTournamentStageMetadata,
  matchMatchesStageScope,
  getHistoricalPowerSnapshot,
  getHistoricalOpponentRank,
} from "../src/utils/statScopes.js";

const groupMatch = {
  tournamentId: "event-1",
  tournamentRound: "Group A · Winners Match",
  tournamentMatch: { stageType: "group", stageName: "Group A · Winners Match" },
};
const semifinalMatch = {
  tournamentId: "event-1",
  tournamentRound: "Semifinal",
  tournamentMatch: { stageType: "bracket", stageName: "Semifinal" },
};
const finalMatch = {
  tournamentId: "event-1",
  tournamentRound: "Grand Final",
  tournamentMatch: { stageType: "bracket", stageName: "Grand Final", isChampionship: true },
};
assert.equal(getTournamentStageMetadata(groupMatch).isGroup, true);
assert.equal(getTournamentStageMetadata(groupMatch).isPlayoff, false);
assert.equal(matchMatchesStageScope(groupMatch, "groups"), true);
assert.equal(matchMatchesStageScope(groupMatch, "playoffs"), false);
assert.equal(getTournamentStageMetadata(semifinalMatch).isSemifinal, true);
assert.equal(getTournamentStageMetadata(semifinalMatch).isPlayoff, true);
assert.equal(getTournamentStageMetadata(finalMatch).isFinal, true);
assert.equal(matchMatchesStageScope(finalMatch, "playoffs"), true);

const snapshots = [
  {
    id: "snapshot-1",
    tournamentName: "Event One",
    completedAt: "2026-01-01T00:00:00.000Z",
    rankings: [
      { teamId: "team-alpha", name: "Alpha", rank: 3 },
      { teamId: "team-beta", name: "Beta", rank: 11 },
    ],
  },
  {
    id: "snapshot-2",
    tournamentName: "Event Two",
    completedAt: "2026-02-01T00:00:00.000Z",
    rankings: [
      { teamId: "team-alpha", name: "Alpha", rank: 8 },
      { teamId: "team-beta", name: "Beta", rank: 4 },
    ],
  },
];
assert.equal(getHistoricalPowerSnapshot(snapshots, "2025-12-31T23:00:00.000Z"), null);
assert.equal(getHistoricalPowerSnapshot(snapshots, "2026-01-15T00:00:00.000Z")?.id, "snapshot-1");
assert.equal(getHistoricalPowerSnapshot(snapshots, "2026-02-15T00:00:00.000Z")?.id, "snapshot-2");

const rankedMatch = {
  completedAt: "2026-01-15T00:00:00.000Z",
  match: {
    teams: [
      { id: "team-1", databaseTeamId: "team-player", name: "Player Team" },
      { id: "team-2", databaseTeamId: "team-alpha", name: "Alpha" },
    ],
  },
};
const historical = getHistoricalOpponentRank(rankedMatch, "team-1", "Player Team", snapshots);
assert.equal(historical.rank, 3);
assert.equal(historical.opponent.name, "Alpha");
assert.equal(historical.snapshot.id, "snapshot-1");

const profileSource = fs.readFileSync("src/pages/PlayerProfilePage.jsx", "utf8");
const leaderboardSource = fs.readFileSync("src/pages/PlayerLeaderboardPage.jsx", "utf8");
const tournamentSource = fs.readFileSync("src/pages/TournamentStatsPage.jsx", "utf8");
const appSource = fs.readFileSync("src/App.jsx", "utf8");
const publicSource = fs.readFileSync("src/pages/PublicPortal.jsx", "utf8");

assert.match(profileSource, /Performance vs Ranked Teams/);
assert.match(profileSource, /vs Top \{row\.threshold\}/);
assert.match(profileSource, /Stage Performance/);
assert.match(profileSource, /Tournament Performance/);
assert.match(profileSource, /powerRankingSnapshots = \[\]/);
assert.match(leaderboardSource, /Tournament stage/);
assert.match(leaderboardSource, /filterMatchesByStageScope/);
assert.match(tournamentSource, /Minimum maps/);
assert.match(tournamentSource, /All maps/);
assert.match(tournamentSource, /matchMatchesStageScope/);
assert.match(appSource, /<PlayerProfilePage[\s\S]*powerRankingSnapshots=\{powerRankingSnapshots\}/);
assert.match(publicSource, /<PlayerProfilePage[\s\S]*powerRankingSnapshots=\{powerRankingSnapshots\}/);

console.log("✓ V26.10.0 stage splits, tournament filters, event splits, and historical Top-X opponent stats regression passed.");
