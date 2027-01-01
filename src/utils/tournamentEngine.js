import { rankingTimestamp } from "./rankingTime.js";
import { defaultTournamentRewards } from "./tournamentRewards.js";
import { isSwiss, swissDone, swissOrder, swissPairings, swissRecords, swissRoundStarted, swissState, swissTarget } from "./swissStage.js";
const DEFAULT_BEST_OF = 3;

export function normalizeBestOf(value, fallback = DEFAULT_BEST_OF) {
  const numeric = Number(value);
  if (![1, 3, 5, 7].includes(numeric)) return fallback;
  return numeric;
}

export function winsNeeded(bestOf) {
  return Math.floor(normalizeBestOf(bestOf) / 2) + 1;
}

function createSeriesMatch({
  id,
  team1 = null,
  team2 = null,
  team1Source = null,
  team2Source = null,
  bestOf = DEFAULT_BEST_OF,
  bracket = "Playoffs",
  isChampionship = false,
  label = "",
  gslStage = "",
}) {
  return {
    id,
    team1,
    team2,
    team1Source,
    team2Source,
    winner: null,
    team1SeriesWins: 0,
    team2SeriesWins: 0,
    games: [],
    veto: null,
    bestOf: normalizeBestOf(bestOf),
    bracket,
    isChampionship,
    label,
    gslStage,
    status: team1 && team2 ? "Pending" : "Waiting",
  };
}

export function getSeedOrder(teamCount) {
  if (teamCount < 2 || (teamCount & (teamCount - 1)) !== 0) {
    throw new Error("Tournament size must be a power of two.");
  }

  let order = [1, 2];
  let size = 2;

  while (size < teamCount) {
    const nextSize = size * 2;
    const next = [];

    order.forEach((seed) => {
      next.push(seed, nextSize + 1 - seed);
    });

    order = next;
    size = nextSize;
  }

  return order;
}

function firstRoundName(teamCount) {
  if (teamCount === 2) return "Final";
  if (teamCount === 4) return "Semifinals";
  if (teamCount === 8) return "Quarterfinals";
  return `Round of ${teamCount}`;
}

function roundNameForEntrants(entrants) {
  return firstRoundName(entrants);
}

function bestOfForEntrants(entrants, settings) {
  if (entrants === 2) return normalizeBestOf(settings.finalBestOf, 5);
  if (entrants === 4) return normalizeBestOf(settings.semifinalBestOf, 3);
  if (entrants === 8) return normalizeBestOf(settings.quarterfinalBestOf, 3);
  return normalizeBestOf(settings.earlyBestOf, 3);
}

export function seedTeams(selectedTeams, mode, eloByTeam = {}) {
  const withElo = selectedTeams.map((team, originalIndex) => {
    const key = String(team.name || "").trim().toLowerCase();
    return {
      ...team,
      originalIndex,
      elo: eloByTeam[key] ?? team.elo ?? 50,
    };
  });

  let ordered = [...withElo];

  if (mode === "elo" || mode === "rating-pots") {
    ordered.sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name));
  } else if (mode === "random") {
    for (let index = ordered.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [ordered[index], ordered[swapIndex]] = [ordered[swapIndex], ordered[index]];
    }
  } else {
    ordered.sort((a, b) => a.originalIndex - b.originalIndex);
  }

  return ordered.map(({ originalIndex, ...team }, index) => ({
    ...team,
    seed: index + 1,
  }));
}

function buildSingleEliminationRounds(seededTeams, settings, bracket = "Playoffs", idPrefix = "playoff") {
  const teamCount = seededTeams.length;
  const seedOrder = getSeedOrder(teamCount);
  const teamBySeed = new Map(seededTeams.map((team) => [team.seed, team]));
  const rounds = [];

  let entrants = teamCount;
  let matchCount = teamCount / 2;
  let roundNumber = 1;
  let previousMatches = null;

  while (matchCount >= 1) {
    const matches = [];
    const name = roundNameForEntrants(entrants);
    const bestOf = bestOfForEntrants(entrants, settings);

    for (let index = 0; index < matchCount; index += 1) {
      const id = `${idPrefix}-round-${roundNumber}-match-${index}`;

      if (roundNumber === 1) {
        const seed1 = seedOrder[index * 2];
        const seed2 = seedOrder[index * 2 + 1];
        matches.push(createSeriesMatch({
          id,
          team1: teamBySeed.get(seed1) || null,
          team2: teamBySeed.get(seed2) || null,
          bestOf,
          bracket,
          isChampionship: matchCount === 1,
        }));
      } else {
        matches.push(createSeriesMatch({
          id,
          team1Source: { type: "match", matchId: previousMatches[index * 2].id, outcome: "winner" },
          team2Source: { type: "match", matchId: previousMatches[index * 2 + 1].id, outcome: "winner" },
          bestOf,
          bracket,
          isChampionship: matchCount === 1,
        }));
      }
    }

    rounds.push({
      id: `${idPrefix}-round-${roundNumber}`,
      name,
      bracket,
      bestOf,
      matches,
    });

    previousMatches = matches;
    entrants /= 2;
    matchCount /= 2;
    roundNumber += 1;
  }

  return rounds;
}

function buildDoubleEliminationRounds(seededTeams, settings) {
  const teamCount = seededTeams.length;
  const seedOrder = getSeedOrder(teamCount);
  const teamBySeed = new Map(seededTeams.map((team) => [team.seed, team]));
  const winnersRounds = [];
  const losersRounds = [];
  const winnersDepth = Math.log2(teamCount);

  let previousWinners = null;

  for (let roundIndex = 0; roundIndex < winnersDepth; roundIndex += 1) {
    const entrants = teamCount / (2 ** roundIndex);
    const matchCount = entrants / 2;
    const matches = [];
    const name = matchCount === 1 ? "Winners Final" : `Winners ${roundNameForEntrants(entrants)}`;
    const bestOf = matchCount === 1
      ? normalizeBestOf(settings.semifinalBestOf, 3)
      : bestOfForEntrants(entrants, settings);

    for (let index = 0; index < matchCount; index += 1) {
      if (roundIndex === 0) {
        matches.push(createSeriesMatch({
          id: `winners-round-1-match-${index}`,
          team1: teamBySeed.get(seedOrder[index * 2]) || null,
          team2: teamBySeed.get(seedOrder[index * 2 + 1]) || null,
          bestOf,
          bracket: "Winners",
        }));
      } else {
        matches.push(createSeriesMatch({
          id: `winners-round-${roundIndex + 1}-match-${index}`,
          team1Source: { type: "match", matchId: previousWinners[index * 2].id, outcome: "winner" },
          team2Source: { type: "match", matchId: previousWinners[index * 2 + 1].id, outcome: "winner" },
          bestOf,
          bracket: "Winners",
        }));
      }
    }

    winnersRounds.push({
      id: `winners-round-${roundIndex + 1}`,
      name,
      bracket: "Winners",
      bestOf,
      matches,
    });
    previousWinners = matches;
  }

  if (teamCount === 2) {
    const grandFinal = {
      id: "grand-final-round",
      name: "Grand Final",
      bracket: "Grand Final",
      bestOf: normalizeBestOf(settings.grandFinalBestOf ?? settings.finalBestOf, 5),
      matches: [createSeriesMatch({
        id: "grand-final-match-0",
        team1Source: { type: "match", matchId: winnersRounds[0].matches[0].id, outcome: "winner" },
        team2Source: { type: "match", matchId: winnersRounds[0].matches[0].id, outcome: "loser" },
        bestOf: normalizeBestOf(settings.grandFinalBestOf ?? settings.finalBestOf, 5),
        bracket: "Grand Final",
        isChampionship: true,
      })],
    };
    return [...winnersRounds, grandFinal];
  }

  let losersRoundNumber = 1;
  const firstWinnersMatches = winnersRounds[0].matches;
  let previousLosers = [];

  for (let index = 0; index < firstWinnersMatches.length / 2; index += 1) {
    previousLosers.push(createSeriesMatch({
      id: `losers-round-${losersRoundNumber}-match-${index}`,
      team1Source: { type: "match", matchId: firstWinnersMatches[index * 2].id, outcome: "loser" },
      team2Source: { type: "match", matchId: firstWinnersMatches[index * 2 + 1].id, outcome: "loser" },
      bestOf: normalizeBestOf(settings.losersBestOf, 3),
      bracket: "Losers",
    }));
  }

  losersRounds.push({
    id: `losers-round-${losersRoundNumber}`,
    name: `Losers Round ${losersRoundNumber}`,
    bracket: "Losers",
    bestOf: normalizeBestOf(settings.losersBestOf, 3),
    matches: previousLosers,
  });

  for (let winnersRoundIndex = 1; winnersRoundIndex < winnersRounds.length; winnersRoundIndex += 1) {
    losersRoundNumber += 1;
    const winnersRoundMatches = winnersRounds[winnersRoundIndex].matches;
    const crossMatches = winnersRoundMatches.map((winnerMatch, index) => {
      const previousIndex = previousLosers.length > 1
        ? previousLosers.length - 1 - index
        : index;
      return createSeriesMatch({
        id: `losers-round-${losersRoundNumber}-match-${index}`,
        team1Source: { type: "match", matchId: previousLosers[previousIndex].id, outcome: "winner" },
        team2Source: { type: "match", matchId: winnerMatch.id, outcome: "loser" },
        bestOf: normalizeBestOf(settings.losersBestOf, 3),
        bracket: "Losers",
      });
    });

    losersRounds.push({
      id: `losers-round-${losersRoundNumber}`,
      name: winnersRoundIndex === winnersRounds.length - 1 ? "Losers Final" : `Losers Round ${losersRoundNumber}`,
      bracket: "Losers",
      bestOf: normalizeBestOf(settings.losersBestOf, 3),
      matches: crossMatches,
    });
    previousLosers = crossMatches;

    if (winnersRoundIndex < winnersRounds.length - 1 && previousLosers.length > 1) {
      losersRoundNumber += 1;
      const reduced = [];
      for (let index = 0; index < previousLosers.length / 2; index += 1) {
        reduced.push(createSeriesMatch({
          id: `losers-round-${losersRoundNumber}-match-${index}`,
          team1Source: { type: "match", matchId: previousLosers[index * 2].id, outcome: "winner" },
          team2Source: { type: "match", matchId: previousLosers[index * 2 + 1].id, outcome: "winner" },
          bestOf: normalizeBestOf(settings.losersBestOf, 3),
          bracket: "Losers",
        }));
      }
      losersRounds.push({
        id: `losers-round-${losersRoundNumber}`,
        name: `Losers Round ${losersRoundNumber}`,
        bracket: "Losers",
        bestOf: normalizeBestOf(settings.losersBestOf, 3),
        matches: reduced,
      });
      previousLosers = reduced;
    }
  }

  const winnersFinal = winnersRounds[winnersRounds.length - 1].matches[0];
  const losersFinal = losersRounds[losersRounds.length - 1].matches[0];
  const grandFinalBestOf = normalizeBestOf(settings.grandFinalBestOf ?? settings.finalBestOf, 5);
  const grandFinal = {
    id: "grand-final-round",
    name: "Grand Final",
    bracket: "Grand Final",
    bestOf: grandFinalBestOf,
    matches: [createSeriesMatch({
      id: "grand-final-match-0",
      team1Source: { type: "match", matchId: winnersFinal.id, outcome: "winner" },
      team2Source: { type: "match", matchId: losersFinal.id, outcome: "winner" },
      bestOf: grandFinalBestOf,
      bracket: "Grand Final",
      isChampionship: true,
    })],
  };

  // Keep winner/loser rounds in separate contiguous sections for a clean UI.
  return [...winnersRounds, ...losersRounds, grandFinal];
}

function snakeGroups(seededTeams, groupCount) {
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    id: `group-${index}`,
    name: `Group ${String.fromCharCode(65 + index)}`,
    teams: [],
    matches: [],
  }));

  seededTeams.forEach((team, index) => {
    const row = Math.floor(index / groupCount);
    const column = index % groupCount;
    const groupIndex = row % 2 === 0 ? column : groupCount - 1 - column;
    groups[groupIndex].teams.push(team);
  });

  return groups;
}

function assignedGroups(seededTeams, groupCount, manualGroupIds) {
  const teamById = new Map(seededTeams.map((team) => [String(team.id), team]));
  const flattenedIds = (manualGroupIds || []).flat().map(String);
  const valid = Array.isArray(manualGroupIds) &&
    manualGroupIds.length === groupCount &&
    flattenedIds.length === seededTeams.length &&
    new Set(flattenedIds).size === seededTeams.length &&
    flattenedIds.every((id) => teamById.has(id));

  if (!valid) return null;

  return manualGroupIds.map((teamIds, index) => ({
    id: `group-${index}`,
    name: `Group ${String.fromCharCode(65 + index)}`,
    teams: teamIds.map((id) => teamById.get(String(id))),
    matches: [],
    manualOrder: true,
  }));
}

function createGroups(seededTeams, groupCount, settings) {
  return assignedGroups(seededTeams, groupCount, settings.manualGroupIds) ||
    snakeGroups(seededTeams, groupCount);
}

function buildRoundRobinGroupStage(seededTeams, settings) {
  const requestedGroupSize = Number(settings.groupSize) || 4;
  const groupSize = requestedGroupSize === 8 ? 8 : 4;
  const groupCount = seededTeams.length / groupSize;
  const groups = createGroups(seededTeams, groupCount, settings);
  const bestOf = normalizeBestOf(settings.groupBestOf, 1);

  groups.forEach((group, groupIndex) => {
    const matches = [];
    for (let first = 0; first < group.teams.length; first += 1) {
      for (let second = first + 1; second < group.teams.length; second += 1) {
        matches.push(createSeriesMatch({
          id: `group-${groupIndex}-match-${matches.length}`,
          team1: group.teams[first],
          team2: group.teams[second],
          bestOf,
          bracket: group.name,
          label: `Round Robin Match ${matches.length + 1}`,
        }));
      }
    }
    group.matches = matches;
  });

  return {
    format: "Round Robin",
    groupSize,
    advancePerGroup: Math.min(Number(settings.advancePerGroup) || 2, groupSize - 1),
    bestOf,
    groups,
  };
}

function buildGslGroupStage(seededTeams, settings) {
  const groupSize = 4;
  const groupCount = seededTeams.length / groupSize;
  const groups = createGroups(seededTeams, groupCount, settings);
  const openingBestOf = normalizeBestOf(settings.groupOpeningBestOf, 1);
  const winnersBestOf = normalizeBestOf(settings.groupWinnersBestOf, 1);
  const eliminationBestOf = normalizeBestOf(settings.groupEliminationBestOf, 3);
  const deciderBestOf = normalizeBestOf(settings.groupDeciderBestOf, 3);

  groups.forEach((group, groupIndex) => {
    const ordered = group.manualOrder
      ? [...group.teams]
      : [...group.teams].sort((left, right) => left.seed - right.seed);
    const opening1Id = `group-${groupIndex}-match-0`;
    const opening2Id = `group-${groupIndex}-match-1`;
    const winnersId = `group-${groupIndex}-match-2`;
    const eliminationId = `group-${groupIndex}-match-3`;

    group.format = "GSL";
    group.matches = [
      createSeriesMatch({
        id: opening1Id,
        team1: ordered[0],
        team2: ordered[3],
        bestOf: openingBestOf,
        bracket: group.name,
        label: "Opening Match 1",
        gslStage: "opening",
      }),
      createSeriesMatch({
        id: opening2Id,
        team1: ordered[1],
        team2: ordered[2],
        bestOf: openingBestOf,
        bracket: group.name,
        label: "Opening Match 2",
        gslStage: "opening",
      }),
      createSeriesMatch({
        id: winnersId,
        team1Source: { type: "match", matchId: opening1Id, outcome: "winner" },
        team2Source: { type: "match", matchId: opening2Id, outcome: "winner" },
        bestOf: winnersBestOf,
        bracket: group.name,
        label: "Winners Match",
        gslStage: "winners",
      }),
      createSeriesMatch({
        id: eliminationId,
        team1Source: { type: "match", matchId: opening1Id, outcome: "loser" },
        team2Source: { type: "match", matchId: opening2Id, outcome: "loser" },
        bestOf: eliminationBestOf,
        bracket: group.name,
        label: "Elimination Match",
        gslStage: "elimination",
      }),
      createSeriesMatch({
        id: `group-${groupIndex}-match-4`,
        team1Source: { type: "match", matchId: winnersId, outcome: "loser" },
        team2Source: { type: "match", matchId: eliminationId, outcome: "winner" },
        bestOf: deciderBestOf,
        bracket: group.name,
        label: "Decider Match",
        gslStage: "decider",
      }),
    ];
  });

  return {
    format: "GSL",
    groupSize,
    advancePerGroup: 2,
    bestOf: null,
    groups,
  };
}

// Its rounds are added by syncSwissStage.
function buildSwissStage(seededTeams, settings) {
  return {
    format: "Swiss",
    advancePerGroup: seededTeams.length / 2,
    bestOf: null,
    groups: [{ id: "swiss", name: "Swiss stage", format: "Swiss", target: swissTarget(seededTeams.length), bestOf: settings.swissBestOf, decidingBestOf: settings.swissDecidingBestOf, teams: seededTeams, matches: [] }],
  };
}

// Adds the next round once the last one is decided, and redraws a round that has not started when an earlier result was corrected.
function syncSwissStage(tournament) {
  if (!isSwiss(tournament.groupStage)) return false;
  let changed = false;
  for (const group of tournament.groupStage.groups) {
    for (let round = 1; round < group.target * 2; round += 1) {
      const before = group.matches.filter((match) => match.swissRound < round);
      const current = group.matches.filter((match) => match.swissRound === round);
      if (swissRoundStarted(current)) continue;
      const pairs = before.every((match) => match.status === "Completed") ? swissPairings(group, round) : [];
      if (pairs.length === current.length && pairs.every((pair, index) => pair.team1.id === current[index].team1?.id && pair.team2.id === current[index].team2?.id)) {
        if (!pairs.length) break;
        continue;
      }
      group.matches = [...before, ...pairs.map((pair, index) => ({
        ...createSeriesMatch({
          id: `swiss-round-${round}-match-${index}`, team1: pair.team1, team2: pair.team2,
          bestOf: pair.deciding ? group.decidingBestOf : group.bestOf, bracket: group.name, label: `Round ${round} Match ${index + 1}`,
        }),
        swissRound: round, swissRecord: pair.record,
      }))];
      changed = true;
    }
  }
  return changed;
}

function buildGroupStage(seededTeams, settings) {
  if (settings.groupFormat === "gsl") {
    return buildGslGroupStage(seededTeams, settings);
  }
  return buildRoundRobinGroupStage(seededTeams, settings);
}

function buildGroupPlayoffRounds(groupStage, settings) {
  const qualifierCount = groupStage.groups.length * groupStage.advancePerGroup;
  const placeholderTeams = Array.from({ length: qualifierCount }, (_, index) => ({
    id: `qualifier-${index + 1}`,
    name: `Qualifier ${index + 1}`,
    seed: index + 1,
    placeholder: true,
  }));
  const doubleElimination = settings.playoffFormat === "double-elimination";
  const rounds = doubleElimination
    ? buildDoubleEliminationRounds(placeholderTeams, settings)
    : buildSingleEliminationRounds(placeholderTeams, settings, "Playoffs", "group-playoff");
  const openingRound = rounds.find((round) =>
    (round.matches || []).some((match) => match.team1?.placeholder || match.team2?.placeholder)
  );

  // Replace first-round placeholders with qualifier sources so the bracket fills automatically.
  (openingRound?.matches || []).forEach((match) => {
    match.team1Source = { type: "groupQualifier", seed: match.team1.seed };
    match.team2Source = { type: "groupQualifier", seed: match.team2.seed };
    match.team1 = null;
    match.team2 = null;
    match.status = "Waiting";
  });

  return rounds;
}

export function createTournamentStructure({
  id,
  name,
  seededTeams,
  format = "single-elimination",
  seedingMode = "elo",
  settings = {},
  tier = "B",
  createdAt,
  rewardDefinition = null,
}) {
  const normalizedSettings = {
    earlyBestOf: normalizeBestOf(settings.earlyBestOf, 3),
    quarterfinalBestOf: normalizeBestOf(settings.quarterfinalBestOf, 3),
    semifinalBestOf: normalizeBestOf(settings.semifinalBestOf, 3),
    finalBestOf: normalizeBestOf(settings.finalBestOf, 5),
    losersBestOf: normalizeBestOf(settings.losersBestOf, 3),
    grandFinalBestOf: normalizeBestOf(settings.grandFinalBestOf, 5),
    groupBestOf: normalizeBestOf(settings.groupBestOf, 1),
    groupOpeningBestOf: normalizeBestOf(settings.groupOpeningBestOf, 1),
    groupWinnersBestOf: normalizeBestOf(settings.groupWinnersBestOf, 1),
    groupEliminationBestOf: normalizeBestOf(settings.groupEliminationBestOf, 3),
    groupDeciderBestOf: normalizeBestOf(settings.groupDeciderBestOf, 3),
    swissBestOf: normalizeBestOf(settings.swissBestOf, 1),
    swissDecidingBestOf: normalizeBestOf(settings.swissDecidingBestOf, 3),
    groupFormat: settings.groupFormat === "gsl" ? "gsl" : "round-robin",
    playoffFormat: settings.playoffFormat === "double-elimination" ? "double-elimination" : "single-elimination",
    groupSize: Number(settings.groupSize) === 8 ? 8 : 4,
    advancePerGroup: Number(settings.advancePerGroup) || 2,
    manualGroupIds: Array.isArray(settings.manualGroupIds)
      ? settings.manualGroupIds.map((group) => [...group])
      : null,
  };

  let rounds = [];
  let groupStage = null;

  if (format === "double-elimination") {
    rounds = buildDoubleEliminationRounds(seededTeams, normalizedSettings);
  } else if (format === "groups-playoffs" || format === "swiss") {
    groupStage = (format === "swiss" ? buildSwissStage : buildGroupStage)(seededTeams, normalizedSettings);
    rounds = buildGroupPlayoffRounds(groupStage, normalizedSettings);
  } else {
    rounds = buildSingleEliminationRounds(seededTeams, normalizedSettings, "Playoffs", "playoff");
  }

  const tournament = {
    version: 19,
    id,
    name,
    format,
    seedingMode,
    tier,
    teamCount: seededTeams.length,
    teams: seededTeams,
    settings: normalizedSettings,
    groupStage,
    rounds,
    champion: null,
    status: "In Progress",
    createdAt,
    rewardDefinition: { ...(rewardDefinition || defaultTournamentRewards(tier)), frozen: true, frozenAt: createdAt || new Date().toISOString() },
  };

  return resolveTournamentParticipants(tournament);
}

function getAllRoundMatches(tournament) {
  return (tournament.rounds || []).flatMap((round) => round.matches || []);
}

function getCompletedMatchById(tournament, matchId) {
  const groupMatches = (tournament.groupStage?.groups || []).flatMap((group) => group.matches || []);
  return [...groupMatches, ...getAllRoundMatches(tournament)].find((match) => match.id === matchId) || null;
}

export function getGroupStandings(group) {
  const rows = (group.teams || []).map((team) => ({
    team,
    played: 0,
    wins: 0,
    losses: 0,
    mapsWon: 0,
    mapsLost: 0,
    roundsWon: 0,
    roundsLost: 0,
  }));
  const rowById = new Map(rows.map((row) => [row.team.id, row]));

  (group.matches || []).forEach((match) => {
    if (match.status !== "Completed" || !match.team1 || !match.team2) return;
    const team1 = rowById.get(match.team1.id);
    const team2 = rowById.get(match.team2.id);
    if (!team1 || !team2) return;

    team1.played += 1;
    team2.played += 1;
    team1.mapsWon += Number(match.team1SeriesWins) || 0;
    team1.mapsLost += Number(match.team2SeriesWins) || 0;
    team2.mapsWon += Number(match.team2SeriesWins) || 0;
    team2.mapsLost += Number(match.team1SeriesWins) || 0;

    (match.games || []).forEach((game) => {
      team1.roundsWon += Number(game.team1Score) || 0;
      team1.roundsLost += Number(game.team2Score) || 0;
      team2.roundsWon += Number(game.team2Score) || 0;
      team2.roundsLost += Number(game.team1Score) || 0;
    });

    if (match.winner?.id === match.team1.id) {
      team1.wins += 1;
      team2.losses += 1;
    } else if (match.winner?.id === match.team2.id) {
      team2.wins += 1;
      team1.losses += 1;
    }
  });

  const completedGroupMatches = (group.matches || []).filter((match) =>
    match.status === "Completed" && match.team1 && match.team2 && match.winner
  );

  const headToHeadWinner = (teamA, teamB) => {
    const direct = completedGroupMatches.find((match) =>
      (match.team1?.id === teamA.id && match.team2?.id === teamB.id) ||
      (match.team1?.id === teamB.id && match.team2?.id === teamA.id)
    );
    return direct?.winner?.id || null;
  };

  const mapDiff = (row) => row.mapsWon - row.mapsLost;
  const roundDiff = (row) => row.roundsWon - row.roundsLost;

  const fallbackSort = (a, b) => {
    if (mapDiff(b) !== mapDiff(a)) return mapDiff(b) - mapDiff(a);
    if (roundDiff(b) !== roundDiff(a)) return roundDiff(b) - roundDiff(a);
    if ((b.team.elo || 0) !== (a.team.elo || 0)) return (b.team.elo || 0) - (a.team.elo || 0);
    return a.team.name.localeCompare(b.team.name);
  };

  const splitByValue = (tiedRows, getValue) => {
    const buckets = new Map();
    tiedRows.forEach((row) => {
      const value = getValue(row);
      if (!buckets.has(value)) buckets.set(value, []);
      buckets.get(value).push(row);
    });
    return [...buckets.entries()].sort((a, b) => b[0] - a[0]);
  };

  const resolveTie = (tiedRows) => {
    if (tiedRows.length <= 1) return tiedRows;

    // A two-team tie is decided by the direct series before differentials.
    if (tiedRows.length === 2) {
      const [a, b] = tiedRows;
      const headWinner = headToHeadWinner(a.team, b.team);
      if (headWinner === a.team.id) return [a, b];
      if (headWinner === b.team.id) return [b, a];
      return [...tiedRows].sort(fallbackSort);
    }

    // For 3+ tied teams, compare only the head-to-head record inside the tied set.
    // This avoids a non-transitive pairwise comparator (A beat B, B beat C, C beat A).
    const tiedIds = new Set(tiedRows.map((row) => row.team.id));
    const miniWins = new Map(tiedRows.map((row) => [row.team.id, 0]));
    completedGroupMatches.forEach((match) => {
      if (!tiedIds.has(match.team1.id) || !tiedIds.has(match.team2.id)) return;
      if (tiedIds.has(match.winner.id)) {
        miniWins.set(match.winner.id, (miniWins.get(match.winner.id) || 0) + 1);
      }
    });

    const headToHeadBuckets = splitByValue(tiedRows, (row) => miniWins.get(row.team.id) || 0);
    if (headToHeadBuckets.length > 1) {
      // Once head-to-head separates part of the tie, restart the tie procedure for
      // any teams that remain level inside each resulting bucket.
      return headToHeadBuckets.flatMap(([, bucket]) => resolveTie(bucket));
    }

    // Circular/equal multi-team head-to-head: continue with the published overall
    // tiebreakers instead of letting pairwise sort order choose a qualifier.
    const mapBuckets = splitByValue(tiedRows, mapDiff);
    if (mapBuckets.length > 1) {
      return mapBuckets.flatMap(([, bucket]) => {
        if (bucket.length <= 1) return bucket;
        const roundBuckets = splitByValue(bucket, roundDiff);
        return roundBuckets.flatMap(([, roundBucket]) =>
          [...roundBucket].sort((a, b) => {
            if ((b.team.elo || 0) !== (a.team.elo || 0)) return (b.team.elo || 0) - (a.team.elo || 0);
            return a.team.name.localeCompare(b.team.name);
          })
        );
      });
    }

    const roundBuckets = splitByValue(tiedRows, roundDiff);
    if (roundBuckets.length > 1) {
      return roundBuckets.flatMap(([, bucket]) =>
        [...bucket].sort((a, b) => {
          if ((b.team.elo || 0) !== (a.team.elo || 0)) return (b.team.elo || 0) - (a.team.elo || 0);
          return a.team.name.localeCompare(b.team.name);
        })
      );
    }

    return [...tiedRows].sort((a, b) => {
      if ((b.team.elo || 0) !== (a.team.elo || 0)) return (b.team.elo || 0) - (a.team.elo || 0);
      return a.team.name.localeCompare(b.team.name);
    });
  };

  const rowsByWins = splitByValue(rows, (row) => row.wins);
  const sortedRows = rowsByWins.flatMap(([, tiedRows]) => resolveTie(tiedRows));
  rows.splice(0, rows.length, ...sortedRows);

  const standardSort = (a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    const resolved = resolveTie([a, b]);
    return resolved[0] === a ? -1 : 1;
  };

  if (isSwiss(group)) {
    const records = swissRecords(group);
    rows.forEach((row) => Object.assign(row, { opponentScore: records.get(row.team.id).opponentScore, state: swissState(row, group.target) }));
    rows.sort(swissOrder);
  }

  if (group.format === "GSL") {
    const winnersMatch = (group.matches || []).find((match) => match.gslStage === "winners");
    const deciderMatch = (group.matches || []).find((match) => match.gslStage === "decider");
    const placedIds = [winnersMatch?.winner?.id, deciderMatch?.winner?.id].filter(Boolean);
    rows.sort((left, right) => {
      const leftPlacement = placedIds.indexOf(left.team.id);
      const rightPlacement = placedIds.indexOf(right.team.id);
      if (leftPlacement >= 0 || rightPlacement >= 0) {
        if (leftPlacement < 0) return 1;
        if (rightPlacement < 0) return -1;
        return leftPlacement - rightPlacement;
      }
      return standardSort(left, right);
    });
  }

  return rows.map((row, index) => ({
    ...row,
    rank: index + 1,
    mapDiff: row.mapsWon - row.mapsLost,
    roundDiff: row.roundsWon - row.roundsLost,
  }));
}

function groupStageComplete(tournament) {
  const groups = tournament.groupStage?.groups || [];
  return groups.length > 0 && groups.every((group) => (!isSwiss(group) || swissDone(group)) &&
    (group.matches || []).every((match) => match.status === "Completed")
  );
}

function groupQualifiers(tournament) {
  if (!groupStageComplete(tournament)) return [];
  const advance = tournament.groupStage?.advancePerGroup || 2;
  const byRank = [];

  for (let rank = 0; rank < advance; rank += 1) {
    (tournament.groupStage?.groups || []).forEach((group) => {
      const row = getGroupStandings(group)[rank];
      if (row?.team) byRank.push(row.team);
    });
  }

  return byRank.map((team, index) => ({ ...team, qualifierSeed: index + 1 }));
}

function resolveSource(tournament, source) {
  if (!source) return null;

  if (source.type === "match") {
    const sourceMatch = getCompletedMatchById(tournament, source.matchId);
    if (!sourceMatch || sourceMatch.status !== "Completed" || !sourceMatch.winner) return null;
    if (source.outcome === "winner") return sourceMatch.winner;
    const loser = sourceMatch.winner.id === sourceMatch.team1?.id ? sourceMatch.team2 : sourceMatch.team1;
    return loser || null;
  }

  if (source.type === "groupQualifier") {
    const qualifiers = groupQualifiers(tournament);
    return qualifiers.find((team) => team.qualifierSeed === Number(source.seed)) || null;
  }

  return null;
}

export function resolveTournamentParticipants(inputTournament) {
  if (!inputTournament) return null;
  const tournament = structuredClone(inputTournament);
  let changed = true;
  let safety = 0;

  while (changed && safety < 20) {
    changed = syncSwissStage(tournament);
    safety += 1;

    const sourceLinkedMatches = [
      ...(tournament.groupStage?.groups || []).flatMap((group) => group.matches || []),
      ...(tournament.rounds || []).flatMap((round) => round.matches || []),
    ];

    sourceLinkedMatches.forEach((match) => {
        const canRefreshParticipant = match.status !== "Completed" && !(match.games || []).length;
        if (match.team1Source && canRefreshParticipant) {
          const resolved = resolveSource(tournament, match.team1Source);
          if ((resolved?.id || null) !== (match.team1?.id || null)) {
            match.team1 = resolved;
            changed = true;
          }
        }
        if (match.team2Source && canRefreshParticipant) {
          const resolved = resolveSource(tournament, match.team2Source);
          if ((resolved?.id || null) !== (match.team2?.id || null)) {
            match.team2 = resolved;
            changed = true;
          }
        }
        if (!match.winner) {
          const nextStatus = match.team1 && match.team2
            ? (match.games?.length ? "In Progress" : "Pending")
            : "Waiting";
          if (match.status !== nextStatus) {
            match.status = nextStatus;
            changed = true;
          }
        }
    });
  }

  return tournament;
}

export function getTournamentSeries(tournament, ref = {}) {
  if (!tournament) return null;

  if (ref.stageType === "group" || ref.groupId || ref.groupIndex !== undefined) {
    const groups = tournament.groupStage?.groups || [];
    const group = ref.groupId
      ? groups.find((candidate) => candidate.id === ref.groupId)
      : groups[Number(ref.groupIndex)];
    if (!group) return null;
    const series = ref.matchId
      ? group.matches.find((match) => match.id === ref.matchId)
      : group.matches[Number(ref.matchIndex)];
    if (!series) return null;
    return {
      series,
      stageType: "group",
      stageName: series.label ? `${group.name} · ${series.label}` : group.name,
      group,
      groupIndex: groups.indexOf(group),
      matchIndex: group.matches.indexOf(series),
    };
  }

  const rounds = tournament.rounds || [];
  let round = null;
  let series = null;

  if (ref.matchId) {
    for (const candidateRound of rounds) {
      const found = (candidateRound.matches || []).find((match) => match.id === ref.matchId);
      if (found) {
        round = candidateRound;
        series = found;
        break;
      }
    }
  } else if (ref.roundIndex !== undefined) {
    round = rounds[Number(ref.roundIndex)];
    series = round?.matches?.[Number(ref.matchIndex)];
  }

  if (!round || !series) return null;
  return {
    series,
    stageType: "bracket",
    stageName: round.name,
    round,
    roundIndex: rounds.indexOf(round),
    matchIndex: round.matches.indexOf(series),
  };
}

export function applyCompletedMapToTournament(inputTournament, ref, result) {
  let tournament = structuredClone(inputTournament);
  const located = getTournamentSeries(tournament, ref);
  if (!located) return tournament;
  const series = located.series;

  // v21.3 safety: stable tournament IDs are not enough on their own. A stale
  // browser link must never let unrelated teams count as the next map. When
  // the caller provides team identity, require the exact series pairing.
  const normalize = (value) => String(value || "").trim().toLowerCase();
  const resultTeam1Id = String(result?.team1Id || "").trim();
  const resultTeam2Id = String(result?.team2Id || "").trim();
  const expectedTeam1Id = String(series?.team1?.id || "").trim();
  const expectedTeam2Id = String(series?.team2?.id || "").trim();

  if (resultTeam1Id && expectedTeam1Id && resultTeam1Id !== expectedTeam1Id) {
    return tournament;
  }
  if (resultTeam2Id && expectedTeam2Id && resultTeam2Id !== expectedTeam2Id) {
    return tournament;
  }
  if (result?.team1Name && series?.team1?.name && normalize(result.team1Name) !== normalize(series.team1.name)) {
    return tournament;
  }
  if (result?.team2Name && series?.team2?.name && normalize(result.team2Name) !== normalize(series.team2.name)) {
    return tournament;
  }

  const expectedGameNumber = (series.games || []).length + 1;
  if (result?.gameNumber && Number(result.gameNumber) !== expectedGameNumber) {
    return tournament;
  }

  if ((series.games || []).some((game) => game.completedMatchId === result.completedMatchId)) {
    return tournament;
  }

  series.games = series.games || [];
  series.games.push({
    gameNumber: result.gameNumber ?? series.games.length + 1,
    map: result.mapName,
    team1Score: result.team1Score,
    team2Score: result.team2Score,
    winner: result.winnerName,
    completedMatchId: result.completedMatchId,
  });

  if (result.team1Score > result.team2Score) series.team1SeriesWins += 1;
  else if (result.team2Score > result.team1Score) series.team2SeriesWins += 1;

  const requiredWins = winsNeeded(series.bestOf || 3);
  const team1Won = series.team1SeriesWins >= requiredWins;
  const team2Won = series.team2SeriesWins >= requiredWins;

  if (!team1Won && !team2Won) {
    series.status = "In Progress";
    return tournament;
  }

  series.winner = team1Won ? series.team1 : series.team2;
  series.status = "Completed";

  if (series.isChampionship) {
    tournament.champion = series.winner;
    tournament.status = "Completed";
  } else {
    tournament.status = "In Progress";
  }

  tournament = resolveTournamentParticipants(tournament);
  return tournament;
}

export function tournamentFormatLabel(format) {
  if (format === "double-elimination") return "Double Elimination";
  if (format === "groups-playoffs") return "Groups + Playoffs";
  if (format === "swiss") return "Swiss + Playoffs";
  return "Single Elimination";
}

function getChampionshipWinner(tournament) {
  const finals = (tournament?.rounds || []).flatMap((round) => round.matches || [])
    .filter((series) => series.isChampionship);
  const decided = finals.find((series) => series.status === "Completed" && series.winner?.name);
  return decided?.winner || null;
}

export function reconcileTournamentFromMatchHistory(inputTournament, matchHistory = []) {
  let tournament = inputTournament;
  let repaired = 0;
  const links = [];
  // Finishing one round reveals the pairings of the next, so keep going until
  // a pass finds nothing new.
  for (let pass = 0; tournament && pass < 24; pass += 1) {
    const result = reconcileTournamentPass(tournament, matchHistory);
    if (!result.repaired) break;
    tournament = result.tournament;
    repaired += result.repaired;
    links.push(...result.links);
  }
  if (tournament && tournament.status !== "Completed") {
    const champion = getChampionshipWinner(tournament);
    if (champion) {
      tournament = { ...tournament, champion, status: "Completed" };
      repaired += 1;
    }
  }
  return { tournament, repaired, links };
}

function reconcileTournamentPass(inputTournament, matchHistory = []) {
  if (!inputTournament) return { tournament: inputTournament, repaired: 0, links: [] };
  let tournament = structuredClone(inputTournament);
  let repaired = 0;
  const links = [];
  const normalize = (value) => String(value || "").trim().toLowerCase().replace(/[·\-]+/g, " ").replace(/\s+/g, " ");
  const usedMatchIds = new Set();
  const refs = [
    ...(tournament.groupStage?.groups || []).flatMap((group, groupIndex) =>
      (group.matches || []).map((series, matchIndex) => ({
        series,
        stageName: series.label ? `${group.name} · ${series.label}` : group.name,
        groupIndex,
        matchIndex,
      }))
    ),
    ...(tournament.rounds || []).flatMap((round, roundIndex) =>
      (round.matches || []).map((series, matchIndex) => ({
        series,
        stageName: round.name,
        roundIndex,
        matchIndex,
      }))
    ),
  ];
  refs.forEach(({ series }) => (series.games || []).forEach((game) => {
    if (game.completedMatchId) usedMatchIds.add(String(game.completedMatchId));
  }));

  for (const ref of refs) {
    const series = ref.series;
    if (!series?.team1?.name || !series?.team2?.name) continue;
    const team1 = normalize(series.team1.name);
    const team2 = normalize(series.team2.name);
    const stage = normalize(ref.stageName);
    const requiredWins = winsNeeded(series.bestOf || 3);
    const sanitizedGames = [];
    const seenResults = new Set();
    let sanitizedTeam1Wins = 0;
    let sanitizedTeam2Wins = 0;
    for (const game of [...(series.games || [])].sort((a, b) => Number(a.gameNumber) - Number(b.gameNumber))) {
      if (sanitizedTeam1Wins >= requiredWins || sanitizedTeam2Wins >= requiredWins) break;
      const resultKey = [normalize(game.map), Number(game.team1Score) || 0, Number(game.team2Score) || 0].join("|");
      if (seenResults.has(resultKey)) continue;
      seenResults.add(resultKey);
      sanitizedGames.push(game);
      if (Number(game.team1Score) > Number(game.team2Score)) sanitizedTeam1Wins += 1;
      else if (Number(game.team2Score) > Number(game.team1Score)) sanitizedTeam2Wins += 1;
    }
    let seriesChanged = sanitizedGames.length !== (series.games || []).length;
    if (seriesChanged) {
      series.games = sanitizedGames;
      repaired += 1;
    }
    const existingIds = new Set((series.games || []).map((game) => String(game.completedMatchId || "")));
    const candidates = (matchHistory || []).filter((savedMatch) => {
      if (!savedMatch?.id || existingIds.has(String(savedMatch.id)) || usedMatchIds.has(String(savedMatch.id))) return false;
      const savedMatchName = normalize(savedMatch.matchName || savedMatch.match?.matchName);
      const nameCarriesTournamentContext = Boolean(
        savedMatchName &&
        normalize(tournament.name) &&
        stage &&
        savedMatchName.includes(normalize(tournament.name)) &&
        savedMatchName.includes(stage)
      );
      const sameTournamentId = Boolean(
        savedMatch.tournamentId && tournament.id && String(savedMatch.tournamentId) === String(tournament.id)
      );
      const sameTournamentName = Boolean(
        normalize(savedMatch.tournamentName) && normalize(savedMatch.tournamentName) === normalize(tournament.name)
      );
      if (!sameTournamentId && !sameTournamentName && !nameCarriesTournamentContext) return false;
      const savedTeam1 = normalize(savedMatch.team1Name || savedMatch.match?.teams?.[0]?.name);
      const savedTeam2 = normalize(savedMatch.team2Name || savedMatch.match?.teams?.[1]?.name);
      const teamsMatch = (savedTeam1 === team1 && savedTeam2 === team2) || (savedTeam1 === team2 && savedTeam2 === team1);
      if (!teamsMatch) return false;
      const savedStage = normalize(savedMatch.tournamentRound || savedMatch.tournamentMatch?.stageName);
      const sameSeriesId = String(savedMatch.tournamentMatch?.matchId || "") === String(series.id || "");
      return sameSeriesId || (stage && savedStage && stage === savedStage) || nameCarriesTournamentContext;
    }).sort((a, b) => {
      const gameOrder = (Number(a.tournamentMatch?.gameNumber) || 999) - (Number(b.tournamentMatch?.gameNumber) || 999);
      return gameOrder || (rankingTimestamp(a.completedAt) || 0) - (rankingTimestamp(b.completedAt) || 0);
    });

    for (const savedMatch of candidates) {
      if (sanitizedTeam1Wins >= requiredWins || sanitizedTeam2Wins >= requiredWins) break;
      const savedTeam1 = normalize(savedMatch.team1Name || savedMatch.match?.teams?.[0]?.name);
      const direct = savedTeam1 === team1;
      const raw1 = Number(savedMatch.team1Score) || 0;
      const raw2 = Number(savedMatch.team2Score) || 0;
      const team1Score = direct ? raw1 : raw2;
      const team2Score = direct ? raw2 : raw1;
      if (team1Score === team2Score) continue;
      const resultKey = [normalize(savedMatch.map || savedMatch.match?.map), team1Score, team2Score].join("|");
      if (seenResults.has(resultKey)) continue;
      const usedNumbers = new Set((series.games || []).map((game) => Number(game.gameNumber)));
      const requested = Number(savedMatch.tournamentMatch?.gameNumber);
      const gameNumber = Number.isFinite(requested) && requested > 0 && !usedNumbers.has(requested)
        ? requested
        : Math.max(0, ...usedNumbers) + 1;
      series.games = [...(series.games || []), {
        gameNumber,
        map: savedMatch.map || savedMatch.match?.map || "Unknown Map",
        team1Score,
        team2Score,
        winner: team1Score > team2Score ? series.team1.name : series.team2.name,
        completedMatchId: savedMatch.id,
      }].sort((a, b) => Number(a.gameNumber) - Number(b.gameNumber));
      usedMatchIds.add(String(savedMatch.id));
      seenResults.add(resultKey);
      if (team1Score > team2Score) sanitizedTeam1Wins += 1;
      else sanitizedTeam2Wins += 1;
      links.push({
        savedMatchId: String(savedMatch.id),
        seriesId: series.id,
        gameNumber,
        bestOf: Number(series.bestOf || 3),
        stageName: ref.stageName,
      });
      repaired += 1;
      seriesChanged = true;
    }
    if (seriesChanged) {
      series.team1SeriesWins = (series.games || []).filter((game) => normalize(game.winner) === team1).length;
      series.team2SeriesWins = (series.games || []).filter((game) => normalize(game.winner) === team2).length;
      if (series.team1SeriesWins >= requiredWins || series.team2SeriesWins >= requiredWins) {
        series.winner = series.team1SeriesWins >= requiredWins ? series.team1 : series.team2;
        series.status = "Completed";
      } else {
        series.winner = null;
        series.status = series.games.length ? "In Progress" : "Pending";
      }
    }
  }
  tournament = resolveTournamentParticipants(tournament);
  return { tournament, repaired, links };
}
