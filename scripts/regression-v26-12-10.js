import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TrackerDatabase} from '../backend/database.js';
import {reconstructTournamentMapFromLog} from '../src/utils/tournamentLogRecovery.js';
const players=Array.from({length:10},(_,i)=>({id:String(i),name:i===0?'A':i===5?'B':`p${i}`,teamId:i<5?'a':'b'}));
function match(time,old=false){
 const prefix=`L 09/23/2026 - ${time}: `;
 const lines=['World triggered "Game_Commencing"','World triggered "Round_Start"'];
 for(let i=0;i<5;i++)lines.push(`"${old?'old'+i:players[i].name}<${i}><BOT><CT>" killed "${old?'other'+i:players[i+5].name}<${i+5}><BOT><TERRORIST>" with "ak47"`);
 lines.push('Team "CT" triggered "SFUI_Notice_CTs_Win" (CT "1") (T "0")','World triggered "Round_End"','Game Over: competitive mg_de_dust2 de_dust2 score 1:0 after 1 min');
 return lines.map(l=>prefix+l).join('\n')+'\n';
}
const text=match('20:00:00',true)+match('20:20:00');
const series={id:'s',team1:{id:'a',name:'A team'},team2:{id:'b',name:'B team'},bestOf:1,games:[{gameNumber:1,map:'Dust II',team1Score:0,team2Score:0,winner:'A team',completedMatchId:'target'}]};
const event={id:'event',name:'Example',status:'In Progress',teams:[series.team1,series.team2],groupStage:{groups:[{id:'group',name:'Group A',matches:[series]}]}};
const original={id:'target',tournamentId:'event',matchName:'Example - Group A - A team vs B team - Map 1',map:'Dust II',completedAt:'2026-09-24T03:10:00Z',team1Score:0,team2Score:0,match:{teams:[{id:'a',name:'A team'},{id:'b',name:'B team'}],players,rounds:[{finalized:true,winnerTeamId:''}],logTracking:{fileName:'combined.log'}}};
const synthetic=new TrackerDatabase(':memory:');
try{
 synthetic.replaceBackup({data:{matchHistory:[original],tournament:event,teamDatabase:event.teams,playerDatabase:players,tournamentHistory:[]}});synthetic.repairMatchDataQuality();
 assert.throws(()=>synthetic.restoreQuarantinedMatchFromLog('target',text,'other.log'),/original log/);
 assert.throws(()=>synthetic.restoreQuarantinedMatchFromLog('target',text.replaceAll('20:20:00','23:20:00'),'combined.log'),/time window/);
 const result=synthetic.restoreQuarantinedMatchFromLog('target',text,'combined.log');
 assert.equal(result.rounds,1);assert.equal(result.matchedPlayers,10);assert.equal(result.winnerName,'A team');
 assert.equal(synthetic.getCollection('matches')[0].completedAt,'2026-09-24T03:20:00.000Z');
 assert.equal(synthetic.getDataQualityIssues().length,0);
 const alias=structuredClone(synthetic.getCollection('matches')[0]);alias.id='verified-alias';alias.match.liveSessionToken=alias.id;
 synthetic.replaceBackup({data:{matchHistory:[original,alias],tournament:event,teamDatabase:event.teams,playerDatabase:players,tournamentHistory:[]}});
 synthetic.repairMatchDataQuality();
 synthetic.restoreQuarantinedMatchFromLog('target',text,'combined.log');
 assert.equal(synthetic.getCollection('matches').length,1,'same fixture alias merged, not counted twice');
 assert(synthetic.getMeta('quarantinedMatchOriginals')['verified-alias'],'merged alias evidence retained');
}finally{synthetic.close();}
// Full-roster real log integration is opt-in; no user log or backup is committed.
if(process.env.REVIEW_LOG_FILE && process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const raw=JSON.parse(fs.readFileSync(process.env.REVIEW_ORIGINAL_FILE)).data;
 const target=raw.matchHistory.find(m=>m.id==='3a0c8600-01d0-490b-a573-3d4a213b7751');
 const db=new TrackerDatabase(':memory:');try{
  db.replaceBackup({data:{...d,matchHistory:[...d.matchHistory,target]}});db.repairMatchDataQuality();db.repairRankingPolicy();
  const before=db.createBackup().data,season=structuredClone(before.seasonStore);
  const lockedIds=new Set(season.seasons.filter(s=>s.status==='Completed').flatMap(s=>s.tournamentIds));
  const locked=before.powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId));
  const log=fs.readFileSync(process.env.REVIEW_LOG_FILE,'utf8');const filename='l010_000_000_174_27015_202609231958_001.log';
  const result=db.restoreQuarantinedMatchFromLog(target.id,log,filename);
  assert.equal(result.team1Score,16);assert.equal(result.team2Score,14);assert.equal(result.rounds,30);assert.equal(result.matchedPlayers,10);
  const p=db.createPublicData().data;assert.equal(p.matchHistory.length,522);assert.equal(p.dataQualityIssues.length,0);
  assert.deepEqual(p.seasonStore,season);assert.deepEqual(p.powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId)),locked);
  const recovered=p.matchHistory.find(m=>m.id===target.id);assert.equal(recovered.completedAt,'2026-09-24T03:26:48.000Z');
  for(const m of before.matchHistory.filter(m=>m.id!==target.id))assert.deepEqual(p.matchHistory.find(n=>n.id===m.id),m);
  const t=p.tournamentHistory.find(t=>t.id===target.tournamentId);assert.equal(t.groupStage.groups[0].matches[1].games[0].scoreUnavailable,undefined);
  assert.equal(db.getCollection('matches').length,522);assert(db.getMeta('quarantinedMatchOriginals')[target.id]);
  assert.throws(()=>db.restoreQuarantinedMatchFromLog(target.id,log,filename),/not awaiting/);
  console.log('Original log verified: 16–14, all 30 rounds and 10 players, 522 usable maps; Season 1 and unrelated matches unchanged.');
 }finally{db.close();}
}
console.log('✓ archived log restoration regression loaded');
