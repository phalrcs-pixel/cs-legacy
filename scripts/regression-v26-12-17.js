import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {TrackerDatabase} from '../backend/database.js';
const names=Array.from({length:10},(_,i)=>`Bot${i}`);
function game(time,namesNow=names){return [`L 12/15/2026 - ${time}: World triggered "Match_Start" on "de_nuke"`,`L 12/15/2026 - ${time}: World triggered "Round_Start"`,...Array.from({length:5},(_,i)=>`L 12/15/2026 - ${time}: "${namesNow[i]}<${i}><BOT><CT>" killed "${namesNow[i+5]}<${i+5}><BOT><TERRORIST>" with "ak47"`),`L 12/15/2026 - ${time}: Team "CT" triggered "CTs_Win"`,`L 12/15/2026 - ${time}: World triggered "Round_End"`,`L 12/15/2026 - ${time}: Game Over: competitive mg_de_nuke de_nuke score 1:0 after 1 min`].join('\n')+'\n';}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'raw-logs-')),file=path.join(dir,'tracker.sqlite');let db=new TrackerDatabase(file);
const first=game('14:00:00'),second=game('14:30:00',names.map(n=>'Other'+n));
try{
 const post=text=>db.setCompanionSnapshot({status:{hasLog:true,fileName:'shared.log'},text});
 post('unfinished');assert.equal(db.rawLogs.stats().count,0);
 post(first);post(first);assert.equal(db.rawLogs.stats().count,1,'unchanged heartbeats do not duplicate raw data');
 post(first+second);assert.equal(db.rawLogs.stats().count,2,'growing shared file adds only the new completed match');
 const rows=db.rawLogs.list();assert.equal(db.rawLogs.get(rows[0].id).text,second);assert.equal(db.rawLogs.get(rows[1].id).text,first);
 post('new file started');assert.equal(db.rawLogs.stats().count,2,'rotation preserves all completed evidence');
 assert.equal(db.rawLogs.list({players:names.map(name=>({name}))}).length,1);
 const before=db.createBackup();assert.equal(before.rawLogArchives.length,2);
 assert.equal(db.createPublicData().rawLogArchives,undefined);assert.equal(db.createPublicData().data.rawLogArchives,undefined);assert.equal(db.createAdminBootstrap().rawLogArchives,undefined);
 const copy=new TrackerDatabase(':memory:');try{
 copy.replaceBackup(before);assert.equal(copy.rawLogs.stats().count,2);
 copy.replaceBackup({data:{matchHistory:[]}});assert.equal(copy.rawLogs.stats().count,2,'legacy restore preserves durable raw archives');
 const tampered=structuredClone(before);tampered.rawLogArchives[0].id='0'.repeat(64);assert.throws(()=>copy.replaceBackup(tampered),/checksum/);
 assert.equal(copy.rawLogs.stats().count,2);
 }finally{copy.close();}
 const stream=path.join(dir,'backup.ndjson');fs.writeFileSync(stream,[...db.iterateBackupStreamRecords()].map(r=>JSON.stringify(r)).join('\n'));
 const streamed=new TrackerDatabase(':memory:');try{await streamed.replaceBackupStream(stream);assert.equal(streamed.rawLogs.stats().count,2);}finally{streamed.close();}
 db.close();db=new TrackerDatabase(file);assert.equal(db.rawLogs.stats().count,2,'restart preserves archives');
 const metadata={fileName:'seed.log',logText:first};db.setMeta('matchRecoveryLogSources',{example:metadata});assert.equal(db.seedRawLogArchives().added,0,'seed deduplicates previous restored sources');
 console.log('✓ raw logs survive shared files, rotation, restarts and JSON/stream backups; compressed, deduplicated, private and checksum verified');
}finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
const {createBackendServer}=await import('../backend/httpApi.js');
const httpDb=new TrackerDatabase(':memory:');
const players=names.map((name,i)=>({id:String(i),name,teamId:i<5?'a':'b'}));
const teams=[{id:'a',name:'A'},{id:'b',name:'B'}];
const series={id:'series',team1:teams[0],team2:teams[1],bestOf:1,winner:teams[0],games:[{map:'Nuke',gameNumber:1,team1Score:0,team2Score:0,winner:'A',completedMatchId:'target'}]};
const tournament={id:'event',name:'Event',status:'In Progress',teams,groupStage:{groups:[{name:'Group A',matches:[series]}]}};
httpDb.replaceBackup({data:{matchHistory:[{id:'target',tournamentId:'event',matchName:'Event - Group A - A vs B - Map 1',map:'Nuke',completedAt:'2026-12-15T22:00:00Z',team1Score:0,team2Score:0,match:{teams,players,rounds:[{finalized:true,winnerTeamId:''}],logTracking:{fileName:'shared.log'}}}],teamDatabase:teams,playerDatabase:players,tournament,tournamentHistory:[]}});
httpDb.repairMatchDataQuality();
const http=createBackendServer({database:httpDb,host:'127.0.0.1',port:0,syncToken:'archive-test-token',backupManager:{createBackup:()=>({ok:true}),requestBackup:()=>{}}});
try{
 await http.listen();const origin=`http://127.0.0.1:${http.server.address().port}`,headers={Authorization:'Bearer archive-test-token','Content-Type':'application/json'};
 const post=await fetch(origin+'/api/v1/companion/snapshot',{method:'PUT',headers,body:JSON.stringify({kind:'cs-match-tracker-companion-snapshot',status:{hasLog:true,fileName:'shared.log'},text:first})});assert.equal(post.status,200);
 assert.equal((await fetch(origin+'/api/v1/raw-logs')).status,401);
 const data=await(await fetch(origin+'/api/v1/raw-logs?matchId=target',{headers})).json();assert.equal(data.logs.length,1);
 const id=data.logs[0].id;
 assert.equal((await fetch(origin+'/api/v1/raw-logs/'+id)).status,401);
 assert.equal(await(await fetch(origin+'/api/v1/raw-logs/'+id,{headers})).text(),first);
 const response=await fetch(origin+'/api/v1/matches/target/restore-log',{method:'POST',headers,body:JSON.stringify({archiveId:id})});assert.equal(response.status,200,await response.text());
 assert.equal(httpDb.getDataQualityIssues().length,0);assert.equal(httpDb.getCollection('matches').length,1);
 assert.equal(httpDb.rawLogs.stats().count,1,'restoring an archived section does not duplicate its raw evidence');
 console.log('✓ HTTP archives unmatched companion logs, protects reads, downloads exact evidence and restores without upload');
}finally{await http.close();httpDb.close();}
