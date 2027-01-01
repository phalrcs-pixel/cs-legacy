import {fileURLToPath} from "node:url";
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseBotProfile,analyzeBotProfileStore,getBotProfileCalibrationMatches} from '../src/utils/botProfileCenter.js';
import {activateBotProfile,recoverBotCalibration,currentCalibrationPeriod,isCalibrationPlayerMatch,snapshotBotProfileForMatch,calibrationHistoryRows} from '../src/utils/botCalibration.js';
import {calculatePlayerScheduleStats} from '../src/utils/competitiveBalance.js';
import {TrackerDatabase} from '../backend/database.js';
const jan='2026-01-01T00:00:00Z',feb='2026-02-01T00:00:00Z',mar='2026-03-01T00:00:00Z';
const source=(alice='Hard',skill=86,aggression=60)=>`Default\n Skill = 80\n ReactionTime = .20\nEnd\nTemplate HardRifle\n Skill = ${skill}\n ReactionTime = .14\nEnd\nTemplate ExpertRifle\n Skill = 94\n ReactionTime = .04\nEnd\nTemplate RifleT\n WeaponPreference = ak47\n WeaponPreference = m4a1\nEnd\n${alice}Rifle+RifleT Alice\n Aggression = ${aggression}\n Teamwork = 90\nEnd\nHardRifle+RifleT Bob\n Aggression = 60\n Teamwork = 90\nEnd\n`;
const parsed=(text,time,name='test.db')=>({...parseBotProfile(text,name),activatedAt:time,importedAt:time});
const base=activateBotProfile(parsed(source(),jan));
const same=activateBotProfile(parsed(source().replace('.14','0.140')+'\n// new team heading',feb),base);
assert.equal(same.calibration.lastImport.preserved,2);assert.deepEqual(same.calibration.players,base.calibration.players,'formatting/team comments retain samples');
const changed=activateBotProfile(parsed(source('Expert'),feb),base);
assert.equal(changed.calibration.lastImport.changed,1);assert.equal(changed.calibration.lastImport.preserved,1);
assert.equal(currentCalibrationPeriod(changed,'Bob').startedAt,jan);assert.equal(currentCalibrationPeriod(changed,'Alice').startedAt,feb);
assert.equal(changed.calibration.players.alice.periods[0].endedAt,feb);
const individual=activateBotProfile(parsed(source('Expert',86,80),mar),changed);
assert.equal(individual.calibration.lastImport.changed,1);assert.equal(currentCalibrationPeriod(individual,'Bob').startedAt,jan);
const shared=activateBotProfile(parsed(source('Expert',87),mar),changed);
assert.equal(shared.calibration.lastImport.changed,1);assert.equal(currentCalibrationPeriod(shared,'Alice').startedAt,feb);assert.equal(currentCalibrationPeriod(shared,'Bob').startedAt,mar);
const cosmetic=activateBotProfile(parsed(source('Expert')+'\n// comment\n',mar),changed);assert.equal(cosmetic.calibration.lastImport.changed,0);
const returned=activateBotProfile(parsed(source(),mar),changed);assert.equal(returned.calibration.players.alice.periods.length,3);
const players=[{id:'a',name:'Alice',teamId:'t1',active:true},{id:'b',name:'Bob',teamId:'t2',active:true}];
function map(id,time,store){const match={teams:[{id:'t1',name:'T1'},{id:'t2',name:'T2'}],players:players.map((p,i)=>({...p,teamId:p.teamId,adr:75})),rounds:[{number:1,winnerTeamId:'t1',playerStats:{a:{kills:1,assists:0,deaths:0},b:{kills:0,assists:0,deaths:1}}}]};const stamped=snapshotBotProfileForMatch(match,store);stamped.botProfileSnapshot.recordedAt=time;return {id,completedAt:time,team1Name:'T1',team2Name:'T2',team1Score:1,team2Score:0,match:stamped};}
const oldMap=map('old','2026-01-15T00:00:00Z',base),newMap=map('new','2026-02-15T00:00:00Z',changed),history=[oldMap,newMap];
assert.equal(getBotProfileCalibrationMatches(changed,null,[],history).length,2);
const analysis=analyzeBotProfileStore(changed,players,history);assert.equal(analysis.rows.find(r=>r.name==='Alice').maps,1);assert.equal(analysis.rows.find(r=>r.name==='Bob').maps,2,'unchanged teammate retains earlier map');
assert.equal(isCalibrationPlayerMatch(returned,oldMap.match.players[0],oldMap),false,'A -> B -> A does not silently combine disjoint periods');
const previous=calibrationHistoryRows(changed,players,history,calculatePlayerScheduleStats);assert.equal(previous.find(r=>r.name==='alice').maps,1,'previous results remain accessible');
const legacy={...parsed(source('Expert'),feb,'new.db'),revisionId:'new'};
const prior={...parsed(source(),jan,'old.db'),revisionId:'old'};
const legacyMap=structuredClone(oldMap);delete legacyMap.match.botProfileSnapshot;legacyMap.botProfileRevision={id:'old',activatedAt:jan,fileName:'old.db'};
const unknown=structuredClone(legacyMap);unknown.id='unknown';unknown.botProfileRevision.id='unavailable';unknown.botProfileRevision.fileName='missing.db';
const recovered=recoverBotCalibration(legacy,[prior],[legacyMap,unknown]);
assert.equal(isCalibrationPlayerMatch(recovered,legacyMap.match.players[1],legacyMap),true);assert.equal(isCalibrationPlayerMatch(recovered,legacyMap.match.players[0],legacyMap),false);assert.equal(isCalibrationPlayerMatch(recovered,unknown.match.players[1],unknown),false,'unknown revisions never guessed');assert(recovered.calibration.recovery.unknownPlayerMaps>=2);
assert.equal(new Set(parseBotProfile(source()).profiles.map(p=>p.configSignature)).size,1);
const allTime=parsed(fs.readFileSync(new URL('../public/private/botprofile-v64-era-2026-form.db',import.meta.url),'utf8'), '2026-12-08T20:42:54Z','botprofile-v26.12.12.db');
import {LEGACY_BOT_CALIBRATION_EVIDENCE} from '../src/data/legacyBotCalibrationEvidence.js';
const oldRelease=parsed(LEGACY_BOT_CALIBRATION_EVIDENCE.find(s=>s.fileName==='botprofile-v26.10.7.db').sourceText,'2026-10-26T01:27:19.643Z','botprofile-v26.10.7.db');
// Real data is an optional local-only input; no tracker data is embedded in the repository.
if(process.env.REVIEW_PUBLIC_FILE){
 const data=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data;const recoveredReal=recoverBotCalibration(allTime,[oldRelease,...LEGACY_BOT_CALIBRATION_EVIDENCE],data.matchHistory);const before=JSON.stringify(data);const a=analyzeBotProfileStore(recoveredReal,data.playerDatabase,data.matchHistory);
 assert.equal(JSON.stringify(data),before);assert(a.rows.find(r=>r.name==='s1mple').maps>0);assert(Date.parse(currentCalibrationPeriod(recoveredReal,'s1mple').startedAt)<=Date.parse(oldRelease.activatedAt));assert.equal(currentCalibrationPeriod(recoveredReal,'molodoy').startedAt,allTime.activatedAt);
 console.log('Real snapshot calibration:',recoveredReal.calibration.recovery,'NAVI 2021 s1mple:',a.rows.find(r=>r.name==='s1mple').maps,'maps');
 const db=new TrackerDatabase(':memory:');try{db.replaceBackup({data:{...data,botProfileStore:allTime}});const beforeData=db.createBackup().data;assert(db.recoverBotCalibrationOnce([{data:{botProfileStore:oldRelease}}]).applied);const afterData=db.createBackup().data;for(const key of ['matchHistory','tournament','tournamentHistory','seasonStore','powerRankingSnapshots','playerDatabase','teamDatabase'])assert.deepEqual(afterData[key],beforeData[key],key+' unchanged');assert.equal(db.recoverBotCalibrationOnce().applied,false);}finally{db.close();}
}
const db=new TrackerDatabase(':memory:');try{db.setMeta('extraBackupData',{botProfileStore:base});const first=db.setLiveMatch({sessionId:'session',status:'live',match:oldMap.match});db.setMeta('extraBackupData',{botProfileStore:changed});const follow=db.setLiveMatch({sessionId:'session',status:'live',match:{...oldMap.match,botProfileSnapshot:undefined}});assert.deepEqual(follow.liveMatch.match.botProfileSnapshot,first.liveMatch.match.botProfileSnapshot,'live sync never relabels an in-progress map after a profile import');}finally{db.close();}
console.log('✓ per-player calibration: effective inheritance, settings changes, cosmetic imports, shared templates, separate periods, recovery evidence, unchanged historical samples and live snapshot preservation');
const {createServer}=await import('vite');const React=(await import('react')).default;const {renderToString}=await import('react-dom/server');
const server=await createServer({root:fileURLToPath(new URL("..",import.meta.url)),server:{middlewareMode:true},appType:'custom'});
try{const {default:Page}=await server.ssrLoadModule('/src/pages/BotProfileCenterPage.jsx');const html=renderToString(React.createElement(Page,{store:changed,setStore:()=>{},playerDatabase:players,teamDatabase:[{id:'t1',name:'T1'},{id:'t2',name:'T2'}],matchHistory:history,seasonStore:{seasons:[]},tournamentHistory:[]}));assert(html.includes('preserves unchanged bots'));assert(html.includes('previous settings periods'));assert(html.includes('player-map samples under current settings'));console.log('✓ calibration page renders current and preserved sample controls');}finally{await server.close();}
const {createBackendServer}=await import('../backend/httpApi.js');const httpDb=new TrackerDatabase(':memory:');
const http=createBackendServer({database:httpDb,host:'127.0.0.1',port:0,syncToken:'calibration-test-token'});
try{await http.listen();const url=`http://127.0.0.1:${http.server.address().port}/api/v1/live-match`;
 const send=async()=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer calibration-test-token'},body:JSON.stringify({kind:'cs-match-tracker-live-match',sessionId:'http-session',status:'live',match:{...oldMap.match,botProfileSnapshot:undefined}})});assert.equal(r.status,200);return r.json();};
 httpDb.setMeta('extraBackupData',{botProfileStore:base});await send();const first=httpDb.getSingleton('currentMatch').match.botProfileSnapshot;assert(first);
 httpDb.setMeta('extraBackupData',{botProfileStore:changed});await send();assert.deepEqual(httpDb.getSingleton('currentMatch').match.botProfileSnapshot,first);console.log('✓ HTTP live sync preserves the start-of-map profile in durable current-match state');
}finally{await http.close();httpDb.close();}
