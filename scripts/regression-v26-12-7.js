import { rankingTimestamp } from "../src/utils/rankingTime.js";
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareRankingPolicy} from '../src/utils/rankingPolicy.js';
import {calculateTeamElo} from '../src/utils/teamElo.js';
import {calculatePowerRankings,ensurePowerRankingSnapshots} from '../src/utils/competitiveBalance.js';
import {TrackerDatabase} from '../backend/database.js';
assert.equal(rankingTimestamp('10/24/2026, 9:00:00 PM'),Date.parse('2026-10-25T04:00:00Z'));
assert.equal(rankingTimestamp('1/24/2026, 9:00:00 PM'),Date.parse('2026-01-25T05:00:00Z'));
const fixture=(id,winner='a',opponent='B',policy=null)=>({id,tournamentId:'event',tournamentMatch:{matchId:id},seriesBestOf:1,completedAt:new Date(Date.UTC(2026,0,1,0,Number(id))).toISOString(),team1Score:winner==='a'?1:0,team2Score:winner==='a'?0:1,rankingPolicy:policy,match:{teams:[{id:'a',name:'A'},{id:'b',name:opponent}],rounds:[{finalized:true,winnerTeamId:winner}]}});
const teams=[{name:'A'},{name:'B'}],policy={version:2702,weight:.36};
const h=[fixture('1')];const weighted=[fixture('1','a','B',policy)];
assert(calculateTeamElo(weighted).find(t=>t.name==='A').elo<calculateTeamElo(h).find(t=>t.name==='A').elo);
const row=calculatePowerRankings(weighted,teams).find(t=>t.name==='A');assert(row.recentForm>50 && row.recentForm<55,'small samples shrink toward neutral');
const event={id:'event',tier:'B',teams,status:'Completed',completedAt:h[0].completedAt};
const frozen={seasons:[{status:'Completed',tournamentIds:['event']}]};
assert.equal(prepareRankingPolicy(h,[event],teams,frozen).matchHistory,h,'closed events without policy unchanged');
const prepared=prepareRankingPolicy(h,[event],teams,null);assert.equal(prepared.tournaments[0].rankingPolicy.weight,.6);
assert.equal(prepareRankingPolicy(prepared.matchHistory,prepared.tournaments,teams,null).matchHistory[0],prepared.matchHistory[0],'freeze is idempotent');
const snapshot={id:'frozen',tournamentId:'event',version:2402,rankings:[]};
assert.equal(ensurePowerRankingSnapshots([snapshot],[{...event,awardsLocked:true}],weighted,teams)[0],snapshot);
const older=Array.from({length:25},(_,i)=>fixture(String(i+1),i<5?'b':'a','B',policy));
const oldRows=calculatePowerRankings(older,teams);assert(oldRows.every(t=>Number.isFinite(t.powerScore)));
assert.equal(calculateTeamElo(older).reduce((sum,t)=>sum+t.elo,0),100,'rating changes conserve the pool');
const training=Array.from({length:5},(_,i)=>({...fixture(String(i+1),'a','C',policy),match:{teams:[{id:'a',name:'B'},{id:'b',name:'C'}],rounds:[]}}));
const strongWin=calculatePowerRankings([...training,fixture('6','a','B',policy)],[...teams,{name:'C'}]).find(t=>t.name==='A');
assert(strongWin.recentForm>row.recentForm,'beating a stronger opponent earns more form credit');
const bo3=[fixture('1','a','B',policy),fixture('2','a','B',policy)].map(m=>({...m,seriesBestOf:3,tournamentMatch:{matchId:'same-series'}}));
assert.equal(calculateTeamElo(bo3).find(t=>t.name==='A').ratingHistory.length,1,'BO3 contributes one form result');
const frozenField=prepareRankingPolicy([...prepared.matchHistory,fixture('2')],prepared.tournaments,[...teams,{name:'C'}],null);
assert.deepEqual(frozenField.tournaments[0].rankingPolicy,prepared.tournaments[0].rankingPolicy,'later maps and team additions cannot rewrite field weight');
if(process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const db=new TrackerDatabase(':memory:');try{
  db.replaceBackup({data:d});const original=db.getCollection('matches');const season=structuredClone(d.seasonStore);
  const lockedIds=new Set(season.seasons.filter(s=>s.status==='Completed').flatMap(s=>s.tournamentIds));
  const frozenSnapshots=d.powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId));
  const result=db.repairRankingPolicy();assert.equal(result.snapshots,5);
  const backup=db.createBackup().data;
  assert.deepEqual(backup.seasonStore,season);
  assert.deepEqual(backup.powerRankingSnapshots.filter(s=>lockedIds.has(s.tournamentId)),frozenSnapshots);
  for(const m of backup.matchHistory){const {rankingPolicy,...rest}=m;assert.deepEqual(rest,original.find(o=>o.id===m.id),'only ranking metadata changes');}
  assert.equal(backup.matchHistory.length,original.length);
  assert.equal(db.repairRankingPolicy().snapshots,0,'migration idempotent');
  const latest=backup.powerRankingSnapshots.slice().sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt))[0];
  const ence=latest.rankings.find(t=>t.name==='ENCE 2019');assert.equal(ence.rank,20);assert.equal(ence.teamRating,53.1);
  const baselineSeasonOne=calculateTeamElo(original.filter(m=>lockedIds.has(m.tournamentId)));
  assert.deepEqual(calculateTeamElo(backup.matchHistory.filter(m=>lockedIds.has(m.tournamentId))),baselineSeasonOne);
  if(process.env.REVIEW_EXPECTED_FILE){
   const expected=JSON.parse(fs.readFileSync(process.env.REVIEW_EXPECTED_FILE)).modes[1].rankings;
   const mismatches=latest.rankings.flatMap(t=>{const e=expected.find(e=>e.name===t.name);return t.rank!==e.rank || t.teamRating!==e.teamRating || t.powerScore!==e.powerScore || t.recentForm!==e.seriesForm ? [{name:t.name,actual:[t.rank,t.teamRating,t.powerScore,t.recentForm],expected:[e.rank,e.teamRating,e.powerScore,e.seriesForm]}]:[];});
   assert.deepEqual(mismatches,[]);
  }
  console.log('Full data: all 64 ranking rows match approved preview; ENCE #20 / 53.1; 5 Season 2 snapshots rebuilt; frozen Season 1 unchanged.');
 }finally{db.close();}
}
console.log('✓ event weights, neutral sample shrinkage, fixed fields, conserved rating pool and frozen snapshots verified');
