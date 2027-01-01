import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TrackerDatabase} from '../backend/database.js';
import {applyEraRosterCatalog, catalogPlayers, EMPTY_SPOT, ERA_ROSTER_CATALOG, renameCatalogTeamName as now, renameCurrentLabel, isEraRosterCatalogCurrent, ROSTER_CATALOG_VERSION} from '../src/data/eraRosterCatalog.js';
import {BOT_PROFILE_261212, ROSTER_CHANGES_261212} from '../src/data/botProfile261212.js';
import {applyRosterProfileRelease, CURRENT_ROSTER_RELEASE} from '../src/utils/rosterProfileRelease.js';
import {playerVersionMatchesMatch} from '../src/utils/playerIdentity.js';
import {ERA_ROSTER_CATALOG_261212, ROSTER_CATALOG_VERSION_261212} from './roster-catalog-261212.js';

const previous = {version:261212, fileName:'botprofile-v26.12.12.db', asOf:'2026-12-08', botProfile:BOT_PROFILE_261212,
  changes:ROSTER_CHANGES_261212, catalog:ERA_ROSTER_CATALOG_261212, catalogVersion:ROSTER_CATALOG_VERSION_261212};
const active = (data, teamName) => {
  const team = data.teamDatabase.find(t => t.catalogKey === teamName);
  return data.playerDatabase.filter(p => p.teamId === team.id && p.active !== false);
};
const HISTORY = ['matchHistory','tournament','tournamentHistory','seasonStore','powerRankingSnapshots','currentMatch','activeTournamentMatch'];

// The site as it was before this release, with a tournament waiting to start.
const seeded = applyEraRosterCatalog([], [], {catalog:previous.catalog, version:previous.catalogVersion});
const base = applyRosterProfileRelease({teamDatabase:seeded.teams, playerDatabase:seeded.players,
  matchHistory:[], tournamentHistory:[], seasonStore:{seasons:[{id:'s1', name:'Season 1', status:'Completed', finalSnapshot:{locked:true}}]}}, '2026-12-08T20:00:00.000Z', previous);
const donk = base.playerDatabase.find(p => p.name === 'donk'), nemiga = base.teamDatabase.find(t => t.name === 'Nemiga 2026');
base.matchHistory = [{id:'old-map', completedAt:'2026-12-20T10:00:00.000Z', team1Name:'Nemiga 2026', team2Name:'Spirit 2026', team1Score:13, team2Score:9, winnerName:'Nemiga 2026',
  match:{matchName:'Old map', rounds:[], teams:[{id:'team-1', name:'Nemiga 2026', databaseTeamId:nemiga.id}, {id:'team-2', name:'Spirit 2026', databaseTeamId:donk.teamId}],
    players:[{id:'x', name:'syph0_2026', teamId:'team-1'}, {id:'y', name:'donk', teamId:'team-2'}]}}];

function checkRelease(data, release, label) {
  const db = new TrackerDatabase(':memory:');
  try {
    db.replaceBackup({data});
    const before = db.createBackup().data;
    const result = db.applyRosterProfileReleaseOnce(release);
    assert.equal(result.applied, true, label);
    const after = db.createBackup().data;
    for (const key of HISTORY) assert.deepEqual(after[key], before[key], `${label}: ${key} unchanged`);
    assert.equal(after.teamDatabase.length, before.teamDatabase.filter(t => !release.catalog.some(e => e.name === now(t.catalogKey))).length + release.catalog.length, `${label}: team count`);
    assert(isEraRosterCatalogCurrent(after.teamDatabase));

    // Identities: every record survives, and only a player who left changes state.
    for (const p of before.playerDatabase) {
      const q = after.playerDatabase.find(q => q.id === p.id);
      assert(q, `${label}: ${p.name} kept`);
      for (const key of ['name','displayName','canonicalName','era','versionLabel']) assert.equal(q[key], key === 'versionLabel' && q.active !== false ? renameCurrentLabel(p[key]) : p[key], `${label}: ${p.name} ${key}`);
      if (p.active !== false && q.active === false) {
        assert.equal(q.teamId, '');
        assert.equal(q.statsTeamId, p.statsTeamId || p.teamId, `${label}: ${p.name} leaves the old stats behind`);
      } else if (p.active !== false) assert.equal(q.teamId, p.teamId, `${label}: ${p.name} stays put`);
    }
    for (const t of before.teamDatabase) assert(after.teamDatabase.some(u => u.id === t.id && u.name === now(t.name)), `${label}: ${t.name} kept`);
    const names = after.playerDatabase.map(p => p.name.toLowerCase());
    assert.equal(new Set(names).size, names.length, `${label}: bot names are unique`);
    for (const entry of release.catalog) assert.equal(active(after, entry.name).length, catalogPlayers(entry).length, `${label}: ${entry.name}`);

    // Unchanged bots keep their samples; changed ones keep the old period and start a new one.
    const store = after.botProfileStore, old = before.botProfileStore, oldBots = new Map(old.profiles.map(p => [p.name, p]));
    for (const p of store.profiles) {
      const was = oldBots.get(p.name), entry = store.calibration.players[p.name.toLowerCase()];
      if (!was) { assert.equal(entry.periods.at(-1).endedAt, null); continue; }
      const wasEntry = old.calibration.players[p.name.toLowerCase()];
      if (was.configSignature === p.configSignature) assert.deepEqual(entry, wasEntry, `${label}: ${p.name} calibration untouched`);
      else {
        assert.equal(entry.periods.length, wasEntry.periods.length + 1, `${label}: ${p.name} old period kept`);
        assert(entry.periods.find(x => x.id === wasEntry.currentPeriodId).endedAt);
        assert.notEqual(entry.currentPeriodId, wasEntry.currentPeriodId);
      }
    }
    for (const key of Object.keys(old.calibration.players)) assert(store.calibration.players[key], `${label}: ${key} history kept`);

    const bytes = JSON.stringify(after);
    assert.equal(db.applyRosterProfileReleaseOnce(release).applied, false);
    assert.equal(JSON.stringify(db.createBackup().data), bytes, `${label}: second run changes nothing`);
    assert.deepEqual(applyEraRosterCatalog(after.teamDatabase, after.playerDatabase, {catalog:release.catalog, version:release.catalogVersion}), {teams:after.teamDatabase, players:after.playerDatabase});
    return after;
  } finally { db.close(); }
}

// 1. The release that ships.
const shipped = checkRelease(base, CURRENT_ROSTER_RELEASE, 'release');
assert.equal(ROSTER_CATALOG_VERSION > ROSTER_CATALOG_VERSION_261212, true);
assert.equal(ERA_ROSTER_CATALOG.length, 77);
assert.deepEqual(active(shipped, 'FaZe 2018').map(p => p.name).sort(), ['GuardiaN_2018','NiKo_2018','karrigan_2018','olofmeister_2018','rain_2018']);
assert.deepEqual(active(shipped, 'VeryGames 2013').map(p => p.displayName).sort(), ['Ex6TenZ','NBK-','ScreaM','SmithZz','shox']);
// A fresh database must use the same bot names as an upgraded one.
const fresh = applyEraRosterCatalog();
const activeNames = players => players.filter(p => p.active !== false).map(p => p.name).sort();
assert.deepEqual(activeNames(fresh.players), activeNames(shipped.playerDatabase));

// 1b. Release 270102 on a site already running 270101: 30 difficulties and nothing else.
{
  const {BOT_PROFILE_270101, ROSTER_CHANGES_270101} = await import('../src/data/botProfile270101.js');
  const {BOT_PROFILE_270102, ROSTER_CHANGES_270102, TIER_CHANGES_270102} = await import('../src/data/botProfile270102.js');
  // Falcons had two open places then.
  const catalog = ERA_ROSTER_CATALOG.map(e => e.name === 'Falcons' ? {...e, players:[EMPTY_SPOT, 'm0NESY', 'TeSeS', 'NiKo', EMPTY_SPOT]} : e);
  const second = {...CURRENT_ROSTER_RELEASE, version:270102, fileName:'botprofile-v27.1.2.db', botProfile:BOT_PROFILE_270102, changes:ROSTER_CHANGES_270102, catalog, catalogVersion:ROSTER_CATALOG_VERSION};
  const first = {...second, version:270101, fileName:'botprofile-v27.1.1.db', botProfile:BOT_PROFILE_270101, changes:ROSTER_CHANGES_270101};
  const running = checkRelease(base, first, 'release 270101'), next = checkRelease(running, second, 'release 270102');
  const byId = rows => [...rows].sort((a, b) => a.id < b.id ? -1 : 1);
  assert.deepEqual(byId(next.teamDatabase), byId(running.teamDatabase));
  assert.deepEqual(byId(next.playerDatabase), byId(running.playerDatabase));
  const was = new Map(running.botProfileStore.profiles.map(p => [p.name, p]));
  const expected = TIER_CHANGES_270102.flatMap(([from, to, names]) => names.map(name => `${name} ${from} ${to}`)).sort();
  assert.equal(expected.length, 30);
  const changed = next.botProfileStore.profiles.filter(p => p.configSignature !== was.get(p.name).configSignature);
  assert.deepEqual(changed.map(p => `${p.name} ${was.get(p.name).tier} ${p.tier}`).sort(), expected);
  const style = p => { const c = JSON.parse(p.configSignature.slice(p.configSignature.indexOf('{'))); return [p.role, c.aggression, c.teamwork]; };
  for (const p of changed) { assert(style(p).every(Boolean)); assert.deepEqual(style(p), style(was.get(p.name)), `${p.name} role, aggression, teamwork`); }

  // 1c. Release 270103: karrigan and kyousuke return as the same players with the same bots, and nobody else changes.
  const returned = checkRelease(next, CURRENT_ROSTER_RELEASE, 'release 270103'), pair = ['karrigan', 'kyousuke'];
  const falcons = returned.teamDatabase.find(t => t.name === 'Falcons');
  assert.deepEqual(active(next, 'Falcons').map(p => p.name).sort(), ['NiKo', 'TeSeS', 'm0NESY']);
  assert.deepEqual(active(returned, 'Falcons').map(p => p.name).sort(), ['NiKo', 'TeSeS', 'karrigan', 'kyousuke', 'm0NESY']);
  assert.equal(returned.playerDatabase.length, next.playerDatabase.length, 'no second karrigan or kyousuke');
  const plain = rows => byId(rows).map(({catalogVersion, ...row}) => row);
  assert.deepEqual(plain(returned.playerDatabase).filter(p => !pair.includes(p.name)), plain(next.playerDatabase).filter(p => !pair.includes(p.name)));
  const original = new Map(base.botProfileStore.profiles.map(p => [p.name, p]));
  for (const name of pair) {
    const was = next.playerDatabase.find(p => p.name === name), now = returned.playerDatabase.find(p => p.name === name);
    assert.deepEqual([now.id, now.teamId, now.statsTeamId, now.active], [was.id, falcons.id, falcons.id, true]);
    assert.equal(returned.botProfileStore.profiles.find(p => p.name === name).configSignature, original.get(name).configSignature, `${name} plays as before`);
    assert.deepEqual(returned.botProfileStore.calibration.players[name], next.botProfileStore.calibration.players[name], `${name} keeps earlier samples`);
  }
  const others = store => store.profiles.filter(p => !pair.includes(p.name)).map(p => `${p.name} ${p.configSignature}`).sort();
  assert.deepEqual(others(returned.botProfileStore), others(next.botProfileStore));
}

// 2. A move plus the empty spot it leaves, whatever the real changes are.
const swap = (name, from, to) => ({...ERA_ROSTER_CATALOG_261212.find(e => e.name === name),
  players:ERA_ROSTER_CATALOG_261212.find(e => e.name === name).players.map(p => (p?.displayName || p) === from ? to : p)});
const moved = {displayName:'syph0', internalName:'syph0_2026_spirit'};
const lineups = new Map([swap('Spirit 2026','zont1x',moved), swap('Nemiga 2026','syph0',EMPTY_SPOT)].map(e => [e.name, e]));
const bot = name => new RegExp(`\\n\\w+\\+\\w+ ${name}\\n[\\s\\S]*?\\nEnd\\n`);
const fixture = {...previous, version:999999, asOf:'2027-01-01', catalogVersion:ROSTER_CATALOG_VERSION,
  catalog:[...ERA_ROSTER_CATALOG_261212.map(e => lineups.get(e.name) || e).map(e => ({...e, name:now(e.name), aliases:[...e.aliases, e.name]})), ...ERA_ROSTER_CATALOG.slice(64)],
  botProfile:CURRENT_ROSTER_RELEASE.botProfile, changes:[
    {team:'Spirit 2026', outgoingInternalName:'zont1x', incomingInternalName:'syph0_2026_spirit', displayName:'syph0', tier:'Expert', role:'Rifler', status:'Signed', source:'https://example.test/'},
    {team:'Nemiga 2026', outgoingInternalName:'syph0_2026', incomingInternalName:null, displayName:null, tier:null, role:null, status:'Empty spot', source:'https://example.test/'}]};
{
  const addition = BOT_PROFILE_270101_BLOCK();
  fixture.botProfile = BOT_PROFILE_261212.replace(/\r/g, '').replace(bot('zont1x'), '\nExpertRifle+RifleT syph0_2026_spirit\n\tAggression = 76\n\tTeamwork = 86\nEnd\n')
    .replace(bot('syph0_2026'), '\n').replace('VeryHardRifle+RifleT mazay', 'HardRifle+RifleT mazay').replace('// Archived custom profiles', `${addition}\n// Archived custom profiles`);
}
function BOT_PROFILE_270101_BLOCK() {
  return ERA_ROSTER_CATALOG.slice(64).flatMap(catalogPlayers).map(p => `HardRifle+RifleT ${p.internalName}\n\tAggression = 65\n\tTeamwork = 88\nEnd\n`).join('\n');
}
const after = checkRelease(base, fixture, 'move and empty spot');
assert.equal(active(after, 'Nemiga').length, 4);
const left = after.playerDatabase.find(p => p.name === 'syph0_2026'), joined = after.playerDatabase.find(p => p.name === 'syph0_2026_spirit');
assert.equal(left.active, false);
assert.notEqual(left.id, joined.id);
assert.equal(joined.canonicalName, left.canonicalName, 'both spells belong to one player');
assert.equal(joined.rosterStatus, 'Signed');
const oldMap = after.matchHistory[0].match;
assert(playerVersionMatchesMatch(left, oldMap.players[0], oldMap), 'old maps stay with the old team');
assert(!playerVersionMatchesMatch(joined, oldMap.players[0], oldMap));
assert.equal(after.botProfileStore.profiles.find(p => p.name === 'mazay').tier, 'Hard');

// 3. Mistakes are refused, and a refused release changes nothing.
for (const [bad, message] of [
  [{...fixture, botProfile:fixture.botProfile.replace(bot('donk'), '\n')}, /Missing bot: donk/],
  [{...fixture, botProfile:fixture.botProfile.replace('// Archived custom', 'HardRifle+RifleT zont1x\nEnd\n// Archived custom')}, /without a team: zont1x/],
  [{...fixture, botProfile:fixture.botProfile.replace('EliteRifle+RifleT donk', 'EliteRifel+RifleT donk')}, /unknown template: donk/],
  [{...fixture, changes:[{...fixture.changes[0], tier:'Elite'}]}, /disagree/],
  [{...fixture, changes:[{...fixture.changes[1], outgoingInternalName:'donk'}]}, /still active: donk/],
]) {
  const db = new TrackerDatabase(':memory:');
  try {
    db.replaceBackup({data:base});
    const bytes = JSON.stringify(db.createBackup().data);
    assert.throws(() => db.applyRosterProfileReleaseOnce(bad), message);
    assert.equal(JSON.stringify(db.createBackup().data), bytes);
  } finally { db.close(); }
}

// 4. A loaded match keeps its line-up.
const busy = new TrackerDatabase(':memory:');
try {
  busy.replaceBackup({data:{...base, currentMatch:{id:'busy', players:[{name:'zont1x'}]}}});
  const saved = busy.createBackup().data.currentMatch;
  assert(busy.applyRosterProfileReleaseOnce(fixture).applied);
  assert.deepEqual(busy.createBackup().data.currentMatch, saved);
} finally { busy.close(); }

// 5. Optional: the real site data.
if (process.env.REVIEW_PUBLIC_FILE) {
  const raw = JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE));
  const data = raw.data || raw;
  if (!data.botProfileStore) data.botProfileStore = base.botProfileStore;
  for (const release of [CURRENT_ROSTER_RELEASE, fixture]) {
    const next = checkRelease(data, release, `real data ${release.version}`);
    const open = next.tournament?.teams?.filter(t => next.playerDatabase.filter(p => p.teamId === t.id && p.active !== false).length !== 5).map(t => t.name) || [];
    for (const t of next.tournament?.teams || []) assert(next.teamDatabase.some(x => x.id === t.id && x.name === t.name), `${t.name} still in the tournament`);
    console.log(`real data: ${next.teamDatabase.length} teams, ${next.playerDatabase.filter(p => p.active !== false).length} active players, tournament teams short of five: ${open.join(', ') || 'none'}`);
  }
}

const included = fs.readFileSync(new URL('../public/private/botprofile-v64-era-2026-form.db', import.meta.url), 'utf8');
assert.equal(included.replace(/\r/g, ''), CURRENT_ROSTER_RELEASE.botProfile.replace(/\r/g, ''), 'the included bot profile is out of date: run "npm run sync:bot-profile"');
if (CURRENT_ROSTER_RELEASE.botProfile.includes('PLACEHOLDER')) {
  assert(process.env.ALLOW_PLACEHOLDER, 'src/data/botProfile270103.js still holds placeholder values');
  console.log('! placeholder bot values');
}
console.log('✓ roster release 270103: 77 teams, moves and empty spots, identities, history, calibration, refusal and replay');
