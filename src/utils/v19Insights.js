import { getPlayerDisplayName, getPlayerVersionLabel } from "./playerIdentity.js";
import { matchKillEvents } from "./archiveSummary.js";
import { getCorrectedTeamSide } from "./sideStats.js";
function norm(value) {
  return String(value || "").trim().toLowerCase();
}

function timeToSeconds(value) {
  const match = String(value || "").match(/(\d{1,2}):(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function playerLookup(match) {
  return Object.fromEntries((match?.players || []).map((player) => [player.id, player]));
}

function teamLookup(match) {
  return Object.fromEntries((match?.teams || []).map((team) => [team.id, team]));
}

export function buildRoundTimeline(round, match) {
  if (!round) return [];
  const events = [];
  const teams = teamLookup(match);

  (round.killFeed || []).forEach((kill, index) => {
    const tags = [];
    if (kill.opening) tags.push("OPEN");
    if (kill.trade) tags.push("TRADE");
    if (kill.headshot) tags.push("HS");

    events.push({
      id: `kill-${round.number}-${index}`,
      type: "kill",
      time: kill.time || "",
      sortTime: timeToSeconds(kill.time),
      order: index,
      title: `${kill.killerName || "Unknown"} eliminated ${kill.victimName || "Unknown"}`,
      detail: [kill.weapon, kill.assistName ? `assist ${kill.assistName}` : ""].filter(Boolean).join(" · "),
      tags,
    });
  });

  if (round.bomb?.planted) {
    events.push({
      id: `plant-${round.number}`,
      type: "bomb",
      time: round.bomb.plantTime || "",
      sortTime: timeToSeconds(round.bomb.plantTime),
      order: 100,
      title: `${round.bomb.planterName || "T side"} planted the bomb`,
      detail: "Post-plant began",
      tags: ["PLANT"],
    });
  }

  if (round.bomb?.defused) {
    events.push({
      id: `defuse-${round.number}`,
      type: "bomb",
      time: round.bomb.defuseTime || "",
      sortTime: timeToSeconds(round.bomb.defuseTime),
      order: 110,
      title: `${round.bomb.defuserName || "CT side"} defused the bomb`,
      detail: "Round secured by defuse",
      tags: ["DEFUSE"],
    });
  } else if (round.bomb?.exploded) {
    events.push({
      id: `explode-${round.number}`,
      type: "bomb",
      time: "",
      sortTime: null,
      order: 120,
      title: "Bomb exploded",
      detail: "T side secured the post-plant",
      tags: ["BOMB"],
    });
  }

  if (round.winnerTeamId) {
    events.push({
      id: `winner-${round.number}`,
      type: "result",
      time: "",
      sortTime: null,
      order: 1000,
      title: `${teams[round.winnerTeamId]?.name || "Team"} won Round ${round.number}`,
      detail: round.winReason ? String(round.winReason).replaceAll("_", " ") : "Round complete",
      tags: ["ROUND"],
    });
  }

  return events.sort((left, right) => {
    if (left.sortTime !== null && right.sortTime !== null) {
      if (left.sortTime !== right.sortTime) return left.sortTime - right.sortTime;
    } else if (left.sortTime !== null) {
      return -1;
    } else if (right.sortTime !== null) {
      return 1;
    }
    return left.order - right.order;
  });
}

export function getRoundAliveState(match, round) {
  const teams = match?.teams || [];
  const players = match?.players || [];
  const dead = new Set();

  (round?.killFeed || []).forEach((kill) => {
    if (kill.victimId) dead.add(kill.victimId);
  });

  const teamStates = teams.map((team) => {
    const roster = players.filter((player) => player.teamId === team.id);
    const alivePlayers = roster.filter((player) => !dead.has(player.id));
    return {
      id: team.id,
      name: team.name,
      total: roster.length,
      alive: alivePlayers.length,
      alivePlayers: alivePlayers.map((player) => player.name),
      deadPlayers: roster.filter((player) => dead.has(player.id)).map((player) => player.name),
      side: getCorrectedTeamSide(match, round, team.id),
    };
  });

  let bombStatus = "Not planted";
  if (round?.bomb?.defused) bombStatus = "Defused";
  else if (round?.bomb?.exploded) bombStatus = "Exploded";
  else if (round?.bomb?.planted) bombStatus = "Planted";

  return {
    teams: teamStates,
    label: teamStates.length >= 2 ? `${teamStates[0].alive}v${teamStates[1].alive}` : "—",
    bombStatus,
    openingKill: round?.openingKill || null,
    winnerTeamId: round?.winnerTeamId || "",
  };
}

export function getMatchDuels(match) {
  const players = playerLookup(match);
  const pairMap = new Map();

  function keyFor(leftId, rightId) {
    return [leftId, rightId].sort().join("::");
  }

  (match?.rounds || []).forEach((round) => {
    (round.killFeed || []).forEach((kill) => {
      const killer = players[kill.killerId];
      const victim = players[kill.victimId];
      if (!killer || !victim || killer.teamId === victim.teamId) return;

      const key = keyFor(killer.id, victim.id);
      if (!pairMap.has(key)) {
        const ids = [killer.id, victim.id];
        pairMap.set(key, {
          key,
          players: ids.map((id) => ({ id, name: players[id]?.name || id, teamId: players[id]?.teamId || "" })),
          killsByPlayer: Object.fromEntries(ids.map((id) => [id, 0])),
          openingsByPlayer: Object.fromEntries(ids.map((id) => [id, 0])),
          headshotsByPlayer: Object.fromEntries(ids.map((id) => [id, 0])),
          tradesByPlayer: Object.fromEntries(ids.map((id) => [id, 0])),
          totalDuels: 0,
        });
      }

      const duel = pairMap.get(key);
      duel.killsByPlayer[killer.id] = (duel.killsByPlayer[killer.id] || 0) + 1;
      duel.totalDuels += 1;
      if (kill.opening) duel.openingsByPlayer[killer.id] = (duel.openingsByPlayer[killer.id] || 0) + 1;
      if (kill.headshot) duel.headshotsByPlayer[killer.id] = (duel.headshotsByPlayer[killer.id] || 0) + 1;
      if (kill.trade) duel.tradesByPlayer[killer.id] = (duel.tradesByPlayer[killer.id] || 0) + 1;
    });
  });

  return [...pairMap.values()].sort((left, right) => right.totalDuels - left.totalDuels);
}

export function getPlayerMatchups(matchHistory = [], playerName = "") {
  const target = norm(playerName);
  const opponents = new Map();

  (matchHistory || []).forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const players = match?.players || [];
    const targetPlayer = players.find((player) => norm(player.name) === target);
    if (!targetPlayer) return;

    const opposingRoster = players.filter((player) => player.teamId !== targetPlayer.teamId);
    opposingRoster.forEach((opponent) => {
      const key = norm(opponent.name);
      if (!opponents.has(key)) {
        opponents.set(key, {
          key,
          name: opponent.name,
          displayName: getPlayerDisplayName(opponent),
          versionLabel: getPlayerVersionLabel(opponent),
          matches: 0,
          kills: 0,
          deaths: 0,
          openingKills: 0,
          openingDeaths: 0,
          headshotKills: 0,
          tradeKills: 0,
          weapons: {},
        });
      }
      opponents.get(key).matches += 1;
    });

    matchKillEvents(match).forEach((kill) => {
        if (kill.killerId === targetPlayer.id) {
          const opponent = players.find((player) => player.id === kill.victimId && player.teamId !== targetPlayer.teamId);
          if (!opponent) return;
          const entry = opponents.get(norm(opponent.name));
          entry.kills += 1;
          if (kill.opening) entry.openingKills += 1;
          if (kill.headshot) entry.headshotKills += 1;
          if (kill.trade) entry.tradeKills += 1;
          const weapon = kill.weapon || "unknown";
          entry.weapons[weapon] = (entry.weapons[weapon] || 0) + 1;
        } else if (kill.victimId === targetPlayer.id) {
          const opponent = players.find((player) => player.id === kill.killerId && player.teamId !== targetPlayer.teamId);
          if (!opponent) return;
          const entry = opponents.get(norm(opponent.name));
          entry.deaths += 1;
          if (kill.opening) entry.openingDeaths += 1;
        }
    });
  });

  return [...opponents.values()]
    .map((entry) => {
      const topWeapon = Object.entries(entry.weapons).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
      const duels = entry.kills + entry.deaths;
      return {
        ...entry,
        duels,
        kd: entry.deaths === 0 ? entry.kills : entry.kills / entry.deaths,
        winRate: duels === 0 ? 0 : (entry.kills / duels) * 100,
        openingRecord: `${entry.openingKills}-${entry.openingDeaths}`,
        topWeapon,
      };
    })
    .filter((entry) => entry.duels > 0)
    .sort((left, right) => right.duels - left.duels || right.kills - left.kills);
}

export function getMatchHighlights(match) {
  if (!match) return [];
  const highlights = [];
  const teams = teamLookup(match);
  const completedRounds = (match.rounds || []).filter((round) => round.winnerTeamId);

  completedRounds.forEach((round) => {
    const clutch = round.clutch;
    if (clutch?.won) {
      const opponents = Math.max(1, Number(clutch.opponents) || 1);
      highlights.push({
        id: `clutch-${round.number}-${clutch.playerId}`,
        type: "clutch",
        round: round.number,
        playerId: clutch.playerId,
        playerName: clutch.playerName,
        priority: 130 + opponents * 10,
        title: `${getPlayerDisplayName({ name: clutch.playerName })} wins a 1v${opponents} clutch`,
        detail: `Round ${round.number}`,
        badge: `1v${opponents}`,
      });
    }

    (round.multiKills || []).forEach((multiKill) => {
      const kills = Number(multiKill.kills) || 0;
      if (kills < 3) return;
      const label = kills >= 5 ? "ACE" : `${kills}K`;
      highlights.push({
        id: `multi-${round.number}-${multiKill.playerId}-${kills}`,
        type: kills >= 5 ? "ace" : "multikill",
        round: round.number,
        playerId: multiKill.playerId,
        playerName: multiKill.playerName,
        priority: kills >= 5 ? 220 : kills === 4 ? 175 : 125,
        title: kills >= 5 ? `${getPlayerDisplayName({ name: multiKill.playerName })} records an ace` : `${getPlayerDisplayName({ name: multiKill.playerName })} gets a ${kills}K round`,
        detail: `Round ${round.number}`,
        badge: label,
      });
    });
  });

  const finalScores = Object.fromEntries((match.teams || []).map((team) => [team.id, 0]));
  completedRounds.forEach((round) => {
    finalScores[round.winnerTeamId] = (finalScores[round.winnerTeamId] || 0) + 1;
  });
  const winnerTeam = (match.teams || []).find((team) => {
    const others = (match.teams || []).filter((candidate) => candidate.id !== team.id);
    return others.every((other) => (finalScores[team.id] || 0) > (finalScores[other.id] || 0));
  });

  if (winnerTeam) {
    const running = Object.fromEntries((match.teams || []).map((team) => [team.id, 0]));
    let largestDeficit = 0;
    completedRounds.forEach((round) => {
      running[round.winnerTeamId] = (running[round.winnerTeamId] || 0) + 1;
      const bestOpponentScore = Math.max(
        0,
        ...(match.teams || []).filter((team) => team.id !== winnerTeam.id).map((team) => running[team.id] || 0)
      );
      largestDeficit = Math.max(largestDeficit, bestOpponentScore - (running[winnerTeam.id] || 0));
    });

    if (largestDeficit >= 5) {
      highlights.push({
        id: `comeback-${winnerTeam.id}`,
        type: "comeback",
        round: null,
        playerId: "",
        playerName: "",
        priority: 150 + largestDeficit,
        title: `${winnerTeam.name} completes a ${largestDeficit}-round comeback`,
        detail: `${winnerTeam.name} trailed by ${largestDeficit} before winning the map`,
        badge: "COMEBACK",
      });
    }
  }

  return highlights.sort((left, right) => right.priority - left.priority || (left.round || 999) - (right.round || 999));
}

export function getMatchLeaders(match, currentRound) {
  const cumulative = currentRound?.playerStats || {};
  return (match?.teams || []).map((team) => {
    const players = (match.players || []).filter((player) => player.teamId === team.id);
    const leader = [...players].sort((left, right) => {
      const leftStats = cumulative[left.id] || {};
      const rightStats = cumulative[right.id] || {};
      if ((Number(rightStats.kills) || 0) !== (Number(leftStats.kills) || 0)) {
        return (Number(rightStats.kills) || 0) - (Number(leftStats.kills) || 0);
      }
      return (Number(right.adr) || 0) - (Number(left.adr) || 0);
    })[0];
    const stats = leader ? cumulative[leader.id] || {} : {};
    return {
      teamId: team.id,
      teamName: team.name,
      playerId: leader?.id || "",
      playerName: leader?.name || "—",
      kills: Number(stats.kills) || 0,
      deaths: Number(stats.deaths) || 0,
      adr: Number(leader?.adr) || 0,
    };
  });
}
