// Locate verified pre-migration data in the server's own backups. No backup data is embedded in source.
import { createHash } from 'node:crypto';
export const ORIGINAL_SEASON_ONE_ID = 'd4dbf5b7-46f1-4089-9395-49264d6d95fb';
export const ORIGINAL_SEASON_ONE_DIGEST = 'a98f613f2e81d56790b2887e75a4accf36d897c303cd4d69792e446bfcff5332';
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
}
export function seasonDigest(season) { return createHash('sha256').update(JSON.stringify(stable(season))).digest('hex'); }
export function findOriginalSeasonOne(backups = [], expectedDigest = ORIGINAL_SEASON_ONE_DIGEST) {
  for (const backup of backups) {
    const payload = backup?.payload || backup;
    const season = payload?.data?.seasonStore?.seasons?.find(s => s.id === ORIGINAL_SEASON_ONE_ID && s.status === 'Completed');
    if (season && seasonDigest(season) === expectedDigest) return structuredClone(season);
  }
  return null;
}
