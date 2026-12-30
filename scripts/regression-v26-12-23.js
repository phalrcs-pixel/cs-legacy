import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseCsgoLog} from '../shared/statEngine/csgoLogParser.js';
import {TrackerDatabase} from '../backend/database.js';
import {SEASON_TWO_ID} from '../backend/migrations/seasonTwoStats.js';
import {applySavedRatings} from '../backend/migrations/seasonTwoRating.js';
import {SEASON_TWO_RATINGS} from '../backend/migrations/seasonTwoRatings.js';
import {calculatePlayerStats,finalizePlayerStats} from '../src/utils/playerStats.js';
import {buildPlayerStatsForSide} from '../src/utils/sideStats.js';
import {calculatePlayerScheduleStats} from '../src/utils/competitiveBalance.js';
import {buildArchiveSummary} from '../src/utils/archiveSummary.js';
import {projectCsgoSnapshotToMatch} from '../shared/statEngine/matchProjection.js';

const teams=[{id:'a',name:'Alpha'},{id:'b',name:'Beta'}];
const players=['a','b'].flatMap(t=>[1,2,3,4,5].map(n=>({id:t+n,name:t.toUpperCase()+n,teamId:t})));
const who=(id,side)=>`"${id.toUpperCase()}<${id.charCodeAt(0)*10+Number(id[1])}><BOT><${side}>"`;
const at=s=>`L 12/29/2026 - 14:${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}: `;
const S={a:'CT',b:'TERRORIST'};
const kill=(s,k,v)=>`${at(s)}${who(k,S[k[0]])} [1 1 1] killed ${who(v,S[v[0]])} [2 2 2] with "ak47"`;
const round=(s,events,winner,notice,after=[])=>[`${at(s)}World triggered "Round_Start"`,...events,
  `${at(s+30)}Team "${winner}" triggered "${notice}" (CT "1") (T "0")`,`${at(s+30)}World triggered "Round_End"`,...after];
const buy=(s,id,item)=>`${at(s)}${who(id,S[id[0]])} purchased "${item}"`;
const hit=(s,k,v,hp,left)=>`${at(s)}${who(k,S[k[0]])} [1 1 1] attacked ${who(v,S[v[0]])} [2 2 2] with "ak47" (damage "${hp}") (damage_armor "0") (health "${left}") (armor "0") (hitgroup "chest")`;
const frag=(s,k,v)=>[hit(s,k,v,100,0),kill(s,k,v)];
const log=[
  ...round(0,[...frag(1,'a1','b1'),...frag(3,'b2','a2'),...frag(4,'a1','b2'),...frag(8,'a1','b3'),...frag(9,'a3','b4'),...frag(12,'a1','b5')],'CT','SFUI_Notice_CTs_Win'),
  buy(50,'a1','ak47'),buy(50,'b1','ak47'),
  ...round(60,[...frag(61,'a1','b1'),...frag(63,'b2','a5'),...frag(64,'a1','b2'),...frag(65,'a4','b3'),...frag(67,'a1','b4'),...frag(69,'a1','b5')],'CT','SFUI_Notice_CTs_Win'),
].join('\n');
const setup={teams,players,hostTimescale:3,rounds:[]};
const parsed=parseCsgoLog(log,setup,{hostTimescale:3});
const rated=id=>parsed.players[id].advancedStats.rating3;
assert.ok(players.every(p=>Number.isFinite(rated(p.id)?.rating)),'every player gets a stored rating');
assert.ok(rated('a1').rating>rated('a3').rating&&rated('a3').rating>rated('b1').rating);
assert.equal(rated('a1').ct,rated('a1').rating);assert.equal(rated('a1').t,null,'an unplayed side has no rating');
const live=projectCsgoSnapshotToMatch(setup,parsed);
const show=(m,id)=>{const p=m.players.find(x=>x.id===id);return finalizePlayerStats(calculatePlayerStats(m,p),p.adr,1)};
assert.equal(show(live,'a1').playerRating,rated('a1').rating.toFixed(2),'pages read the stored rating');
assert.equal(buildPlayerStatsForSide(live,live.players[0],'ct').playerRating,rated('a1').ct.toFixed(2));
assert.equal(buildPlayerStatsForSide(live,live.players[0],'all').playerRating,rated('a1').rating.toFixed(2));
assert.equal(buildArchiveSummary(live).sides.a1.ct.playerRating,rated('a1').ct.toFixed(2),'admin and public agree');

// A map saved before this update keeps its rating until it is converted.
const plain=structuredClone(live);plain.players.forEach(p=>delete p.advancedStats.rating3);
assert.equal(show(plain,'a1').playerRating,show(live,'a1').classicRating);assert.equal(show(plain,'a1').usesRating3,false);
const saved=id=>({id,matchName:id,map:'Mirage',tournamentId:'event',tournamentName:'Event',team1Name:'Alpha',team2Name:'Beta',team1Score:2,team2Score:0,completedAt:'2026-12-29T22:30:00.000Z',mvpName:'A3',match:{...structuredClone(plain),matchName:id,map:'Mirage'}});
const table={m1:Object.fromEntries(players.map(p=>[p.id,[rated(p.id).rating,rated(p.id).ct,rated(p.id).t]]))};
const once=applySavedRatings(saved('m1'),table);
assert.deepEqual(once.savedMatch.match.players,live.players,'converting equals a fresh parse');
assert.equal(applySavedRatings(once.savedMatch,table).status,'already-rated');
assert.equal(applySavedRatings(saved('other'),table).status,'no-game-log');
const classic=m=>calculatePlayerScheduleStats([m],[],{classicRating:true}).map(r=>r.rating);
assert.deepEqual(classic(once.savedMatch),classic(saved('m1')),'bot calibration does not move');
const values=Object.values(SEASON_TWO_RATINGS).flatMap(m=>Object.values(m));
assert.ok(values.every(v=>v.length===3&&v[0]>=0&&v[0]<4));
assert.ok(Math.abs(values.reduce((s,v)=>s+v[0],0)/values.length-1)<.02,'an average Season 2 map is 1.00');

const directory=mkdtempSync(join(tmpdir(),'csmt-r3-'));
try{
  const db=new TrackerDatabase(join(directory,'t.sqlite'));
  const event={id:'event',name:'Event',status:'Active',teams,rounds:[]};
  const seasonStore={version:22,activeSeasonId:SEASON_TWO_ID,seasons:[{id:SEASON_TWO_ID,name:'Season 2',status:'Active',tournamentIds:['event']},{id:'s1',name:'Season 1',status:'Completed',tournamentIds:['locked'],finalSnapshot:{tournaments:[]}}]};
  const locked={...saved('s1-map'),tournamentId:'locked'};
  db.replaceBackup({kind:'cs-legacy-backup',version:1,data:{matchHistory:[saved('m1'),locked],teamDatabase:teams,playerDatabase:players,tournament:event,tournamentHistory:[],seasonStore}});
  const read=id=>db.getCollection('matches').find(m=>m.id===id),before=JSON.stringify(read('s1-map'));
  const result=db.applySeasonTwoRatingOnce({...table,'s1-map':table.m1});
  assert.equal(result.matches,1);assert.equal(read('m1').mvpName,'A1','the match MVP follows the new rating');
  assert.equal(JSON.stringify(read('s1-map')),before,'Season 1 is byte-identical');
  assert.equal(db.applySeasonTwoRatingOnce(table).reason,'already-applied');
  db.db.close();
}finally{rmSync(directory,{recursive:true,force:true})}
console.log('v26.12.23 rating regression passed');
