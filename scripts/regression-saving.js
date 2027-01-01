import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {BackupManager} from '../backend/backupManager.js';
import {TrackerDatabase} from '../backend/database.js';
import {createBackendServer} from '../backend/httpApi.js';
import {CloudRelay} from '../companion/CloudRelay.js';

const token='saving-test-token';
const team=(id,name)=>({id,name});
const match=(id,names=['Alpha','Beta'])=>({matchName:`${names[0]} vs ${names[1]}`,map:'Mirage',liveSessionToken:id,
  teams:[team('team-1',names[0]),team('team-2',names[1])],
  players:['a','b'].map((name,i)=>({id:name,name,teamId:`team-${i+1}`})),
  rounds:Array.from({length:16},(_,i)=>({number:i+1,winnerTeamId:'team-1',killFeed:[],playerStats:{a:{kills:1},b:{deaths:1}}}))});
const map=(id,event='cup',names)=>({id,tournamentId:event,matchName:id,map:'Mirage',team1Score:16,team2Score:0,winnerName:'Alpha',completedAt:'2027-01-01T10:00:00.000Z',match:match(id,names)});
const directory=mkdtempSync(join(tmpdir(),'csmt-saving-'));
const db=new TrackerDatabase(join(directory,'t.sqlite'));
const data={matchHistory:[map('m2'),map('m1')],teamDatabase:[team('A','Alpha'),team('B','Beta')],playerDatabase:[],tournament:null,
  tournamentHistory:[{id:'cup',name:'Cup',status:'Completed',completedAt:'1/1/2027, 2:00:00 AM',teams:[],rounds:[]}],seasonStore:{version:22,activeSeasonId:null,seasons:[]}};
db.replaceBackup({kind:'cs-legacy-backup',version:1,data});
const ids=()=>db.getMatchIdentities().map(saved=>saved.id),full=()=>db.getCollection('matches').map(saved=>saved.id);

// What is remembered about the saved maps follows every kind of change, in the same order as the history.
assert.deepEqual(ids(),full());
db.applyStateDelta({collections:{matches:{upsert:[map('m3')],delete:['m1']}}});
assert.deepEqual(ids(),full());assert.ok(ids().includes('m3')&&!ids().includes('m1'));
db.applyStateDelta({collections:{matches:{upsert:[map('m3','cup',['Gamma','Delta'])]}}});
assert.equal(db.getMatchIdentities().find(saved=>saved.id==='m3').match.teams[0].name,'Gamma');
// A change that is undone is not remembered, although it was read while it was there.
db.db.exec('BEGIN');db.db.prepare('DELETE FROM matches WHERE id = ?').run('m3');assert.ok(!ids().includes('m3'));db.db.exec('ROLLBACK');
assert.ok(ids().includes('m3'));
assert.throws(()=>db.applyStateDelta({collections:{matches:{upsert:[map('lost')]}},activeTournamentId:'missing'}));
assert.ok(!ids().includes('lost'));
// Sharing the history between steps still shows each step what the one before it wrote.
db.shareHistory(()=>{const before=db.getCollection('matches');db.applyStateDelta({collections:{matches:{upsert:[map('m4')]}}});
  assert.equal(db.getCollection('matches').length,before.length+1);assert.equal(before.some(saved=>saved.id==='m4'),false);});
// A live match that is already saved is recognised by its id, or by its token under another id.
assert.equal(db.reconcileLivePayload({sessionId:'m4',status:'live',match:match('m4')}).status,'completed');
db.applyStateDelta({collections:{matches:{upsert:[{...map('m5'),match:match('token-5')}]}}});
assert.equal(db.reconcileLivePayload({sessionId:'token-5',status:'live',match:match('token-5')}).status,'completed');
assert.equal(db.reconcileLivePayload({sessionId:'new',status:'live',match:match('new')}).status,'live');

// A save recalculates the event its maps belong to, including the one a map was taken out of.
{
  const calls=[],real=db.repairTournamentAwards.bind(db);
  db.repairTournamentAwards=options=>{calls.push(options.force);return real(options);};
  db.saveStateDelta({collections:{matches:{upsert:[map('m4','other')]}}});
  assert.deepEqual([...calls[0]].sort(),['cup','other']);
  db.saveStateDelta({collections:{matches:{delete:['m5']}}});assert.deepEqual([...calls[1]],['cup']);
  db.saveStateDelta({collections:{matches:{upsert:[map('m6')]}},replaceCollections:['matches']});assert.equal(calls[2],true);
  // A map that names no event may belong to any, and an edited event is always calculated again.
  db.saveStateDelta({collections:{matches:{upsert:[map('m7',null)]}}});assert.equal(calls[3],true);
  db.saveStateDelta({collections:{tournaments:{upsert:[{...data.tournamentHistory[0]}]}}});assert.deepEqual([...calls[4]],['cup']);
  db.saveStateDelta({collections:{matches:{delete:['m7']}}});
  db.repairTournamentAwards=real;
}

// The backup written on its own thread is the same document, and a request made meanwhile is not lost.
{
  const folder=join(directory,'backups'),manager=new BackupManager({database:db,directory:folder});
  const first=manager.createBackupInBackground('match-completed');
  manager.requestBackup('match-completed');
  const result=await first;
  const plain=payload=>{const copy=JSON.parse(JSON.stringify(payload));delete copy.exportedAt;delete copy.backupMeta;return copy;};
  const written=JSON.parse(gunzipSync(readFileSync(result.filePath)));
  assert.deepEqual(plain(written),plain(db.createBackup()));
  assert.equal(written.backupMeta.stateRevision,db.getStateRevision());assert.equal(written.backupMeta.reason,'match-completed');
  await manager.writing;
  assert.equal(readdirSync(folder).filter(name=>/^backup-.*\.gz$/.test(name)).length,2);
  assert.equal(readdirSync(folder).some(name=>name.endsWith('.part')),false);
  // One that finishes after a newer backup does not take its place.
  const late=manager.createBackupInBackground('match-completed');await new Promise(resolve=>setTimeout(resolve,5));
  const newer=manager.createBackup('stream-restore');await late;
  assert.equal(manager.getStatus().lastBackupAt,newer.createdAt);assert.equal(manager.listBackups()[0].filePath,newer.filePath);
  // A save right after a finished map waits its turn instead of writing everything twice.
  {
    const folder=join(directory,'once'),once=new BackupManager({database:db,directory:folder});
    once.requestBackup('match-completed');once.requestBackup('state-delta');await once.writing;await once.writing;
    assert.equal(readdirSync(folder).filter(name=>name.startsWith('backup-')).length,1);once.stop();
  }
  // If that thread cannot work, the backup is still made.
  const broken=new BackupManager({database:{databasePath:join(directory,'missing','x.sqlite'),createBackup:()=>db.createBackup()},directory:join(directory,'direct')});
  const log=console.error;console.error=()=>{};
  assert.equal((await broken.createBackupInBackground('match-completed')).ok,true);
  writeFileSync(join(directory,'file'),'');const stuck=new BackupManager({database:db,directory:join(directory,'file','backups')});
  assert.doesNotThrow(()=>stuck.requestBackup('match-completed'));assert.equal((await stuck.writing).ok,false);assert.ok(stuck.lastError);console.error=log;
  manager.stop();
}

// Another thread reads the same public data, and cannot change anything.
{
  const reader=TrackerDatabase.openReadOnly(db.databasePath);
  assert.deepEqual(reader.createPublicData(),db.createPublicData());
  assert.throws(()=>reader.setMeta('x',1),/readonly/);
  reader.close();
}

// A log that does not fit the match is refused, but the companion stays connected and sends the next one.
{
  const site=join(directory,'site');mkdirSync(site);writeFileSync(join(site,'index.html'),'<title>CS Legacy</title>');
  const server=createBackendServer({database:db,host:'127.0.0.1',port:0,syncToken:token,staticDir:site});
  const port=new URL(String((await server.listen())?.url || `http://127.0.0.1:${server.server.address().port}`)).port;
  const live=match('now');live.rounds=[];
  db.setLiveMatch({kind:'cs-match-tracker-live-match',version:1,sessionId:'now',status:'live',match:live});
  const wrong={...match('now'),logTracking:{source:'csgo-log',fileName:'wrong.log'},
    rounds:Array.from({length:4},(_,i)=>({number:i+1,winnerTeamId:'team-1',playerStats:{a:{},b:{}},killFeed:[{killerName:'stranger'}]}))};
  // A team with a dot in its name has a page of its own; a missing file is still missing.
  const status=async path=>(await fetch(`http://127.0.0.1:${port}${path}`)).status;
  assert.equal(await status('/teams/Virtus.pro%202014'),200);assert.equal(await status('/teams/BC.Game%202026'),200);assert.equal(await status('/assets/old.js'),404);
  let sent=wrong,size=1;
  const service={on(){},off(){},getStatus:()=>({hasLog:true,filePath:'x.log',fileName:'x.log',size,modifiedAt:String(size)}),getSnapshot:()=>({text:'log'})};
  const relay=new CloudRelay({service,backendUrl:`http://127.0.0.1:${port}`,syncToken:token});
  relay.buildParsedState=()=>{if(!sent)throw new Error('unreadable');return{parsedSnapshot:{},parsedLiveMatch:{kind:'cs-match-tracker-live-match',version:1,sessionId:'now',status:'live',updatedAt:new Date().toISOString(),currentRoundIndex:0,match:sent}};};
  await relay.push({includeText:true});
  assert.equal(relay.getStatus().connectionState,'connected');assert.equal(relay.getStatus().consecutiveFailures,0);
  assert.match(relay.getStatus().lastLogError,/do not match/);
  const errors=[];const show=console.error;console.error=(...text)=>errors.push(text.join(' '));
  const page=await (await fetch(`http://127.0.0.1:${port}/api/v1/public-data`)).json();console.error=show;
  assert.equal(page.data.matchHistory.length,db.getCollection('matches').length);assert.deepEqual(errors,[]);
  assert.equal(db.getCompanionSnapshot().snapshot.sessionBinding.reason,'log-does-not-match');
  assert.equal(db.getLiveMatch().liveMatch.match.rounds.length,0,'the wrong log did not change the live match');
  // Nothing changed here, but it is offered again after a minute.
  sent={...live,rounds:[]};await relay.push();assert.match(relay.getStatus().lastLogError,/do not match/);
  relay.refusedAt-=60000;await relay.push();assert.equal(relay.getStatus().lastLogError,'');
  sent=null;size=2;await relay.push({includeText:true});
  assert.equal(relay.getStatus().connectionState,'connected');assert.match(relay.getStatus().lastLogError,/unreadable/);
  sent={...wrong,rounds:[{number:1,winnerTeamId:'team-1',playerStats:{a:{},b:{}},killFeed:[{killerName:'a'}]}]};size=3;await relay.push({includeText:true});
  assert.equal(db.getLiveMatch().liveMatch.match.rounds.length,1);assert.equal(relay.getStatus().lastLogError,'');
  await server.close?.();
}
db.close();rmSync(directory,{recursive:true,force:true});
console.log('saving regression passed');
