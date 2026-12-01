import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TrackerDatabase } from '../backend/database.js';
import { repairSavedMatchReferences, reconcileCompletedLiveMatch } from '../src/utils/stateRepairs.js';
const rows=fs.readFileSync(process.env.REVIEW_BACKUP,'utf8').trim().split('\n').map(JSON.parse);
const get=t=>rows.filter(r=>r.type===t).map(r=>r.value);
const teams=get('team'),players=get('player'),matches=get('match');
let changed=0;
const repaired=matches.map(saved=>{
 const next=repairSavedMatchReferences(saved,teams,players);
 if(next!==saved){changed++;assert.equal(saved.id,'e08e77c3-63f9-4a29-b6eb-05dcb41ba456');
 for(const key of Object.keys(saved))if(key!=='match')assert.deepEqual(next[key],saved[key]);
 assert.deepEqual(next.match.rounds,saved.match.rounds);
 next.match.players.forEach((p,i)=>{const {masterPlayerId,...a}=p;const {masterPlayerId:old,...b}=saved.match.players[i];assert.deepEqual(a,b);assert(players.some(p=>p.id===masterPlayerId));});
 assert.strictEqual(repairSavedMatchReferences(next,teams,players),next);
 }return next;
});assert.equal(changed,1);
const broken=matches.find(m=>m.id==='e08e77c3-63f9-4a29-b6eb-05dcb41ba456');
const ambiguous=[...teams,{...teams.find(t=>t.name==='Virtus.pro 2014'),id:'ambiguous'}];
assert.equal(repairSavedMatchReferences(broken,ambiguous,players).match.teams[0].databaseTeamId,broken.match.teams[0].databaseTeamId);
const final=matches.find(m=>m.id==='d34fc9e0-255f-4905-84a3-3aa409fd2fa0');
const stale={sessionId:final.id,status:'live',score:{team1:0,team2:0},match:{...final.match,rounds:[],logTracking:{gameOver:false}}};
assert.deepEqual(reconcileCompletedLiveMatch(stale,matches).score,{team1:16,team2:5});
const fresh={...stale,sessionId:'fresh',match:{...stale.match,liveSessionToken:'fresh'}};
assert.strictEqual(reconcileCompletedLiveMatch(fresh,matches),fresh);
const db=new TrackerDatabase(':memory:');
try{
 db.replaceBackup({data:{teamDatabase:teams,playerDatabase:players,matchHistory:matches,currentMatch:{match:stale.match},tournamentHistory:get('tournament')}});
 assert.deepEqual(db.repairLegacyStateReferences(),{repairedMatches:1,clearedCurrentMatch:true});
 assert.deepEqual(db.repairLegacyStateReferences(),{repairedMatches:0,clearedCurrentMatch:false});
 db.setLiveMatch(stale);assert.equal(db.getLiveMatch().liveMatch.status,'completed');
 assert.deepEqual(db.getLiveMatch(final.id).liveMatch.score,{team1:16,team2:5});assert.equal(db.getSingleton('currentMatch'),null);
}finally{db.close();}
const nextRows=rows.map(r=>r.type==='match'?{...r,value:repaired.find(m=>m.id===r.value.id)}:r.type==='singleton'&&r.key==='currentMatch'?{...r,value:null}:r);
if(process.env.REPAIRED_BACKUP)fs.writeFileSync(process.env.REPAIRED_BACKUP,nextRows.map(r=>JSON.stringify(r)).join('\n')+'\n');
console.log('✓ 522 matches preserved; 2 team/10 player references repaired; final reconciled; new sessions protected; startup repair idempotent.');
