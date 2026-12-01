import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TrackerDatabase } from "../backend/database.js";

function makeTeams() {
  return Array.from({ length: 16 }, (_, index) => ({
    id: `team-${String(index + 1).padStart(2, "0")}`,
    name: `Team ${String(index + 1).padStart(2, "0")}`,
  }));
}

function makeFutureEvent(teams, filledCount = 12) {
  return {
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
    slots: Array.from({ length: 16 }, (_, index) => ({
      id: `slot-${index + 1}`,
      position: index + 1,
      team: index < filledCount ? { id: teams[index].id, name: teams[index].name } : null,
      method: index < filledCount ? "Direct invite" : "Wildcard",
      source: index < filledCount ? "Regression field" : "",
      frozen: index < filledCount,
    })),
    audit: [],
    issues: [],
  };
}

function heritage() {
  return {
    id: "heritage-cup",
    name: "Legacy Heritage Cup",
    status: "In Progress",
    createdAt: "2026-09-17T09:40:19.000Z",
    rounds: [],
  };
}

function rounds(team1Score, team2Score) {
  return [
    ...Array.from({ length: team1Score }, () => ({ winnerTeamId: "team-1" })),
    ...Array.from({ length: team2Score }, () => ({ winnerTeamId: "team-2" })),
  ];
}

function openingPayload({ id, at, groupIndex, matchIndex, team1, team2 }) {
  const groupLetter = String.fromCharCode(65 + groupIndex);
  const label = `Opening Match ${matchIndex + 1}`;
  return {
    kind: "cs-match-tracker-live-match",
    version: 1,
    sessionId: id,
    status: "completed",
    updatedAt: at,
    currentRoundIndex: 0,
    match: {
      liveSessionToken: id,
      matchName: `CS Legacy Masters - Group ${groupLetter} · ${label} - ${team1.name} vs ${team2.name} - Map 1`,
      map: "Nuke",
      tournamentContext: {
        stageType: "group",
        stageName: `Group ${groupLetter} · ${label}`,
        groupIndex,
        groupId: `group-${groupIndex}`,
        matchIndex,
        matchId: `group-${groupIndex}-match-${matchIndex}`,
        seriesBestOf: 1,
        gameNumber: 1,
        bracket: `Group ${groupLetter}`,
      },
      teams: [
        { id: "team-1", databaseTeamId: team1.id, name: team1.name },
        { id: "team-2", databaseTeamId: team2.id, name: team2.name },
      ],
      players: [],
      rounds: rounds(1, 0),
      logTracking: { gameOver: true },
    },
  };
}

function seedStaleDatabase(db, teams, futureEvent) {
  db.replaceBackup({
    kind: "cs-legacy-backup",
    version: 1,
    data: {
      currentMatch: null,
      matchHistory: [],
      teamDatabase: teams,
      playerDatabase: [],
      tournament: heritage(),
      tournamentHistory: [],
      activeTournamentMatch: null,
      seasonStore: {
        version: 26,
        activeSeasonId: "season-1",
        seasons: [{ id: "season-1", name: "Season 1", status: "Active", tournamentIds: [] }],
        futureTournaments: [futureEvent],
      },
    },
  });
}

function addAllGroupOpeningEvidence(db, teams) {
  // Two GSL opening matches per group cover all 16 actual participants.
  for (let groupIndex = 0; groupIndex < 4; groupIndex += 1) {
    const base = groupIndex * 4;
    const payloads = [
      openingPayload({
        id: `masters-g${groupIndex}-open-1`,
        at: `2026-09-24T0${6 + groupIndex}:00:00.000Z`,
        groupIndex,
        matchIndex: 0,
        team1: teams[base],
        team2: teams[base + 3],
      }),
      openingPayload({
        id: `masters-g${groupIndex}-open-2`,
        at: `2026-09-24T0${6 + groupIndex}:05:00.000Z`,
        groupIndex,
        matchIndex: 1,
        team1: teams[base + 1],
        team2: teams[base + 2],
      }),
    ];
    payloads.forEach((payload) => {
      db.setLiveMatch(payload);
      // Mirrors the hosted failure: completed sessions were durably archived,
      // but the stale active tournament prevented a Masters tournament label.
      db.archiveCompletedLiveMatch(payload);
    });
  }
}

const roots = [];
try {
  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2679-evidence-"));
    roots.push(root);
    const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
    try {
      const teams = makeTeams();
      const incompleteMasters = makeFutureEvent(teams, 12);
      seedStaleDatabase(db, teams, incompleteMasters);
      addAllGroupOpeningEvidence(db, teams);

      const before = db.createBackup();
      assert.equal(before.data.tournament?.name, "Legacy Heritage Cup");
      assert.equal(before.data.matchHistory.filter((item) => item.tournamentName === "CS Legacy Masters").length, 0);

      const recovery = db.recoverActiveTournamentFromFutureEventSessions([]);
      assert.equal(recovery.recovered, 1);
      assert.equal(recovery.fromTournamentName, "Legacy Heritage Cup");
      assert.equal(recovery.toTournamentName, "CS Legacy Masters");
      assert.equal(recovery.fieldSize, 16);
      assert.equal(recovery.observedParticipantTeams, 16);
      assert.equal(recovery.recoveredFieldTeams, 16);
      assert.equal(recovery.relinkedMatches, 8);

      const restored = db.createBackup();
      assert.equal(restored.data.tournament?.name, "CS Legacy Masters");
      assert.equal(restored.data.matchHistory.filter((item) => item.tournamentName === "CS Legacy Masters").length, 8);
      assert.equal(restored.data.tournament?.qualificationHistory?.length, 16);
      assert.equal(new Set(restored.data.tournament.qualificationHistory.map((slot) => slot.team?.name)).size, 16);
    } finally {
      db.close();
    }
  }

  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2679-union-"));
    roots.push(root);
    const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
    try {
      const teams = makeTeams();
      const current = makeFutureEvent(teams, 8);
      seedStaleDatabase(db, teams, current);

      // Only four actual participants have appeared so far. Two retained
      // snapshots contain different halves of the qualified field; neither is
      // complete by itself, but their union is enough to reconstruct safely.
      [
        openingPayload({ id: "masters-partial-1", at: "2026-09-24T08:00:00.000Z", groupIndex: 0, matchIndex: 0, team1: teams[0], team2: teams[3] }),
        openingPayload({ id: "masters-partial-2", at: "2026-09-24T08:05:00.000Z", groupIndex: 0, matchIndex: 1, team1: teams[1], team2: teams[2] }),
      ].forEach((payload) => db.setLiveMatch(payload));

      const older = makeFutureEvent(teams, 16);
      older.slots = older.slots.map((slot, index) => index < 8 ? { ...slot, team: null, frozen: false, source: "" } : slot);
      const newer = makeFutureEvent(teams, 16);
      newer.slots = newer.slots.map((slot, index) => index >= 8 ? { ...slot, team: null, frozen: false, source: "" } : slot);
      const snapshots = [
        { name: "older-half.json", createdAt: "2026-09-23T20:00:00.000Z", payload: { kind: "cs-legacy-backup", data: { seasonStore: { futureTournaments: [older] } } } },
        { name: "newer-half.json", createdAt: "2026-09-23T21:00:00.000Z", payload: { kind: "cs-legacy-backup", data: { seasonStore: { futureTournaments: [newer] } } } },
      ];

      const recovery = db.recoverActiveTournamentFromFutureEventSessions(snapshots);
      assert.equal(recovery.recovered, 1);
      assert.equal(recovery.toTournamentName, "CS Legacy Masters");
      assert.equal(recovery.recoveredFieldTeams, 16);
    } finally {
      db.close();
    }
  }

  {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2679-guard-"));
    roots.push(root);
    const db = new TrackerDatabase(path.join(root, "tracker.sqlite"));
    try {
      const teams = makeTeams();
      const incompleteMasters = makeFutureEvent(teams, 10);
      seedStaleDatabase(db, teams, incompleteMasters);
      const payload = openingPayload({
        id: "masters-only-one-series",
        at: "2026-09-24T08:00:00.000Z",
        groupIndex: 0,
        matchIndex: 0,
        team1: teams[10],
        team2: teams[11],
      });
      db.setLiveMatch(payload);

      const recovery = db.recoverActiveTournamentFromFutureEventSessions([]);
      assert.equal(recovery.recovered, 0);
      assert.equal(recovery.reason, "future-event-field-incomplete");
      assert.equal(recovery.fieldSize, 16);
      assert.equal(recovery.recoverableFieldTeams, 12);
      assert.equal(db.createBackup().data.tournament?.name, "Legacy Heritage Cup");
    } finally {
      db.close();
    }
  }

  console.log("✓ incomplete future-event fields can be completed from durable tournament participant evidence");
  console.log("✓ incomplete retained snapshots are unioned safely before recovery");
  console.log("✓ recovery still refuses to guess when fewer than fieldSize identities are provable");
  console.log("\nv26.7.9 incomplete-field recovery regression passed");
} finally {
  roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
}
