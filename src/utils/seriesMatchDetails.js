import {resolveSeriesGameMatch} from './seriesMatchResolver.js';
export function isCompactMatch(saved){return Boolean(saved?._archiveCompact || saved?.match?.archiveCompact);}
export function compactSeriesMatches(series,history=[]){
  if(!series)return [];
  const resolved=(series.games || []).map(game=>resolveSeriesGameMatch(history,series,game)).filter(Boolean);
  const stable=history.filter(saved=>saved.tournamentMatch?.matchId===series.id &&
    (!series.tournamentId || saved.tournamentId===series.tournamentId) &&
    [series.team1?.name,series.team2?.name].every(name=>[saved.team1Name,saved.team2Name,saved.match?.teams?.[0]?.name,saved.match?.teams?.[1]?.name].includes(name)));
  return [...new Map([...resolved,...stable].filter(isCompactMatch).map(m=>[m.id,m])).values()];
}
export async function loadSeriesDetails(records,load){
  const results=await Promise.allSettled(records.map(async source=>{
    const value=await load(source.id);
    if(value?.id!==source.id || !value.match || isCompactMatch(value))throw new Error('Detailed match data is unavailable.');
    return {source,value};
  }));
  return {entries:results.filter(r=>r.status==='fulfilled').map(r=>r.value),failed:results.filter(r=>r.status==='rejected').length};
}
