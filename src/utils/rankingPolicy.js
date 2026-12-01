import { rankingTimestamp } from "./rankingTime.js";
import { calculateTeamElo } from './teamElo.js';
import { inferTournamentTier } from './tournamentTier.js';
import { getTournamentAwardMatches } from './tournamentAwardRules.js';
import { lockedSeasonTournaments } from './seasonAwardLocks.js';
import { isQuarantinedMatch } from './matchDataQuality.js';

export const RANKING_POLICY_VERSION = 2702;
export const EVENT_IMPORTANCE = Object.freeze({S:1,A:.85,B:.60,C:.40});
const norm=s=>String(s||'').trim().toLowerCase();
const time=m=>rankingTimestamp(m.completedAt || m.match?.completedAt || '');
const mean=a=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);

// Freeze each event's weight from the field before its first valid map.
// Closed seasons without this policy retain their original rating events.
export function prepareRankingPolicy(history=[], tournaments=[], teams=[], seasonStore=null) {
  const locked=lockedSeasonTournaments(seasonStore);
  let matches=history;const policies=new Map();
  const eventMaps=event=>[...new Map([...history.filter(m=>m.tournamentId===event.id),...getTournamentAwardMatches(event,history)].filter(m=>!isQuarantinedMatch(m) && !m.testMode && !m.ratingProtected).map(m=>[m.id,m])).values()];
  const ordered=[...tournaments].sort((a,b)=>{
    const first=t=>Math.min(...eventMaps(t).map(time).filter(Number.isFinite));
    return first(a)-first(b);
  });
  for(const event of ordered){
    const eventMatches=eventMaps(event);
    if(!eventMatches.length)continue;
    let policy=event.rankingPolicy;
    if(policy?.version!==RANKING_POLICY_VERSION){
      if(locked.has(event.id))continue;
      const first=Math.min(...eventMatches.map(time).filter(Number.isFinite));
      if(!Number.isFinite(first))continue;
      const prior=calculateTeamElo(matches.filter(m=>time(m)<first));
      const byName=new Map(prior.map(t=>[norm(t.name),t.elo]));
      const benchmark=mean(teams.map(t=>byName.get(norm(t.name))??50).sort((a,b)=>b-a).slice(0,16));
      const field=mean((event.teams||[]).map(t=>byName.get(norm(t.name))??50));
      const factor=Math.max(.60,Math.min(1,field/(benchmark||50)));
      const tier=inferTournamentTier(event);
      policy={version:RANKING_POLICY_VERSION,tier,fieldAverage:+field.toFixed(2),top16Benchmark:+benchmark.toFixed(2),fieldFactor:+factor.toFixed(3),weight:+(EVENT_IMPORTANCE[tier]*factor).toFixed(3),frozenBefore:first};
    }
    policies.set(event.id,policy);
    const linked=new Set(eventMatches.map(m=>m.id));
    matches=matches.map(m=>((m.tournamentId===event.id || linked.has(m.id)) && JSON.stringify(m.rankingPolicy)!==JSON.stringify(policy))?{...m,rankingPolicy:policy}:m);
  }
  return {matchHistory:matches,tournaments:tournaments.map(t=>policies.has(t.id)&&JSON.stringify(t.rankingPolicy)!==JSON.stringify(policies.get(t.id))?{...t,rankingPolicy:policies.get(t.id)}:t)};
}
