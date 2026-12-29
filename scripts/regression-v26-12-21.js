import assert from 'node:assert/strict';
import {TrackerDatabase} from '../backend/database.js';
import {createBackendServer} from '../backend/httpApi.js';
import {averageMapRating,getSeriesMvp} from '../src/utils/seriesMvp.js';
import {calculatePlayerStats,finalizePlayerStats} from '../src/utils/playerStats.js';

// Series MVP: average map rating, not one rating over the pooled rounds.
assert.equal(averageMapRating(['1.50','N/A',null,'1.00']),1.25);
assert.equal(averageMapRating(['N/A']),null);
const map=(id,rounds,kills)=>({id,match:{teams:[{id:'a'},{id:'b'}],players:Object.keys(kills).map((name,i)=>({id:name,name,teamId:i%2?'b':'a',adr:80})),
  rounds:Array.from({length:rounds},(_,r)=>({number:r+1,winnerTeamId:'a',playerStats:Object.fromEntries(Object.entries(kills).map(([name,k])=>[name,{kills:Math.min(k,r+1),assists:0,deaths:Math.min(8,r+1)}]))}))}});
const maps=[map('1',16,{short:16,long:9}),map('2',30,{short:12,long:22})];
const rate=(m,name)=>{const p=m.match.players.find(p=>p.name===name);return Number(finalizePlayerStats(calculatePlayerStats(m.match,p),80,1).playerRating)};
const average=name=>maps.reduce((s,m)=>s+rate(m,name),0)/maps.length;
const best=['short','long'].sort((a,b)=>average(b)-average(a))[0];
const mvp=getSeriesMvp(maps);
assert.equal(mvp.player.name,best);
assert.ok(Math.abs(mvp.rating-average(best))<1e-9);
assert.equal(getSeriesMvp([]),null);

// Test Lab matches never reach visitors, but Admin and the companion keep them.
const db=new TrackerDatabase(':memory:'),token='regression-sync-token';
const http=createBackendServer({database:db,host:'127.0.0.1',port:0,syncToken:token,adminPassword:'regression-password',adminSessionSecret:'regression-secret'});
await http.listen();
const origin=`http://127.0.0.1:${http.server.address().port}/api/v1`;
const live=(sessionId,extra)=>({kind:'cs-match-tracker-live-match',sessionId,status:'live',updatedAt:new Date().toISOString(),match:{matchName:sessionId,map:'Mirage',liveSessionToken:sessionId,
  teams:[{id:'team-1',name:'A'},{id:'team-2',name:'B'}],players:[],rounds:[],...extra}});
const get=async(path,auth)=>{const r=await fetch(origin+path,{headers:auth?{'x-csmt-sync-token':token}:{}});return {status:r.status,body:await r.json()}};
const put=async body=>assert.equal((await fetch(`${origin}/live-match`,{method:'PUT',headers:{'content-type':'application/json','x-csmt-sync-token':token},body:JSON.stringify(body)})).status,200);
const events=await fetch(`${origin}/live-events`),reader=events.body.getReader();let stream='';
const until=async text=>{const end=Date.now()+5000;while(!stream.includes(text)){assert.ok(Date.now()<end,`no ${text}`);stream+=new TextDecoder().decode((await reader.read()).value)}};
try{
  await put(live('real-match',{}));
  assert.equal((await get('/live-match')).body.liveMatch.match.matchName,'real-match');
  await until('real-match');
  await put(live('secret-test',{testMode:true,ratingProtected:true}));
  assert.equal((await get('/live-match')).body.liveMatch,null);
  assert.equal((await get('/live-matches/secret-test')).status,404);
  assert.equal((await fetch(`${origin}/live-events/secret-test`)).status,404);
  assert.equal((await get('/live-match',true)).body.liveMatch.match.matchName,'secret-test');
  assert.equal((await get('/live-matches/secret-test',true)).status,200);
  await put(live('next-real',{}));
  await until('next-real');
  assert.ok(!stream.includes('secret-test'),'the live stream never carries a test match');
}finally{await reader.cancel().catch(()=>{});http.server.closeAllConnections();await http.close();db.db.close();}
console.log('✓ Series MVP uses average map ratings; Test Lab matches stay hidden from visitors');

// Public News must be able to open every story Admin News can.
const {readFileSync}=await import('node:fs');
const newsProps=file=>{const s=readFileSync(new URL(file,import.meta.url),'utf8'),i=s.indexOf('<NewsFeedPage');return new Set([...s.slice(i,s.indexOf('/>',i)).matchAll(/(\w+)=\{/g)].map(m=>m[1]));};
const publicNews=newsProps('../src/pages/PublicPortal.jsx');
assert.deepEqual([...newsProps('../src/App.jsx')].filter(p=>!publicNews.has(p)),[]);
console.log('✓ public News receives the same data and links as Admin News');
