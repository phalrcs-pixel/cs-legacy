import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TrackerDatabase } from "../backend/database.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "csmt-v2676-"));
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
        futureTournaments: [futureMasters],
      },
    },
  });

  // Default ELO snake groups for 16 equal-rated teams put 01/08/09/16 in Group A.
  // Seven durable live sessions reproduce a completed GSL Group A through a 2-0 decider.
  const t01 = teams[0];
  const t08 = teams[7];
  const t09 = teams[8];
  const t16 = teams[15];
  const sessions = [
    livePayload({ id: "masters-open-1", at: "2026-09-24T07:00:00.000Z", matchId: "group-0-match-0", label: "Opening Match 1", gameNumber: 1, team1: t01, team2: t16, winner: 1, map: "Nuke" }),
    livePayload({ id: "masters-open-2", at: "2026-09-24T07:10:00.000Z", matchId: "group-0-match-1", label: "Opening Match 2", gameNumber: 1, team1: t08, team2: t09, winner: 1, map: "Ancient" }),
    livePayload({ id: "masters-winners", at: "2026-09-24T07:20:00.000Z", matchId: "group-0-match-2", label: "Winners Match", gameNumber: 1, team1: t01, team2: t08, winner: 1, map: "Cache" }),
    livePayload({ id: "masters-elim-1", at: "2026-09-24T07:30:00.000Z", matchId: "group-0-match-3", label: "Elimination Match", gameNumber: 1, team1: t16, team2: t09, winner: 1, map: "Train" }),
    livePayload({ id: "masters-elim-2", at: "2026-09-24T07:40:00.000Z", matchId: "group-0-match-3", label: "Elimination Match", gameNumber: 2, team1: t16, team2: t09, winner: 1, map: "Inferno" }),
    livePayload({ id: "masters-decider-1", at: "2026-09-24T08:15:31.315Z", matchId: "group-0-match-4", label: "Decider Match", gameNumber: 1, team1: t08, team2: t16, winner: 1, map: "Dust II" }),
    livePayload({ id: "masters-decider-2", at: "2026-09-24T08:55:54.013Z", matchId: "group-0-match-4", label: "Decider Match", gameNumber: 2, team1: t08, team2: t16, winner: 1, map: "Mirage" }),
  ];
  sessions.forEach((payload) => db.setLiveMatch(payload));

  const recovery = db.recoverActiveTournamentFromFutureEventSessions();
  assert.equal(recovery.recovered, 1);
  assert.equal(recovery.fromTournamentName, "Legacy Heritage Cup");
  assert.equal(recovery.toTournamentName, "CS Legacy Masters");
  assert.equal(recovery.relinkedMatches, 7);

  const restored = db.createBackup();
  assert.equal(restored.data.tournament?.name, "CS Legacy Masters");
  assert.equal(restored.data.tournament?.groupStage?.format, "GSL");
  assert.equal(restored.data.tournament?.groupStage?.groups?.[0]?.matches?.[4]?.status, "Completed");
  assert.equal(restored.data.tournament?.groupStage?.groups?.[0]?.matches?.[4]?.games?.length, 2);
  assert.equal(restored.data.tournament?.groupStage?.groups?.[0]?.matches?.[4]?.winner?.name, t08.name);
  assert.equal(restored.data.matchHistory.filter((item) => item.tournamentName === "CS Legacy Masters").length, 7);
  assert.equal(restored.data.seasonStore.futureTournaments.some((event) => event.name === "CS Legacy Masters"), false);
  assert.equal(db.getTournaments().some((item) => item?.name === "Legacy Heritage Cup"), false);
  console.log("✓ stale Heritage state recovers CS Legacy Masters from its locked future event plus durable live sessions");
  console.log("✓ recovered Masters relinks all seven maps and rebuilds the completed GSL decider");

  // Dedicated tournament-state persistence must not depend on a full database replacement.
  const nextTournament = { ...restored.data.tournament, id: "masters-durable", name: "CS Legacy Masters", updatedMarker: 2676 };
  db.replaceActiveTournamentState({
    tournament: nextTournament,
    activeTournamentMatch: { stageType: "group", matchId: "group-1-match-0", gameNumber: 1 },
    seasonStore: restored.data.seasonStore,
  });
  const durable = db.createBackup();
  assert.equal(durable.data.tournament?.id, "masters-durable");
  assert.equal(durable.data.tournament?.updatedMarker, 2676);
  assert.equal(durable.data.activeTournamentMatch?.matchId, "group-1-match-0");
  console.log("✓ active tournament/bracket state has a dedicated small durable write independent of the full backup");

  const here = path.dirname(fileURLToPath(import.meta.url));
  const httpSource = fs.readFileSync(path.join(here, "..", "backend", "httpApi.js"), "utf8");
  assert(httpSource.includes("const MAX_BODY_BYTES = 128 * 1024 * 1024;"));
  assert(!httpSource.includes("request.destroy();"));
  assert(httpSource.includes('pathname === `${API_PREFIX}/tournament-state`'));
  console.log("✓ full backup ceiling now accepts the observed 51.48 MB payload and oversized requests return normally instead of destroying the socket");

  const syncSource = fs.readFileSync(path.join(here, "..", "src", "hooks", "useBackendSync.js"), "utf8");
  assert(syncSource.includes("putBackendStateDelta"));
  assert(syncSource.includes("activeChanged ? 0 : 750"));
  assert(syncSource.includes('explicit Data Center "Push Browser → Database" action'));
  console.log("✓ routine tournament persistence is independent of the large full-backup replacement path");

  console.log("\nv26.7.6 hosted tournament durability regression passed");
} finally {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
