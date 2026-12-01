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
