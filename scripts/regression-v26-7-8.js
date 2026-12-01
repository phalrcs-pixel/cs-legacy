import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2678-"));
const dbPath = path.join(root, "tracker.sqlite");
const db = new TrackerDatabase(dbPath);

const teams = Array.from({ length: 16 }, (_, index) => ({
  id: `team-${String(index + 1).padStart(2, "0")}`,
  name: `Team ${String(index + 1).padStart(2, "0")}`,
}));

const heritage = {
  id: "heritage-cup",
  name: "Legacy Heritage Cup",
  status: "In Progress",
  createdAt: "2026-09-17T09:40:19.000Z",
  rounds: [],
};

const futureMasters = {
  id: "future-masters",
  name: "CS Legacy Masters",
  tier: "B",
  seasonId: "season-1",
  fieldSize: 16,
  eventType: "Main Event",
  fieldMode: "qualification",
  plannedFormat: "groups-playoffs",
  status: "Field Locked",
  createdAt: "2026-09-18T00:00:00.000Z",
  slots: teams.map((team, index) => ({
    id: `slot-${index + 1}`,
    position: index + 1,
    team: { id: team.id, name: team.name },
    method: "Direct invite",
    source: "Regression field",
    frozen: true,
  })),
  audit: [],
  issues: [],
};

function rounds(team1Score, team2Score) {
  return [
    ...Array.from({ length: team1Score }, () => ({ winnerTeamId: "team-1" })),
    ...Array.from({ length: team2Score }, () => ({ winnerTeamId: "team-2" })),
  ];
}

function livePayload({ id, at, matchId, label, gameNumber, team1, team2, winner = 1, map }) {
  return {
    kind: "cs-match-tracker-live-match",
    version: 1,
    sessionId: id,
    status: "completed",
    updatedAt: at,
    currentRoundIndex: 0,
    match: {
      liveSessionToken: id,
      matchName: `CS Legacy Masters - Group A · ${label} - ${team1.name} vs ${team2.name} - Map ${gameNumber}`,
      map,
      tournamentContext: {
        stageType: "group",
        stageName: `Group A · ${label}`,
        groupIndex: 0,
        groupId: "group-0",
        matchIndex: Number(matchId.split("-").at(-1)),
        matchId,
        seriesBestOf: label.includes("Elimination") || label.includes("Decider") ? 3 : 1,
        gameNumber,
        bracket: "Group A",
      },
      teams: [
        { id: "team-1", databaseTeamId: team1.id, name: team1.name },
        { id: "team-2", databaseTeamId: team2.id, name: team2.name },
      ],
      players: [],
      rounds: winner === 1 ? rounds(1, 0) : rounds(0, 1),
      logTracking: { gameOver: true },
    },
  };
}

try {
  // Reproduce the live hosted failure: the database rolled back to Heritage and
  // the current seasonStore no longer has a usable Masters future-event record.
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [],
      teamDatabase: teams,
      playerDatabase: [],
      tournament: heritage,
      tournamentHistory: [],
      activeTournamentMatch: null,
      seasonStore: {
        version: 26,
        activeSeasonId: "season-1",
        seasons: [{ id: "season-1", name: "Season 1", status: "Active", tournamentIds: [] }],
        futureTournaments: [],
      },
    },
  });

  const t01 = teams[0];
  const t08 = teams[7];
  const t09 = teams[8];
  const t16 = teams[15];
  [
    livePayload({ id: "masters-open-1", at: "2026-09-24T07:00:00.000Z", matchId: "group-0-match-0", label: "Opening Match 1", gameNumber: 1, team1: t01, team2: t16, winner: 1, map: "Nuke" }),
    livePayload({ id: "masters-open-2", at: "2026-09-24T07:10:00.000Z", matchId: "group-0-match-1", label: "Opening Match 2", gameNumber: 1, team1: t08, team2: t09, winner: 1, map: "Ancient" }),
    livePayload({ id: "masters-winners", at: "2026-09-24T07:20:00.000Z", matchId: "group-0-match-2", label: "Winners Match", gameNumber: 1, team1: t01, team2: t08, winner: 1, map: "Cache" }),
    livePayload({ id: "masters-elim-1", at: "2026-09-24T07:30:00.000Z", matchId: "group-0-match-3", label: "Elimination Match", gameNumber: 1, team1: t16, team2: t09, winner: 1, map: "Train" }),
    livePayload({ id: "masters-elim-2", at: "2026-09-24T07:40:00.000Z", matchId: "group-0-match-3", label: "Elimination Match", gameNumber: 2, team1: t16, team2: t09, winner: 1, map: "Inferno" }),
    livePayload({ id: "masters-decider-1", at: "2026-09-24T08:15:31.315Z", matchId: "group-0-match-4", label: "Decider Match", gameNumber: 1, team1: t08, team2: t16, winner: 1, map: "Dust II" }),
    livePayload({ id: "masters-decider-2", at: "2026-09-24T08:55:54.013Z", matchId: "group-0-match-4", label: "Decider Match", gameNumber: 2, team1: t08, team2: t16, winner: 1, map: "Mirage" }),
  ].forEach((payload) => db.setLiveMatch(payload));

  // The announced Masters field survives only in an automatic backup from
  // before local tournament creation consumed that future-event record.
  const historicalSnapshots = [{
    name: "backup-before-masters.json",
    createdAt: "2026-09-23T23:55:00.000Z",
    payload: {
      kind: "cs-legacy-backup",
      version: 1,
      data: {
        seasonStore: {
          version: 26,
          activeSeasonId: "season-1",
          seasons: [{ id: "season-1", name: "Season 1", status: "Active", tournamentIds: [] }],
          futureTournaments: [futureMasters],
        },
      },
    },
  }];

  const recovery = db.recoverActiveTournamentFromFutureEventSessions(historicalSnapshots);
  assert.equal(recovery.recovered, 1);
  assert.equal(recovery.fromTournamentName, "Legacy Heritage Cup");
  assert.equal(recovery.toTournamentName, "CS Legacy Masters");
  assert.equal(recovery.relinkedMatches, 7);
  assert.equal(recovery.futureEventSource, "backup-before-masters.json");
  assert.equal(recovery.reason, "restored-active-tournament-from-historical-future-event-sessions");

  const restored = db.createBackup();
  assert.equal(restored.data.tournament?.name, "CS Legacy Masters");
  assert.equal(restored.data.matchHistory.filter((item) => item.tournamentName === "CS Legacy Masters").length, 7);
  assert.equal(restored.data.tournament?.groupStage?.groups?.[0]?.matches?.[4]?.status, "Completed");
  assert.equal(db.getTournaments().some((item) => item?.name === "Legacy Heritage Cup"), false);

  console.log("✓ Masters can be recovered from historical future-event metadata plus retained live sessions when current seasonStore already lost the event");
  console.log("✓ historical recovery replaces stale Heritage and relinks the recovered Masters maps");
  console.log("\nv26.7.8 historical future-event recovery regression passed");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
