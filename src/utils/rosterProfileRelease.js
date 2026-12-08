import {activateBotProfile} from './botCalibration.js';
import {applyEraRosterCatalog} from '../data/eraRosterCatalog.js';
import {BOT_PROFILE_261212, ROSTER_CHANGES_261212} from '../data/botProfile261212.js';
import {parseBotProfile} from './botProfileCenter.js';

export const ROSTER_PROFILE_RELEASE = 261212;
export const ROSTER_PROFILE_MARKER = 'rosterProfile261212';

// Pure transformation: identity/history objects are never rewritten by a roster refresh.
export function applyRosterProfileRelease(data, now = new Date().toISOString()) {
  if (Number(data.botProfileStore?.releaseVersion || 0) >= ROSTER_PROFILE_RELEASE) return data;
  const roster = applyEraRosterCatalog(data.teamDatabase, data.playerDatabase);
  const importedProfile = {...parseBotProfile(BOT_PROFILE_261212, 'botprofile-v26.12.12.db'),
    releaseVersion: ROSTER_PROFILE_RELEASE, activatedAt: now, importedAt: now,
    calibrationScope: 'player'};
  const profile = activateBotProfile(importedProfile, data.botProfileStore, {now});
  const byName = new Map(profile.profiles.map(p => [p.name.toLowerCase(), p]));
  if (profile.profiles.length !== 320 || profile.duplicateNames.length) throw new Error('Invalid release profile.');
  for (const change of ROSTER_CHANGES_261212) {
    const team = roster.teams.find(t => t.name === change.team);
    const player = roster.players.find(p => p.teamId === team?.id && p.name === change.incomingInternalName && p.active !== false);
    if (!player) throw new Error(`Roster identity mismatch: ${change.incomingInternalName}`);
    player.rosterStatus = change.status;
    player.rosterStatusAsOf = '2026-12-08';
    player.rosterSource = change.source;
    const outgoing = roster.players.find(p => p.name === change.outgoingInternalName);
    if (outgoing && outgoing.active !== false) throw new Error(`Outgoing player is still active: ${outgoing.name}`);
  }
  for (const team of roster.teams.filter(t => t.catalogKey)) {
    const players = roster.players.filter(p => p.teamId === team.id && p.active !== false);
    if (players.length !== 5) throw new Error(`Expected five players for ${team.name}`);
    for (const player of players) if (!byName.has(player.name.toLowerCase())) throw new Error(`Missing bot: ${player.name}`);
  }
  return {...data, teamDatabase: roster.teams, playerDatabase: roster.players, botProfileStore: profile};
}
