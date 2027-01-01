import {activateBotProfile} from './botCalibration.js';
import {applyEraRosterCatalog, catalogPlayers, ERA_ROSTER_CATALOG, renameCatalogTeamName, ROSTER_CATALOG_VERSION} from '../data/eraRosterCatalog.js';
import {BOT_PROFILE_270103, ROSTER_CHANGES_270103} from '../data/botProfile270103.js';
import {parseBotProfile} from './botProfileFormat.js';

export const ROSTER_PROFILE_RELEASE = 270103;
export const ROSTER_PROFILE_MARKER = 'rosterProfile270103';

// Everything one roster release needs. Tests replay older releases by passing theirs.
export const CURRENT_ROSTER_RELEASE = Object.freeze({
  version: ROSTER_PROFILE_RELEASE, fileName: 'botprofile-v27.1.3.db', asOf: '2026-12-31',
  botProfile: BOT_PROFILE_270103, changes: ROSTER_CHANGES_270103,
  catalog: ERA_ROSTER_CATALOG, catalogVersion: ROSTER_CATALOG_VERSION,
});

const norm = value => String(value || '').trim().toLowerCase();

// Pure transformation: identity/history objects are never rewritten by a roster refresh.
export function applyRosterProfileRelease(data, now = new Date().toISOString(), release = CURRENT_ROSTER_RELEASE) {
  if (Number(data.botProfileStore?.releaseVersion || 0) >= release.version) return data;
  const roster = applyEraRosterCatalog(data.teamDatabase, data.playerDatabase, {catalog: release.catalog, version: release.catalogVersion});
  const importedProfile = {...parseBotProfile(release.botProfile, release.fileName),
    releaseVersion: release.version, activatedAt: now, importedAt: now,
    calibrationScope: 'player'};
  const profile = activateBotProfile(importedProfile, data.botProfileStore, {now});
  if (profile.duplicateNames.length) throw new Error(`Duplicate bots: ${profile.duplicateNames.join(', ')}`);
  const unusable = profile.profiles.filter(p => !p.configSignature);
  if (unusable.length) throw new Error(`Bots with an unknown template: ${unusable.map(p => p.name).join(', ')}`);
  const byName = new Map(profile.profiles.map(p => [norm(p.name), p]));

  const expected = new Set();
  for (const entry of release.catalog) {
    const team = roster.teams.find(t => t.catalogKey === entry.name);
    const players = roster.players.filter(p => p.teamId === team?.id && p.active !== false);
    const size = catalogPlayers(entry).length;
    if (players.length !== size) throw new Error(`Expected ${size} players for ${entry.name}, found ${players.length}`);
    for (const player of players) {
      if (!byName.has(norm(player.name))) throw new Error(`Missing bot: ${player.name}`);
      expected.add(norm(player.name));
    }
  }
  const extra = profile.profiles.filter(p => !expected.has(norm(p.name)));
  if (extra.length) throw new Error(`Bots without a team: ${extra.map(p => p.name).join(', ')}`);

  for (const change of release.changes) {
    const team = roster.teams.find(t => [change.team, renameCatalogTeamName(change.team)].includes(t.catalogKey));
    if (!team) throw new Error(`Unknown team in roster change: ${change.team}`);
    if (change.incomingInternalName) {
      const player = roster.players.find(p => p.teamId === team.id && p.active !== false && norm(p.name) === norm(change.incomingInternalName));
      if (!player) throw new Error(`Roster identity mismatch: ${change.incomingInternalName}`);
      const bot = byName.get(norm(player.name));
      if ((change.tier && bot.tier !== change.tier) || (change.role && bot.role !== change.role)) throw new Error(`Roster change and bot file disagree on ${player.name}`);
      player.rosterStatus = change.status;
      player.rosterStatusAsOf = change.asOf || release.asOf;
      player.rosterSource = change.source;
    }
    const outgoing = roster.players.find(p => change.outgoingInternalName && norm(p.name) === norm(change.outgoingInternalName));
    if (outgoing && outgoing.active !== false) throw new Error(`Outgoing player is still active: ${outgoing.name}`);
  }
  return {...data, teamDatabase: roster.teams, playerDatabase: roster.players, botProfileStore: profile};
}
