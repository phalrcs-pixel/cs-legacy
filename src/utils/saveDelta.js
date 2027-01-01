// What a save sends to the server: the records that are no longer the same objects as in the last one.
function itemId(item, prefix, index) {
  const id = String(item?.id || "").trim();
  return id || `${prefix}-${index + 1}`;
}

function makeCollection(items, prefix) {
  const list = Array.isArray(items) ? items : [];
  const byId = new Map();
  list.forEach((item, index) => byId.set(itemId(item, prefix, index), item));
  return { list, byId };
}

function combinedTournaments(data) {
  const items = [];
  const indexById = new Map();
  (Array.isArray(data?.tournamentHistory) ? data.tournamentHistory : []).forEach((item, index) => {
    const id = itemId(item, "tournament", index);
    indexById.set(id, items.length);
    items.push(item);
  });
  if (data?.tournament) {
    const id = itemId(data.tournament, "tournament-active", 0);
    if (indexById.has(id)) {
      // A finished event's history entry also holds its awards and finish time.
      if (data.tournament.status !== "Completed") items[indexById.get(id)] = data.tournament;
    } else {
      items.push(data.tournament);
    }
  }
  return items;
}

export function capturePersistentSnapshot(backup) {
  const data = backup?.data || {};
  return {
    collections: {
      matches: makeCollection(data.matchHistory, "match"),
      teams: makeCollection(data.teamDatabase, "team"),
      players: makeCollection(data.playerDatabase, "player"),
      tournaments: makeCollection(combinedTournaments(data), "tournament"),
    },
    activeTournamentId: String(data.tournament?.id || "").trim(),
    activeTournament: data.tournament || null,
    activeTournamentMatch: data.activeTournamentMatch || null,
    extras: {
      testLab: data.testLab || null,
      seasonStore: data.seasonStore || null,
      botProfileStore: data.botProfileStore || null,
      powerRankingSnapshots: data.powerRankingSnapshots || [],
    },
  };
}

function diffCollection(previous, current, { forceUpsert = false, replace = false } = {}) {
  const upsert = [];
  const remove = [];
  const previousById = previous?.byId || new Map();

  current.byId.forEach((item, id) => {
    if (forceUpsert || replace || !previousById.has(id) || previousById.get(id) !== item) {
      upsert.push(item);
    }
  });

  if (!replace) {
    previousById.forEach((_item, id) => {
      if (!current.byId.has(id)) remove.push(id);
    });
  }

  return { upsert, delete: remove };
}

export function buildPersistentDelta(previousSnapshot, backup, {
  forceCollections = [],
  replaceCollections = [],
  forceExtras = false,
} = {}) {
  const previous = previousSnapshot || capturePersistentSnapshot({ data: {} });
  const current = capturePersistentSnapshot(backup);
  const forceSet = new Set(forceCollections);
  const replaceSet = new Set(replaceCollections);
  const collections = {};
  let hasChanges = false;

  for (const name of ["matches", "teams", "players", "tournaments"]) {
    const change = diffCollection(previous.collections[name], current.collections[name], {
      forceUpsert: forceSet.has(name),
      replace: replaceSet.has(name),
    });
    if (change.upsert.length || change.delete.length || replaceSet.has(name)) {
      collections[name] = change;
      hasChanges = true;
    }
  }

  const extras = {};
  for (const key of ["testLab", "seasonStore", "botProfileStore", "powerRankingSnapshots"]) {
    if (forceExtras || previous.extras[key] !== current.extras[key]) {
      extras[key] = current.extras[key];
      hasChanges = true;
    }
  }

  const activeTournamentChanged =
    previous.activeTournamentId !== current.activeTournamentId ||
    previous.activeTournament !== current.activeTournament;
  const activeTournamentMatchChanged =
    previous.activeTournamentMatch !== current.activeTournamentMatch;

  if (activeTournamentChanged || activeTournamentMatchChanged) hasChanges = true;

  return {
    currentSnapshot: current,
    hasChanges,
    activeTournamentChanged,
    data: {
      collections,
      replaceCollections: [...replaceSet],
      activeTournamentId: current.activeTournamentId || null,
      ...(activeTournamentMatchChanged || forceExtras
        ? { activeTournamentMatch: current.activeTournamentMatch }
        : {}),
      ...(Object.keys(extras).length ? { extras } : {}),
    },
  };
}
