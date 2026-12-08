import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TrackerDatabase} from '../backend/database.js';
import {planSeasonTwoWorlds} from '../backend/migrations/seasonTwoWorlds.js';
import {createFutureTournament,reserveQualificationSlots,updateQualificationSlot,finalizeAutomaticInvites,awardTournamentQualifications,reserveFutureTournamentQualification,importCompletedTournamentQualification} from '../src/utils/qualificationEngine.js';
import {createTournamentStructure,seedTeams} from '../src/utils/tournamentEngine.js';
const teams=['A','B','C','D','E','F','G','H'].map(name=>({id:name,name}));
let e=createFutureTournament({name:'Test',tier:'B',fieldSize:4});
e=reserveQualificationSlots(e,'Direct invite',1,'Existing');e=updateQualificationSlot(e,e.slots[0].id,{team:teams[0],method:'Direct invite',frozen:true});
for(const method of ['Season Standings invite','Power Ranking invite','Team Rating invite'])e=reserveQualificationSlots(e,method,1);
const rows=teams.slice(1).map((team,i)=>({team,rank:i+1,score:100-i}));
e=finalizeAutomaticInvites(e,{seasonRows:rows,powerRows:rows,ratingRows:rows});
assert.deepEqual(e.slots.map(s=>s.team.name),['A','B','C','D'],'standings takes priority over Power and Elo');
const lastChance={...e,slots:e.slots.map(s=>({...s,team:null,method:'Season Standings invite',frozen:false,source:'standings'})),eligibility:{waitForFutureEventId:'worlds',excludeQualifiedForFutureEventId:'finals'}};
assert.throws(()=>finalizeAutomaticInvites(lastChance,{seasonRows:rows}),/Wait for/);
const eligible=finalizeAutomaticInvites(lastChance,{seasonRows:rows,tournamentHistory:[{futureEventId:'worlds',status:'Completed'}],futureEvents:[{id:'finals',slots:[{team:teams[1]}]}]});
assert(!eligible.slots.some(s=>s.team.id==='B'),'already qualified teams excluded from Last Chance');
const fresh=createTournamentStructure({id:'new',name:'New',seededTeams:seedTeams(teams.slice(0,4),'elo'),tier:'B'});
assert.equal(fresh.rewardDefinition.placementPoints.champion,50);assert.equal(fresh.rewardDefinition.seriesWin,4);assert.equal(fresh.rewardDefinition.mapWin,1);
// Completion replay must never award a second pass-down or steal another event's slots.
const worlds={...fresh,id:'world-result',name:'Worlds',futureEventId:'worlds',status:'Completed',champion:teams[0],teams:teams.slice(0,4),rounds:[{name:'Final',matches:[{team1:teams[0],team2:teams[1],winner:teams[0],status:'Completed',isChampionship:true}]}]};
let final=createFutureTournament({name:'Finals',tier:'S',fieldSize:16});
final=importCompletedTournamentQualification(final,{...worlds,id:'masters',name:'Masters'},'champion');
final=reserveFutureTournamentQualification(final,{id:'worlds',name:'Worlds',tier:'S'},'top2');
final=reserveFutureTournamentQualification(final,{id:'last',name:'Last Chance',tier:'B'},'top4');
const awarded=awardTournamentQualifications(final,worlds,{scope:'top2',slotsAwarded:2,allowPassDown:true}).event;
const repeated=awardTournamentQualifications(awarded,worlds,{scope:'top2',slotsAwarded:2,allowPassDown:true}).event;
assert.deepEqual(repeated,awarded,'completion replay is idempotent');
assert(awarded.slots.filter(s=>s.sourceFutureEventId==='last').every(s=>!s.team),'other source slots remain reserved');
if(process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const bytes=JSON.stringify(d),plan=planSeasonTwoWorlds(d);
 assert.equal(JSON.stringify(d),bytes,'preview does not mutate input');
 assert.equal(plan.tournament.teams.length,32);assert.equal(new Set(plan.tournament.teams.map(t=>t.id)).size,32);
 assert.equal(plan.tournament.groupStage.groups.length,8);assert(plan.tournament.groupStage.groups.every(g=>g.teams.length===4 && g.matches.length===6));
 assert.equal(plan.tournament.qualificationReward.slotsAwarded,4);assert.equal(plan.tournament.rewardDefinition.placementPoints.champion,150);
 const methods={};plan.tournament.qualificationHistory.forEach(s=>methods[s.method]=(methods[s.method]||0)+1);
 assert.deepEqual(methods,{'Tournament result':12,'Season Standings invite':6,'Power Ranking invite':6,'Team Rating invite':6,'Wildcard':2});
 const db=new TrackerDatabase(':memory:');try{
  db.replaceBackup({data:d});const before=db.createBackup().data;
  const result=db.createSeasonTwoWorldsOnce();assert.equal(result.created,true);assert.equal(db.createSeasonTwoWorldsOnce().created,false);
  const after=db.createBackup().data;
  assert.deepEqual(after.matchHistory,before.matchHistory,'every raw match unchanged');
  assert.deepEqual(after.powerRankingSnapshots,before.powerRankingSnapshots,'rankings unchanged');
  for(const s of before.seasonStore.seasons.filter(s=>s.status==='Completed'))assert.deepEqual(after.seasonStore.seasons.find(n=>n.id===s.id),s,'frozen seasons unchanged');
  assert.equal(after.tournament.id,'season-two-world-championship');
  assert.deepEqual(after.tournament.teams.map(t=>t.name),plan.tournament.teams.map(t=>t.name),'database and preview produce identical seeded fields');
  for(const old of before.tournamentHistory){const next=after.tournamentHistory.find(t=>t.id===old.id);if(old.name!=='CS Legacy Breakthrough')assert.deepEqual(next,old);else{const {rewardDefinition,rewardRepair,...rest}=next;assert.deepEqual(rest,old);assert.equal(rewardDefinition.placementPoints.champion,50);}}
  assert.equal(after.seasonStore.futureTournaments.find(e=>e.name==='CS Legacy Season 2 Finals').slots.filter(s=>s.team).length,1);
  fs.writeFileSync('/tmp/worlds-verified-plan.json',JSON.stringify(plan));
  console.log('Full data: 32 unique qualifiers, audited draw, 8 valid groups, correct rewards and Finals route; matches, rankings, other completed events and frozen Season 1 unchanged.');
 }finally{db.close();}
}
console.log('✓ invitation priority, Last Chance eligibility, repeat pass-down safety and default rewards verified');
