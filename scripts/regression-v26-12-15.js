import assert from 'node:assert/strict';
import {parseCsgoLog,getCompletedLogSegments} from '../shared/statEngine/csgoLogParser.js';
const roster=prefix=>Array.from({length:10},(_,i)=>({id:prefix+i,name:prefix+i,teamId:i<5?'a':'b'}));
const players=roster('A'),other=roster('B');
function game(ps,time){return [`L 12/15/2026 - ${time}: World triggered "Match_Start" on "de_nuke"`,`L 12/15/2026 - ${time}: World triggered "Round_Start"`,...Array.from({length:5},(_,i)=>`L 12/15/2026 - ${time}: "${ps[i].name}<${i}><BOT><CT>" killed "${ps[i+5].name}<${i+5}><BOT><TERRORIST>" with "ak47"`),`L 12/15/2026 - ${time}: Team "CT" triggered "CTs_Win"`,`L 12/15/2026 - ${time}: World triggered "Round_End"`,`L 12/15/2026 - ${time}: Game Over: competitive mg_de_nuke de_nuke score 1:0 after 1 min`].join('\n')+'\n';}
const first=game(players,'14:00:00'),second=game(other,'14:30:00'),cleanup='L 12/15/2026 - 14:30:05: World triggered "Match_Start" on "de_nuke"\n';
const text=first+second+cleanup;
assert.equal(getCompletedLogSegments(text).length,2);
for(const ps of [players,other]){const result=parseCsgoLog(text,{players:ps},{completedRosterSegment:true});assert.equal(result.roundsCompleted,1);assert.equal(result.diagnostics.matchedPlayers,10);assert.equal(result.diagnostics.unknownLogPlayers.length,0);}
assert.equal(parseCsgoLog(text,{players}).gameOver,false,'previous roster must not claim the latest finished match');
assert.equal(parseCsgoLog(text,{players:other}).gameOver,true,'same roster cleanup fallback preserves finished game');
assert.throws(()=>parseCsgoLog(first+first,{players},{completedRosterSegment:true}),/Multiple completed/);
assert.throws(()=>parseCsgoLog(second,{players},{completedRosterSegment:true}),/No completed/);
console.log('✓ shared log sections isolated; historical roster selection verified; stale roster fallback and ambiguous rematches blocked');
