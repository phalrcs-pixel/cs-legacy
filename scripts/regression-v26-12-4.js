import assert from 'node:assert/strict';
import { selectTournamentAwards } from '../src/utils/tournamentAwardRules.js';
const player=(id,teamName,rating)=>({id,name:id,teamName,rating,playoffRating:rating,maps:8,playoffMaps:4,kills:100});
const event={completedAt:'12/1/2026, 2:30:03 PM',teamCount:8,champion:{name:'Champion'},rounds:[{name:'Final',matches:[{isChampionship:true,team1:{name:'Champion'},team2:{name:'Runner'}}]}]};
const maps=[{tournamentId:'event',tournamentMatch:{stageType:'bracket',stageName:'Final'}}];
const choose=(lead)=>selectTournamentAwards(event,[player('champ','Champion',1.2),player('runner','Runner',1.2+lead)],maps);
assert.equal(choose(.024).mvp.id,'champ');
assert.equal(choose(.04).mvp.id,'champ');
assert.equal(choose(.05).mvp.id,'champ','exact threshold still favors champion');
assert.equal(choose(.051).mvp.id,'runner');
assert.equal(choose(.15).mvp.id,'runner');
for(const [teamCount,cap]of [[4,1],[8,2],[16,4],[32,6],[64,6]]){
 const ps=[player('champ','Champion',1.2),...Array.from({length:9},(_,i)=>player(`p${i}`,'Runner',1.14-i*.01))];
 const a=selectTournamentAwards({...event,teamCount},ps,maps);
 assert.equal(a.evps.length,cap);assert.equal(a.awardPolicy.maximumEvps,cap);
 assert(a.allStarTeam.some(p=>p.rating<1.15),'no rating cutoff for All-Stars');
 assert(a.evps.some(p=>p.rating<1.15),'no rating cutoff for EVPs');
 assert(!a.evps.some(p=>p.id===a.mvp.id));
}
const group=player('group','Runner',2);group.playoffMaps=0;
const a=selectTournamentAwards(event,[player('champ','Champion',1.1),group],maps);
assert.equal(a.evps.length,0,'caps never override playoff eligibility');
assert.equal(a.allStarTeam.length,1,'leave slots empty when participation requirements fail');
console.log('✓ champion preference boundary, event-size EVP caps, no rating cutoff and participation safeguards verified');
