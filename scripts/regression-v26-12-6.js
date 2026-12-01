import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TrackerDatabase } from '../backend/database.js';
import { auditSavedMatch, verifiedRecoveryCandidate } from '../src/utils/matchDataQuality.js';
import { calculateTeamElo } from '../src/utils/teamElo.js';
const make=(id='bad')=>({id,matchName:'Event - Opening Match - A vs B - Map 1',map:'Dust II',tournamentId:'e',seriesBestOf:1,tournamentMatch:{matchId:'opening'},team1Score:0,team2Score:0,
 match:{matchName:'Event - Opening Match - A vs B - Map 1',map:'Dust II',liveSessionToken:id,teams:[{id:'team-1',name:'A'},{id:'team-2',name:'B'}],players:[{id:'a',name:'a',teamId:'team-1'},{id:'b',name:'b',teamId:'team-2'}],rounds:[{finalized:true,winnerTeamId:''}],logTracking:{gameOver:true}}});
const bad=make();assert(!auditSavedMatch(bad).valid);
const good=structuredClone(bad);good.match.rounds=[{winnerTeamId:'team-1',finalized:true}];good.team1Score=1;
assert(auditSavedMatch(good).valid);assert(verifiedRecoveryCandidate(bad,good));
const trailing=structuredClone(good);trailing.match.rounds.push({winnerTeamId:'',roundEnded:false,finalized:false});assert(auditSavedMatch(trailing).valid,'unfinished trailing round is not corruption');
const rematch=structuredClone(good);rematch.match.matchName='Event - Decider Match - A vs B - Map 1';rematch.tournamentMatch.matchId='decider';assert(!verifiedRecoveryCandidate(bad,rematch));
const wrongRoster=structuredClone(good);wrongRoster.match.players[0].name='stranger';assert(!verifiedRecoveryCandidate(bad,wrongRoster));
const wrongSession=structuredClone(good);wrongSession.id='different';wrongSession.match.liveSessionToken='different';delete wrongSession.tournamentMatch;assert(!verifiedRecoveryCandidate(bad,wrongSession));
const db=new TrackerDatabase(':memory:');try{
 db.replaceBackup({data:{matchHistory:[bad],teamDatabase:[],playerDatabase:[],tournamentHistory:[]}});
 assert.deepEqual(db.repairMatchDataQuality(),{recovered:0,quarantined:1,changed:1});
 assert.equal(db.createBackup().data.matchHistory.length,1,'preserve bad record in backups');
 assert.equal(db.createPublicData().data.matchHistory.length,0);assert.equal(db.createPublicData().data.dataQualityIssues.length,1);
 assert.equal(db.createAdminBootstrap().data.matchHistory.length,0);
 assert.equal(calculateTeamElo(db.getCollection('matches')).length,0);
 const blocked=db.archiveCompletedLiveMatch({sessionId:'new-bad',status:'completed',match:make('new-bad').match});
 assert.equal(blocked.reason,'inconsistent-match-data');assert.equal(db.getCollection('matches').length,1);
 assert.equal(db.repairMatchDataQuality().changed,0,'idempotent quarantine');
 assert.deepEqual(db.repairMatchDataQuality([{data:{matchHistory:[good]}}]),{recovered:1,quarantined:0,changed:1});
 assert.equal(db.createPublicData().data.matchHistory.length,1);assert.equal(db.createPublicData().data.dataQualityIssues.length,0);
 assert.equal(db.getCollection('matches')[0].winnerName,'A');
}finally{db.close();}
if(process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const database=new TrackerDatabase(':memory:');try{
 database.replaceBackup({data:d});const before=database.getCollection('matches');const seasonStore=structuredClone(database.getMeta('extraBackupData').seasonStore);
 const lockedIds=new Set(seasonStore.seasons.filter(s=>s.status==='Completed').flatMap(s=>s.tournamentIds));
 const oldLockedSnapshots=d.powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId));
 const audit=database.repairMatchDataQuality();assert.deepEqual(audit,{recovered:0,quarantined:1,changed:1});
 const after=database.getCollection('matches');assert.equal(after.length,before.length);
 for(const m of after){const old=before.find(p=>p.id===m.id);const{dataQuality,...rest}=m;assert.deepEqual(rest,old);}
 assert.deepEqual(database.getMeta('extraBackupData').seasonStore,seasonStore,'locked season stays exactly unchanged');
 assert.deepEqual(database.getMeta('extraBackupData').powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId)),oldLockedSnapshots);
 const pub=database.createPublicData().data;assert.equal(pub.matchHistory.length,521);assert.equal(pub.dataQualityIssues[0].confirmedWinner,'Immortals 2017');
 assert.equal(pub.tournamentHistory.find(t=>t.name==='CS Legacy Masters').groupStage.groups[0].matches[1].games[0].scoreUnavailable,true);
 assert.equal(database.repairMatchDataQuality().changed,0);
 console.log('Live snapshot: 521 valid maps, 1 preserved quarantine; frozen Season 1 and 4 historical ranking snapshots unchanged.');
 }finally{database.close();}
}
console.log('✓ invalid archives blocked, exact-fixture recovery validated, rematches rejected, quarantine visible and original evidence preserved');
