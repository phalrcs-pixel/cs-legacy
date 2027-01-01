import { auditSavedMatch, isQuarantinedMatch } from "./matchDataQuality.js";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "./playerStats.js";
import {
  DATA_FORMAT_VERSION,
  DATA_PACKAGE_KINDS,
  createPortableId,
} from "../../shared/dataContract.js";

export { DATA_FORMAT_VERSION };

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}

function makeId(prefix = "import") {
  return createPortableId(prefix);
}

function simpleHash(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function getMatchScores(match) {
  const teams = match?.teams || [];
  const team1Id = teams[0]?.id || "team-1";
  const team2Id = teams[1]?.id || "team-2";

  let team1Score = 0;
  let team2Score = 0;

  (match?.rounds || []).forEach((round) => {
    if (round?.winnerTeamId === team1Id) team1Score += 1;
    if (round?.winnerTeamId === team2Id) team2Score += 1;
  });

  return { team1Score, team2Score };
}

function getImportedMvp(match) {
  let best = null;

  (match?.players || []).forEach((player) => {
    const raw = calculatePlayerStats(match, player);
    const finalStats = finalizePlayerStats(
      raw,
      Number(player.adr) || 0,
      1
    );
    const rating = Number(finalStats.playerRating);

    if (!Number.isFinite(rating)) return;

    if (!best || rating > best.rating) {
      best = { name: player.name, rating };
    }
  });

  return best?.name || "";
}

export function matchFingerprint(savedMatch) {
  const match = savedMatch?.match || savedMatch;
  const { team1Score, team2Score } = {
    ...getMatchScores(match),
    team1Score:
      savedMatch?.team1Score ?? getMatchScores(match).team1Score,
    team2Score:
      savedMatch?.team2Score ?? getMatchScores(match).team2Score,
  };

  const killSignature = (match?.rounds || [])
    .map((round) =>
      (round?.killFeed || [])
        .map((kill) =>
          [
            normalize(kill.killerName),
            normalize(kill.victimName),
            normalize(kill.weapon),
          ].join(">")
        )
        .join(",")
    )
    .join("|");

  const signature = [
    normalize(savedMatch?.tournamentId),
    normalize(match?.matchName || savedMatch?.matchName),
    normalize(match?.map || savedMatch?.map),
    normalize(match?.teams?.[0]?.name || savedMatch?.team1Name),
    normalize(match?.teams?.[1]?.name || savedMatch?.team2Name),
    team1Score,
    team2Score,
    (match?.rounds || []).length,
    killSignature,
  ].join("::");

  return `match-${simpleHash(signature)}`;
}

export function normalizeImportedMatch(payload) {
  let wrapper = null;
  let match = null;

  if (
    [DATA_PACKAGE_KINDS.legacyMatch, DATA_PACKAGE_KINDS.match].includes(payload?.kind) &&
    Number(payload.version || 0) > DATA_FORMAT_VERSION
  ) {
    throw new Error(
      `This match export uses format v${payload.version}, but this app supports v${DATA_FORMAT_VERSION}.`
    );
  }

  if (payload?.kind === DATA_PACKAGE_KINDS.match && payload.match) {
    wrapper = {
      ...(payload.metadata || {}),
      id: payload.matchId || payload.metadata?.id,
    };
    match = payload.match;
  } else if (payload?.kind === DATA_PACKAGE_KINDS.legacyMatch && payload.match) {
    wrapper = payload.savedMatch || payload;
    match = payload.match;
  } else if (payload?.match?.teams && payload?.match?.players) {
    wrapper = payload;
    match = payload.match;
  } else if (payload?.teams && payload?.players && payload?.rounds) {
    match = payload;
    wrapper = {};
  }

  if (!match || !Array.isArray(match.teams) || match.teams.length < 2) {
    throw new Error("This file does not contain a valid CS Legacy match.");
  }

  if (!Array.isArray(match.players) || !Array.isArray(match.rounds)) {
    throw new Error("The match is missing players or rounds.");
  }

  if (match.testMode || match.ratingProtected || wrapper?.testMode || wrapper?.ratingProtected) {
    throw new Error(
      "Testing Lab matches are rating-safe and cannot be imported into competitive Match History. Restore them through a full backup instead."
    );
  }

  const clonedMatch = structuredClone(match);
  const derivedScores = getMatchScores(clonedMatch);
  const team1Score = Number(wrapper.team1Score ?? derivedScores.team1Score) || 0;
  const team2Score = Number(wrapper.team2Score ?? derivedScores.team2Score) || 0;
  const team1Name = clonedMatch.teams[0]?.name || wrapper.team1Name || "Team 1";
  const team2Name = clonedMatch.teams[1]?.name || wrapper.team2Name || "Team 2";

  let winnerName = wrapper.winnerName || "Tie";
  if (!wrapper.winnerName) {
    if (team1Score > team2Score) winnerName = team1Name;
    if (team2Score > team1Score) winnerName = team2Name;
  }

  const normalizedMatch = {
    ...structuredClone(wrapper),
    id: wrapper.id || payload?.matchId || makeId("match"),
    matchName: clonedMatch.matchName || wrapper.matchName || "Imported Match",
    map: clonedMatch.map || wrapper.map || "",
    team1Name,
    team2Name,
    team1Score,
    team2Score,
    winnerName,
    mvpName: wrapper.mvpName || getImportedMvp(clonedMatch),
    completedAt:
      wrapper.completedAt ||
      clonedMatch.completedAt ||
      new Date().toLocaleString(),
    importedAt: new Date().toISOString(),
    match: clonedMatch,
  };

  normalizedMatch.importFingerprint = matchFingerprint(normalizedMatch);
  return normalizedMatch;
}

export function mergeImportedMatches(existingMatches, incomingMatches) {
  const result = [...existingMatches];
  const ids = new Set(existingMatches.map((match) => match.id).filter(Boolean));
  const fingerprints = new Set(
    existingMatches.map((match) => match.importFingerprint || matchFingerprint(match))
  );

  let imported = 0;
  let skipped = 0;

  incomingMatches.forEach((candidate) => {
    const normalizedMatch = normalizeImportedMatch(candidate);
    const fingerprint = normalizedMatch.importFingerprint;

    if (ids.has(normalizedMatch.id) || fingerprints.has(fingerprint)) {
      skipped += 1;
      return;
    }

    result.unshift(normalizedMatch);
    ids.add(normalizedMatch.id);
    fingerprints.add(fingerprint);
    imported += 1;
  });

  return { matches: result, imported, skipped };
}

function tournamentFingerprint(tournament) {
  const series = (tournament?.rounds || [])
    .flatMap((round) => round?.matches || [])
    .map((match) => [
      normalize(match?.team1?.name),
      normalize(match?.team2?.name),
      normalize(match?.winner?.name),
      Number(match?.team1SeriesWins) || 0,
      Number(match?.team2SeriesWins) || 0,
    ].join(":"))
    .join("|");

  return `tournament-${simpleHash([
    normalize(tournament?.name),
    normalize(tournament?.champion?.name),
    tournament?.rounds?.length || 0,
    series,
  ].join("::"))}`;
}

export function createTournamentPackage(tournament, matchHistory) {
  if (!tournament) {
    throw new Error("Choose a tournament to export.");
  }

  return {
    kind: DATA_PACKAGE_KINDS.tournament,
    version: DATA_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    tournament: structuredClone(tournament),
    matches: structuredClone(
      (matchHistory || []).filter(
        (savedMatch) => savedMatch.tournamentId === tournament.id
      )
    ),
  };
}

export function normalizeTournamentPackage(payload) {
  if (payload?.kind === DATA_PACKAGE_KINDS.tournament && Number(payload.version || 0) > DATA_FORMAT_VERSION) {
    throw new Error(
      `This tournament export uses format v${payload.version}, but this app supports v${DATA_FORMAT_VERSION}.`
    );
  }

  const tournament = payload?.kind === DATA_PACKAGE_KINDS.tournament
    ? payload.tournament
    : payload?.tournament || payload;

  if (!tournament?.name || !Array.isArray(tournament?.rounds)) {
    throw new Error("This file does not contain a valid tournament.");
  }

  const normalizedTournament = {
    ...structuredClone(tournament),
    id: tournament.id || makeId("tournament"),
    importFingerprint:
      tournament.importFingerprint || tournamentFingerprint(tournament),
  };

  const matches = Array.isArray(payload?.matches) ? payload.matches : [];

  return { tournament: normalizedTournament, matches };
}

export function mergeImportedTournament({
  packagePayload,
  tournamentHistory,
  matchHistory,
}) {
  const { tournament, matches } = normalizeTournamentPackage(packagePayload);
  const existingTournament = (tournamentHistory || []).find(
    (item) =>
      item.id === tournament.id ||
      (item.importFingerprint || tournamentFingerprint(item)) ===
        tournament.importFingerprint
  );
  const duplicateTournament = Boolean(existingTournament);
  const targetTournamentId = existingTournament?.id || tournament.id;
  const targetTournamentName = existingTournament?.name || tournament.name;
  const reboundMatches = matches.map((savedMatch) => ({
    ...savedMatch,
    tournamentId: savedMatch.tournamentId ? targetTournamentId : savedMatch.tournamentId,
    tournamentName: savedMatch.tournamentName ? targetTournamentName : savedMatch.tournamentName,
  }));

  const mergedMatches = mergeImportedMatches(
    matchHistory || [],
    reboundMatches
  );

  return {
    tournamentHistory: duplicateTournament
      ? tournamentHistory
      : [tournament, ...(tournamentHistory || [])],
    matchHistory: mergedMatches.matches,
    tournamentImported: !duplicateTournament,
    matchesImported: mergedMatches.imported,
    matchesSkipped: mergedMatches.skipped,
  };
}

// For saving to the server. It must hold the page's own records: a save only sends the ones that are no longer
// the same object, so with copies it would send every map again.
export function createSyncBackup(data) {
  return { kind: DATA_PACKAGE_KINDS.backup, version: DATA_FORMAT_VERSION, exportedAt: new Date().toISOString(), data };
}

export function createFullBackup(data) {
  return {
    kind: DATA_PACKAGE_KINDS.backup,
    version: DATA_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    data: structuredClone(data),
  };
}

export function normalizeFullBackup(payload) {
  if (payload?.kind !== DATA_PACKAGE_KINDS.backup || !payload?.data) {
    throw new Error("This is not a CS Legacy full backup file.");
  }

  if (Number(payload.version || 0) > DATA_FORMAT_VERSION) {
    throw new Error(
      `This backup uses format v${payload.version}, but this app supports v${DATA_FORMAT_VERSION}.`
    );
  }

  const data = payload.data;

  return {
    currentMatch: data.currentMatch || null,
    matchHistory: Array.isArray(data.matchHistory) ? data.matchHistory : [],
    teamDatabase: Array.isArray(data.teamDatabase) ? data.teamDatabase : [],
    playerDatabase: Array.isArray(data.playerDatabase) ? data.playerDatabase : [],
    tournament: data.tournament || null,
    tournamentHistory: Array.isArray(data.tournamentHistory)
      ? data.tournamentHistory
      : [],
    activeTournamentMatch: data.activeTournamentMatch || null,
    testLab: data.testLab || { version: 1, activeSeries: null, seriesHistory: [] },
    seasonStore: data.seasonStore || { version: 22, activeSeasonId: null, seasons: [] },
    botProfileStore: data.botProfileStore || null,
    powerRankingSnapshots: Array.isArray(data.powerRankingSnapshots)
      ? data.powerRankingSnapshots
      : [],
  };
}

export function analyzeDataIntegrity({
  matchHistory = [],
  teamDatabase = [],
  playerDatabase = [],
  tournament = null,
  tournamentHistory = [],
}) {
  const warnings = [];
  const duplicateMatchIds = findDuplicates(matchHistory.map((item) => item.id));
  const duplicateMatchFingerprints = findDuplicates(
    matchHistory.map((item) => item.importFingerprint || matchFingerprint(item))
  );
  const duplicateTeamIds = findDuplicates(teamDatabase.map((item) => item.id));
  const duplicatePlayerIds = findDuplicates(playerDatabase.map((item) => item.id));
  const duplicateTournamentIds = findDuplicates(
    tournamentHistory.map((item) => item.id)
  );
  const duplicateTeamNames = findDuplicates(
    teamDatabase.map((item) => normalize(item.name)).filter(Boolean)
  );
  const duplicatePlayerNames = findDuplicates(
    playerDatabase.map((item) => normalize(item.name)).filter(Boolean)
  );

  if (duplicateMatchIds.length) {
    warnings.push(`${duplicateMatchIds.length} duplicate match ID(s)`);
  }
  if (duplicateMatchFingerprints.length) {
    warnings.push(`${duplicateMatchFingerprints.length} duplicate match fingerprint(s)`);
  }
  if (duplicateTeamIds.length || duplicateTeamNames.length) {
    warnings.push("Duplicate teams detected in the database");
  }
  if (duplicatePlayerIds.length || duplicatePlayerNames.length) {
    warnings.push("Duplicate players detected in the database");
  }
  if (duplicateTournamentIds.length) {
    warnings.push(`${duplicateTournamentIds.length} duplicate tournament ID(s)`);
  }

  const invalidMatches = matchHistory.filter((savedMatch) => {
    const match = savedMatch?.match;
    return (
      isQuarantinedMatch(savedMatch) || !auditSavedMatch(savedMatch).valid ||
      !savedMatch?.id ||
      !match ||
      !Array.isArray(match.teams) ||
      match.teams.length < 2 ||
      !Array.isArray(match.players) ||
      !Array.isArray(match.rounds)
    );
  });

  const scoreMismatches = matchHistory.filter((savedMatch) => {
    if (!savedMatch?.match) return false;
    const derived = getMatchScores(savedMatch.match);
    return (
      Number(savedMatch.team1Score ?? derived.team1Score) !== derived.team1Score ||
      Number(savedMatch.team2Score ?? derived.team2Score) !== derived.team2Score
    );
  });

  const missingAdvancedStats = matchHistory.filter((savedMatch) =>
    (savedMatch?.match?.players || []).some(
      (player) => !player?.advancedStats?.source
    )
  );

  const knownTournamentIds = new Set(
    [tournament, ...(tournamentHistory || [])]
      .map((item) => item?.id)
      .filter(Boolean)
  );

  const orphanTournamentMatches = matchHistory.filter(
    (savedMatch) =>
      savedMatch?.tournamentId &&
      !knownTournamentIds.has(savedMatch.tournamentId)
  );

  if (invalidMatches.length) {
    warnings.push(`${invalidMatches.length} invalid/incomplete saved match(es)`);
  }
  if (scoreMismatches.length) {
    warnings.push(`${scoreMismatches.length} saved score mismatch(es)`);
  }
  if (orphanTournamentMatches.length) {
    warnings.push(
      `${orphanTournamentMatches.length} tournament match(es) reference a tournament not in history`
    );
  }

  return {
    matches: matchHistory.length,
    validMatches: matchHistory.length - invalidMatches.length,
    legacyMatches: missingAdvancedStats.length,
    scoreMismatches: scoreMismatches.length,
    teams: teamDatabase.length,
    players: playerDatabase.length,
    tournaments: tournamentHistory.length,
    duplicateMatchIds: duplicateMatchIds.length,
    duplicateMatchFingerprints: duplicateMatchFingerprints.length,
    duplicateTeamIds: duplicateTeamIds.length,
    duplicatePlayerIds: duplicatePlayerIds.length,
    duplicateTeamNames: duplicateTeamNames.length,
    duplicatePlayerNames: duplicatePlayerNames.length,
    duplicateTournamentIds: duplicateTournamentIds.length,
    orphanTournamentMatches: orphanTournamentMatches.length,
    warnings,
  };
}

function findDuplicates(values) {
  const seen = new Set();
  const duplicates = new Set();

  values.filter(Boolean).forEach((value) => {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  });

  return [...duplicates];
}
