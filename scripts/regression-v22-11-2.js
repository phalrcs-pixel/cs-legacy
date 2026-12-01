import assert from "node:assert/strict";
import { normalizePublicTrackerData } from "../src/utils/publicData.js";
import { getPlayerSeasonHonors, getTeamSeasonHonors } from "../src/utils/seasonEngine.js";

const completedSeason = {
  version: 22,
  activeSeasonId: null,
  seasons: [{
    id: "season-1",
    name: "Season 1",
    status: "Completed",
    tournamentIds: [],
    finalAwards: {
      playerOfSeason: {
        id: "device",
        name: "device",
        displayName: "device",
        canonicalName: "device",
        versionLabel: "2018 · Astralis",
        teamName: "Astralis Prime",
        rating: 1.31,
      },
      bestAWPer: null,
      bestRifler: null,
      bestEntry: null,
      bestClutcher: null,
      top20: [],
    },
  }],
};

const publicData = normalizePublicTrackerData({
  data: {
    matchHistory: [{ match: { teams: [{ id: "a", name: "Astralis Prime" }, { id: "b", name: "Vitality" }] } }],
    teamDatabase: [{ id: "a", name: "Astralis Prime" }],
    playerDatabase: [{ id: "device-db", name: "device", teamId: "a" }],
    tournamentHistory: [],
    seasonStore: completedSeason,
  },
});

assert.equal(publicData.teamDatabase.length, 64, "public data receives the same 64-team catalog as admin");
assert.equal(publicData.matchHistory[0].match.teams[0].name, "Astralis 2018", "public history migrates legacy team names");
assert.equal(publicData.seasonStore.seasons[0].finalAwards.playerOfSeason.teamName, "Astralis 2018", "public season archives migrate legacy team names");

const device = publicData.playerDatabase.find((player) => player.name === "device");
assert.equal(getPlayerSeasonHonors(device, publicData.seasonStore).length, 1, "public player profiles expose completed-season honors");
assert.equal(getTeamSeasonHonors("Astralis 2018", completedSeason).length, 1, "renamed team profiles retain legacy season honors");

console.log("✓ v22.11.2 public profiles share migrated rosters and season honors with admin");
