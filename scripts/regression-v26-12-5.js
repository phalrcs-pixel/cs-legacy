import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TrackerDatabase } from '../backend/database.js';
import { findOriginalSeasonOne, seasonDigest, ORIGINAL_SEASON_ONE_ID } from '../backend/migrations/originalSeasonOne.js';
import { calculateTournamentSummary, getSeasonAwardsArchive } from '../src/utils/seasonEngine.js';

const original = { id: ORIGINAL_SEASON_ONE_ID, name: 'Season 1', status: 'Completed', completedAt: '2026-09-01',
 tournamentIds: ['a','b','c','d'], finalAwards: {playerOfSeason:{name:'Original winner'}},
 finalSnapshot: {frozenAt:'2026-09-01',players:[{name:'original stats'}],teams:[],tournaments:
 ['a','b','c','d'].map(id=>({id,name:id,status:'Completed',mvp:{name:`winner-${id}`},allStarTeam:[{name:'original'}]}))} };
const backup={data:{seasonStore:{seasons:[original]}}};
const digest=seasonDigest(original);
assert.equal(findOriginalSeasonOne([backup]),null,'reject snapshots that do not match the verified original');
assert.deepEqual(findOriginalSeasonOne([backup],digest),original);
const archived = original.finalSnapshot.tournaments;
const tampered = archived.map(t=>({...t,mvp:{name:'incorrect'},allStarTeam:[],evps:[{name:'incorrect'}],awardPolicy:{version:3}}));
const db = new TrackerDatabase(':memory:');
try {
 db.replaceBackup({data:{matchHistory:[],teamDatabase:[],playerDatabase:[],tournamentHistory:tampered,
  seasonStore:{activeSeasonId:'season2',seasons:[{id:'season2',name:'Season 2',status:'Active',tournamentIds:[]},
   {...original,finalAwards:{incorrect:true},finalSnapshot:{incorrect:true}}]}}});
 assert.equal(db.restoreOriginalSeasonOne([backup],digest),true);
 const frozen=db.getMeta('extraBackupData').seasonStore.seasons.find(s=>s.id===original.id);
 assert.deepEqual(frozen,original,'restore the entire original frozen season exactly');
 assert.equal(db.restoreOriginalSeasonOne([backup],digest),false,'restoration is idempotent');
 assert.deepEqual(db.repairTournamentAwards(),{tournaments:4,seasons:0});
 for(const t of db.getTournaments()){
  const old=archived.find(a=>a.id===t.id);
  assert(t.awardsLocked);assert.equal(t.lockedSeasonId,original.id);
  for(const k of ['mvp','allStarTeam','evps','recap','awardPolicy'])assert.deepEqual(t[k],old[k]);
  const summary=calculateTournamentSummary(t,[{tournamentId:t.id,match:{players:[{name:'irrelevant'}]}}]);
  assert.deepEqual(summary.mvp,old.mvp);assert.deepEqual(summary.evps,old.evps||[]);
 }
 assert.deepEqual(getSeasonAwardsArchive(frozen),original.finalAwards,'policy version cannot replace frozen honors');
 assert.deepEqual(db.repairTournamentAwards({force:true}),{tournaments:0,seasons:0},'force must not bypass a completed-season lock');
 assert.deepEqual(db.getMeta('extraBackupData').seasonStore.seasons.find(s=>s.id===original.id),original);
 assert.equal(db.getMeta('extraBackupData').seasonStore.activeSeasonId,'season2');
}finally{db.close();}

if(process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const rows=fs.readFileSync(process.env.REVIEW_BACKUP,'utf8').trim().split('\n').map(JSON.parse);
 const extras=rows.find(r=>r.type==='extras').value;
 const original=extras.seasonStore.seasons.find(s=>s.id===ORIGINAL_SEASON_ONE_ID);
 const localBackup={data:extras};
 const database=new TrackerDatabase(':memory:');
 try{
  database.replaceBackup({data:d});const matches=database.getCollection('matches');
  const currentEvents=database.getTournaments().filter(t=>!original.tournamentIds.includes(t.id));
  assert.equal(database.restoreOriginalSeasonOne([localBackup]),true);
  assert.deepEqual(database.repairTournamentAwards(),{tournaments:4,seasons:0});
  assert.deepEqual(database.getTournaments().filter(t=>!original.tournamentIds.includes(t.id)),currentEvents,'Season 2 awards remain unchanged');
  assert.deepEqual(database.getCollection('matches'),matches,'raw match stats remain unchanged');
  const store=database.getMeta('extraBackupData').seasonStore;
  assert.deepEqual(store.seasons.find(s=>s.id===original.id),original);
  const lockedBefore=database.getTournaments().filter(t=>original.tournamentIds.includes(t.id));
  assert.equal(database.repairTournamentAwards({force:true}).seasons,0);
  assert.deepEqual(database.getTournaments().filter(t=>original.tournamentIds.includes(t.id)),lockedBefore);
  assert.deepEqual(database.getMeta('extraBackupData').seasonStore.seasons.find(s=>s.id===original.id),original);
  const revision=database.getStateRevision();assert.deepEqual(database.repairTournamentAwards(),{tournaments:0,seasons:0});assert.equal(database.getStateRevision(),revision);
 }finally{database.close();}
}
console.log('✓ original Season 1 snapshot restored; locked tournament awards immutable; Season 2 and raw matches preserved');
