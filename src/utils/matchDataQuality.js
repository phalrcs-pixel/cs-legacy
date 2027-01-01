const norm = value => String(value || '').trim().toLowerCase();
export function isQuarantinedMatch(saved) { return saved?.dataQuality?.status === 'quarantined'; }
export function mappedRoundScore(match) {
  const ids=(match?.teams || []).map(t=>t.id);
  const finished=(match?.rounds || []).filter(r=>r.winnerTeamId || r.finalized || r.roundEnded);
  const unknown=finished.filter(r=>!ids.includes(r.winnerTeamId));
  return {team1Score:finished.filter(r=>r.winnerTeamId===ids[0]).length,
    team2Score:finished.filter(r=>r.winnerTeamId===ids[1]).length,
    completedRounds:finished.length,unmappedRounds:unknown.length};
}
export function auditSavedMatch(saved) {
  const match=saved?.match || saved;
  const score=mappedRoundScore(match);
  const issues=[];
  if(score.completedRounds && score.unmappedRounds===score.completedRounds)
    issues.push('Completed rounds have no mapped team winners.');
  const a=Number(saved?.team1Score ?? score.team1Score),b=Number(saved?.team2Score ?? score.team2Score);
  if(score.completedRounds && a===0 && b===0) issues.push('A played match is recorded as 0–0.');
  if(score.completedRounds && !score.unmappedRounds && Number.isFinite(a) && Number.isFinite(b) && (a!==score.team1Score || b!==score.team2Score))
    issues.push('Saved score disagrees with completed round winners.');
  // Validate observed events, not parser diagnostics populated from the selected roster.
  if(match?.logTracking?.source === 'csgo-log') {
    const names=new Set((match.players || []).flatMap(p=>[p.name,p.displayName]).filter(Boolean).map(norm));
    const killers=(match.rounds || []).flatMap(r=>r.killFeed || []).map(e=>e.killerName).filter(Boolean);
    const unknown=killers.filter(n=>!names.has(norm(n)));
    if(unknown.length>=3 && unknown.length/Math.max(1,killers.length)>.15)
      issues.push('Log player identities do not match the selected lineup.');
    if(score.completedRounds>=10 && Number(match.logTracking?.diagnostics?.eventCounters?.damage)>0 &&
       (match.players || []).length && match.players.every(p=>Number(p.adr || p.advancedStats?.totalDamage || 0)===0))
      issues.push('Played log has damage events but all selected players have zero damage.');
  }
  return {valid:issues.length===0,issues,...score};
}
// Reused logs and later rematches are not interchangeable with the original fixture.
export function verifiedRecoveryCandidate(target, candidate) {
  if(!candidate?.match || isQuarantinedMatch(candidate))return false;
  const a=target.match,b=candidate.match;
  if(norm(a?.matchName || target.matchName)!==norm(b?.matchName || candidate.matchName))return false;
  if(norm(a?.map || target.map)!==norm(b?.map || candidate.map))return false;
  const teams=m=>(m?.teams || []).map(t=>norm(t.name));
  if(JSON.stringify(teams(a))!==JSON.stringify(teams(b)))return false;
  if(target.tournamentId && candidate.tournamentId && target.tournamentId!==candidate.tournamentId)return false;
  if(target.tournamentMatch?.matchId && candidate.tournamentMatch?.matchId && target.tournamentMatch.matchId!==candidate.tournamentMatch.matchId)return false;
  const sameSession=Boolean((target.id && candidate.id && target.id===candidate.id) ||
    (a?.liveSessionToken && a.liveSessionToken===b.liveSessionToken));
  const sameSeries=Boolean(target.tournamentId && target.tournamentId===candidate.tournamentId &&
    target.tournamentMatch?.matchId && target.tournamentMatch.matchId===candidate.tournamentMatch?.matchId);
  if(!sameSession && !sameSeries)return false;
  const expected=(a?.players || []).map(p=>norm(p.name)).sort();
  const actual=(b?.players || []).map(p=>norm(p.name)).sort();
  if(!expected.length || JSON.stringify(expected)!==JSON.stringify(actual))return false;
  const score=mappedRoundScore(b);
  if(!score.completedRounds || score.unmappedRounds || score.team1Score===score.team2Score)return false;
  if(!(b.logTracking?.gameOver || candidate.status==='completed' || candidate.completedAt))return false;
  return auditSavedMatch({...candidate,team1Score:score.team1Score,team2Score:score.team2Score}).valid;
}

// Filename alone is insufficient: logs may rotate or share names on different hosts.
export function completedLogIdentity(match) {
  const log=match?.logTracking;
  if(!log?.gameOver || !log.fileName || !log.gameOverDetails?.time)return null;
  return JSON.stringify([String(log.fileName).toLowerCase().replace(/\(\d+\)(?=\.log$)/,''),log.gameOverDetails,log.diagnostics?.eventCounters || null]);
}
// Maps of one series share a roster, so the next map must not read the log of a map that is already saved.
export function savedMatchLog(snapshot, fileName, history, sessionId) {
  if(!snapshot?.gameOver || !fileName || !snapshot.gameOverDetails?.time)return null;
  const key=(name,details)=>JSON.stringify([String(name || '').toLowerCase().replace(/\(\d+\)(?=\.log$)/,''),details?.time,details?.map]);
  const wanted=key(fileName,snapshot.gameOverDetails);
  return (history || []).find(saved=>saved?.match?.logTracking?.gameOver &&
    ![saved.id,saved.match.liveSessionToken].map(String).includes(String(sessionId || '')) &&
    key(saved.match.logTracking.fileName,saved.match.logTracking.gameOverDetails)===wanted) || null;
}
// The companion reads the last map's log once more before the next one exists, and for the new match it is "not over" yet.
// The same file with the same rounds is still that saved map.
export function repeatsSavedMap(liveMatch, history) {
  const match=liveMatch?.match, log=match?.logTracking, rounds=value=>(value?.rounds || []).filter(round=>round.winnerTeamId).map(round=>round.winnerTeamId).join();
  const played=rounds(match);
  if(!log?.fileName || !played)return false;
  return (history || []).some(saved=>saved?.match?.logTracking?.fileName===log.fileName &&
    ![saved.id,saved.match.liveSessionToken].map(String).includes(String(liveMatch.sessionId || '')) && rounds(saved.match)===played);
}
export function reusedCompletedLog(match, history, sessionId) {
  const key=completedLogIdentity(match);
  return key && history.find(saved=>String(saved.id)!==String(sessionId) &&
    String(saved.match?.liveSessionToken || saved.id)!==String(sessionId) && completedLogIdentity(saved.match)===key);
}
