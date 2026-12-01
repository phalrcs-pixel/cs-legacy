import assert from "node:assert/strict";
import { buildPlayerCareerLeaderboard } from "../src/utils/playerCareerStats.js";
import { sortMatchesNewestFirst } from "../src/utils/matchOrdering.js";
import { calculateTeamElo } from "../src/utils/teamElo.js";

function playerMatch({ id, date, neoMasterId = null, neoKills = 1, neoDeaths = 0, adr = 90 }) {
  const neo = {
    id: `neo-${id}`,
    ...(neoMasterId ? { masterPlayerId: neoMasterId } : {}),
    name: "NEO",
    teamId: "team-1",
    adr,
  };
  const other = {
    id: `other-${id}`,
    name: `Other ${id}`,
    teamId: "team-2",
    adr: 50,
  };

  return {
    id,
    completedAt: date,
    team1Score: 1,
    team2Score: 0,
    winnerName: "A",
    match: {
      teams: [
        { id: "team-1", name: "A" },
        { id: "team-2", name: "B" },
      ],
      players: [neo, other],
      rounds: [
        {
          number: 1,
          winnerTeamId: "team-1",
          playerStats: {
            [neo.id]: { kills: neoKills, assists: 0, deaths: neoDeaths },
            [other.id]: { kills: 0, assists: 0, deaths: neoKills > 0 ? 1 : 0 },
          },
        },
      ],
    },
  };
}

function teamMatch({ id, date, team1, team2, score1, score2, tournament = null, gameNumber = 1 }) {
  return {
    id,
    completedAt: date,
    team1Score: score1,
    team2Score: score2,
    winnerName: score1 > score2 ? team1 : score2 > score1 ? team2 : "Tie",
    ...(tournament
      ? {
          tournamentId: tournament,
          tournamentMatch: { roundIndex: 0, matchIndex: 0, gameNumber },
        }
      : {}),
    match: {
      teams: [
        { id: "team-1", name: team1 },
        { id: "team-2", name: team2 },
      ],
      players: [],
      rounds: [],
    },
  };
}

// Imported matches can have a masterPlayerId even when older tracked matches do not.
// Career aggregation must still produce one NEO row with all four maps.
const neoHistory = [
  playerMatch({ id: "imported-old", date: "2021-01-01T12:00:00Z", neoMasterId: "foreign-import-id", adr: 110 }),
  playerMatch({ id: "m4", date: "2021-01-04T12:00:00Z", adr: 75 }),
  playerMatch({ id: "m3", date: "2021-01-03T12:00:00Z", adr: 80 }),
  playerMatch({ id: "m2", date: "2021-01-02T12:00:00Z", adr: 85 }),
];

const neoRows = buildPlayerCareerLeaderboard(neoHistory).filter(
  (player) => player.name.toLowerCase() === "neo"
);
assert.equal(neoRows.length, 1, "NEO must not split into imported and tracked identities");
assert.equal(neoRows[0].matches, 4, "NEO must show all four matches on Home and Player Rankings");

const ordered = sortMatchesNewestFirst(neoHistory);
assert.equal(ordered[0].id, "m4", "Home latest results must sort by completedAt, not import insertion order");
assert.equal(ordered.at(-1).id, "imported-old", "Old imported matches must remain historical");

const preSeries = [
  teamMatch({ id: "vp-history", date: "2026-01-01T12:00:00Z", team1: "Virtus.pro", team2: "Other A", score1: 16, score2: 10 }),
  teamMatch({ id: "spirit-history", date: "2026-01-02T12:00:00Z", team1: "Spirit", team2: "Other B", score1: 12, score2: 16 }),
];

const before = calculateTeamElo(preSeries);
const beforeVp = before.find((team) => team.name === "Virtus.pro").elo;
const beforeSpirit = before.find((team) => team.name === "Spirit").elo;

const series = [
  teamMatch({ id: "series-map-1", date: "2026-01-03T12:00:00Z", team1: "Spirit", team2: "Virtus.pro", score1: 16, score2: 5, tournament: "SCC", gameNumber: 1 }),
  teamMatch({ id: "series-map-2", date: "2026-01-03T13:00:00Z", team1: "Spirit", team2: "Virtus.pro", score1: 14, score2: 16, tournament: "SCC", gameNumber: 2 }),
  teamMatch({ id: "series-map-3", date: "2026-01-03T14:00:00Z", team1: "Spirit", team2: "Virtus.pro", score1: 14, score2: 16, tournament: "SCC", gameNumber: 3 }),
];

const after = calculateTeamElo([...preSeries, ...series]);
const afterVp = after.find((team) => team.name === "Virtus.pro").elo;
const afterSpirit = after.find((team) => team.name === "Spirit").elo;

assert.ok(afterVp > beforeVp, "A BO3 series winner must gain Elo");
assert.ok(afterSpirit < beforeSpirit, "A BO3 series loser must lose Elo");
assert.ok(afterVp > afterSpirit, "Virtus.pro must remain above Spirit after winning the 2-1 series in this regression case");

console.log("v17.2 regressions passed:");
console.log(`- NEO aggregation: ${neoRows[0].matches} matches, one identity`);
console.log(`- Imported chronology: newest=${ordered[0].id}, oldest=${ordered.at(-1).id}`);
console.log(`- Series Elo: VP ${beforeVp} -> ${afterVp}, Spirit ${beforeSpirit} -> ${afterSpirit}`);
