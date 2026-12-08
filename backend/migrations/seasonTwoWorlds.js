import {createHash} from 'node:crypto';
import {defaultTournamentRewards} from '../../src/utils/tournamentRewards.js';
import {calculateTeamElo} from '../../src/utils/teamElo.js';
import {calculatePowerRankings} from '../../src/utils/competitiveBalance.js';
import {aggregateTeams,seasonMatches,seasonTournaments} from '../../src/utils/seasonEngine.js';
import {createTournamentStructure,seedTeams} from '../../src/utils/tournamentEngine.js';
import {createFutureTournament,reserveQualificationSlots,reserveFutureTournamentQualification,importCompletedTournamentQualification,finalizeAutomaticInvites,qualificationHistory,canLockTournamentField,getQualificationRecipients} from '../../src/utils/qualificationEngine.js';

export const WORLDS_SETUP_MARKER='seasonTwoWorlds261211';
const norm=x=>String(x||'').trim().toLowerCase();
const requireRule=(condition,message)=>{if(!condition)throw new Error(message);};
export function planSeasonTwoWorlds(data,now=new Date().toISOString()){
 const store=structuredClone(data.seasonStore),season=store?.seasons?.find(s=>s.name==='Season 2' && s.status==='Active');
 requireRule(season,'Season 2 must be active.');
 const future=store.futureTournaments || [];
 let worlds=future.find(e=>e.name==='CS Legacy World Championship');
 requireRule(worlds && worlds.fieldSize===32 && worlds.tier==='S','Expected the planned 32-team S-tier World Championship.');
 requireRule(!data.tournament || data.tournament.status==='Completed','Another tournament is already active; it will not be replaced.');
 requireRule(!data.tournamentHistory.some(t=>t.futureEventId===worlds.id),'World Championship was already created.');
 requireRule(worlds.seasonId===season.id,'Worlds must belong to the active Season 2.');
 requireRule(worlds.status!=='Field Locked','The field is already locked; it will not be redrawn.');
 const seasonIds=new Set(season.tournamentIds),updates=[];
 const history=data.tournamentHistory.map(t=>{
  if(!seasonIds.has(t.id))return t;
  const standard=defaultTournamentRewards(t.tier);
  if(t.rewardDefinition){
   requireRule(JSON.stringify(t.rewardDefinition.placementPoints)===JSON.stringify(standard.placementPoints) && t.rewardDefinition.seriesWin===4 && t.rewardDefinition.mapWin===1,`${t.name} has a custom reward definition requiring review.`);
   return t;
  }
  const next={...t,rewardDefinition:{...standard,frozen:true,frozenAt:now},rewardRepair:{at:now,reason:'Apply the same tier-specific Season 2 points to every event before Worlds invitations'}};
  updates.push(next);return next;
 });
 const masters=history.find(t=>t.name==='CS Legacy Masters' && seasonIds.has(t.id)),global=history.find(t=>t.name==='CS Legacy Global Challenge' && seasonIds.has(t.id));
 requireRule(masters?.status==='Completed'&&global?.status==='Completed','Masters and Global Challenge must be completed first.');
 for(const [source,scope]of [[masters,'top8'],[global,'top4']]){
  const actual=getQualificationRecipients(source,scope).map(r=>norm(r.team.name));
  const slots=worlds.slots.filter(s=>s.team && s.sourceTournamentId===source.id);
  requireRule(slots.length===actual.length && slots.every(s=>actual.includes(norm(s.team.name))),'Direct qualifiers do not match completed tournament results.');
 }
 const counts=Object.fromEntries(['Tournament result','Season Standings invite','Power Ranking invite','Team Rating invite','Wildcard'].map(method=>[method,worlds.slots.filter(s=>s.method===method).length]));
 requireRule(JSON.stringify(Object.values(counts))===JSON.stringify([12,6,6,6,2]),'Worlds qualification allocations must be 12 results, 6 standings, 6 Power, 6 Elo and 2 wildcards.');
 requireRule(worlds.slots.filter(s=>s.team).length===12,'Unexpected prefilled invitations; refusing to overwrite them.');
 const tournaments=seasonTournaments(season,history),matches=seasonMatches(season,history,data.matchHistory);
 const standings=aggregateTeams(season,tournaments,matches);
 const ratings=calculateTeamElo(data.matchHistory),power=calculatePowerRankings(data.matchHistory,data.teamDatabase);
 const teamFor=row=>data.teamDatabase.find(t=>t.id===row.id)||data.teamDatabase.find(t=>norm(t.name)===norm(row.name));
 const rows=(list,score)=>list.map((row,i)=>({team:teamFor(row),rank:row.rank||i+1,score:row[score]})).filter(row=>row.team);
 const mapCounts={};standings.forEach(t=>{mapCounts[t.id]=t.mapWins+t.mapLosses;mapCounts[norm(t.name)]=t.mapWins+t.mapLosses;});
 // The draw is reproducible from this qualification snapshot; retries cannot reroll it.
 const seed=createHash('sha256').update(JSON.stringify({event:worlds.id,standings:standings.map(t=>[t.id,t.points]),ratings:ratings.map(t=>[t.name,t.elo])})).digest('hex');let counter=0;
 const randomFn=()=>createHash('sha256').update(`${seed}:${counter++}`).digest().readUInt32BE(0)/2**32;
 worlds=finalizeAutomaticInvites(worlds,{seasonRows:rows(standings,'points'),powerRows:rows(power,'powerScore'),ratingRows:rows(ratings,'elo'),teamDatabase:data.teamDatabase,mapCounts,randomFn});
 requireRule(canLockTournamentField(worlds),'Worlds must have 32 unique qualified teams.');
 worlds={...worlds,status:'Field Locked',audit:[...worlds.audit,{id:`worlds-draw-${seed.slice(0,12)}`,at:now,action:'Qualification snapshot locked',priority:['Tournament result','Season Standings invite','Power Ranking invite','Team Rating invite','Wildcard'],wildcardSeed:seed}]};
 let finals=future.find(e=>e.name==='CS Legacy Season 2 Finals');
 let lastChance=future.find(e=>e.name==='CS Legacy Last Chance Championship');
 requireRule(!finals&&!lastChance,'Later season events already exist; review their existing rules before proceeding.');
 finals=createFutureTournament({name:'CS Legacy Season 2 Finals',tier:'S',seasonId:season.id,fieldSize:16,eventType:'Main Event',fieldMode:'qualification',plannedFormat:'groups-playoffs',status:'Qualification Open'});
 lastChance=createFutureTournament({name:'CS Legacy Last Chance Championship',tier:'B',seasonId:season.id,fieldSize:32,eventType:'Last Chance Qualifier',fieldMode:'qualification',plannedFormat:'groups-playoffs',status:'Announced'});
 lastChance=reserveQualificationSlots(lastChance,'Season Standings invite',32,'Next 32 eligible Season 2 teams after Worlds');
 lastChance.eligibility={waitForFutureEventId:worlds.id,excludeQualifiedForFutureEventId:finals.id};
 finals=importCompletedTournamentQualification(finals,masters,'champion',true);
 finals=reserveFutureTournamentQualification(finals,worlds,'top4');finals=reserveFutureTournamentQualification(finals,lastChance,'top4');
 for(const [method,count]of [['Season Standings invite',5],['Power Ranking invite',1],['Team Rating invite',1]])finals=reserveQualificationSlots(finals,method,count);
 const elo=Object.fromEntries(ratings.map(t=>[norm(t.name),t.elo]));
 const selected=worlds.slots.map(s=>teamFor(s.team));requireRule(selected.every(Boolean),'Every qualifier must exist in the team database.');
 const tournament=createTournamentStructure({id:'season-two-world-championship',name:worlds.name,seededTeams:seedTeams(selected,'elo',elo),format:'groups-playoffs',seedingMode:'elo',tier:'S',createdAt:now,settings:{groupFormat:'round-robin',groupSize:4,advancePerGroup:2,groupBestOf:1,earlyBestOf:3,quarterfinalBestOf:3,semifinalBestOf:3,finalBestOf:5}});
 tournament.futureEventId=worlds.id;tournament.seasonId=season.id;tournament.qualificationHistory=qualificationHistory(worlds);
 tournament.qualificationReward={targetTournamentId:finals.id,targetTournamentName:finals.name,scope:'top4',placement:'Top 4',slotsAwarded:4,allowPassDown:true};
 store.futureTournaments=[...future.filter(e=>e.id!==worlds.id),worlds,lastChance,finals];
 season.tournamentIds=[...season.tournamentIds,tournament.id];
 const audit={at:now,rewardRepairs:updates.map(t=>t.name),qualifiers:tournament.qualificationHistory.map(q=>({team:q.team.name,method:q.method,source:q.source})),wildcardDraw:worlds.audit.findLast(a=>a.action==='Automatic wildcard draw'),standings:standings.map(t=>({name:t.name,points:t.points})),groups:tournament.groupStage.groups.map(g=>({name:g.name,teams:g.teams.map(t=>t.name)}))};
 return {tournament,seasonStore:store,tournamentUpdates:updates,audit};
}
