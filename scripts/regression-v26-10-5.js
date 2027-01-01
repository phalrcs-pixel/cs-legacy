import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyEraRosterCatalog, isEraRosterCatalogCurrent, ERA_ROSTER_CATALOG } from '../src/data/eraRosterCatalog.js';
import { parseBotProfile, analyzeBotProfileStore } from '../src/utils/botProfileCenter.js';

const profile = parseBotProfile(fs.readFileSync(new URL('../public/private/botprofile-v64-era-2026-form.db', import.meta.url), 'utf8'));
const fresh = applyEraRosterCatalog();
assert.equal(fresh.teams.length, 64);
assert.equal(fresh.players.filter(p => p.active !== false).length, 320);
assert(isEraRosterCatalogCurrent(fresh.teams));
assert.deepEqual(applyEraRosterCatalog(fresh.teams, fresh.players), fresh, 'migration is idempotent');
assert.equal(analyzeBotProfileStore(profile, fresh.players).missingProfiles.length, 0, 'fresh roster matches bundled bots');
assert.equal(ERA_ROSTER_CATALOG.find(t => t.name === 'Envy 2026').players.length, 5);

// Reproduce the previous catalog, including a transfer and archived-name collisions.
const old = structuredClone(fresh);
old.teams.forEach(t => { t.catalogVersion = 2212; if(t.name === 'Envy 2026') t.name = '3DMAX 2026'; });
const astralis = old.teams.find(t => t.name === 'Astralis 2026');
const fut = old.teams.find(t => t.name === 'FUT 2026');
const cmtry = old.players.find(p => p.name === 'cmtry_2026_astralis');
const cmtryId = cmtry.id;
cmtry.teamId = fut.id;
cmtry.statsTeamId = fut.id;
cmtry.versionLabel = "2026 · FUT";
const migrated = applyEraRosterCatalog(old.teams, old.players);
assert.equal(migrated.teams.length, 64, 'Envy reuses 3DMAX team identity');
assert.equal(migrated.teams.find(t => t.name === 'Envy 2026').id, old.teams.find(t => t.name === '3DMAX 2026').id);
assert.equal(migrated.players.find(p => p.id === cmtryId).active, false, 'previous stint is archived');
assert.notEqual(migrated.players.find(p => p.active && p.canonicalName === 'cmtry').id, cmtryId, 'new team has its own identity');
assert.equal(migrated.players.filter(p => p.name === 'cmtry_2026_astralis').length, 1);
assert.equal(migrated.players.filter(p => p.active !== false).length, 320);
assert.deepEqual(applyEraRosterCatalog(migrated.teams, migrated.players), migrated);

// Optional uploaded backup integration check, without modifying source records.
if (process.env.ROSTER_BACKUP) {
  const rows = fs.readFileSync(process.env.ROSTER_BACKUP, 'utf8').trim().split('\n').map(JSON.parse);
  const teams = rows.filter(r => r.type === 'team').map(r => r.value);
  const players = rows.filter(r => r.type === 'player').map(r => r.value);
  const snapshot = JSON.stringify({ teams, players });
  const result = applyEraRosterCatalog(teams, players);
  assert.equal(JSON.stringify({ teams, players }), snapshot, 'inputs not mutated');
  assert.equal(result.teams.length, 64);
  const active = result.players.filter(p => p.active !== false && p.teamId);
  assert.equal(active.length, 320);
  assert.equal(new Set(active.map(p => p.name.toLowerCase())).size, 320);
  for (const team of result.teams) assert.equal(active.filter(p => p.teamId === team.id).length, 5);
  assert.equal(analyzeBotProfileStore(profile, result.players).matched, 320);
  assert.equal(analyzeBotProfileStore(profile, result.players).missingProfiles.length, 0);
  assert.deepEqual(applyEraRosterCatalog(result.teams, result.players), result);
}
console.log('✓ v26.10.5 roster migration, player identity, reload stability and bot matching verified');
