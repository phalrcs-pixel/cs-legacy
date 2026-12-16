import assert from 'node:assert/strict';
import fs from 'node:fs';
import {auditSavedMatch,reusedCompletedLog} from '../src/utils/matchDataQuality.js';
import {TrackerDatabase} from '../backend/database.js';
const match={teams:[{id:'a',name:'A'},{id:'b',name:'B'}],players:[{id:'p',name:'alice',adr:80}],rounds:[{winnerTeamId:'a',killFeed:[{killerName:'intruder'},{killerName:'intruder'},{killerName:'intruder'}]}],logTracking:{source:'csgo-log',fileName:'one.log',gameOver:true,gameOverDetails:{time:'12:00',score1:1,score2:0}}};
assert(!auditSavedMatch({match}).valid);
const good=structuredClone(match);good.rounds[0].killFeed=[{killerName:'alice'}];assert(auditSavedMatch({match:good}).valid);
assert(reusedCompletedLog(good,[{id:'old',match:good}],'new'));const copied=structuredClone(good);copied.logTracking.fileName='one(1).log';assert(reusedCompletedLog(copied,[{id:'old',match:good}],'new'));assert(!reusedCompletedLog(good,[{id:'old',match:good}],'old'));
const db=new TrackerDatabase(':memory:');try{
 assert.throws(()=>db.setLiveMatch({sessionId:'bad',match}),/identities/);
 db.replaceBackup({data:{matchHistory:[{id:'old',match:good}],teamDatabase:[],playerDatabase:[],tournamentHistory:[]}});
 assert.throws(()=>db.setLiveMatch({sessionId:'new',match:good}),/already belongs/);
 assert.equal(db.archiveCompletedLiveMatch({sessionId:'new',status:'completed',match:good}).archived,false);
}finally{db.close();}
if(process.env.REVIEW_PUBLIC_FILE){
 const data=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const database=new TrackerDatabase(':memory:');try{
 database.replaceBackup({data});const before=structuredClone(data.seasonStore);
 const result=database.repairMatchDataQuality();assert.equal(result.quarantined,2);
 const pub=database.createPublicData().data;
 assert.equal(pub.dataQualityIssues.find(i=>i.id==='6ba278ab-720f-47c5-9240-91f3500556be').id,'6ba278ab-720f-47c5-9240-91f3500556be');assert.equal(pub.dataQualityIssues[0].confirmedWinner,null);
 const series=pub.tournament.groupStage.groups[3].matches[1];
 assert.equal(series.status,'Waiting');assert.equal(series.winner,null);assert(series.games[0].scoreUnavailable);
 assert.equal(pub.tournament.groupStage.groups[3].matches[0].winner.name,'Immortals 2017');
 assert.deepEqual(database.getMeta('extraBackupData').seasonStore,before);
 assert.equal(database.repairMatchDataQuality().changed,0);
 console.log('Live snapshot: wrong-log matches quarantined; winner removed; valid match and locked seasons preserved.');
 }finally{database.close();}
}
console.log('✓ lineup events verified; duplicate completed logs rejected; valid same-session updates allowed');
