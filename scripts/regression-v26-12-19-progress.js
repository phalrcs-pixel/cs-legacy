import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {TrackerDatabase} from '../backend/database.js';
import {createBackendServer} from '../backend/httpApi.js';
import {buildPlayerStatsForSide,getCorrectedTeamSide} from '../src/utils/sideStats.js';
import {reconcileTournamentFromMatchHistory} from '../src/utils/tournamentEngine.js';
import {countTournamentTitles,getSavedMatchMvpName} from '../src/utils/tournamentProgress.js';
import {getPlayerDisplayName} from '../src/utils/playerIdentity.js';
import {sortNewsStories} from '../src/utils/newsStories.js';

const names=['Alpha','Bravo','Charlie','Delta'];
const teams=names.map((name,i)=>({id:`t${i}`,name}));
const series=(id,team1,team2,extra={})=>({id,team1,team2,bestOf:1,games:[],team1SeriesWins:0,team2SeriesWins:0,winner:null,status:team1?'Pending':'Waiting',...extra});
const event=()=>({id:'cup',name:'Test Cup',format:'single-elimination',teamCount:4,teams,status:'In Progress',champion:null,rounds:[
  {name:'Semifinals',matches:[series('s1',teams[0],teams[1]),series('s2',teams[2],teams[3])]},
  {name:'Final',matches:[series('f',null,null,{isChampionship:true,team1Source:{type:'match',matchId:'s1',outcome:'winner'},team2Source:{type:'match',matchId:'s2',outcome:'winner'}})]}]});
const makeMatch=(id,stage,a,b,minute)=>{
  const players=[a,b].flatMap((name,t)=>Array.from({length:5},(_,i)=>({id:`${name}${i}`,name:`${name} ${i}`,teamId:`team-${t+1}`,adr:t===0&&i===2?140:60,
    advancedStats:{source:'csgo-log',ct:{},t:{}}})));
  const totals=Object.fromEntries(players.map(p=>[p.id,{kills:0,assists:0,deaths:0}]));
  const rounds=Array.from({length:16},(_,i)=>{
    const killer=players[2],victim=players[5+i%5];totals[killer.id].kills++;totals[victim.id].deaths++;
    return {number:i+1,finalized:true,winnerTeamId:'team-1',teamSides:{'team-1':i<15?'CT':'TERRORIST','team-2':i<15?'TERRORIST':'CT'},
      killFeed:[{killerId:killer.id,killerName:killer.name,victimId:victim.id,victimName:victim.name,weapon:'ak47'}],
      playerRoundStats:Object.fromEntries(players.map(p=>[p.id,{kills:p===killer?1:0,assists:0,deaths:p===victim?1:0,damage:p===killer?100:0}])),
      playerStats:structuredClone(totals)};
  });
  return {sessionId:id,status:'completed',updatedAt:`2026-12-29T20:${minute}:00.000Z`,match:{matchName:`Test Cup - ${stage} - ${a} vs ${b} - Map 1`,map:'Mirage',liveSessionToken:id,
    teams:[{id:'team-1',name:a,databaseTeamId:`t${names.indexOf(a)}`},{id:'team-2',name:b,databaseTeamId:`t${names.indexOf(b)}`}],players,rounds,
    logTracking:{source:'csgo-log',gameOver:true,fileName:`L192_168_0_9_${id}.log`},
    botProfileSnapshot:{revisionId:'r',fileName:'botprofile.db',recordedAt:'2026-12-29T00:00:00Z',profiles:{x:{tier:'A',role:'awp',skill:99,configSignature:'s'}}}}};
};
const maps=[makeMatch('m1','Semifinals','Alpha','Bravo',10),makeMatch('m2','Semifinals','Charlie','Delta',20),makeMatch('m3','Final','Alpha','Charlie',30)];
const base=()=>({matchHistory:[],teamDatabase:teams,playerDatabase:[],tournament:event(),tournamentHistory:[],seasonStore:{version:22,activeSeasonId:'now',seasons:[{id:'now',status:'Active',tournamentIds:['cup']},{id:'old',status:'Completed',tournamentIds:['frozen']}]}});

// The companion archives a finished map moments before Admin saves the bracket.
const db=new TrackerDatabase(':memory:');db.replaceBackup({data:base()});
const revision=db.getStateRevision();
for(const live of maps)assert.equal(db.archiveCompletedLiveMatch(live).archived,true);
assert.equal(db.getStateRevision(),revision,'archiving a map never invalidates the save Admin is about to make');
let cup=db.getTournaments({activeOnly:true})[0];
assert.equal(cup.status,'Completed');assert.equal(cup.champion.name,'Alpha');assert.equal(cup.mvp?.name,'Alpha 2');
assert.equal(cup.completedAt,'12/29/2026, 12:30:00 PM','an event finishes when its last map did');
assert.equal(countTournamentTitles([cup],'alpha'),1);
for(const [id,seriesId,stage] of [['m1','s1','Semifinals'],['m2','s2','Semifinals'],['m3','f','Final']]){
  const saved=db.getItem('matches',id);
  assert.equal(saved.tournamentId,'cup');assert.equal(saved.tournamentMatch.matchId,seriesId);assert.equal(saved.tournamentRound,stage);
  assert.equal(saved.mvpName,`${saved.team1Name} 2`);assert.equal(typeof saved.isUpset,'boolean');
}

// Startup repair of a database that already lost its bracket updates.
const stale=new TrackerDatabase(':memory:');
const orphan=id=>{const s=structuredClone(db.getItem('matches',id));return {...s,tournamentId:null,tournamentName:null,tournamentMatch:null,tournamentRound:null,seriesBestOf:null,mvpName:'',isUpset:undefined,rankingPolicy:undefined};};
const frozenEvent={...cup,id:'frozen',name:'Frozen Cup',rounds:[{name:'Final',matches:[series('z',teams[0],teams[1],{status:'Completed',winner:teams[0],games:[{gameNumber:1,map:'Nuke',team1Score:16,team2Score:0,winner:'Alpha',completedMatchId:'locked'}]})]}]};
const lockedMatch={...orphan('m1'),id:'locked',matchName:'Old',completedAt:'2026-01-01T00:00:00Z',match:{...orphan('m1').match,liveSessionToken:'locked'}};
stale.replaceBackup({data:{...base(),matchHistory:[orphan('m3'),orphan('m2'),orphan('m1'),lockedMatch],tournamentHistory:[frozenEvent]}});
const frozenBefore=JSON.stringify([stale.getItem('matches','locked').tournamentId,stale.getItem('tournaments','frozen')]);
assert.deepEqual(stale.repairTournamentProgress().completed,['Test Cup']);
assert.equal(stale.getItem('matches','m3').tournamentId,'cup');assert.equal(stale.getItem('matches','m3').mvpName,'Alpha 2');
assert.equal(JSON.stringify([stale.getItem('matches','locked').tournamentId,stale.getItem('tournaments','frozen')]),frozenBefore,'locked seasons are untouched');
assert.deepEqual(stale.repairTournamentProgress(),{matches:0,tournaments:0,completed:[]},'the repair runs once');
stale.close();
const once=reconcileTournamentFromMatchHistory(event(),maps.map(m=>db.getItem('matches',m.sessionId)));
assert.equal(once.tournament.champion.name,'Alpha');assert.equal(once.links.length,3);
assert.equal(reconcileTournamentFromMatchHistory(once.tournament,maps.map(m=>db.getItem('matches',m.sessionId))).repaired,0);

// Visitors get neither the log name (it holds a network address) nor raw bot settings.
const publicText=JSON.stringify(db.createPublicData());
assert(!publicText.includes('192_168'));assert(!publicText.includes('"skill":99'));assert(!publicText.includes('configSignature'));
assert.equal(db.getItem('matches','m1').match.logTracking.fileName,'L192_168_0_9_m1.log','the stored record keeps it');
db.setLiveMatch(maps[0]);
const http=createBackendServer({database:db,host:'127.0.0.1',port:0,syncToken:'t',adminPassword:'local-test'});
try{
  await http.listen();const url=`http://127.0.0.1:${http.server.address().port}/api/v1/live-match`;
  assert(!(await (await fetch(url)).text()).includes('192_168'));
  assert((await (await fetch(url,{headers:{'x-csmt-sync-token':'t'}})).text()).includes('192_168'),'Admin and the companion still get the full record');
}finally{await http.close();}

// A cut-off backup must never replace the database.
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'csmt-restore-'));
try{
  const lines=[...db.iterateBackupStreamRecords()].map(r=>JSON.stringify(r));
  const file=path.join(folder,'backup.ndjson'),target=new TrackerDatabase(':memory:');target.replaceBackup({data:base()});
  const count=()=>target.getCollection('teams').length+target.getCollection('matches').length;const before=count();
  fs.writeFileSync(file,lines.slice(0,4).join('\n'));await assert.rejects(target.replaceBackupStream(file),/incomplete/);assert.equal(count(),before);
  fs.writeFileSync(file,lines.filter(l=>!l.startsWith('{"type":"team"')).join('\n'));await assert.rejects(target.replaceBackupStream(file),/missing teams/);assert.equal(count(),before);
  fs.writeFileSync(file,lines.join('\r\n'));await target.replaceBackupStream(file);assert.equal(target.getCollection('matches').length,3);
  target.close();
}finally{fs.rmSync(folder,{recursive:true});}
db.close();

// Overtime: sides swap in the middle of each overtime, not between overtimes.
const ot={teams:[{id:'team-1'},{id:'team-2'}],rounds:[{number:1,teamSides:{'team-1':'CT','team-2':'TERRORIST'}}]};
const side=number=>getCorrectedTeamSide(ot,{number},'team-1');
assert.deepEqual([15,16,31,34,37,40,43].map(side),['CT','TERRORIST','TERRORIST','CT','CT','TERRORIST','TERRORIST']);

// Lost clutches count, team kills are not weapon kills, unplayed rounds are ignored.
const sample=structuredClone(maps[0].match),hero=sample.players[2];
hero.advancedStats.clutchDetails=[{round:2,opponents:2,won:false},{round:3,opponents:1,won:true},{round:16,opponents:3,won:false}];
sample.rounds[0].killFeed.push({killerId:hero.id,victimId:sample.players[0].id,weapon:'hegrenade'});
sample.rounds.push({number:17,teamSides:{},killFeed:[],playerRoundStats:{},playerStats:{}});
const ct=buildPlayerStatsForSide(sample,hero,'ct'),t=buildPlayerStatsForSide(sample,hero,'t');
assert.deepEqual([ct.clutchesWon,ct.clutchAttempts,t.clutchesWon,t.clutchAttempts],[1,2,0,1]);
assert.equal(ct.weaponKills.hegrenade,undefined);assert.equal(ct.roundsPlayed,15);assert.equal(t.roundsPlayed,1);
assert.equal(getSavedMatchMvpName({mvpName:'',match:sample}),'Alpha 2');

const day=n=>new Date(Date.UTC(2026,0,n)).toISOString();
const stories=[{id:'a',type:'result',date:day(20)},{id:'b',type:'championship',date:day(15)},{id:'c',type:'championship',date:day(10)},{id:'d',type:'result',date:day(9)}];
for(const list of [stories,[...stories].reverse()])assert.deepEqual(sortNewsStories(list).map(s=>s.id),['b','a','c','d']);
console.log('✓ archive-safe saves, bracket and link repair, locked seasons, private fields, incomplete restores, overtime sides, clutches and news order verified');

assert.deepEqual(['xiELO_2026','m0NESY_2023_g2','910','TaZ','a_b'].map(name=>getPlayerDisplayName({name})),['xiELO','m0NESY','910','TaZ','a_b']);
assert.equal(getPlayerDisplayName({name:'x_2026',displayName:'Shown'}),'Shown');
console.log('✓ player names never show internal IDs');

{
  // Startup reads every backup at once: repeated records must be held only once.
  const {BackupManager}=await import('../backend/backupManager.js');
  const {mkdtempSync,rmSync,writeFileSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const directory=mkdtempSync(join(tmpdir(),'csmt-shared-backups-'));
  try{
    const data=n=>({matchHistory:[{id:'same',match:{rounds:[1,2]}},{id:'edited',score:n}],seasonStore:{activeSeasonId:'s',seasons:[{id:'s1'}],futureTournaments:[{id:'f',slots:[n]}]},botProfileStore:{profiles:[{name:'a'}]},tournament:null});
    for(const n of [1,2])writeFileSync(join(directory,`backup-${n}.json`),JSON.stringify({kind:'cs-legacy-backup',version:1,exportedAt:'x',rawLogArchives:[{text:'private'}],data:data(n)}));
    writeFileSync(join(directory,'backup-broken.json'),'{');
    const snapshots=new BackupManager({database:{},directory}).readBackupPayloads({limit:1000}).sort((a,b)=>a.name.localeCompare(b.name));
    assert.deepEqual(snapshots.map(s=>s.payload.data),[data(1),data(2)],'every backup keeps its exact contents');
    const [a,b]=snapshots.map(s=>s.payload.data);
    assert.equal(a.matchHistory[0],b.matchHistory[0]);
    assert.equal(a.seasonStore.seasons[0],b.seasonStore.seasons[0]);
    assert.notEqual(a.matchHistory[1],b.matchHistory[1]);
    assert.ok(snapshots.every(s=>!('rawLogArchives' in s.payload)));
  }finally{rmSync(directory,{recursive:true,force:true});}
  console.log('✓ recovery backups share repeated records without losing any');
}
