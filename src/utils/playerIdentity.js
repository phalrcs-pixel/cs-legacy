function norm(value) {
  return String(value || "").trim().toLowerCase();
}

// Catalog players are stored as "handle_year" (sometimes "handle_year_team").
// Records without a display name must still show only the handle.
function handleFromInternalName(name) {
  const text = String(name || "").trim();
  return text.replace(/^(.+?)_(?:19|20)\d{2}(?:_[a-z0-9_]+)?$/, "$1");
}

export function getPlayerDisplayName(player) {
  return String(player?.displayName || handleFromInternalName(player?.name)).trim();
}

export function getPlayerCanonicalName(player) {
  return String(player?.canonicalName || player?.displayName || player?.name || "").trim();
}

export function getPlayerVersionLabel(player, fallbackTeamName = "") {
  return String(player?.versionLabel || fallbackTeamName || "").trim();
}

// "2018 · Astralis" for a line-up of one year. A team of today has no year, so its name is the label.
export function versionLabelFor(teamName, era, shortName = String(teamName || "").replace(/\s+\d{4}$/, "")) {
  return era && /\s\d{4}$/.test(teamName) ? `${era} · ${shortName}` : shortName;
}

export function getPlayerIdentityFields(player) {
  return {
    displayName: getPlayerDisplayName(player),
    canonicalName: getPlayerCanonicalName(player),
    versionLabel: getPlayerVersionLabel(player),
    era: String(player?.era || "").trim(),
  };
}

export function findPlayerProfile(playerDatabase = [], playerOrName) {
  const internalName = norm(typeof playerOrName === "string" ? playerOrName : playerOrName?.name);
  const masterPlayerId = typeof playerOrName === "string"
    ? ""
    : String(playerOrName?.masterPlayerId || playerOrName?.id || "");

  return (playerDatabase || []).find((player) =>
    (masterPlayerId && String(player.id) === masterPlayerId) ||
    norm(player.name) === internalName
  ) || null;
}

export function decoratePlayerIdentity(player, playerDatabase = [], fallbackTeamName = "") {
  const profile = findPlayerProfile(playerDatabase, player);
  const source = profile ? { ...player, ...profile, name: player?.name || profile.name } : player;
  return {
    ...player,
    displayName: getPlayerDisplayName(source),
    canonicalName: getPlayerCanonicalName(source),
    versionLabel: getPlayerVersionLabel(source, fallbackTeamName || player?.teamName),
    era: String(source?.era || "").trim(),
  };
}

export function getPlayerVersions(playerDatabase = [], playerOrName) {
  const selected = findPlayerProfile(playerDatabase, playerOrName) ||
    (typeof playerOrName === "string" ? { name: playerOrName } : playerOrName) || {};
  const canonical = norm(getPlayerCanonicalName(selected));
  if (!canonical) return [];

  return (playerDatabase || [])
    .filter((player) => norm(getPlayerCanonicalName(player)) === canonical)
    .sort((a, b) => {
      const eraDiff = Number(a.era || 0) - Number(b.era || 0);
      if (eraDiff !== 0) return eraDiff;
      return getPlayerVersionLabel(a).localeCompare(getPlayerVersionLabel(b));
    });
}

export function makeUniqueInternalPlayerName(displayName, era, teamName, usedNames = new Set()) {
  const cleanName = String(displayName || "").trim();
  const cleanEra = String(era || "era").trim().replace(/[^a-zA-Z0-9]+/g, "_");
  const teamSlug = String(teamName || "team")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const candidates = [
    `${cleanName}_${cleanEra}`,
    `${cleanName}_${cleanEra}_${teamSlug}`,
  ];

  for (const candidate of candidates) {
    if (!usedNames.has(norm(candidate))) return candidate;
  }

  let suffix = 2;
  while (usedNames.has(norm(`${candidates[1]}_${suffix}`))) suffix += 1;
  return `${candidates[1]}_${suffix}`;
}

// Team versions own their own match history. Moving a player creates a new
// version; the original internal name and ID continue to identify old games.
export function createPlayerTeamVersion(playerDatabase, playerId, destinationTeam) {
  const players = structuredClone(playerDatabase || []);
  const prior = players.find(player => player.id === playerId);
  if (!prior || !destinationTeam?.id) throw new Error('Player and destination team are required.');
  if (prior.teamId === destinationTeam.id && prior.active !== false) return players;
  const usedNames = new Set(players.map(player => norm(player.name)));
  const era = String(destinationTeam.era || prior.era || '');
  const teamName = destinationTeam.name.replace(/\s+\d{4}$/, '');
  const canonicalName = getPlayerCanonicalName(prior);
  const oldTeamId = prior.teamId || prior.statsTeamId || '';
  prior.active = false;
  prior.statsTeamId = oldTeamId;
  prior.teamId = '';
  const existing = players.find(player => player.id !== prior.id &&
    norm(getPlayerCanonicalName(player)) === norm(canonicalName) &&
    player.statsTeamId === destinationTeam.id && String(player.era) === era);
  if (existing) {
    existing.active = true;
    existing.teamId = destinationTeam.id;
    return players;
  }
  const name = makeUniqueInternalPlayerName(canonicalName, era, teamName, usedNames);
  players.push({
    id: globalThis.crypto?.randomUUID?.() || `player-${Date.now()}-${name}`,
    name, displayName: getPlayerDisplayName(prior), canonicalName,
    era, versionLabel: versionLabelFor(destinationTeam.name, era), active: true,
    teamId: destinationTeam.id, statsTeamId: destinationTeam.id,
  });
  return players;
}

export function playerVersionMatchesMatch(profile, player, match) {
  if (norm(profile?.name) !== norm(player?.name)) return false;
  if (!profile?.statsTeamId) return true;
  const team = (match?.teams || []).find(team => team.id === player.teamId);
  return team?.databaseTeamId === profile.statsTeamId || team?.id === profile.statsTeamId;
}
