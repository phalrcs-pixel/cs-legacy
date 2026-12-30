import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TrackerDatabase} from '../backend/database.js';
import {createPowerRankingSnapshot} from '../src/utils/competitiveBalance.js';

// An event that ends at 2:30:03 PM still counts the map saved at 2:30:03.816.
const teams=['Alpha','Beta'].map(name=>({id:name,name}));
const map=(id,event,at,score)=>({id,matchName:id,map:'Mirage',tournamentId:event,tournamentName:event,team1Name:'Alpha',team2Name:'Beta',
  team1Score:score[0],team2Score:score[1],winnerName:score[0]>score[1]?'Alpha':'Beta',completedAt:at,match:{matchName:id,map:'Mirage',teams,players:[],rounds:[]}});
const event=(id,completedAt)=>({id,name:id,status:'Completed',completedAt,teams,rounds:[]});
const locked=event('locked','8/5/2026, 1:00:00 PM'),worlds=event('worlds','12/29/2026, 2:30:03 PM'),later=event('later','12/30/2026, 2:00:00 PM');
const history=[
  map('s1','locked','2026-08-05T20:00:00.500Z',[16,2]),
  map('w1','worlds','2026-12-29T21:00:00.000Z',[16,9]),map('w2','worlds','2026-12-29T22:30:03.816Z',[4,16]),
  map('n1','later','2026-12-30T21:00:00.000Z',[16,9]),
];
const matches=(snapshot)=>Object.fromEntries(snapshot.rankings.map(r=>[r.name,r.matches]));
const fixed=createPowerRankingSnapshot({tournament:worlds,matchHistory:history,teamDatabase:teams});
assert.equal(matches(fixed).Alpha,3,'the deciding map counts and the next event does not');

const directory=mkdtempSync(join(tmpdir(),'csmt-power-'));
try{
  const db=new TrackerDatabase(join(directory,'t.sqlite'));
  const stale=t=>createPowerRankingSnapshot({tournament:t,matchHistory:history.filter(m=>!['s1','w2'].includes(m.id)),teamDatabase:teams});
  const powerRankingSnapshots=[locked,worlds,later].map(stale);
  const seasonStore={version:22,activeSeasonId:'two',seasons:[{id:'one',name:'Season 1',status:'Completed',tournamentIds:['locked'],finalSnapshot:{tournaments:[]}},{id:'two',name:'Season 2',status:'Active',tournamentIds:['worlds','later']}]};
  db.replaceBackup({kind:'cs-legacy-backup',version:1,data:{matchHistory:history,teamDatabase:teams,playerDatabase:[],tournament:null,tournamentHistory:[{...locked,awardsLocked:true},worlds,later],seasonStore,powerRankingSnapshots}});
  const read=()=>db.getMeta('extraBackupData',{}).powerRankingSnapshots;
  // Start from exactly what was saved, whatever the import normalised.
  db.setMeta('extraBackupData',{...db.getMeta('extraBackupData',{}),powerRankingSnapshots});
  const result=db.repairPowerSnapshotsOnce(),after=read();
  assert.deepEqual(result.rebuilt.map(r=>[r.tournament,r.missedMaps]),[['worlds',1],['later',0]]);
  assert.deepEqual(after[0],powerRankingSnapshots[0],'locked seasons keep their saved rankings');
  assert.equal(matches(after[1]).Alpha,3);assert.equal(matches(after[2]).Alpha,4);
  assert.ok(after[2].rankings.every(r=>r.movement!=='NEW'),'movement is measured from the repaired ranking');
  assert.equal(db.repairPowerSnapshotsOnce().reason,'already-applied');
  assert.deepEqual(read(),after);
  db.db.close();
}finally{rmSync(directory,{recursive:true,force:true})}
console.log('v26.12.25 power rankings regression passed');
