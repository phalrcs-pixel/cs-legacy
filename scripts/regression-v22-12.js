import assert from "node:assert/strict";
import {
  applyCompletedMapToTournament,
  createTournamentStructure,
  getGroupStandings,
  seedTeams,
} from "../src/utils/tournamentEngine.js";
import { calculateTeamElo, TEAM_RATING_SETTINGS } from "../src/utils/teamElo.js";

const teams = Array.from({ length: 64 }, (_, index) => ({
  id: `team-${index + 1}`,
  name: `Team ${String(index + 1).padStart(2, "0")}`,
}));
const eloByTeam = Object.fromEntries(teams.map((team, index) => [team.name.toLowerCase(), 100 - index]));
const seeded = seedTeams(teams, "rating-pots", eloByTeam);

let tournament = createTournamentStructure({
  id: "season-two-opener",
  name: "Season 2 Opening Major",
  seededTeams: seeded,
  format: "groups-playoffs",
  seedingMode: "rating-pots",
  tier: "S",
  settings: {
    groupFormat: "gsl",
    groupSize: 4,
    advancePerGroup: 2,
    groupOpeningBestOf: 1,
    groupWinnersBestOf: 1,
    groupEliminationBestOf: 3,
    groupDeciderBestOf: 3,
    playoffFormat: "single-elimination",
    earlyBestOf: 3,
    quarterfinalBestOf: 3,
    semifinalBestOf: 3,
    finalBestOf: 5,
  },
  createdAt: "2026-09-02T12:00:00Z",
});

assert.equal(tournament.teamCount, 64);
assert.equal(tournament.groupStage.format, "GSL");
assert.equal(tournament.groupStage.groups.length, 16);
assert.ok(tournament.groupStage.groups.every((group) => group.teams.length === 4 && group.matches.length === 5));
assert.deepEqual(
  tournament.groupStage.groups[0].teams.map((team) => team.seed).sort((a, b) => a - b),
  [1, 32, 33, 64],
  "rating pots place one team from each strength band in every group"
);
assert.deepEqual(tournament.rounds.map((round) => round.matches.length), [16, 8, 4, 2, 1]);

function winSeries(current, groupId, matchId, prefix) {
  let next = current;
  const group = next.groupStage.groups.find((candidate) => candidate.id === groupId);
  const series = group.matches.find((candidate) => candidate.id === matchId);
  const winsNeeded = Math.floor(series.bestOf / 2) + 1;
  for (let game = 1; game <= winsNeeded; game += 1) {
    next = applyCompletedMapToTournament(next, { stageType: "group", groupId, matchId }, {
      completedMatchId: `${prefix}-${game}`,
      gameNumber: game,
      mapName: `Map ${game}`,
      team1Score: 16,
      team2Score: 9,
      winnerName: series.team1.name,
      team1Id: series.team1.id,
      team2Id: series.team2.id,
      team1Name: series.team1.name,
      team2Name: series.team2.name,
    });
  }
  return next;
}

const groupAId = tournament.groupStage.groups[0].id;
tournament = winSeries(tournament, groupAId, "group-0-match-0", "opening-1");
tournament = winSeries(tournament, groupAId, "group-0-match-1", "opening-2");
let groupA = tournament.groupStage.groups[0];
assert.ok(groupA.matches[2].team1 && groupA.matches[2].team2, "opening winners route into the winners match");
assert.ok(groupA.matches[3].team1 && groupA.matches[3].team2, "opening losers route into the elimination match");

tournament = winSeries(tournament, groupAId, "group-0-match-2", "winners");
tournament = winSeries(tournament, groupAId, "group-0-match-3", "elimination");
groupA = tournament.groupStage.groups[0];
assert.ok(groupA.matches[4].team1 && groupA.matches[4].team2, "the winners-match loser and elimination winner route into the decider");
tournament = winSeries(tournament, groupAId, "group-0-match-4", "decider");

const standings = getGroupStandings(tournament.groupStage.groups[0]);
assert.equal(standings[0].team.id, tournament.groupStage.groups[0].matches[2].winner.id, "the winners-match winner is the first qualifier");
assert.equal(standings[1].team.id, tournament.groupStage.groups[0].matches[4].winner.id, "the decider winner is the second qualifier");

function ratingMap({ id, tournamentId = null, matchId = null, bestOf = null, gameNumber = 1 }) {
  return {
    id,
    completedAt: `2026-09-02T1${gameNumber}:00:00Z`,
    team1Score: 16,
    team2Score: 8,
    winnerName: "Alpha",
    tournamentId,
    tournamentRound: tournamentId ? "Group A" : null,
    seriesBestOf: bestOf,
    tournamentMatch: tournamentId ? {
      matchId,
      seriesBestOf: bestOf,
      gameNumber,
      stageType: "group",
      stageName: "Group A",
    } : null,
    match: {
      teams: [{ id: "alpha", name: "Alpha" }, { id: "bravo", name: "Bravo" }],
      players: [],
      rounds: [],
    },
  };
}

const standaloneBo1 = calculateTeamElo([ratingMap({ id: "standalone-bo1" })]);
const tournamentBo1 = calculateTeamElo([ratingMap({ id: "tournament-bo1", tournamentId: "cup-bo1", matchId: "bo1", bestOf: 1 })]);
const tournamentBo3 = calculateTeamElo([
  ratingMap({ id: "tournament-bo3-1", tournamentId: "cup-bo3", matchId: "bo3", bestOf: 3, gameNumber: 1 }),
  ratingMap({ id: "tournament-bo3-2", tournamentId: "cup-bo3", matchId: "bo3", bestOf: 3, gameNumber: 2 }),
]);

const standaloneEvent = standaloneBo1.find((team) => team.name === "Alpha").ratingHistory[0];
const bo1Team = tournamentBo1.find((team) => team.name === "Alpha");
const bo3Team = tournamentBo3.find((team) => team.name === "Alpha");
assert.equal(TEAM_RATING_SETTINGS.seriesMultipliers.bo1, 0.5);
assert.equal(standaloneEvent.seriesMultiplier, 0.5, "standalone maps use BO1 rating weight");
assert.equal(bo1Team.ratingHistory[0].seriesMultiplier, 0.5, "tournament BO1 uses half rating weight");
assert.equal(bo3Team.ratingHistory[0].seriesMultiplier, 1, "BO3 remains full rating weight");
assert.ok(bo3Team.elo - 50 > bo1Team.elo - 50, "winning a BO3 moves rating more than a BO1");

console.log("✓ v22.12 advanced 64-team tournaments, GSL routing, rating pots, and reduced BO1 rating weight verified");
