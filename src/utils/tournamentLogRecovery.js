import { rankingTimestamp } from "./rankingTime.js";
import { parseCsgoLog } from "../../shared/statEngine/csgoLogParser.js";
import { projectCsgoSnapshotToMatch } from "../../shared/statEngine/matchProjection.js";
import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { calculateTeamElo, getUpsetLevelFromRatings } from "./teamElo.js";
import { resolveSeriesGameMatch } from "./seriesMatchResolver.js";

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

const MAP_IDENTITY_ALIASES = {
  cbble: "cobblestone",
  dustii: "dust2",
};

export function normalizeMapIdentity(value) {
  let text = String(value || "").normalize("NFKC").trim().toLowerCase();
  const technicalMatches = [...text.matchAll(/(?:^|[^a-z0-9])(?:mg_)?de_([a-z0-9_]+)/g)];

  if (technicalMatches.length > 0) {
    text = technicalMatches.at(-1)[1];
  } else {
    text = text
      .replace(/\.bsp$/i, "")
      .replace(/^.*[\\/]/, "")
      .replace(/^mg_/, "")
      .replace(/^de_/, "");
  }

  const identity = text.replace(/[^a-z0-9]+/g, "");
  return MAP_IDENTITY_ALIASES[identity] || identity;
}

function getCompletionDate(logText) {
  const gameOver = [...String(logText || "").matchAll(
    /L\s+(\d{2})\/(\d{2})\/(\d{4})\s+-\s+(\d{2}):(\d{2}):(\d{2}):\s+Game Over:/gi
  )].at(-1);

  if (!gameOver) return new Date();

  const [, month, day, year, hour, minute, second] = gameOver;
  const h=Number(hour),period=h>=12?'PM':'AM';
  const parsed = new Date(rankingTimestamp(`${month}/${day}/${year}, ${h%12||12}:${minute}:${second} ${period}`));

  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function findTeamInMatch(match, teamName) {
  return (match?.teams || []).find(
    (team) => normalize(team?.name) === normalize(teamName)
  );
}

function masterPlayerId(player) {
  return String(
    player?.masterPlayerId ||
    player?.id ||
    player?.name ||
    crypto.randomUUID()
  );
}

function cloneRosterFromExistingMatch(existingMatch, selectedSeries) {
  if (!existingMatch?.teams || !existingMatch?.players) return null;

  const team1Template = findTeamInMatch(existingMatch, selectedSeries?.team1?.name);
  const team2Template = findTeamInMatch(existingMatch, selectedSeries?.team2?.name);
  if (!team1Template || !team2Template) return null;

  const makePlayers = (teamTemplate, targetTeamId) =>
    existingMatch.players
      .filter((player) => player.teamId === teamTemplate.id)
      .map((player) => {
        const masterId = masterPlayerId(player);
        return {
          ...structuredClone(player),
          id: `${targetTeamId}-${masterId}`,
          masterPlayerId: masterId,
          teamId: targetTeamId,
          adr: 0,
          advancedStats: undefined,
        };
      });

  const team1Players = makePlayers(team1Template, "team-1");
  const team2Players = makePlayers(team2Template, "team-2");

  if (team1Players.length === 0 || team2Players.length === 0) return null;

  return {
    teams: [
      {
        ...structuredClone(team1Template),
        id: "team-1",
        name: selectedSeries.team1.name,
        databaseTeamId: selectedSeries.team1.id || team1Template.databaseTeamId,
      },
      {
        ...structuredClone(team2Template),
        id: "team-2",
        name: selectedSeries.team2.name,
        databaseTeamId: selectedSeries.team2.id || team2Template.databaseTeamId,
      },
    ],
    players: [...team1Players, ...team2Players],
  };
}

function rosterFromPlayerDatabase(playerDatabase, selectedSeries) {
  const makePlayers = (databaseTeamId, targetTeamId) =>
    (playerDatabase || [])
      .filter((player) => player.teamId === databaseTeamId)
      .map((player) => ({
        id: `${targetTeamId}-${player.id}`,
        masterPlayerId: player.id,
        name: player.name,
        teamId: targetTeamId,
        adr: 0,
      }));

  const team1Players = makePlayers(selectedSeries?.team1?.id, "team-1");
  const team2Players = makePlayers(selectedSeries?.team2?.id, "team-2");
  if (team1Players.length === 0 || team2Players.length === 0) return null;

  return {
    teams: [
      {
        id: "team-1",
        databaseTeamId: selectedSeries.team1.id,
        name: selectedSeries.team1.name,
      },
      {
        id: "team-2",
        databaseTeamId: selectedSeries.team2.id,
        name: selectedSeries.team2.name,
      },
    ],
    players: [...team1Players, ...team2Players],
  };
}

function getSeriesRoster(matchHistory, selectedSeries, playerDatabase) {
  const existing = (selectedSeries?.games || [])
    .map((game) => resolveSeriesGameMatch(matchHistory, selectedSeries, game))
    .find((savedMatch) => savedMatch?.match?.players?.length > 0);

  return (
    cloneRosterFromExistingMatch(existing?.match, selectedSeries) ||
    rosterFromPlayerDatabase(playerDatabase, selectedSeries)
  );
}

function getScore(rounds, teamId) {
  return (rounds || []).filter(
    (round) => round?.finalized !== false && round?.winnerTeamId === teamId
  ).length;
}

function getMvpName(match) {
  let mvpName = "";
  let highestRating = -Infinity;

  (match.players || []).forEach((player) => {
    const rawStats = calculatePlayerStats(match, player);
    const stats = finalizePlayerStats(rawStats, Number(player.adr) || 0, 1);
    const rating = stats.playerRating === "N/A" ? null : Number(stats.playerRating);
    if (rating !== null && rating > highestRating) {
      highestRating = rating;
      mvpName = player.name;
    }
  });

  return mvpName;
}

function getPreMatchElo(matchHistory, completionDate, team1Name, team2Name) {
  const cutoff = completionDate.getTime();
  const earlierMatches = (matchHistory || []).filter((savedMatch) => {
    const timestamp = rankingTimestamp(savedMatch?.completedAt || "");
    return Number.isFinite(timestamp) && timestamp < cutoff;
  });
  const rankings = calculateTeamElo(earlierMatches);
  const getElo = (teamName) =>
    rankings.find((team) => normalize(team.name) === normalize(teamName))?.elo ?? 50;

  return [getElo(team1Name), getElo(team2Name)];
}

export function reconstructTournamentMapFromLog({
  logText,
  fileName,
  selectedSeries,
  game,
  tournament,
  matchHistory,
  playerDatabase,
  tournamentRef,
  allowReplace = false,
}) {
  if (!selectedSeries?.team1 || !selectedSeries?.team2 || !game) {
    throw new Error("Tournament map information is incomplete.");
  }

  const existing = resolveSeriesGameMatch(matchHistory, selectedSeries, game);
  if (existing && !allowReplace) {
    return { completedMatch: existing, snapshot: null, alreadyRecovered: true };
  }

  const roster = getSeriesRoster(matchHistory, selectedSeries, playerDatabase);
  if (!roster || roster.players.length !== 10) {
    throw new Error(
      `Could not rebuild the 10-player roster for this series. Found ${roster?.players?.length || 0}/10 players.`
    );
  }

  const gameNumber = Number(game.gameNumber) || 1;
  const stageName =
    tournamentRef?.stageName ||
    selectedSeries.roundName ||
    selectedSeries.bracket ||
    "Tournament";

  const baseMatch = {
    matchName: [
      tournament?.name,
      stageName,
      `${selectedSeries.team1.name} vs ${selectedSeries.team2.name}`,
      `Map ${gameNumber}`,
    ].filter(Boolean).join(" - "),
    map: game.map || "",
    teams: roster.teams,
    players: roster.players,
    rounds: [],
  };

  const snapshot = parseCsgoLog(String(logText || ""), baseMatch, {completedRosterSegment:true});

  if (snapshot.diagnostics?.matchedPlayers !== roster.players.length) {
    const unknown = (snapshot.diagnostics?.unknownLogPlayers || []).join(", ");
    throw new Error(
      `This log does not match the saved series roster (${snapshot.diagnostics?.matchedPlayers || 0}/10 matched)` +
      (unknown ? `. Unknown names: ${unknown}` : ".")
    );
  }

  if (!snapshot.gameOver || snapshot.roundsCompleted <= 0) {
    throw new Error("This log does not contain a completed CS:GO match.");
  }

  const expectedMap = normalizeMapIdentity(game.map);
  const parsedMap = normalizeMapIdentity(snapshot.gameOverDetails?.map);
  if (expectedMap && parsedMap && expectedMap !== parsedMap) {
    throw new Error(
      `Wrong map log. Expected ${game.map}, but the log finished on ${snapshot.gameOverDetails?.map || "another map"}.`
    );
  }

  const projectedMatch = projectCsgoSnapshotToMatch(
    baseMatch,
    snapshot,
    fileName || "recovered.log"
  );
  projectedMatch.logTracking = {
    ...(projectedMatch.logTracking || {}),
    parserLocation: "manual-log-recovery",
    recoveredFromLog: true,
    recoveredAt: new Date().toISOString(),
  };

  const team1Score = getScore(projectedMatch.rounds, "team-1");
  const team2Score = getScore(projectedMatch.rounds, "team-2");
  const expectedTeam1Score = Number(game.team1Score) || 0;
  const expectedTeam2Score = Number(game.team2Score) || 0;

  if (!allowReplace && (team1Score !== expectedTeam1Score || team2Score !== expectedTeam2Score)) {
    throw new Error(
      `Score mismatch. Tournament expects ${expectedTeam1Score}-${expectedTeam2Score}, but this log parses as ${team1Score}-${team2Score}.`
    );
  }

  const winnerName = team1Score > team2Score
    ? selectedSeries.team1.name
    : team2Score > team1Score
      ? selectedSeries.team2.name
      : "Tie";

  if (!allowReplace && normalize(winnerName) !== normalize(game.winner)) {
    throw new Error(
      `Winner mismatch. Tournament expects ${game.winner}, but this log gives ${winnerName}.`
    );
  }

  const completionDate = getCompletionDate(logText);
  const [team1EloBefore, team2EloBefore] = getPreMatchElo(
    matchHistory,
    completionDate,
    selectedSeries.team1.name,
    selectedSeries.team2.name
  );
  const winnerElo = team1Score > team2Score ? team1EloBefore : team2EloBefore;
  const loserElo = team1Score > team2Score ? team2EloBefore : team1EloBefore;
  const isUpset = winnerElo < loserElo;
  const eloDifference = isUpset ? loserElo - winnerElo : 0;
  const completedMatchId = String(game.completedMatchId || "").trim() || crypto.randomUUID();

  const completedMatch = {
    id: completedMatchId,
    tournamentName: tournament?.name || null,
    tournamentId: tournament?.id || null,
    matchName: projectedMatch.matchName,
    map: game.map || projectedMatch.map,
    team1Name: selectedSeries.team1.name,
    team2Name: selectedSeries.team2.name,
    team1Score,
    team2Score,
    winnerName,
    mvpName: getMvpName(projectedMatch),
    completedAt: completionDate.toISOString(),
    team1EloBefore,
    team2EloBefore,
    isUpset,
    upsetLevel: isUpset ? getUpsetLevelFromRatings(winnerElo, loserElo) : null,
    eloDifference,
    tournamentRound: stageName,
    seriesBestOf: selectedSeries.bestOf || 3,
    tournamentMatch: {
      stageType: tournamentRef?.stageType || "bracket",
      stageName,
      roundIndex: tournamentRef?.roundIndex,
      groupIndex: tournamentRef?.groupIndex,
      groupId: tournamentRef?.group?.id,
      matchIndex: tournamentRef?.matchIndex,
      matchId: selectedSeries.id,
      seriesBestOf: selectedSeries.bestOf || 3,
      gameNumber,
      bracket: selectedSeries.bracket || tournamentRef?.round?.bracket || "Tournament",
      isChampionship: Boolean(selectedSeries.isChampionship),
    },
    recoveredFromLog: true,
    recoveryFileName: fileName || "",
    match: projectedMatch,
  };

  return { completedMatch, snapshot, alreadyRecovered: false };
}
