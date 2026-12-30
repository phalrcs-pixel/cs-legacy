import assert from 'node:assert/strict';
import {unpackData} from '../src/utils/packedData.js';
import net from 'node:net';
import {TrackerDatabase} from '../backend/database.js';
import {createBackendServer} from '../backend/httpApi.js';
import {buildPlayerStatsForSide,getCorrectedSideSplits} from '../src/utils/sideStats.js';
import {getPlayerMatchups} from '../src/utils/v19Insights.js';
import {aggregatePlayers} from '../src/utils/seasonEngine.js';
import {aggregatePlayerCareer} from '../src/utils/comparisonStats.js';
import {normalizePublicTrackerData} from '../src/utils/publicData.js';

// A 0-16 map: the star gets 2 kills in R15 (still T) and 3 in R16 (first CT round).
// The stored split and teamSides carry the old companion's off-by-one at R15.
const players=Array.from({length:10},(_,i)=>({id:`p${i}`,name:`Player${i}`,teamId:i<5?'team-1':'team-2',adr:80,
  advancedStats:{source:'csgo-log',ct:{kills:i===5?5:0,assists:0,deaths:0,damage:500,rounds:2,kastRounds:2,adr:250},t:{kills:0,assists:0,deaths:0,damage:0,rounds:14,kastRounds:14,adr:0}}}));
const teams=[{id:'team-1',name:'A'},{id:'team-2',name:'B'}];
const starKills=round=>round===15?2:round===16?3:0;
let cumulative=0;
const rounds=Array.from({length:16},(_,i)=>{
  const number=i+1,kills=starKills(number),second=number>=15;cumulative+=kills;
  return {number,finalized:true,winnerTeamId:'team-2',teamSides:{'team-1':second?'TERRORIST':'CT','team-2':second?'CT':'TERRORIST'},
    killFeed:Array.from({length:kills},(_,k)=>({killerId:'p5',killerName:'Player5',victimId:`p${k}`,victimName:`Player${k}`,weapon:'awp',opening:k===0,headshot:false,trade:false})),
    playerRoundStats:Object.fromEntries(players.map(p=>[p.id,{kills:p.id==='p5'?kills:0,assists:0,deaths:0,damage:p.id==='p5'?kills*100:0}])),
    playerStats:Object.fromEntries(players.map(p=>[p.id,{kills:p.id==='p5'?cumulative:0,assists:0,deaths:0}]))};
});
const saved={id:'map',completedAt:'2026-12-29T22:14:41Z',team1Name:'A',team2Name:'B',winnerName:'Old Team Name',team1Score:0,team2Score:16,match:{matchName:'A vs B',map:'Dust II',teams,players,rounds}};
const db=new TrackerDatabase(':memory:');
db.replaceBackup({data:{matchHistory:[saved],teamDatabase:teams,playerDatabase:players,tournamentHistory:[]}});

const full=db.getItem('matches','map'),compact=db.createAdminBootstrap().data.matchHistory[0];
assert(compact.match.archiveCompact);assert.equal(compact.match.rounds[0].killFeed,undefined);
const star=players[5];
for(const record of [full,compact]){
  const splits=getCorrectedSideSplits(record.match,star);
  assert.equal(splits.ct.kills,3,'R15 kills belong to the side that actually played R15');
  assert.equal(splits.ct.rounds,1);assert.equal(splits.t.kills,2);assert.equal(splits.t.rounds,15);
}
for(const side of ['all','ct','t'])for(const player of players)
  assert.deepEqual(buildPlayerStatsForSide(compact.match,player,side),buildPlayerStatsForSide(full.match,player,side),'Admin and public agree');
assert.deepEqual(getPlayerMatchups([compact],'Player5'),getPlayerMatchups([full],'Player5'));
assert(getPlayerMatchups([compact],'Player5').length>0);
assert.deepEqual(aggregatePlayers([compact]).map(p=>[p.id,p.roundSwing]),aggregatePlayers([full]).map(p=>[p.id,p.roundSwing]));
assert(aggregatePlayers([compact]).some(p=>p.roundSwing!==0));
assert.equal(aggregatePlayerCareer([full],'Player5').ctKills,3);

assert.equal(normalizePublicTrackerData({data:{matchHistory:[saved]}}).matchHistory[0].winnerName,'B','stale winner names follow the score');
const kept=normalizePublicTrackerData({data:{matchHistory:[{...saved,winnerName:'Tie'}]}}).matchHistory[0];
assert.equal(kept.winnerName,'Tie');

db.applyStateDelta({collections:{matches:{upsert:[{...compact,notes:'edited'}],delete:[]}},replaceCollections:[]});
const merged=db.getItem('matches','map');
assert.equal(merged.notes,'edited');assert.equal(merged.match.archiveSummary,undefined);assert.equal(merged.match.rounds[15].killFeed.length,3);

const http=createBackendServer({database:db,host:'127.0.0.1',port:0,syncToken:'t',adminPassword:'local-test',secureCookies:true});
try{
  await http.listen();const {port}=http.server.address(),origin=`http://127.0.0.1:${port}`;
  const raw=path=>new Promise((resolve,reject)=>{let text='';const socket=net.connect(port,'127.0.0.1',()=>socket.write(`GET ${path} HTTP/1.1\r\nHost: bad host\r\nConnection: close\r\n\r\n`));socket.on('data',d=>text+=d);socket.on('end',()=>resolve(text));socket.on('error',reject);});
  assert.match(await raw('//'),/^HTTP\/1\.1 400/,'malformed URLs are rejected, not fatal');
  assert.match(await raw('/api/v1/live-matches/%E0%A4%A'),/^HTTP\/1\.1 400/);
  assert.equal((await fetch(`${origin}/api/v1/health`)).status,200,'server survives malformed requests');

  const login=(headers,password='wrong')=>fetch(`${origin}/api/v1/auth/login`,{method:'POST',headers,body:JSON.stringify({password})});
  assert.equal((await login({},'x'.repeat(10000))).status,413,'login bodies are small');
  let last;for(let i=0;i<11;i++)last=await login({'X-Real-IP':'203.0.113.5','X-Forwarded-For':`198.51.100.${i}`});
  assert.equal(last.status,429,'rotating X-Forwarded-For does not reset the limit');
  assert.equal((await login({'X-Real-IP':'203.0.113.6'},'local-test')).status,200,'other addresses are not locked out');

  const first=await fetch(`${origin}/api/v1/public-data`),tag=first.headers.get('etag');
  const publicMatch=(await first.json()).data.matchHistory[0];assert(publicMatch);assert(tag);
  assert.equal((await fetch(`${origin}/api/v1/public-data`,{headers:{'If-None-Match':`W/${tag}`}})).status,304);
  const small=await fetch(`${origin}/api/v1/public-data?packed=1`),smallTag=small.headers.get('etag');
  assert.notEqual(smallTag,tag,'the two forms are cached apart');assert.equal((await fetch(`${origin}/api/v1/public-data?packed=1`,{headers:{'If-None-Match':smallTag}})).status,304);
  assert.deepEqual(unpackData(await small.json()).data.matchHistory[0],publicMatch,'the packed form holds the same match');
  db.applyStateDelta({collections:{teams:{upsert:[{id:'team-3',name:'C'}],delete:[]}},replaceCollections:[]});
  const changed=await fetch(`${origin}/api/v1/public-data`,{headers:{'If-None-Match':tag}});
  assert.equal(changed.status,200);assert.equal((await changed.json()).data.teamDatabase.length,3,'changes are published immediately');
}finally{await http.close();db.close();}
console.log('✓ malformed requests, login limits, public caching, R15 side splits, Admin/public parity, winner names and detail-preserving edits verified');
