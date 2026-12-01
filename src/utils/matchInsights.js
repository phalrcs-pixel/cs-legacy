import { buildPlayerStatsForSide, getCorrectedWinnerSide } from "./sideStats.js";

export function getWinnerSide(round) {
  return (
    round?.winnerSide ||
    round?.teamSides?.[round?.winnerTeamId] ||
    ""
  );
}

export function getWinReasonLabel(reason) {
  switch (reason) {
    case "bomb_defused":
      return "Bomb defused";
    case "bomb_exploded":
      return "Bomb exploded";
    case "elimination":
      return "Elimination";
    case "time":
      return "Time expired";
    case "round_win":
      return "Round win";
    default:
      return "Unknown";
  }
}

export function getWinReasonIcon(reason) {
  switch (reason) {
    case "bomb_defused":
      return "DEF";
    case "bomb_exploded":
      return "BOMB";
    case "elimination":
      return "ELIM";
    case "time":
      return "TIME";
    default:
      return "WIN";
  }
}

export function getPhaseMetadata(rounds = []) {
  return rounds.map((round, index) => {
    const roundNumber = Number(round?.number) || index + 1;
    let marker = "";
    let isPistol = roundNumber === 1;

    // Regulation halftime occurs AFTER round 15, so round 16 is the
    // second-half pistol. Older parsed matches can contain an early side
    // switch on R15 because Source logs the switch after Round_End. Do not
    // infer regulation halftime from that stale metadata.
    if (roundNumber === 16) {
      marker = "HALFTIME";
      isPistol = true;
    } else if (roundNumber >= 34 && (roundNumber - 34) % 3 === 0) {
      const overtimeHalf = Math.floor((roundNumber - 31) / 3);
      marker = `OVERTIME ${Math.floor(overtimeHalf / 2) + 1} SIDE SWITCH`;
    } else if (roundNumber === 31) {
      marker = "OVERTIME";
    }

    return { marker, isPistol };
  });
}

export function getRoundFilters(rounds = []) {
  const phase = getPhaseMetadata(rounds);

  return rounds.map((round, index) => ({
    ...round,
    phaseMarker: phase[index]?.marker || "",
    isPistol: Boolean(phase[index]?.isPistol),
    hasClutch: Boolean(round?.clutch?.won),
    hasMultiKill: (round?.multiKills || []).some(
      (multiKill) => Number(multiKill.kills) >= 3
    ),
  }));
}

export function getClutchBreakdown(player) {
  const result = {
    1: { attempts: 0, wins: 0 },
    2: { attempts: 0, wins: 0 },
    3: { attempts: 0, wins: 0 },
    4: { attempts: 0, wins: 0 },
    5: { attempts: 0, wins: 0 },
  };

  (player?.advancedStats?.clutchDetails || []).forEach((detail) => {
    const opponents = Math.min(5, Math.max(1, Number(detail.opponents) || 1));
    result[opponents].attempts += 1;

    if (detail.won) {
      result[opponents].wins += 1;
    }
  });

  return result;
}

function getFinalCumulativeStats(match, playerId) {
  for (let index = (match.rounds || []).length - 1; index >= 0; index -= 1) {
    const stats = match.rounds[index]?.playerStats?.[playerId];

    if (stats) {
      return {
        kills: Number(stats.kills) || 0,
        assists: Number(stats.assists) || 0,
        deaths: Number(stats.deaths) || 0,
      };
    }
  }

  return { kills: 0, assists: 0, deaths: 0 };
}

export function getTeamComparison(match) {
  const phaseMetadata = getPhaseMetadata(match.rounds || []);

  return (match.teams || []).map((team) => {
    const players = (match.players || []).filter(
      (player) => player.teamId === team.id
    );

    const playerStats = players.map((player) => ({
      player,
      cumulative: getFinalCumulativeStats(match, player.id),
      advanced: player.advancedStats || {},
      ctStats: buildPlayerStatsForSide(match, player, "ct"),
      tStats: buildPlayerStatsForSide(match, player, "t"),
    }));

    const roundsWon = (match.rounds || []).filter(
      (round) => round.winnerTeamId === team.id
    ).length;

    const ctWins = (match.rounds || []).filter(
      (round) =>
        round.winnerTeamId === team.id && getCorrectedWinnerSide(match, round) === "CT"
    ).length;

    const tWins = (match.rounds || []).filter(
      (round) =>
        round.winnerTeamId === team.id && getCorrectedWinnerSide(match, round) === "TERRORIST"
    ).length;

    const pistolWins = (match.rounds || []).filter(
      (round, index) =>
        phaseMetadata[index]?.isPistol && round.winnerTeamId === team.id
    ).length;

    let openingDuels = 0;
    let openingWins = 0;
    let teamTrades = 0;
    let tradedDeaths = 0;
    let clutches = 0;
    let plants = 0;
    let defuses = 0;
    let kastRounds = 0;
    let trackedPlayerRounds = 0;

    playerStats.forEach(({ advanced }) => {
      openingDuels +=
        (Number(advanced.openingKills) || 0) +
        (Number(advanced.openingDeaths) || 0);
      openingWins += Number(advanced.openingKills) || 0;
      teamTrades += Number(advanced.tradeKills) || 0;
      tradedDeaths += Number(advanced.tradedDeaths) || 0;
      clutches += Number(advanced.clutchesWon) || 0;
      plants += Number(advanced.bombPlants) || 0;
      defuses += Number(advanced.bombDefuses) || 0;
      kastRounds += Number(advanced.kastRounds) || 0;
      trackedPlayerRounds += Number(advanced.roundsPlayed) || 0;
    });

    const totalKills = playerStats.reduce(
      (sum, entry) => sum + entry.cumulative.kills,
      0
    );
    const totalAssists = playerStats.reduce(
      (sum, entry) => sum + entry.cumulative.assists,
      0
    );
    const totalDeaths = playerStats.reduce(
      (sum, entry) => sum + entry.cumulative.deaths,
      0
    );

    const adr =
      players.length === 0
        ? 0
        : players.reduce(
            (sum, player) => sum + (Number(player.adr) || 0),
            0
          ) / players.length;

    const kast =
      trackedPlayerRounds === 0
        ? 0
        : (kastRounds / trackedPlayerRounds) * 100;

    const plantedRounds = (match.rounds || []).filter((round) => {
      if (!round?.bomb?.planted) {
        return false;
      }

      const planter = (match.players || []).find(
        (player) => player.id === round.bomb.planterId
      );

      return planter?.teamId === team.id;
    });

    const postPlantWins = plantedRounds.filter(
      (round) => round.winnerTeamId === team.id
    ).length;

    const retakeWins = (match.rounds || []).filter(
      (round) =>
        round?.bomb?.planted &&
        round.winnerTeamId === team.id &&
        getCorrectedWinnerSide(match, round) === "CT"
    ).length;

    const openingRoundConversions = (match.rounds || []).filter((round) => {
      if (!round.openingKill || round.winnerTeamId !== team.id) {
        return false;
      }

      const opener = (match.players || []).find(
        (player) => player.id === round.openingKill.killerId
      );

      return opener?.teamId === team.id;
    }).length;

    const teamOpeningKills = playerStats.reduce(
      (sum, entry) => sum + (Number(entry.advanced.openingKills) || 0),
      0
    );

    const ctSplit = playerStats.reduce(
      (accumulator, entry) => {
        const split = entry.ctStats?.ctSplit || {};
        accumulator.kills += Number(split.kills) || 0;
        accumulator.assists += Number(split.assists) || 0;
        accumulator.deaths += Number(split.deaths) || 0;
        accumulator.damage += Number(split.damage) || 0;
        accumulator.rounds = Math.max(
          accumulator.rounds,
          Number(split.rounds) || 0
        );
        return accumulator;
      },
      { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0 }
    );

    const tSplit = playerStats.reduce(
      (accumulator, entry) => {
        const split = entry.tStats?.tSplit || {};
        accumulator.kills += Number(split.kills) || 0;
        accumulator.assists += Number(split.assists) || 0;
        accumulator.deaths += Number(split.deaths) || 0;
        accumulator.damage += Number(split.damage) || 0;
        accumulator.rounds = Math.max(
          accumulator.rounds,
          Number(split.rounds) || 0
        );
        return accumulator;
      },
      { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0 }
    );

    return {
      id: team.id,
      name: team.name,
      roundsWon,
      kills: totalKills,
      assists: totalAssists,
      deaths: totalDeaths,
      adr,
      kast,
      openingKills: teamOpeningKills,
      openingConversion:
        teamOpeningKills === 0
          ? 0
          : (openingRoundConversions / teamOpeningKills) * 100,
      trades: teamTrades,
      tradedDeaths,
      clutches,
      plants,
      defuses,
      postPlantWins,
      postPlantRounds: plantedRounds.length,
      postPlantConversion:
        plantedRounds.length === 0
          ? 0
          : (postPlantWins / plantedRounds.length) * 100,
      retakeWins,
      pistolWins,
      pistolRounds: phaseMetadata.filter((phase) => phase.isPistol).length,
      ctWins,
      tWins,
      ctSplit: {
        ...ctSplit,
        adr:
          ctSplit.rounds === 0 || players.length === 0
            ? 0
            : ctSplit.damage / ctSplit.rounds / players.length,
      },
      tSplit: {
        ...tSplit,
        adr:
          tSplit.rounds === 0 || players.length === 0
            ? 0
            : tSplit.damage / tSplit.rounds / players.length,
      },
      openingDuels,
    };
  });
}

export function getBombOverview(match) {
  const rounds = match.rounds || [];

  return {
    plants: rounds.filter((round) => round?.bomb?.planted).length,
    defuses: rounds.filter((round) => round?.bomb?.defused).length,
    explosions: rounds.filter((round) => round?.bomb?.exploded).length,
    postPlantRounds: rounds.filter((round) => round?.bomb?.planted).length,
  };
}

export function getMomentumPoints(match) {
  let team1Score = 0;
  let team2Score = 0;

  return (match.rounds || [])
    .filter((round) => Boolean(round.winnerTeamId))
    .map((round) => {
      if (round.winnerTeamId === "team-1") {
        team1Score += 1;
      } else if (round.winnerTeamId === "team-2") {
        team2Score += 1;
      }

      return {
        round: round.number,
        team1Score,
        team2Score,
        differential: team1Score - team2Score,
      };
    });
}

export function createPlayerStatsCsv(match, getPlayerTotals) {
  const header = [
    "Team",
    "Player",
    "Kills",
    "Assists",
    "Deaths",
    "ADR",
    "KAST",
    "Rating",
    "Opening Kills",
    "Opening Deaths",
    "Trade Kills",
    "Traded Deaths",
    "Clutches Won",
    "Clutch Attempts",
    "Plants",
    "Defuses",
  ];

  const escapeCell = (value) => {
    const text = String(value ?? "");
    return `"${text.replaceAll('"', '""')}"`;
  };

  const rows = (match.players || []).map((player) => {
    const team = (match.teams || []).find(
      (currentTeam) => currentTeam.id === player.teamId
    );
    const totals = getPlayerTotals(player.id, player.adr);

    return [
      team?.name || "",
      player.name,
      totals.totalKills,
      totals.totalAssists,
      totals.totalDeaths,
      Number(player.adr || 0).toFixed(1),
      totals.kasPercentage,
      totals.playerRating,
      totals.openingKills,
      totals.openingDeaths,
      totals.tradeKills,
      totals.tradedDeaths,
      totals.clutchesWon,
      totals.clutchAttempts,
      totals.bombPlants || 0,
      totals.bombDefuses || 0,
    ];
  });

  return [header, ...rows]
    .map((row) => row.map(escapeCell).join(","))
    .join("\n");
}

export function rebuildCumulativeStats(rounds, players) {
  const totals = Object.fromEntries(
    players.map((player) => [player.id, { kills: 0, assists: 0, deaths: 0 }])
  );
  const playerById = Object.fromEntries(
    players.map((player) => [player.id, player])
  );

  return rounds.map((round) => {
    if (!Array.isArray(round.killFeed)) {
      return round;
    }

    round.killFeed.forEach((kill) => {
      const killer = playerById[kill.killerId];
      const victim = playerById[kill.victimId];
      const assister = playerById[kill.assistId];

      if (killer && victim && killer.teamId !== victim.teamId) {
        totals[killer.id].kills += 1;
        totals[victim.id].deaths += 1;

        if (
          assister &&
          assister.id !== killer.id &&
          assister.teamId === killer.teamId
        ) {
          totals[assister.id].assists += 1;
        }
      }
    });

    return {
      ...round,
      playerStats: structuredClone(totals),
    };
  });
}

export function rebuildEditedAdvancedStats(players, rounds) {
  const playerById = Object.fromEntries(
    players.map((player) => [player.id, player])
  );
  const recalculated = Object.fromEntries(
    players.map((player) => [
      player.id,
      {
        openingKills: 0,
        openingDeaths: 0,
        openingRoundWins: 0,
        tradeKills: 0,
        multiKills: { two: 0, three: 0, four: 0, five: 0 },
      },
    ])
  );

  rounds.forEach((round) => {
    const roundKills = Object.fromEntries(
      players.map((player) => [player.id, 0])
    );

    (round.killFeed || []).forEach((kill) => {
      const killer = playerById[kill.killerId];
      const victim = playerById[kill.victimId];

      if (!killer || !victim || killer.teamId === victim.teamId) {
        return;
      }

      roundKills[killer.id] += 1;

      if (kill.opening) {
        recalculated[killer.id].openingKills += 1;
        recalculated[victim.id].openingDeaths += 1;

        if (round.winnerTeamId === killer.teamId) {
          recalculated[killer.id].openingRoundWins += 1;
        }
      }

      if (kill.trade) {
        recalculated[killer.id].tradeKills += 1;
      }
    });

    Object.entries(roundKills).forEach(([playerId, kills]) => {
      if (kills === 2) recalculated[playerId].multiKills.two += 1;
      if (kills === 3) recalculated[playerId].multiKills.three += 1;
      if (kills === 4) recalculated[playerId].multiKills.four += 1;
      if (kills >= 5) recalculated[playerId].multiKills.five += 1;
    });
  });

  return players.map((player) => {
    const existing = player.advancedStats;

    if (!existing?.source) {
      return player;
    }

    const next = recalculated[player.id];
    const openingDuels = next.openingKills + next.openingDeaths;

    return {
      ...player,
      advancedStats: {
        ...existing,
        openingKills: next.openingKills,
        openingDeaths: next.openingDeaths,
        openingRoundWins: next.openingRoundWins,
        openingSuccessPercentage:
          openingDuels === 0
            ? 0
            : (next.openingKills / openingDuels) * 100,
        openingRoundWinPercentage:
          next.openingKills === 0
            ? 0
            : (next.openingRoundWins / next.openingKills) * 100,
        tradeKills: next.tradeKills,
        multiKills: next.multiKills,
      },
    };
  });
}
