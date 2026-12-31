import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TrackerDatabase} from '../backend/database.js';
import {applyEraRosterCatalog as applyCatalog} from '../src/data/eraRosterCatalog.js';
import {ERA_ROSTER_CATALOG_261212, ROSTER_CATALOG_VERSION_261212} from './roster-catalog-261212.js';
import {applyRosterProfileRelease as applyRelease} from '../src/utils/rosterProfileRelease.js';
import {BOT_PROFILE_261212, ROSTER_CHANGES_261212} from '../src/data/botProfile261212.js';
// Replays the December 8 release exactly as shipped, against its own frozen roster.
const release={version:261212,fileName:'botprofile-v26.12.12.db',asOf:'2026-12-08',botProfile:BOT_PROFILE_261212,changes:ROSTER_CHANGES_261212,catalog:ERA_ROSTER_CATALOG_261212,catalogVersion:ROSTER_CATALOG_VERSION_261212};
const applyEraRosterCatalog=(teams,players)=>applyCatalog(teams,players,{catalog:release.catalog,version:release.catalogVersion});
const applyRosterProfileRelease=(data,now)=>applyRelease(data,now,release);
const roster=applyEraRosterCatalog([],[]);
const input={teamDatabase:roster.teams,playerDatabase:roster.players,matchHistory:[{id:'past'}],seasonStore:{seasons:[{id:'s1',status:'Completed'}]}};
const bytes=JSON.stringify(input), next=applyRosterProfileRelease(input,'2026-12-08T20:00:00.000Z');
assert.equal(JSON.stringify(input),bytes);assert.deepEqual(next.matchHistory,input.matchHistory);assert.deepEqual(next.seasonStore,input.seasonStore);
assert.equal(next.botProfileStore.profiles.length,320);assert.deepEqual(next.botProfileStore.duplicateNames,[]);assert.equal(next.botProfileStore.calibrationScope,'player');assert.strictEqual(applyRosterProfileRelease(next),next);
const profile=new Map(next.botProfileStore.profiles.map(p=>[p.name,p]));
for(const [name,tier] of [['molodoy','Elite'],['dem0n_2026','Expert'],['syph0_2026','VeryHard'],['ewjerkz_2026','VeryHard'],['apEX','Tough'],['fEAR','Tough'],['alex666','Tough'],['AW_2026','Hard'],['d1Ledez_2026','Hard'],['venomzera','Hard'],['frozen_2026','Expert'],['sh1ro','Elite']])assert.equal(profile.get(name)?.tier,tier,name);
for(const [name,role] of [['FalleN','Rifler'],['luchov_2026','Rifler'],['z4KR_2026','AWPer'],['C4LLM3SU3_2026','Rifler'],['m1N1_2026','AWPer'],['0SAMAS_2026','Rifler'],['kade0_2026','Rifler'],['frontales_2026','AWPer']])assert.equal(profile.get(name)?.role,role,name);
assert.equal(profile.get('FalleN_2016').role,'AWPer');
const data=process.env.REVIEW_PUBLIC_FILE?JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE)).data:input;
const db=new TrackerDatabase(':memory:');try{
 db.replaceBackup({data});const before=db.createBackup().data;assert(db.applyRosterProfileReleaseOnce(release).applied);const after=db.createBackup().data;
 for(const key of ['matchHistory','tournament','tournamentHistory','seasonStore','powerRankingSnapshots','currentMatch','activeTournamentMatch'])assert.deepEqual(after[key],before[key],key+' unchanged');
 const afterBytes=JSON.stringify(after);assert.equal(db.applyRosterProfileReleaseOnce(release).applied,false);assert.equal(JSON.stringify(db.createBackup().data),afterBytes);
 assert.equal(applyEraRosterCatalog(after.teamDatabase,after.playerDatabase).players.length,after.playerDatabase.length);
 assert.equal(after.teamDatabase.length,64);const active=after.playerDatabase.filter(p=>p.active!==false&&p.teamId);assert.equal(active.length,320);
 for(const c of ROSTER_CHANGES_261212){const team=after.teamDatabase.find(t=>t.name===c.team);const old=after.playerDatabase.find(p=>p.name===c.outgoingInternalName);if(old){assert.equal(old.active,false);assert.equal(old.teamId,'');assert.equal(old.statsTeamId,team.id);assert.equal(old.id,before.playerDatabase.find(p=>p.name===old.name).id);}assert.equal(active.filter(p=>p.teamId===team.id).length,5);const incoming=active.find(p=>p.name===c.incomingInternalName);assert.equal(incoming.teamId,team.id);assert.equal(incoming.rosterStatus,c.status);}
 for(const p of before.playerDatabase.filter(p=>p.era&&p.era!=='2026')){const q=after.playerDatabase.find(q=>q.id===p.id);for(const key of ['name','teamId','displayName','canonicalName','era','statsTeamId','active'])assert.deepEqual(q[key],p[key],p.name+' '+key);}
 assert.equal(db.createPublicData().data.lineupProfiles.length,320);
 console.log('✓ one-time SQL roster/profile migration; all match, tournament, Worlds, ranking and season data unchanged; 64 teams / 320 active bots; seven archived stints retain IDs and stats attribution; idempotent replay');
}finally{db.close();}
const busy=new TrackerDatabase(':memory:');try{busy.replaceBackup({data:{...input,currentMatch:{id:'busy'}}});const saved=busy.createBackup().data.currentMatch;assert.equal(busy.applyRosterProfileReleaseOnce(release).applied,true);assert.deepEqual(busy.createBackup().data.currentMatch,saved,'loaded match lineup remains untouched');}finally{busy.close();}
