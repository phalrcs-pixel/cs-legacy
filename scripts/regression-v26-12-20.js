import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseCsgoLog} from '../shared/statEngine/csgoLogParser.js';
import {TrackerDatabase} from '../backend/database.js';
import {SEASON_TWO_ID,recalculateSavedMatch} from '../backend/migrations/seasonTwoStats.js';

const teams=[{id:'a',name:'Alpha'},{id:'b',name:'Beta'}];
const players=['a','b'].flatMap(t=>[1,2,3,4,5].map(n=>({id:t+n,name:t.toUpperCase()+n,teamId:t})));
const who=(id,side)=>`"${id.toUpperCase()}<${id.charCodeAt(0)*10+Number(id[1])}><BOT><${side}>"`;
const at=s=>`L 12/29/2026 - 14:${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}: `;
const S={a:'CT',b:'TERRORIST'};
const kill=(s,k,v)=>`${at(s)}${who(k,S[k[0]])} [1 1 1] killed ${who(v,S[v[0]])} [2 2 2] with "ak47"`;
const round=(s,events,winner,notice,after=[])=>[`${at(s)}World triggered "Round_Start"`,...events,
  `${at(s+30)}Team "${winner}" triggered "${notice}" (CT "1") (T "0")`,`${at(s+30)}World triggered "Round_End"`,...after];
const log=[
  // A5 is alone against B5, defuses, and is killed in the same second afterwards.
  ...round(0,[kill(1,'a1','b1'),kill(2,'b2','a1'),kill(5,'a2','b2'),kill(6,'b3','a2'),kill(10,'b3','a3'),kill(11,'b3','a4'),
    kill(14,'a5','b3'),kill(15,'a5','b4'),`${at(29)}${who('b5','TERRORIST')} triggered "Planted_The_Bomb"`,
    `${at(30)}${who('a5','CT')} triggered "Defused_The_Bomb"`],'CT','SFUI_Notice_Bomb_Defused',[kill(30,'b5','a5')]),
  // The bomb explodes with two attackers alive; a late kill must not create a clutch.
  ...round(60,[kill(61,'b1','a1'),kill(62,'a2','b1'),kill(63,'a2','b2'),kill(64,'a2','b3')],'TERRORIST','SFUI_Notice_Target_Bombed',
    [kill(91,'a2','b4')]),
  `${at(120)}World triggered "Round_Start"`,
].join('\n');
const parse=scale=>parseCsgoLog(log,{teams,players,hostTimescale:scale,rounds:[]},{hostTimescale:scale});
const now=parse(3),stats=(p,id)=>p.players[id].advancedStats;
assert.deepEqual(stats(now,'a5').clutchDetails,[{round:1,opponents:3,won:true}],'a defused round is won even if the defuser dies afterwards');
assert.equal(now.rounds[0].clutch?.playerId,'a5');
assert.equal(now.players.a5.deaths,1,'the late kill still counts as a death');
assert.equal(now.players.b5.kills,1,'the late kill still counts as a kill');
assert.equal(stats(now,'b5').clutchAttempts,1);
assert.equal(now.rounds[1].clutch,null);
assert.ok(players.every(p=>!stats(now,p.id).clutchDetails.some(c=>c.round===2)),'a kill after the explosion starts no clutch');
assert.equal(now.rounds[0].killsBeforeDecision,now.rounds[0].killFeed.length-1);

// Rebuild the same match as an old parser stored it.
const saved=(id,scale,result)=>({id,matchName:id,map:'Mirage',tournamentId:'event',tournamentName:'Event',mvpName:'A5',
  team1Name:'Alpha',team2Name:'Beta',team1Score:1,team2Score:1,completedAt:'2026-12-29T22:30:00.000Z',
  match:{matchName:id,map:'Mirage',teams,hostTimescale:scale,logTracking:{source:'csgo-log',tradeWindowSeconds:result.tradeWindowSeconds},
    players:players.map(p=>({...p,adr:result.players[p.id].adr,advancedStats:result.players[p.id].advancedStats})),
    rounds:result.rounds.slice(0,2).map(({killsBeforeDecision:_k,...r})=>r)}});
const old=saved('old',3,parse(.8)); // 4 / 0.8 = the former five second window
assert.equal(old.match.logTracking.tradeWindowSeconds,5);
// The 3.0-style rating is added by its own later update (v26.12.23).
const withoutRating=({rating3:_r,...rest})=>rest;
const exact={1:now.rounds[0].killsBeforeDecision,2:now.rounds[1].killsBeforeDecision};
const fixed=recalculateSavedMatch(old,exact);
assert.equal(fixed.status,'recalculated');
for(const p of fixed.savedMatch.match.players)assert.deepEqual(withoutRating(p.advancedStats),withoutRating(stats(now,p.id)),`${p.id} matches a fresh parse of the log`);
fixed.savedMatch.match.rounds.forEach((r,i)=>{
  assert.deepEqual(r.killFeed,now.rounds[i].killFeed);assert.deepEqual(r.playerRoundStats,now.rounds[i].playerRoundStats);assert.deepEqual(r.clutch,now.rounds[i].clutch);});
assert.ok(stats(parse(.8),'a1').tradedDeaths>stats(now,'a1').tradedDeaths,'a three second reply at 3x speed is no longer a trade');
assert.deepEqual(recalculateSavedMatch(fixed.savedMatch).savedMatch,fixed.savedMatch,'recalculating twice changes nothing');
const damaged=structuredClone(old);damaged.match.players[0].advancedStats.kastRounds+=1;
assert.equal(recalculateSavedMatch(damaged,exact).status,'not-reproducible');

const directory=mkdtempSync(join(tmpdir(),'csmt-s2-'));
try{
  const db=new TrackerDatabase(join(directory,'t.sqlite'));
  const event={id:'event',name:'Event',status:'Active',teams,rounds:[]};
  const season=status=>({version:22,activeSeasonId:SEASON_TWO_ID,seasons:[{id:SEASON_TWO_ID,name:'Season 2',status,tournamentIds:['event'],finalSnapshot:{tournaments:[event]}},{id:'s1',name:'Season 1',status:'Completed',tournamentIds:['locked'],finalSnapshot:{tournaments:[]}}]});
  const lockedMatch={...structuredClone(old),id:'locked-map',tournamentId:'locked'};
  const load=status=>db.replaceBackup({kind:'cs-legacy-backup',version:1,data:{matchHistory:[old,lockedMatch],teamDatabase:teams,playerDatabase:players,tournament:event,tournamentHistory:[],seasonStore:season(status)}});
  load('Completed');
  assert.equal(db.recalculateSeasonTwoStatsOnce().reason,'no-open-season-two','a locked Season 2 is left alone');
  load('Active');
  const before=JSON.stringify(db.getCollection('matches').find(m=>m.id==='locked-map')),revision=db.getStateRevision();
  assert.equal(db.recalculateSeasonTwoStatsOnce().matches,1);
  assert.equal(JSON.stringify(db.getCollection('matches').find(m=>m.id==='locked-map')),before,'Season 1 is byte-identical');
  assert.ok(db.getStateRevision()>revision);
  assert.equal(db.recalculateSeasonTwoStatsOnce().reason,'already-applied');
  db.db.close();
}finally{rmSync(directory,{recursive:true,force:true});}
console.log('✓ clutches stop when the round is decided; Season 2 recalculation matches the logs, runs once and skips locked seasons');
