export const DATA_FORMAT_VERSION = 1;

export const DATA_PACKAGE_KINDS = Object.freeze({
  match: "cs-match-tracker-match",
  legacyMatch: "cs-legacy-match",
  tournament: "cs-legacy-tournament",
  backup: "cs-legacy-backup",
});

export function createPortableId(prefix = "item") {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createMatchPackage(match, metadata = {}) {
  const matchId = metadata.id || match?.matchId || createPortableId("match");
  const cleanMetadata = { ...metadata };
  delete cleanMetadata.id;

  return {
    kind: DATA_PACKAGE_KINDS.match,
    version: DATA_FORMAT_VERSION,
    matchId,
    exportedAt: new Date().toISOString(),
    metadata: {
      source: metadata.source || "cs-match-tracker",
      ...cleanMetadata,
    },
    match: structuredClone(match),
  };
}
