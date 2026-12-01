import assert from "node:assert/strict";
import {
  applyCompletedMapToTournament,
  createTournamentStructure,
  getGroupStandings,
  winsNeeded,
} from "../src/utils/tournamentEngine.js";
import { calculateTeamElo } from "../src/utils/teamElo.js";

function teams(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `team-${index + 1}`,
    name: `Team ${index + 1}`,
    seed: index + 1,
    elo: 6000 - index * 10,
  }));
}

function finishSeries(tournament, ref, prefix) {
  const allMatches = [
    ...(tournament.groupStage?.groups || []).flatMap((group) => group.matches || []),
    ...(tournament.rounds || []).flatMap((round) => round.matches || []),
  ];
  const target = allMatches.find((match) => match.id === ref.matchId);
  assert.ok(target, `series ${ref.matchId} exists`);
  assert.ok(target.team1 && target.team2, `series ${ref.matchId} is playable`);

  let next = tournament;
  for (let map = 1; map <= winsNeeded(target.bestOf); map += 1) {
    next = applyCompletedMapToTournament(next, ref, {
      completedMatchId: `${prefix}-${map}`,
      gameNumber: map,
      mapName: `Map ${map}`,
      team1Score: 13,
      team2Score: 7,
      winnerName: target.team1.name,
    });
  }
  return next;
}

// 32-team single elimination: 16/8/4/2/1 and BO5 final.
const single32 = createTournamentStructure({
  id: "single32",
  name: "Single 32",
  seededTeams: teams(32),
  format: "single-elimination",
  settings: { earlyBestOf: 1, quarterfinalBestOf: 3, semifinalBestOf: 3, finalBestOf: 5 },
});
assert.deepEqual(single32.rounds.map((round) => round.matches.length), [16, 8, 4, 2, 1]);
assert.equal(single32.rounds[0].name, "Round of 32");
assert.equal(single32.rounds.at(-1).bestOf, 5);
assert.equal(single32.rounds.at(-1).matches[0].bestOf, 5);

// 8-team double elimination contains 14 series (2N - 2) and can resolve to a champion.
let double8 = createTournamentStructure({
  id: "double8",
  name: "Double 8",
  seededTeams: teams(8),
  format: "double-elimination",
  settings: { earlyBestOf: 1, quarterfinalBestOf: 1, semifinalBestOf: 3, losersBestOf: 1, grandFinalBestOf: 5 },
});
assert.equal(double8.rounds.reduce((sum, round) => sum + round.matches.length, 0), 14);
assert.ok(double8.rounds.some((round) => round.bracket === "Losers"));
assert.equal(double8.rounds.at(-1).name, "Grand Final");
assert.equal(double8.rounds.at(-1).bestOf, 5);

let doubleCounter = 0;
while (double8.status !== "Completed" && doubleCounter < 30) {
  let playable = null;
  for (const round of double8.rounds) {
    playable = round.matches.find((match) => match.team1 && match.team2 && match.status !== "Completed");
    if (playable) break;
  }
  assert.ok(playable, "double-elimination bracket must keep producing a playable series");
  double8 = finishSeries(double8, { stageType: "bracket", matchId: playable.id }, `double-${doubleCounter}`);
  doubleCounter += 1;
}
assert.equal(double8.status, "Completed");
assert.ok(double8.champion?.name);

// 16-team, four-group round robin: 24 group series + an 8-team playoff.
let groups16 = createTournamentStructure({
  id: "groups16",
  name: "Groups 16",
  seededTeams: teams(16),
  format: "groups-playoffs",
  settings: { groupSize: 4, advancePerGroup: 2, groupBestOf: 1, quarterfinalBestOf: 3, semifinalBestOf: 3, finalBestOf: 5 },
});
assert.equal(groups16.groupStage.groups.length, 4);
assert.equal(groups16.groupStage.groups.reduce((sum, group) => sum + group.matches.length, 0), 24);
assert.deepEqual(groups16.rounds.map((round) => round.matches.length), [4, 2, 1]);

let groupCounter = 0;
for (const group of groups16.groupStage.groups) {
  for (const initialMatch of group.matches) {
    groups16 = finishSeries(
      groups16,
      { stageType: "group", groupId: group.id, matchId: initialMatch.id },
      `group-${groupCounter}`
    );
    groupCounter += 1;
  }
}
assert.ok(groups16.rounds[0].matches.every((match) => match.team1 && match.team2), "playoff qualifiers populate after groups finish");
const groupAStandings = getGroupStandings(groups16.groupStage.groups[0]);
assert.deepEqual(groupAStandings.map((row) => row.rank), [1, 2, 3, 4]);

// v18 Elo: three maps from the same stable tournament matchId must become one BO5 result,
// and must not apply Elo until a team reaches three series wins.
function eloMap(id, date, score1, score2) {
  return {
    id,
    completedAt: date,
    team1Score: score1,
    team2Score: score2,
    winnerName: score1 > score2 ? "Alpha" : "Bravo",
    tournamentId: "elo-v18",
    seriesBestOf: 5,
    tournamentMatch: { matchId: "grand-final-match-0", seriesBestOf: 5 },
    match: {
      teams: [{ id: "team-1", name: "Alpha" }, { id: "team-2", name: "Bravo" }],
      players: [],
      rounds: [],
    },
  };
}
const twoMaps = calculateTeamElo([
  eloMap("e1", "2026-08-01T10:00:00Z", 13, 8),
  eloMap("e2", "2026-08-01T11:00:00Z", 13, 10),
]);
assert.equal(twoMaps.find((team) => team.name === "Alpha").elo, 50, "BO5 rating waits until the series is decided");
const threeMaps = calculateTeamElo([
  eloMap("e1", "2026-08-01T10:00:00Z", 13, 8),
  eloMap("e2", "2026-08-01T11:00:00Z", 13, 10),
  eloMap("e3", "2026-08-01T12:00:00Z", 13, 11),
]);
assert.ok(threeMaps.find((team) => team.name === "Alpha").elo > 50);
assert.ok(threeMaps.find((team) => team.name === "Bravo").elo < 50);

console.log("v18 tournament regressions passed:");
console.log("- 32-team single elimination and BO5 final");
console.log("- 8-team double elimination with losers bracket and grand final");
console.log("- 16-team round-robin groups feeding an 8-team playoff");
console.log("- stable v18 series IDs keep BO5 Elo series-based");
