import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseCsgoLog} from '../shared/statEngine/csgoLogParser.js';
import {TrackerDatabase} from '../backend/database.js';
import {SEASON_TWO_ID} from '../backend/migrations/seasonTwoStats.js';
import {correctSidesAndTrades} from '../backend/migrations/seasonTwoSides.js';
import {lastPlayedSpeed} from '../src/utils/csConsoleSetup.js';

const teams=[{id:'a',name:'Alpha'},{id:'b',name:'Beta'}];
const players=['a','b'].flatMap(t=>[1,2,3,4,5].map(n=>({id:t+n,name:t.toUpperCase()+n,teamId:t})));
const at=s=>`L 12/31/2026 - 14:${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}: `;
// Alpha starts CT; sides swap after 15 rounds and halfway through each overtime.
const aIsCt=n=>n<=15||(n>=34&&n<=36);
const lines=[];
for(let n=1;n<=36;n++){
  const t=(n-1)*60,side=team=>(team==='a')===aIsCt(n)?'CT':'TERRORIST';
  const who=id=>`"${id.toUpperCase()}<${id.charCodeAt(0)*10+Number(id[1])}><BOT><${side(id[0])}>"`;
  const kill=(s,k,v)=>`${at(t+s)}${who(k)} [1 1 1] killed ${who(v)} [2 2 2] with "ak47"`;
  lines.push(`${at(t)}World triggered "Round_Start"`,
    // B1 kills two, and A3 answers one second after the last and two after the first.
    kill(10,'b1','a1'),kill(11,'b1','a2'),kill(n===1?11:12,'a3','b1'),
    `${at(t+30)}Team "${side(n%2?'a':'b')}" triggered "SFUI_Notice_Target_Saved" (CT "1") (T "0")`,
    `${at(t+30)}World triggered "Round_End"`);
}
const parse=scale=>parseCsgoLog(lines.join('\n'),{teams,players,hostTimescale:scale,rounds:[]},{hostTimescale:scale});
const fresh=parse(3),stats=(r,id)=>r.players[id].advancedStats;
assert.equal(stats(fresh,'a2').tradedDeaths,36);
assert.equal(stats(fresh,'a1').tradedDeaths,1,'at 3x only the reply within 1.33 seconds trades the first death');
assert.equal(stats(parse(1),'a1').tradedDeaths,36,'at 1x both teammates are traded');
assert.equal(stats(fresh,'a3').tradeKills,36,'one kill is still one trade kill');
assert.deepEqual([stats(fresh,'a1').ct.rounds,stats(fresh,'a1').t.rounds],[18,18]);

// Rebuild how the older companion saved it: one trade per kill, last round of a half on the wrong side.
const old=structuredClone({id:'old',matchName:'old',map:'Mirage',tournamentId:'event',tournamentName:'Event',mvpName:'A3',
  team1Name:'Alpha',team2Name:'Beta',team1Score:18,team2Score:18,completedAt:'2026-12-20T22:30:00.000Z',
  match:{matchName:'old',map:'Mirage',teams,hostTimescale:3,logTracking:{source:'csgo-log',tradeWindowSeconds:fresh.tradeWindowSeconds},
    players:players.map(p=>({...p,adr:fresh.players[p.id].adr,advancedStats:stats(fresh,p.id)})),rounds:fresh.rounds}});
const flip=s=>s==='CT'?'TERRORIST':s&&'CT';
for(const r of old.match.rounds.filter(r=>r.number===15||r.number===33)){
  for(const t in r.teamSides)r.teamSides[t]=flip(r.teamSides[t]);
  for(const s of Object.values(r.playerRoundStats))s.side=flip(s.side);
}
old.match.rounds[0].playerRoundStats.a1.wasTraded=false;
const a1=old.match.players[0].advancedStats;a1.tradedDeaths-=1;a1.kastRounds-=1;a1.kastPercentage=a1.kastRounds/36*100;
for(const p of old.match.players){p.advancedStats.ct.rounds-=1;p.advancedStats.t.rounds+=1;}

const fixed=correctSidesAndTrades(old);
assert.equal(fixed.status,'recalculated');
for(const p of fixed.savedMatch.match.players)assert.deepEqual(p.advancedStats,stats(fresh,p.id),`${p.id} matches a fresh parse`);
fixed.savedMatch.match.rounds.forEach((r,i)=>{assert.deepEqual(r.teamSides,fresh.rounds[i].teamSides);assert.deepEqual(r.playerRoundStats,fresh.rounds[i].playerRoundStats);});
assert.deepEqual(correctSidesAndTrades(fixed.savedMatch).savedMatch,fixed.savedMatch,'repairing twice changes nothing');
const contradicted=structuredClone(old);contradicted.match.rounds[4].winnerSide=flip(contradicted.match.rounds[4].winnerSide);
assert.equal(correctSidesAndTrades(contradicted).status,'sides-disagree');

const directory=mkdtempSync(join(tmpdir(),'csmt-sides-'));
try{
  const db=new TrackerDatabase(join(directory,'t.sqlite')),event={id:'event',name:'Event',status:'Active',teams,rounds:[]};
  db.replaceBackup({kind:'cs-legacy-backup',version:1,data:{matchHistory:[old,{...structuredClone(old),id:'locked-map',tournamentId:'locked'}],teamDatabase:teams,playerDatabase:players,tournament:event,tournamentHistory:[],
    seasonStore:{version:22,activeSeasonId:SEASON_TWO_ID,seasons:[{id:SEASON_TWO_ID,name:'Season 2',status:'Active',tournamentIds:['event']},{id:'s1',name:'Season 1',status:'Completed',tournamentIds:['locked'],finalSnapshot:{tournaments:[]}}]}}});
  const locked=()=>JSON.stringify(db.getCollection('matches').find(m=>m.id==='locked-map')),before=locked();
  assert.equal(db.correctSeasonTwoSidesOnce().matches,1);
  assert.equal(locked(),before,'Season 1 is byte-identical');
  assert.equal(db.correctSeasonTwoSidesOnce().reason,'already-applied');
  db.db.close();
}finally{rmSync(directory,{recursive:true,force:true});}

assert.equal(lastPlayedSpeed([{match:{}},{match:{hostTimescale:3}},{match:{hostTimescale:1}}]),3);
assert.equal(lastPlayedSpeed([]),1);
console.log('✓ double trades count both deaths; Season 2 sides are repaired once; new matches keep the last speed');
