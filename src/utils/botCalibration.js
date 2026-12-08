import {parseBotProfile} from './botProfileFormat.js';
import {rankingTimestamp} from './rankingTime.js';
const norm = value => String(value || '').trim().toLowerCase();
export const BOT_CALIBRATION_VERSION = 1;
export const calibrationMatchKey = saved => String(saved?.id || saved?.match?.liveSessionToken || saved?.match?.id || `${saved?.completedAt || ''}|${saved?.matchName || ''}`);
const at = saved => rankingTimestamp(saved?.match?.botProfileSnapshot?.recordedAt || saved?.completedAt || saved?.match?.completedAt || '');

function enriched(store) {
  if (!store) return null;
  let parsed = [];
  if (store.sourceText) {try {parsed = parseBotProfile(store.sourceText, store.fileName).profiles;} catch { /* Unknown settings remain unverified. */ }}
  const byName = new Map(parsed.map(p => [norm(p.name), p]));
  return {...store, profiles:(store.profiles || parsed).map(p => ({...p,configSignature:byName.get(norm(p.name))?.configSignature || p.configSignature || null}))};
}
function period(profile, startedAt, source = 'import') {
  return {id:globalThis.crypto?.randomUUID?.() || `${norm(profile.name)}-${startedAt}`, configSignature:profile.configSignature,
    tier:profile.tier,role:profile.role,startedAt:startedAt || null,endedAt:null,source,recoveredMatchIds:[]};
}
export function currentCalibrationPeriod(store, name) {
  const entry = store?.calibration?.players?.[norm(name)];
  return entry?.periods?.find(p => p.id === entry.currentPeriodId) || null;
}
export function activateBotProfile(nextStore, previousStore = null, {now = nextStore?.activatedAt || new Date().toISOString()} = {}) {
  const next = enriched(nextStore), previous = enriched(previousStore);
  if (!next) return null;
  const players = structuredClone(previous?.calibration?.players || {});
  for (const profile of previous?.profiles || []) {
    const key = norm(profile.name);
    if (!players[key]) {const p=period(profile,previous.activatedAt || previous.importedAt,'legacy-import');players[key]={currentPeriodId:p.id,periods:[p]};}
  }
  let preserved=0, changed=0, added=0;
  for (const profile of next.profiles) {
    const key=norm(profile.name), entry=players[key];
    const active=entry?.periods.find(p=>p.id===entry.currentPeriodId);
    if (active?.configSignature && active.configSignature===profile.configSignature && active.tier===profile.tier && active.role===profile.role) {preserved++;continue;}
    if (active) {active.endedAt=now;changed++;} else added++;
    const p=period(profile,now);
    players[key]={currentPeriodId:p.id,periods:[...(entry?.periods || []),p]};
  }
  return {...next,releaseVersion:next.releaseVersion ?? previous?.releaseVersion,calibrationScope:'player',calibration:{version:BOT_CALIBRATION_VERSION,players,
    recovery:previous?.calibration?.recovery || null,lastImport:{preserved,changed,added,at:now}}};
}

// Recover from source-bearing snapshots, not from a shared global activation cutoff.
export function recoverBotCalibration(store, historicalStores = [], matchHistory = [], now = new Date().toISOString()) {
  const current=enriched(store);if (!current) return null;
  if (current.calibration?.version===BOT_CALIBRATION_VERSION && current.calibration.recovery) return current;
  const known = [current,...historicalStores.map(enriched).filter(Boolean)].filter(s=>s.profiles?.some(p=>p.configSignature));
  const matchRevisions=new Map();
  for(const saved of matchHistory) {
    const ref=saved.botProfileRevision;
    if(ref?.activatedAt)matchRevisions.set(ref.id || `file:${norm(ref.fileName)}:${ref.activatedAt}`,ref);
  }
  const snapshots=[];
  for(const s of known) {
    if(s.activatedAt || s.importedAt)snapshots.push({...s,activatedAt:s.activatedAt || s.importedAt});
    for(const ref of matchRevisions.values())if((s.revisionId && ref.id===s.revisionId) || (!s.revisionId && norm(s.fileName) && norm(s.fileName)===norm(ref.fileName)))snapshots.push({...s,revisionId:ref.id,activatedAt:ref.activatedAt});
  }
  const snapshotsByKey=new Map();
  for(const s of snapshots){const key=`${s.revisionId || s.fileName}|${s.activatedAt}`;if(!snapshotsByKey.has(key))snapshotsByKey.set(key,s);}
  const unique=[...snapshotsByKey.values()]
    .filter(s=>Number.isFinite(rankingTimestamp(s.activatedAt))).sort((a,b)=>rankingTimestamp(a.activatedAt)-rankingTimestamp(b.activatedAt));
  const players={};
  for(const s of unique)for(const profile of s.profiles) {
    if(!profile.configSignature)continue;
    const key=norm(profile.name),entry=players[key] ||= {periods:[],currentPeriodId:null};
    const last=entry.periods.at(-1);
    if(last?.configSignature===profile.configSignature && last.tier===profile.tier && last.role===profile.role)continue;
    if(last)last.endedAt=s.activatedAt;
    const p=period(profile,s.activatedAt,'recovered-profile');entry.periods.push(p);entry.currentPeriodId=p.id;
  }
  for(const profile of current.profiles) {
    const key=norm(profile.name),entry=players[key] ||= {periods:[],currentPeriodId:null};
    let p=entry.periods.at(-1);
    if(!p || p.configSignature!==profile.configSignature || p.tier!==profile.tier || p.role!==profile.role) {
      if(p)p.endedAt=current.activatedAt || now;
      p=period(profile,current.activatedAt || current.importedAt || now,'current-profile');entry.periods.push(p);
    }
    entry.currentPeriodId=p.id;
  }
  const revisionProfiles=new Map(unique.filter(s=>s.revisionId).map(s=>[s.revisionId,new Map(s.profiles.map(p=>[norm(p.name),p]))]));
  const boundaries=[...matchRevisions.values()].map(r=>({time:rankingTimestamp(r.activatedAt),ref:r})).filter(r=>Number.isFinite(r.time));
  let recoveredPlayerMaps=0,unknownPlayerMaps=0;
  for(const saved of matchHistory) {
    if(saved.testMode || saved.ratingProtected || saved.dataQuality?.status==='quarantined')continue;
    const timestamp=at(saved), match=saved.match || saved;
    for(const row of match.players || []) {
      const key=norm(row.name), entry=players[key];if(!entry)continue;
      let signature=row.botConfigSignature || match.botProfileSnapshot?.profiles?.[key]?.configSignature;
      const revision=saved.botProfileRevision?.id || match.botProfileRevisionId;
      const refProfile=revisionProfiles.get(revision)?.get(key);
      signature ||= refProfile?.configSignature;
      // A named unknown revision blocks guessing from another profile's date window.
      if(!signature && !revision && Number.isFinite(timestamp)) {
        const latest=unique.filter(s=>rankingTimestamp(s.activatedAt)<=timestamp).at(-1);
        const latestUnknown=boundaries.some(b=>b.time<=timestamp && b.time>rankingTimestamp(latest?.activatedAt || '') && !revisionProfiles.has(b.ref.id));
        if(latest && !latestUnknown)signature=latest.profiles.find(p=>norm(p.name)===key)?.configSignature;
      }
      const p=entry.periods.find(p=>p.configSignature && p.configSignature===signature &&
        (!row.botTier || row.botTier===p.tier) && (!row.botRole || row.botRole===p.role) &&
        Number.isFinite(timestamp) && timestamp>=rankingTimestamp(p.startedAt) && (!p.endedAt || timestamp<rankingTimestamp(p.endedAt)));
      if(p) {p.recoveredMatchIds.push(calibrationMatchKey(saved));recoveredPlayerMaps++;}
      else unknownPlayerMaps++;
    }
  }
  const currentPlayerMaps=current.profiles.reduce((n,profile)=>{const e=players[norm(profile.name)];return n+(e?.periods.find(p=>p.id===e.currentPeriodId)?.recoveredMatchIds.length || 0);},0);
  return {...current,calibrationScope:'player',calibration:{version:BOT_CALIBRATION_VERSION,players,
    recovery:{at:now,sourceProfiles:unique.length,recoveredPlayerMaps,currentPlayerMaps,unknownPlayerMaps}}};
}

export function isCalibrationPlayerMatch(store, player, saved, selectedPeriod = null) {
  const entry=store?.calibration?.players?.[norm(player.name)];
  const p=selectedPeriod || currentCalibrationPeriod(store,player.name);
  if(!p)return !store?.calibration;
  const match=saved.match || saved;
  const signature=player.botConfigSignature || match.botProfileSnapshot?.profiles?.[norm(player.name)]?.configSignature;
  if(signature && signature!==p.configSignature)return false;
  if(player.botTier && player.botTier!==p.tier)return false;
  if(player.botRole && player.botRole!==p.role)return false;
  if(p.recoveredMatchIds?.includes(calibrationMatchKey(saved)))return true;
  const timestamp=at(saved);
  return Boolean(signature && p.configSignature && Number.isFinite(timestamp) && timestamp>=rankingTimestamp(p.startedAt) && (!p.endedAt || timestamp<rankingTimestamp(p.endedAt)));
}

export function snapshotBotProfileForMatch(match, store) {
  if(!match || match.botProfileSnapshot || !store)return match;
  const profiles=Object.fromEntries((store.profiles || []).map(p=>[norm(p.name),{tier:p.tier,role:p.role,configSignature:p.configSignature || null}]));
  return {...match,botProfileRevisionId:store.revisionId || null,botProfileSnapshot:{revisionId:store.revisionId || null,fileName:store.fileName,
    recordedAt:new Date().toISOString(),profiles:Object.fromEntries((match.players || []).filter(p=>profiles[norm(p.name)]).map(p=>[norm(p.name),profiles[norm(p.name)]]))}};
}

export function calibrationHistoryRows(store, playerDatabase, matchHistory, calculateStats) {
  const selected = new Map();
  for (const [name,entry] of Object.entries(store?.calibration?.players || {})) {
    const active = (store.profiles || []).some(p=>norm(p.name)===name);
    for (const p of entry.periods || []) if (!active || p.id!==entry.currentPeriodId) selected.set(p.id,{...p,name});
  }
  const choose = (player,saved) => [...selected.values()].find(p=>p.name===norm(player.name) && isCalibrationPlayerMatch(store,player,saved,p));
  const stats=calculateStats(matchHistory,playerDatabase,{includePlayer:(p,m)=>Boolean(choose(p,m)),groupPlayer:(p,m)=>choose(p,m)?.id});
  const byId=new Map(stats.map(s=>[s.aggregationKey,s]));
  return [...selected.values()].map(p=>({...p,...byId.get(p.id),maps:byId.get(p.id)?.maps || 0}));
}
