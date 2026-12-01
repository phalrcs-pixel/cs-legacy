import assert from 'node:assert/strict';
import { buildAutomaticVeto } from '../src/utils/v21MatchIntelligence.js';

const pool = ['Mirage', 'Inferno', 'Nuke', 'Overpass', 'Dust II', 'Ancient', 'Anubis'];
const teams = ['3DMAX', 'GamerLegion Legacy', 'Legacy', 'ENCE 2019'];
const maps = [];
for (let i = 0; i < teams.length; i += 1) {
  for (let j = i + 1; j < teams.length; j += 1) {
    const veto = buildAutomaticVeto({
      matchHistory: [],
      team1: { id: teams[i], name: teams[i] },
      team2: { id: teams[j], name: teams[j] },
      bestOf: 1,
      mapPool: pool,
      seedKey: `group-a-${i}-${j}`,
    });
    maps.push(veto.selectedMaps[0]);
  }
}
assert.ok(new Set(maps).size >= 3, `Expected varied BO1 maps for unrated teams, got ${maps.join(', ')}`);
const first = buildAutomaticVeto({ matchHistory: [], team1: {name:'A'}, team2:{name:'B'}, bestOf:1, mapPool:pool, seedKey:'same-series' });
const second = buildAutomaticVeto({ matchHistory: [], team1: {name:'A'}, team2:{name:'B'}, bestOf:1, mapPool:pool, seedKey:'same-series' });
assert.deepEqual(first.selectedMaps, second.selectedMaps, 'Same series seed should stay stable');
console.log('V22.7 veto uncertainty regression passed:', maps.join(', '));
