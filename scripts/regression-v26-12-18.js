import {fileURLToPath} from "node:url";
import assert from 'node:assert/strict';
import {TrackerDatabase} from '../backend/database.js';
import {createBackendServer} from '../backend/httpApi.js';
import {calculateMatchSwing,calculatePlayerRoundSwing,summarizePlayerRoundSwingBySide,formatRoundSwing} from '../src/utils/matchSwing.js';
import {compactSeriesMatches,loadSeriesDetails} from '../src/utils/seriesMatchDetails.js';
const players=Array.from({length:10},(_,i)=>({id:`p${i}`,name:`Player${i}`,teamId:i<5?'team-1':'team-2',adr:75}));
const teams=[{id:'team-1',name:'A'},{id:'team-2',name:'B'}];
const match={matchName:'Event - A vs B',map:'Nuke',teams,players,rounds:[0,1].map(i=>({number:i+1,finalized:true,winnerTeamId:'team-1',teamSides:{'team-1':'CT','team-2':'TERRORIST'},killFeed:[5,6,7,8,9].map(j=>({killerId:`p${i}`,killerName:`Player${i}`,victimId:`p${j}`,victimName:`Player${j}`})),playerStats:Object.fromEntries(players.map(p=>[p.id,{kills:0,assists:0,deaths:0}]))}))};
const saved={id:'map',completedAt:'2026-12-16T20:00:00Z',tournamentId:'event',tournamentMatch:{matchId:'series'},team1Name:'A',team2Name:'B',team1Score:2,team2Score:0,match};
const series={id:'series',tournamentId:'event',tournamentName:'Event',team1:teams[0],team2:teams[1],bestOf:1,team1SeriesWins:1,team2SeriesWins:0,games:[{gameNumber:1,map:'Nuke',completedMatchId:'map',team1Score:2,team2Score:0,winner:'A'}]};
const db=new TrackerDatabase(':memory:');db.replaceBackup({data:{matchHistory:[saved],teamDatabase:teams,playerDatabase:players,tournamentHistory:[]}});
const compact=db.createAdminBootstrap().data.matchHistory;assert(compact[0].match.archiveCompact);assert.equal(compact[0].match.rounds[0].killFeed,undefined);
const unavailable=calculatePlayerRoundSwing(compact[0].match,calculateMatchSwing({match:compact[0].match}));
assert.equal(unavailable.available,false,'compact data must never invent equal individual contributions');
assert.equal(unavailable.players.length,0);assert.equal(summarizePlayerRoundSwingBySide(compact[0].match,unavailable,'ct').size,0);
assert.equal(formatRoundSwing(null),'—');assert.equal(formatRoundSwing(NaN),'—');assert.equal(formatRoundSwing(0),'+0.0%');
const needed=compactSeriesMatches(series,compact);assert.equal(needed.length,1);
assert.equal(compactSeriesMatches({...series,id:'other',games:[]},compact).length,0);
const http=createBackendServer({database:db,host:'127.0.0.1',port:0,syncToken:'swing-test-token'});
let hydrated;
try{
 await http.listen();const origin=`http://127.0.0.1:${http.server.address().port}`;
 const result=await loadSeriesDetails(needed,async id=>(await fetch(`${origin}/api/v1/matches/${id}`,{headers:{Authorization:'Bearer swing-test-token'}})).json());
 assert.equal(result.failed,0);hydrated=result.entries[0].value;assert.equal(result.entries[0].source,compact[0]);
 const full=calculatePlayerRoundSwing(hydrated.match,calculateMatchSwing({match:hydrated.match}));
 assert(new Set(full.players.filter(p=>p.teamId==='team-1').map(p=>p.wpa)).size>1,'full detail restores distinct teammate swings');
 assert.equal(full.roundsPlayed,2);assert(full.rounds.every(r=>Math.abs(r.contributions.reduce((sum,p)=>sum+p.wpa,0))<1e-8));
 assert.equal((await loadSeriesDetails(needed,async()=>{throw new Error('offline');})).failed,1);
 assert.equal((await loadSeriesDetails(needed,async()=>compact[0])).failed,1,'compact responses cannot masquerade as complete');
 assert.equal((await loadSeriesDetails(needed,async()=>({...hydrated,id:'wrong'}))).failed,1);
 assert.equal(compact[0].match.rounds[0].killFeed,undefined,'view-only hydration does not mutate lightweight history');
}finally{await http.close();db.close();}
const {createServer}=await import('vite');const React=(await import('react')).default;const {renderToString}=await import('react-dom/server');
const vite=await createServer({root:fileURLToPath(new URL("..",import.meta.url)),server:{middlewareMode:true},appType:'custom'});
try{
 const {default:Page}=await vite.ssrLoadModule('/src/pages/SeriesDetailsPage.jsx');
 const props={selectedSeries:series,setPage:()=>{},setSelectedHistoryMatch:()=>{},setSummaryBackPage:()=>{},teamDatabase:teams,playerDatabase:players};
 const loading=renderToString(React.createElement(Page,{...props,matchHistory:compact,loadMatchDetails:async()=>hydrated}));
 assert(loading.includes('Loading detailed match stats'));assert(loading.includes('—'),'compact series shows unavailable, not fabricated percentages');
 const html=renderToString(React.createElement(Page,{...props,matchHistory:[hydrated]}));
 assert(!html.includes('Loading detailed match stats'));assert(html.includes('Round Swing'));
 console.log('✓ compact bootstrap reproduces missing events; selected-map hydration restores individual Round Swing; unavailable, failure, side-split and rendering guards verified');
}finally{await vite.close();}
