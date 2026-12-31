import assert from "node:assert/strict";
import fs from "node:fs";
import { TrackerDatabase } from "../backend/database.js";
import { LAST_CHANCE_ID, LAST_CHANCE_SWAP_MARKER, SWAP } from "../backend/migrations/lastChanceTeamSwap.js";
import { applyEraRosterCatalog } from "../src/data/eraRosterCatalog.js";

const { teams: teamDatabase, players: playerDatabase } = applyEraRosterCatalog();
const team = (name) => teamDatabase.find((item) => item.name === name);
const entry = (name, seed) => ({ ...team(name), elo: 50 - seed / 10, seed });
const series = (id, a, b, extra = {}) => ({ id, team1: a, team2: b, winner: null, team1SeriesWins: 0, team2SeriesWins: 0, games: [], veto: null, bestOf: 1, status: "Pending", ...extra });
const field = [entry("FURIA 2026", 5), entry(SWAP.out, 28), entry("NiP 2014", 8), entry("GamerLegion 2023", 25)];
const seat = (item, index) => ({ id: `slot-${index}`, position: index + 1, team: { id: item.id, name: item.name }, method: "Season Standings invite", source: `Season Standings #${index + 3}`, rankingPosition: index + 3, note: "", frozen: true });
const saved = (id, a, b, tournamentId) => ({ id, tournamentId, completedAt: "2026-11-23T10:00:00.000Z", map: "Inferno", team1Name: a, team2Name: b, team1Score: 16, team2Score: 8, winnerName: a,
  match: { matchName: id, rounds: [], players: [], teams: [{ id: "team-1", name: a, databaseTeamId: team(a).id }, { id: "team-2", name: b, databaseTeamId: team(b).id }] } });
const base = () => ({
  teamDatabase, playerDatabase, matchHistory: [saved("old", SWAP.in, SWAP.out, "older-event"), saved("done", "NiP 2014", "GamerLegion 2023", LAST_CHANCE_ID)],
  tournament: { id: LAST_CHANCE_ID, name: "Last Chance", status: "In Progress", createdAt: "2026-12-30T21:03:12.000Z", teams: field, qualificationHistory: field.map(seat), rounds: [
    { id: "r1", name: "Round 1", matches: [series("m0", field[2], field[3], { status: "Completed", winner: field[2], team1SeriesWins: 1 }), series("m1", field[0], field[1])] },
    { id: "r2", name: "Final", matches: [series("m2", field[2], null, { team2Source: { type: "match", matchId: "m1", outcome: "winner" } })] },
  ] },
});
const open = (data, run) => { const db = new TrackerDatabase(":memory:"); try { db.replaceBackup({ data }); return run(db); } finally { db.close(); } };

function checkSwap(data, label) {
  open(data, (db) => {
    const before = db.createBackup().data, revision = db.getStateRevision();
    assert.equal(db.swapLastChanceTeamOnce().applied, true, label);
    const after = db.createBackup().data;
    assert(db.getStateRevision() > revision, "open pages must reload");
    for (const key of Object.keys(before)) if (!["tournament"].includes(key)) assert.deepEqual(after[key], before[key], `${label}: ${key} unchanged`);
    assert.deepEqual(db.getMeta(LAST_CHANCE_SWAP_MARKER).before, before.tournament);

    const [was, now] = [before.tournament, after.tournament];
    const out = was.teams.find((item) => item.name === SWAP.out), into = now.teams.find((item) => item.name === SWAP.in);
    assert.equal(into.seed, out.seed);
    assert(Number.isFinite(into.elo));
    assert.equal(now.teams.length, was.teams.length);
    assert(!now.teams.some((item) => item.name === SWAP.out));
    const seatNow = now.qualificationHistory.find((slot) => slot.team.name === SWAP.in);
    assert.equal(seatNow.source, `Took the place of ${SWAP.out}`);
    assert.equal(seatNow.rankingPosition, null);

    // Putting the old team back must give exactly the old tournament.
    const back = (item) => item?.id === into.id ? out : item;
    const restored = { ...now, teams: now.teams.map(back),
      rounds: now.rounds.map((round) => ({ ...round, matches: round.matches.map((item) => ({ ...item, team1: back(item.team1), team2: back(item.team2) })) })),
      qualificationHistory: now.qualificationHistory.map((slot, index) => slot === seatNow ? was.qualificationHistory[index] : slot) };
    assert.deepEqual(restored, was, `${label}: nothing else in the tournament changed`);

    assert.equal(db.swapLastChanceTeamOnce().applied, false);
    assert.deepEqual(db.createBackup().data, after, `${label}: second run changes nothing`);
    console.log(`${label}: ${into.name}, seed ${into.seed}, rating ${into.elo}`);
  });
}
checkSwap(base(), "sample");

const refuse = (change, message) => { const data = base(); change(data); open(data, (db) => {
  const before = db.createBackup().data;
  assert.throws(() => db.swapLastChanceTeamOnce(), message);
  assert.deepEqual(db.createBackup().data, before);
  assert.equal(db.getMeta(LAST_CHANCE_SWAP_MARKER, null), null);
}); };
refuse((data) => { data.tournament.rounds[0].matches[1] = { ...data.tournament.rounds[0].matches[1], status: "In Progress" }; }, /already started/);
refuse((data) => { data.matchHistory.push(saved("played", "FURIA 2026", SWAP.out, LAST_CHANCE_ID)); }, /saved result|already started/);
refuse((data) => { const gone = playerDatabase.find((player) => player.teamId === team(SWAP.in).id && player.active !== false); data.playerDatabase = playerDatabase.map((player) => player === gone ? { ...player, active: false } : player); }, /five players/);
refuse((data) => { data.tournament.teams = [...field, entry(SWAP.in, 30)]; }, /already in/);
const other = base(); other.tournament.id = "another-event";
open(other, (db) => assert.equal(db.swapLastChanceTeamOnce().reason, "not-running"));

if (process.env.REVIEW_PUBLIC_FILE) { const raw = JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)); checkSwap(raw.data || raw, "real data"); }
console.log("✓ Last Chance team swap: same seat and seed, results kept, refused once played");
