function rebuildCumulativeStats(rounds, players) {
  const totals = Object.fromEntries(
    players.map((player) => [player.id, { kills: 0, assists: 0, deaths: 0 }])
  );
  const playerById = Object.fromEntries(players.map((player) => [player.id, player]));

  return rounds.map((round) => {
    if (!Array.isArray(round.killFeed)) return round;
    round.killFeed.forEach((kill) => {
      const killer = playerById[kill.killerId];
      const victim = playerById[kill.victimId];
      const assister = playerById[kill.assistId];
      if (killer && victim && killer.teamId !== victim.teamId) {
        totals[killer.id].kills += 1;
        totals[victim.id].deaths += 1;
        if (assister && assister.id !== killer.id && assister.teamId === killer.teamId) {
          totals[assister.id].assists += 1;
        }
      }
    });
    return { ...round, playerStats: structuredClone(totals) };
  });
}

function rebuildEditedAdvancedStats(players, rounds) {
  const playerById = Object.fromEntries(players.map((player) => [player.id, player]));
  const recalculated = Object.fromEntries(players.map((player) => [player.id, {
    openingKills: 0,
    openingDeaths: 0,
    openingRoundWins: 0,
    tradeKills: 0,
    multiKills: { two: 0, three: 0, four: 0, five: 0 },
  }]));

  rounds.forEach((round) => {
    const roundKills = Object.fromEntries(players.map((player) => [player.id, 0]));
    (round.killFeed || []).forEach((kill) => {
      const killer = playerById[kill.killerId];
      const victim = playerById[kill.victimId];
      if (!killer || !victim || killer.teamId === victim.teamId) return;
      roundKills[killer.id] += 1;
      if (kill.opening) {
        recalculated[killer.id].openingKills += 1;
        recalculated[victim.id].openingDeaths += 1;
        if (round.winnerTeamId === killer.teamId) recalculated[killer.id].openingRoundWins += 1;
      }
      if (kill.trade) recalculated[killer.id].tradeKills += 1;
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
    if (!existing?.source) return player;
    const next = recalculated[player.id];
    const openingDuels = next.openingKills + next.openingDeaths;
    return {
      ...player,
      advancedStats: {
        ...existing,
        openingKills: next.openingKills,
        openingDeaths: next.openingDeaths,
        openingRoundWins: next.openingRoundWins,
        openingSuccessPercentage: openingDuels === 0 ? 0 : (next.openingKills / openingDuels) * 100,
        openingRoundWinPercentage: next.openingKills === 0 ? 0 : (next.openingRoundWins / next.openingKills) * 100,
        tradeKills: next.tradeKills,
        multiKills: next.multiKills,
      },
    };
  });
}

export function projectCsgoSnapshotToMatch(match, snapshot, fileName = "") {
  if (!match || !snapshot || !Array.isArray(snapshot.rounds)) return match;

  const updatedPlayers = (match.players || []).map((player) => {
    const trackedPlayer = snapshot.players?.[player.id];
    if (!trackedPlayer) return player;
    return {
      ...player,
      adr: Number(Number(trackedPlayer.adr || 0).toFixed(1)),
      advancedStats: trackedPlayer.advancedStats,
    };
  });

  const snapshotRounds = snapshot.rounds.length > 0 ? snapshot.rounds : (match.rounds || []);
  const roundsWithOverrides = snapshotRounds.map((round) => {
    const override = match.manualRoundOverrides?.[round.number];
    return override ? { ...round, ...structuredClone(override) } : round;
  });

  const rebuiltRounds = match.manualRoundOverrides
    ? rebuildCumulativeStats(roundsWithOverrides, updatedPlayers)
    : roundsWithOverrides;
  const playersWithOverrides = match.manualRoundOverrides
    ? rebuildEditedAdvancedStats(updatedPlayers, rebuiltRounds)
    : updatedPlayers;

  return {
    ...match,
    players: playersWithOverrides,
    rounds: rebuiltRounds,
    logTracking: {
      source: "csgo-log",
      fileName: fileName || "",
      roundsStarted: snapshot.roundsStarted || 0,
      roundsCompleted: snapshot.roundsCompleted || 0,
      gameOver: Boolean(snapshot.gameOver),
      gameOverDetails: snapshot.gameOverDetails || null,
      tradeWindowSeconds: snapshot.tradeWindowSeconds || 4,
      baseTradeWindowSeconds: snapshot.baseTradeWindowSeconds || 4,
      hostTimescale: snapshot.hostTimescale || match.hostTimescale || 1,
      diagnostics: snapshot.diagnostics || {},
      parserLocation: "desktop-companion",
    },
  };
}
