import { TOURNAMENT_AWARD_VERSION, tournamentAwardVersion } from "../src/utils/tournamentAwardRules.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TrackerDatabase } from "./database.js";
import { ROSTER_PROFILE_MARKER } from "../src/utils/rosterProfileRelease.js";
import { LAST_CHANCE_ID, LAST_CHANCE_SWAP_MARKER } from "./migrations/lastChanceTeamSwap.js";
import { createBackendServer } from "./httpApi.js";
import { BackupManager } from "./backupManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const defaultStaticDir = path.join(projectRoot, "dist");

const isHosted = Boolean(process.env.PORT || process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
const host = String(
  process.env.CSMT_BACKEND_HOST || (isHosted ? "0.0.0.0" : "127.0.0.1")
);
const port = Number(process.env.PORT || process.env.CSMT_BACKEND_PORT || 4180);
const syncToken = String(process.env.CSMT_SYNC_TOKEN || "").trim();
const adminPassword = String(process.env.CSMT_ADMIN_PASSWORD || "");
const adminSessionSecret = String(process.env.CSMT_ADMIN_SESSION_SECRET || "").trim();
const staticDir = String(
  process.env.CSMT_STATIC_DIR || (fs.existsSync(defaultStaticDir) ? defaultStaticDir : "")
).trim();
const publicSiteUrl = String(
  process.env.PUBLIC_SITE_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "")
).replace(/\/$/, "");

let database;
try {
  database = new TrackerDatabase();
} catch (error) {
  console.error("\nCould not start the CS Match Tracker database.");
  console.error(error?.message || error);
  console.error("\nThe built-in SQLite backend requires a recent Node 22+ release.\n");
  process.exit(1);
}

const backupManager = new BackupManager({
  database,
  directory: path.join(path.dirname(database.databasePath), "backups"),
});

// Recovery gets first access to every legacy backup before the tiered
// retention policy prunes redundant snapshots. This preserves the best
// possible chance of repairing an already-missing historical tournament map.
let startupRecoverySnapshots = backupManager.readBackupPayloads({ limit: 1000 });
const startupBackupRecovery = database.recoverMissingTournamentMatchesFromBackups(
  startupRecoverySnapshots
);
const startupLiveRecovery = database.recoverMissingTournamentMatchesFromLiveSessions();
const startupFutureTournamentRecovery = database.recoverActiveTournamentFromFutureEventSessions(
  startupRecoverySnapshots
);
const startupDuplicateResumeRepair = database.repairDuplicateResumedTournamentMaps();
const startupDuplicateArchiveRepair = database.repairDuplicateArchivedMatchFingerprints();

const qualityBackup = backupManager.createBackup("before-data-quality-repair");
if (!qualityBackup.ok) throw new Error(`Cannot back up before data repair: ${qualityBackup.error}`);
if (database.hasYearTeamNames()) {
  // The backup above has the old names. If this fails nothing is changed, and pages still show the new ones.
  try { console.log("Teams of today renamed without a year:", JSON.stringify(database.renameYearTeams())); }
  catch (error) { console.error("Team names were left as they are:", error.message); }
}
const qualityRepair=database.repairMatchDataQuality(startupRecoverySnapshots);
console.log("Match data quality audit:",qualityRepair);
const startupReferenceRepair = database.repairLegacyStateReferences();
if (startupReferenceRepair.repairedMatches || startupReferenceRepair.clearedCurrentMatch) {
  console.log("Reconciled legacy references and completed current-match state:", startupReferenceRepair);
}
// Preserve the original awards before the one-time policy migration.
if (!database.getMeta("restoredOriginalSeasonOne26125", false) || database.getTournaments().some(t => t.status === "Completed" && t.awardPolicy?.version !== tournamentAwardVersion(t))) {
  const snapshot = backupManager.createBackup(`before-award-policy-v${TOURNAMENT_AWARD_VERSION}`);
  if (!snapshot.ok) throw new Error(`Cannot back up before award migration: ${snapshot.error}`);
}
if (database.restoreOriginalSeasonOne(startupRecoverySnapshots)) console.log("Restored original frozen Season 1 snapshot.");
const awardRepair = database.repairTournamentAwards();
if (awardRepair.tournaments || awardRepair.seasons) console.log("Updated tournament and season awards:", awardRepair);
const progressRepair = database.repairTournamentProgress();
if (progressRepair.matches || progressRepair.tournaments) console.log("Tournament progress repair:", progressRepair);
if (!database.getMeta('seasonTwoStats261220', null) && database.getCollection('teams').length) {
  const snapshot = backupManager.createBackup('before-season-two-stats-v26.12.20');
  if (!snapshot.ok) throw new Error('Cannot back up before the Season 2 recalculation.');
  // A failed recalculation rolls back and must not keep the site offline.
  try { console.log('Season 2 stats recalculation:', database.recalculateSeasonTwoStatsOnce()); }
  catch (error) { console.error('Season 2 recalculation was left unapplied:', error.message); }
}
if (!database.getMeta('seasonTwoRating261223', null) && database.getCollection('teams').length) {
  const snapshot = backupManager.createBackup('before-season-two-rating-v26.12.23');
  if (!snapshot.ok) throw new Error('Cannot back up before the Season 2 rating update.');
  try { console.log('Season 2 rating update:', database.applySeasonTwoRatingOnce()); }
  catch (error) { console.error('Season 2 rating update was left unapplied:', error.message); }
}
if (!database.getMeta('seasonTwoSidesAndTrades261231', null) && database.getCollection('teams').length) {
  const snapshot = backupManager.createBackup('before-season-two-sides-v26.12.31');
  if (!snapshot.ok) throw new Error('Cannot back up before the Season 2 side repair.');
  try { console.log('Season 2 side and trade repair:', JSON.stringify(database.correctSeasonTwoSidesOnce())); }
  catch (error) { console.error('Season 2 side and trade repair was left unapplied:', error.message); }
}
const rankingRepair=database.repairRankingPolicy();
console.log("Ranking policy migration:", rankingRepair);
if (database.hasShrunkSnapshots()) {
  const snapshot = backupManager.createBackup('before-shrunk-rankings-repair');
  if (!snapshot.ok) throw new Error('Cannot back up before the Power Rankings repair.');
  try { console.log('Power Rankings with missing teams repaired:', JSON.stringify(database.repairShrunkSnapshots())); }
  catch (error) { console.error('Power Rankings with missing teams were left as they are:', error.message); }
}
if (!database.getMeta('powerSnapshotLastMap261225', null) && database.getCollection('teams').length) {
  const snapshot = backupManager.createBackup('before-power-rankings-v26.12.25');
  if (!snapshot.ok) throw new Error('Cannot back up before the Power Rankings repair.');
  try { console.log('Power Rankings repair:', JSON.stringify(database.repairPowerSnapshotsOnce())); }
  catch (error) { console.error('Power Rankings repair was left unapplied:', error.message); }
}
if(!database.getMeta('seasonTwoWorlds261211',null) && database.getMeta('extraBackupData',{})?.seasonStore?.futureTournaments?.some(e=>e.id==='ff191f12-0a93-4392-b2f9-f0f4c8dbdd2e')){
  const snapshot=backupManager.createBackup('before-season-two-worlds');
  if(!snapshot.ok)throw new Error('Cannot create a safety backup before Worlds setup.');
  try{console.log('Season 2 Worlds setup:',database.createSeasonTwoWorldsOnce());}
  catch(error){console.error('Worlds setup was left unapplied:',error.message);}
}
if (!database.getMeta(ROSTER_PROFILE_MARKER, null) && database.getCollection('teams').length) {
  const snapshot = backupManager.createBackup('before-roster-profile-v27.1.3');
  if (!snapshot.ok) throw new Error('Cannot back up before roster/profile update.');
  // A failed update rolls back and must not keep the site offline.
  try { console.log('Roster and bot-profile release:', database.applyRosterProfileReleaseOnce()); }
  catch (error) { console.error('Roster and bot-profile release was left unapplied:', error.message); }
}
if (!database.getMeta(LAST_CHANCE_SWAP_MARKER, null) && database.getTournaments({ activeOnly: true })[0]?.id === LAST_CHANCE_ID) {
  const snapshot = backupManager.createBackup('before-last-chance-team-swap');
  if (!snapshot.ok) throw new Error('Cannot back up before the Last Chance team swap.');
  try { console.log('Last Chance team swap:', JSON.stringify(database.swapLastChanceTeamOnce())); }
  catch (error) { console.error('Last Chance team swap was left unapplied:', error.message); }
}
if (!database.getMeta('botCalibrationRecovery261213', null) && database.getMeta('extraBackupData', {})?.botProfileStore) {
  const snapshot=backupManager.createBackup('before-calibration-recovery-v26.12.13');
  if(!snapshot.ok)throw new Error('Cannot back up before calibration recovery.');
  console.log('Per-player calibration recovery:',database.recoverBotCalibrationOnce(startupRecoverySnapshots));
}
startupRecoverySnapshots = null; // Free the backup copies; the server no longer needs them.
console.log('Raw log archive:',database.seedRawLogArchives());
backupManager.start();
const startupStorageMaintenance = database.runStorageMaintenance({ keepRecentSessions: 12 });
const startupRecovered =
  startupDuplicateResumeRepair.totalRepaired +
  startupDuplicateArchiveRepair.totalRepaired +
  startupBackupRecovery.totalRepaired +
  startupLiveRecovery.totalRepaired +
  startupFutureTournamentRecovery.totalRepaired;
if (startupDuplicateResumeRepair.repaired > 0) {
  console.log(`Repaired ${startupDuplicateResumeRepair.repaired} duplicate resumed tournament map(s).`);
}
if (startupDuplicateArchiveRepair.repaired > 0) {
  console.log(`Removed ${startupDuplicateArchiveRepair.repaired} stale duplicate backend match archive(s).`);
}
if (startupBackupRecovery.recovered > 0) {
  console.log(`Recovered ${startupBackupRecovery.recovered} missing tournament match record(s) from automatic backup files.`);
}
if (startupLiveRecovery.totalRepaired > 0) {
  console.log(`Recovered/relinked ${startupLiveRecovery.totalRepaired} missing tournament match record(s) from durable live sessions.`);
}
if (startupFutureTournamentRecovery.recovered > 0) {
  console.log(`Recovered active tournament ${startupFutureTournamentRecovery.toTournamentName} from future-event and live-session evidence.`);
}
if (startupRecovered > 0) {
  database.bumpStateRevision();
  backupManager.requestBackup("match-recovery");
}
if (startupStorageMaintenance.liveSessions.deletedCount > 0) {
  console.log(`Storage maintenance removed ${startupStorageMaintenance.liveSessions.deletedCount} redundant live session(s).`);
}
if (startupStorageMaintenance.checkpoint?.ok) {
  console.log("SQLite WAL checkpoint completed.");
}

const api = createBackendServer({
  database,
  backupManager,
  host,
  port,
  syncToken,
  staticDir,
  publicSiteUrl,
  adminPassword,
  adminSessionSecret,
  secureCookies: isHosted,
});
await api.listen();

const stats = database.getStats();
console.log("\nCS Match Tracker Backend");
console.log(`API:      http://${host}:${port}/api/v1`);
console.log(`Database: ${stats.databasePath}`);
console.log(`Matches:  ${stats.matches}`);
console.log(`Writes:   ${syncToken ? "token protected" : "sync token missing"}`);
console.log(`Admin:    ${adminPassword ? "password protected" : "not configured"}`);
if (isHosted && adminPassword && !adminSessionSecret) {
  console.warn("Warning: CSMT_ADMIN_SESSION_SECRET is not set. Admin sessions will be invalidated whenever the server restarts.");
}
if (staticDir) console.log(`Website:  ${staticDir}`);
if (publicSiteUrl) console.log(`Public:   ${publicSiteUrl}`);
console.log("Press Ctrl+C to stop.\n");

const stopCheckpoints = database.checkpointInBackground();

async function shutdown() {
  await api.close();
  backupManager.stop();
  await stopCheckpoints();
  database.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
