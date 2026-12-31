import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyEraRosterCatalog, catalogPlayers, ERA_ROSTER_CATALOG, isEraRosterCatalogCurrent } from '../src/data/eraRosterCatalog.js';
import { createPlayerTeamVersion, playerVersionMatchesMatch } from '../src/utils/playerIdentity.js';
import { parseBotProfile, analyzeBotProfileStore } from '../src/utils/botProfileCenter.js';
import { analyzeDataIntegrity } from '../src/utils/dataPortability.js';

const text = fs.readFileSync(new URL('../public/botprofile-v64-era-2026-form.db', import.meta.url), 'utf8');
const bots = parseBotProfile(text);
const teamCount = ERA_ROSTER_CATALOG.length;
const playerCount = ERA_ROSTER_CATALOG.flatMap(catalogPlayers).length;
const fresh = applyEraRosterCatalog();
assert.equal(fresh.teams.length, teamCount);
assert.equal(fresh.players.filter(p => p.active !== false).length, playerCount);
assert(isEraRosterCatalogCurrent(fresh.teams));
assert.deepEqual(applyEraRosterCatalog(fresh.teams, fresh.players), fresh);
assert.equal(analyzeBotProfileStore(bots, fresh.players).missingProfiles.length, 0);
const renamed = structuredClone(fresh);
renamed.teams.find(t => t.name === 'Envy 2026').name = 'Future sponsor rename';
assert(isEraRosterCatalogCurrent(renamed.teams), 'cosmetic rename cannot trigger a catalog reset');
assert.equal(applyEraRosterCatalog(renamed.teams, renamed.players).teams.length, teamCount);

// Every transfer produces a new stint without stealing any past profile.
for (const name of ['cmtry', 'Senzu', 'mzinho', 'shalfey', 'lattykk', 'SunPayus']) {
  const prior = { id: `prior-${name}`, name: `${name}_2026`, displayName: name,
    canonicalName: name, era: '2026', versionLabel: '2026 · Old', teamId: 'old', active: true };
  const original = [prior];
  const moved = createPlayerTeamVersion(original, prior.id, { id: 'new', name: 'New 2026', era: '2026' });
  assert.equal(original[0].teamId, 'old', 'original input untouched');
  assert.equal(moved[0].id, prior.id);
  assert.equal(moved[0].name, prior.name);
  assert.equal(moved[0].active, false);
  const next = moved.find(p => p.active);
  assert.notEqual(next.id, prior.id);
  assert.notEqual(next.name, prior.name);
  assert.equal(next.statsTeamId, 'new');
  const oldMap = { teams: [{ id: 'team-1', databaseTeamId: 'old' }] };
  const row = { name: prior.name, teamId: 'team-1' };
  assert(playerVersionMatchesMatch(moved[0], row, oldMap));
  assert(!playerVersionMatchesMatch(next, row, oldMap));
  assert(!playerVersionMatchesMatch(next, { ...row, name: next.name }, oldMap));
}

// Requested internal names on another team must not transfer old identity.
const fixture = structuredClone(fresh);
const transferred = fixture.players.find(p => p.name === 'L1haNg_2026');
const oldId = transferred.id;
transferred.teamId = fixture.teams.find(t => t.name === 'FUT 2026').id;
transferred.statsTeamId = transferred.teamId;
transferred.versionLabel = '2026 · FUT';
const migration = applyEraRosterCatalog(fixture.teams, fixture.players);
assert.equal(migration.players.find(p => p.id === oldId).active, false);
assert.notEqual(migration.players.find(p => p.active && p.canonicalName === 'L1haNg').id, oldId);

if (process.env.ROSTER_BACKUP) {
  const rows = fs.readFileSync(process.env.ROSTER_BACKUP, 'utf8').trim().split('\n').map(JSON.parse);
  const teams = rows.filter(r => r.type === 'team').map(r => r.value);
  const players = rows.filter(r => r.type === 'player').map(r => r.value);
  const matches = rows.filter(r => r.type === 'match').map(r => r.value);
  const tournaments = rows.filter(r => r.type === 'tournament');
  const migrated = applyEraRosterCatalog(teams, players);
  assert.equal(migrated.teams.length, teamCount);
  assert.deepEqual(applyEraRosterCatalog(migrated.teams, migrated.players), migrated);
  assert.equal(analyzeBotProfileStore(bots, migrated.players).matched, playerCount);
  assert.equal(analyzeBotProfileStore(bots, migrated.players).missingProfiles.length, 0);
  const integrity = analyzeDataIntegrity({ matchHistory: matches, teamDatabase: teams,
    playerDatabase: players, tournament: tournaments.find(t => t.active)?.value,
    tournamentHistory: tournaments.filter(t => !t.active).map(t => t.value) });
  assert.deepEqual(integrity.warnings, []);
  const fut = players.find(p => p.name === 'cmtry_2026');
  const ast = players.find(p => p.name === 'cmtry_2026_astralis');
  let futMaps = 0, astMaps = 0;
  for (const saved of matches) for (const p of saved.match?.players || []) {
    if(playerVersionMatchesMatch(fut, p, saved.match)) futMaps++;
    if(playerVersionMatchesMatch(ast, p, saved.match)) astMaps++;
  }
  assert.equal(futMaps, 4);
  assert.equal(astMaps, 0);
  console.log(`✓ Repaired backup: ${matches.length} maps, zero integrity warnings; FUT cmtry ${futMaps}, Astralis cmtry ${astMaps}`);
}
console.log('✓ v26.10.6 transfer separation, catalog collision protection and reload stability verified');
