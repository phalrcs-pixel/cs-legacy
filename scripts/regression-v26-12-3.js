import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOURNAMENT_AWARD_VERSION, selectTournamentAwards, getTournamentAwardMatches } from '../src/utils/tournamentAwardRules.js';
import { getTournamentStageMetadata } from '../src/utils/statScopes.js';
import { calculateTournamentSummary } from '../src/utils/seasonEngine.js';
import { TrackerDatabase } from '../backend/database.js';

const event = { id: 'event', name: 'Event', status: 'Completed', completedAt: '12/1/2026, 2:30:03 PM', champion: {name:'Winner'},
  rounds: [{name:'Final',matches:[{team1:{name:'Winner'},team2:{name:'Finalist'},isChampionship:true,games:[{completedMatchId:'linked'}]}]}] };
const map = {id:'linked',match:{players:[{name:'test'}]},tournamentMatch:{stageType:'bracket',stageName:'Final'}};
const player = (id, teamName, maps, rating, playoffMaps, playoffRating=rating) => ({id,name:id,teamName,maps,rating,playoffMaps,playoffRating,kills:100});
const candidates = [player('small','Group',3,1.6,0),player('winner','Winner',15,1.19,10),player('finalist','Finalist',14,1.36,9),player('below','Other',10,1.14,4),player('group','Group',7,1.5,0),player('eligible','Other',8,1.3,2)];
const awards = selectTournamentAwards(event,candidates,[map]);
assert.equal(awards.awardPolicy.minimumMaps,6);
assert.equal(awards.mvp.id,'finalist','a dominant finalist may beat the champion');
assert(awards.evps.some(p=>p.id==='eligible'));
assert(awards.allStarTeam.some(p=>p.id==='below'), 'rating cutoff was removed in policy v3');
assert(!awards.evps.some(p=>p.id===awards.mvp.id));
assert(awards.allStarTeam.length<5,'do not fill unqualified slots');
assert(!awards.allStarTeam.some(p=>['small','group'].includes(p.id)));
assert.equal(selectTournamentAwards(event,[player('short','Winner',2,1.2,2)],[map]).awardPolicy.minimumMaps,2);
assert.equal(selectTournamentAwards(event,[player('short','Winner',4,1.2,4)],[map]).awardPolicy.minimumMaps,4);
assert(getTournamentStageMetadata({tournamentId:'event',tournamentRound:'Round of 16'}).isPlayoff);
assert(!getTournamentStageMetadata({tournamentId:'event',tournamentRound:'Group A · Winners Match',tournamentMatch:{stageType:'group'}}).isPlayoff);
const foreign={...map,id:'foreign',tournamentId:'another',tournamentName:'Event'};
const linked = getTournamentAwardMatches(event,[map,map,foreign]);
assert.equal(linked.length,1);assert.equal(linked[0].tournamentId,'event');assert.equal(linked[0].tournamentMatch.stageType,'bracket');
assert.equal(map.tournamentId,undefined,'leave original match history intact');
const empty=selectTournamentAwards(event,[player('low','Winner',4,1.1,4)],[map]);assert.deepEqual(empty.evps,[]);assert.equal(empty.allStarTeam.length,1);
assert.equal(calculateTournamentSummary({...event,mvp:{name:'preserved'}},[]).mvp.name,'preserved');

// Optional integration against a read-only public snapshot. Never upload the snapshot to the repo.
if(process.env.REVIEW_PUBLIC_FILE){
 const d=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;
 const global=d.tournamentHistory.find(t=>t.name==='CS Legacy Global Challenge');
 const result=calculateTournamentSummary(global,d.matchHistory);
 assert.equal(result.mvp.name,'Ethan_2019');assert.equal(result.awardPolicy.minimumMaps,6);
 assert.deepEqual(result.evps.slice(0,4).map(p=>p.name),['nilo_2026','Brehze_2019','jks','f0rest']);
 const heritage=calculateTournamentSummary(d.tournamentHistory.find(t=>t.name==='Legacy Heritage Cup'),d.matchHistory);
 assert.equal(heritage.mvp.maps,12,'include the two untagged bracket-linked final maps');
 const db=new TrackerDatabase(':memory:');
 try{
  db.replaceBackup({version:1,data:d});
  const before=db.getCollection('matches');const originalSeason=d.seasonStore.seasons.find(s=>s.status==='Completed');
  assert.deepEqual(db.repairTournamentAwards(),{tournaments:9,seasons:1});
  assert.deepEqual(db.getCollection('matches'),before,'do not change round data or match counts');
  const t=db.getTournaments().find(t=>t.id===global.id);assert.equal(t.mvp.name,'Ethan_2019');assert(t.previousAwards.mvp.name);
  assert.equal(t.awardHistory.at(-1).mvp.name, global.mvp.name);
  const season=db.getMeta('extraBackupData').seasonStore.seasons.find(s=>s.id===originalSeason.id);
  assert.equal(season.status,'Completed');assert.equal(season.completedAt,originalSeason.completedAt);assert.equal(season.finalAwards.tournamentAwardVersion,TOURNAMENT_AWARD_VERSION);
  assert(!season.finalSnapshot.matches, 'do not duplicate raw match history inside a season snapshot');
  assert.equal(season.finalSnapshot.frozenAt, originalSeason.finalSnapshot?.frozenAt);
  assert(season.finalSnapshot.playerLeaderboard.length > 0);
  const revision=db.getStateRevision();assert.deepEqual(db.repairTournamentAwards(),{tournaments:0,seasons:0});assert.equal(db.getStateRevision(),revision);
 }finally{db.close();}
}
console.log('✓ award eligibility, finalist MVP, short events, linked maps, stage detection and empty slots verified');
