import { calculateRating3, toStoredRating } from "./rating3.js";
import { readRating3Rounds } from "./rating3Log.js";

const PLAYER_PATTERN = /"([^"\n]+)<\d+><[^>]*><(CT|TERRORIST)>"/g;
const TEAM_SWITCH_PATTERN = /"([^"\n]+)<\d+><[^>]*>" switched from team <[^>]+> to <(CT|TERRORIST)>/;
const DAMAGE_PATTERN = /\(damage "(\d+)"\)/;
const HEALTH_PATTERN = /\(health "(\d+)"\)/;
const WEAPON_PATTERN = / with "([^"]+)"/;
const ROUND_START_PATTERN = /World triggered "Round_Start"/;
const ROUND_END_PATTERN = /World triggered "Round_End"/;
const BOMB_PLANT_PATTERN = /triggered "Planted_The_Bomb"/;
const BOMB_DEFUSE_PATTERN = /triggered "Defused_The_Bomb"/;
const MATCH_START_PATTERN = /World triggered "(?:Game_Commencing|Match_Start)"/g;
const GAME_OVER_PATTERN = /Game Over:\s+([^\s]+)\s+(.+?)\s+score\s+(\d+):(\d+)\s+after\s+(\d+)\s+min/i;
const GAME_OVER_TRIGGER_PATTERN = /World triggered "(?:Game_Over|Match_End)"/i;
const WINNER_PATTERN = /Team "(CT|TERRORIST)" triggered "(?:CTs_Win|Terrorists_Win|SFUI_Notice_CTs_Win|SFUI_Notice_Terrorists_Win|SFUI_Notice_Bomb_Defused|SFUI_Notice_Target_Bombed|SFUI_Notice_Target_Saved)"/;
const TIME_PATTERN = /L \d{2}\/\d{2}\/\d{4} - (\d{2}):(\d{2}):(\d{2}):/;

const DEFAULT_TRADE_WINDOW_SECONDS = 4;
const ASSIST_DAMAGE_THRESHOLD = 40;

export function normalizePlayerName(name) {
  return String(name || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function getLineTimeSeconds(line) {
  const match = line.match(TIME_PATTERN);

  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);

  return hours * 3600 + minutes * 60 + seconds;
}

function getLineTimeLabel(line) {
  const match = line.match(TIME_PATTERN);

  if (!match) {
    return "";
  }

  return `${match[1]}:${match[2]}:${match[3]}`;
}

function getPlayersFromLine(line) {
  const players = [];
  PLAYER_PATTERN.lastIndex = 0;

  let match = PLAYER_PATTERN.exec(line);

  while (match) {
    players.push({
      name: match[1],
      side: match[2],
    });

    match = PLAYER_PATTERN.exec(line);
  }

  return players;
}

export function getCompletedLogSegments(logText) {
  const text=String(logText || '');
  const starts=[...text.matchAll(new RegExp(MATCH_START_PATTERN.source,'g'))].map(m=>m.index);
  const endings=[...text.matchAll(new RegExp(GAME_OVER_PATTERN.source,'gi'))];
  return endings.map(end=>{
    const start=starts.filter(i=>i<end.index).at(-1) ?? 0;
    const newline=text.indexOf('\n',end.index);
    return text.slice(start,newline<0?text.length:newline);
  });
}
function eventRosterMatches(text, players) {
  const names=new Set((players || []).map(p=>normalizePlayerName(p.name)));
  const observed=new Set();
  for(const line of text.split(/\r?\n/)){
    if(!line.includes(' killed ') && !line.includes(' attacked '))continue;
    for(const p of getPlayersFromLine(line))observed.add(normalizePlayerName(p.name));
  }
  return names.size>0 && [...names].every(n=>observed.has(n)) && [...observed].every(n=>names.has(n));
}
function getLatestMatchSegment(logText, players) {
  const matches = [];
  MATCH_START_PATTERN.lastIndex = 0;

  let match = MATCH_START_PATTERN.exec(logText);

  while (match) {
    matches.push(match.index);
    match = MATCH_START_PATTERN.exec(logText);
  }

  if (matches.length === 0) {
    return logText;
  }

  const latestStart = matches[matches.length - 1];
  const latestSegment = logText.slice(latestStart);
  const gameOverMatches = [...logText.matchAll(new RegExp(GAME_OVER_PATTERN.source, "gi"))];
  const lastGameOver = gameOverMatches.at(-1);

  // CS:GO can immediately create a fresh 0:0 Match_Start after Game Over
  // while it tears the just-finished bot match down. A snapshot imported in
  // that small cleanup window used to select that empty session and make the
  // completed match appear to vanish. If the newest session has not completed
  // even one round yet, prefer the match segment that actually reached the
  // most recent Game Over. Once a genuinely new match completes a round, the
  // normal latest-session behavior takes over again.
  if (
    lastGameOver &&
    lastGameOver.index < latestStart &&
    !ROUND_END_PATTERN.test(latestSegment)
  ) {
    const completedMatchStart = [...matches]
      .reverse()
      .find((index) => index <= lastGameOver.index);

    if (completedMatchStart !== undefined) {
      const newline=logText.indexOf('\n',lastGameOver.index);
      const completed=logText.slice(completedMatchStart,newline<0?logText.length:newline);
      // Cleanup fallback may retain the finished game only for its own lineup.
      return eventRosterMatches(completed,players) ? completed : latestSegment;
    }
  }

  return latestSegment;
}

function createRoundPlayerStats() {
  return {
    kills: 0,
    assists: 0,
    deaths: 0,
    damage: 0,
    wasTraded: false,
    side: "",
  };
}

function createPlayerTotals(player) {
  return {
    id: player.id,
    name: player.name,
    teamId: player.teamId,
    kills: 0,
    assists: 0,
    deaths: 0,
    damage: 0,
    completedDamage: 0,
    roundsPlayed: 0,
    kastRounds: 0,
    openingKills: 0,
    openingDeaths: 0,
    openingRoundWins: 0,
    tradeKills: 0,
    tradedDeaths: 0,
    clutchAttempts: 0,
    clutchesWon: 0,
    multiKills: {
      two: 0,
      three: 0,
      four: 0,
      five: 0,
    },
    ct: {
      kills: 0,
      assists: 0,
      deaths: 0,
      damage: 0,
      rounds: 0,
      kastRounds: 0,
    },
    t: {
      kills: 0,
      assists: 0,
      deaths: 0,
      damage: 0,
      rounds: 0,
      kastRounds: 0,
    },
    weaponKills: {},
    clutchDetails: [],
    bombPlants: 0,
    bombDefuses: 0,
  };
}

function createRound(number, players) {
  const playerRoundStats = {};
  const aliveByTeam = {};
  const playerHealth = {};

  players.forEach((player) => {
    playerRoundStats[player.id] = createRoundPlayerStats();
    playerHealth[player.id] = 100;

    if (!aliveByTeam[player.teamId]) {
      aliveByTeam[player.teamId] = new Set();
    }

    aliveByTeam[player.teamId].add(player.id);
  });

  return {
    number,
    winnerTeamId: "",
    winnerSide: "",
    playerRoundStats,
    playerStats: {},
    killFeed: [],
    openingKill: null,
    winReason: "",
    bomb: {
      planted: false,
      planterId: "",
      planterName: "",
      plantTime: "",
      defused: false,
      defuserId: "",
      defuserName: "",
      defuseTime: "",
      exploded: false,
    },
    clutch: null,
    multiKills: [],
    teamSides: {},
    damageToVictim: {},
    recentKills: [],
    playerHealth,
    aliveByTeam,
    clutchAttemptsByTeam: {},
    // Round_End tells us the result, but Source can still emit legitimate
    // player kills immediately afterward (for example a final post-round
    // elimination). Keep the round open for events until the next
    // Round_Start so those kills stay attached to the correct round.
    roundEnded: false,
    finalized: false,
  };
}

function getSideBucket(side) {
  if (side === "CT") {
    return "ct";
  }

  if (side === "TERRORIST") {
    return "t";
  }

  return null;
}

function getOppositeSide(side) {
  if (side === "CT") {
    return "TERRORIST";
  }

  if (side === "TERRORIST") {
    return "CT";
  }

  return "";
}

function recordKnownSide(round, player, side, teamIds = []) {
  if (!round || !player || !side) {
    return;
  }

  round.playerRoundStats[player.id].side = side;
  round.teamSides[player.teamId] = side;

  // A timeout round can contain almost no combat events. If the log only
  // exposes one team's side before the win event, infer the other side so a
  // CT timeout win still maps back to the correct tracker team.
  if (teamIds.length === 2) {
    const otherTeamId = teamIds.find((teamId) => teamId !== player.teamId);
    const oppositeSide = getOppositeSide(side);

    if (otherTeamId && oppositeSide) {
      round.teamSides[otherTeamId] = oppositeSide;
    }
  }
}

function getTeamOnSide(round, side, teamIds = []) {
  const entry = Object.entries(round.teamSides || {}).find(
    ([, currentSide]) => currentSide === side
  );

  if (entry) {
    return entry[0];
  }

  // If only one side was observed, a two-team match lets us infer the
  // opposite team. This is especially important for rounds won by time.
  if (teamIds.length === 2) {
    const oppositeSide = getOppositeSide(side);
    const oppositeEntry = Object.entries(round.teamSides || {}).find(
      ([, currentSide]) => currentSide === oppositeSide
    );

    if (oppositeEntry) {
      return teamIds.find((teamId) => teamId !== oppositeEntry[0]) || "";
    }
  }

  return "";
}

function findTradeKill(round, killer, victim, timeSeconds, tradeWindowSeconds) {
  for (let index = round.recentKills.length - 1; index >= 0; index -= 1) {
    const previousKill = round.recentKills[index];

    if (
      previousKill.killerId !== victim.id ||
      previousKill.victimTeamId !== killer.teamId
    ) {
      continue;
    }

    if (
      timeSeconds !== null &&
      previousKill.timeSeconds !== null &&
      timeSeconds - previousKill.timeSeconds > tradeWindowSeconds
    ) {
      return null;
    }

    return previousKill;
  }

  return null;
}

function findDamageAssist(round, killer, victim, playerById) {
  const victimDamage = round.damageToVictim[victim.id] || {};

  const candidates = Object.entries(victimDamage)
    .map(([playerId, damage]) => ({
      player: playerById[playerId],
      damage,
    }))
    .filter(({ player, damage }) =>
      player &&
      player.id !== killer.id &&
      player.teamId === killer.teamId &&
      damage >= ASSIST_DAMAGE_THRESHOLD
    )
    .sort((a, b) => b.damage - a.damage);

  return candidates[0]?.player || null;
}

function awardAssist(round, playerTotals, playerById, kill, assisterId) {
  const assister = playerById[assisterId];

  if (!assister || kill.assistId || assister.id === kill.killerId) {
    return;
  }

  const roundStats = round.playerRoundStats[assister.id];

  if (!roundStats) {
    return;
  }

  roundStats.assists += 1;
  playerTotals[assister.id].assists += 1;
  kill.assistId = assister.id;
  kill.assistName = assister.name;
}

// A clutch ends when the round is decided. Kills after a defuse, an explosion
// or the winner line still count as kills, but cannot start, win or lose one.
function lockClutchSurvivors(round) {
  if (round.clutchSurvivors) return;
  // Saved so a match can be recalculated later without its log: line times only
  // have whole seconds, which cannot order a kill against a defuse.
  round.killsBeforeDecision = round.killFeed.length;
  round.clutchSurvivors = Object.fromEntries(
    Object.entries(round.aliveByTeam).map(([teamId, alive]) => [teamId, new Set(alive)])
  );
}

function maybeStartClutchAttempts(round, playersByTeam) {
  if (round.clutchSurvivors) return;

  Object.entries(round.aliveByTeam).forEach(([teamId, alivePlayers]) => {
    const otherTeamId = Object.keys(playersByTeam).find(
      (candidateTeamId) => candidateTeamId !== teamId
    );

    const opponentAlive = otherTeamId
      ? round.aliveByTeam[otherTeamId]?.size || 0
      : 0;

    if (
      alivePlayers.size === 1 &&
      opponentAlive > 0 &&
      !round.clutchAttemptsByTeam[teamId]
    ) {
      const [playerId] = [...alivePlayers];

      round.clutchAttemptsByTeam[teamId] = {
        playerId,
        opponents: opponentAlive,
      };
    }
  });
}

function copyCumulativeStats(playerTotals) {
  const playerStats = {};

  Object.values(playerTotals).forEach((totals) => {
    playerStats[totals.id] = {
      kills: totals.kills,
      assists: totals.assists,
      deaths: totals.deaths,
    };
  });

  return playerStats;
}

function finalizeRound(round, playerTotals, playerById) {
  if (round.finalized) {
    return;
  }

  // Prefer the explicit "assisted killing" event from the server log. If a
  // particular kill has no explicit assist event, fall back to the damage
  // contribution candidate captured when the kill occurred.
  round.killFeed.forEach((kill) => {
    if (!kill.assistId && kill.fallbackAssistId) {
      awardAssist(
        round,
        playerTotals,
        playerById,
        kill,
        kill.fallbackAssistId
      );
    }

    delete kill.fallbackAssistId;
    delete kill.fallbackAssistName;
  });

  Object.values(playerById).forEach((player) => {
    const totals = playerTotals[player.id];
    const roundStats = round.playerRoundStats[player.id];
    const inferredSide =
      roundStats.side || round.teamSides[player.teamId] || "";

    totals.roundsPlayed += 1;
    totals.completedDamage += roundStats.damage;

    const earnedKast =
      roundStats.kills > 0 ||
      roundStats.assists > 0 ||
      roundStats.deaths === 0 ||
      roundStats.wasTraded;

    if (earnedKast) {
      totals.kastRounds += 1;
    }

    if (roundStats.kills === 2) {
      totals.multiKills.two += 1;
    } else if (roundStats.kills === 3) {
      totals.multiKills.three += 1;
    } else if (roundStats.kills === 4) {
      totals.multiKills.four += 1;
    } else if (roundStats.kills >= 5) {
      totals.multiKills.five += 1;
    }

    const sideBucket = getSideBucket(inferredSide);

    if (sideBucket) {
      totals[sideBucket].kills += roundStats.kills;
      totals[sideBucket].assists += roundStats.assists;
      totals[sideBucket].deaths += roundStats.deaths;
      totals[sideBucket].damage += roundStats.damage;
      totals[sideBucket].rounds += 1;

      if (earnedKast) {
        totals[sideBucket].kastRounds += 1;
      }
    }
  });

  if (round.openingKill && round.winnerTeamId) {
    const opener = playerById[round.openingKill.killerId];

    if (opener && opener.teamId === round.winnerTeamId) {
      playerTotals[opener.id].openingRoundWins += 1;
    }
  }

  round.multiKills = Object.entries(round.playerRoundStats)
    .filter(([, stats]) => stats.kills >= 2)
    .map(([playerId, stats]) => ({
      playerId,
      playerName: playerById[playerId]?.name || playerId,
      kills: stats.kills,
    }))
    .sort((a, b) => b.kills - a.kills);

  Object.entries(round.clutchAttemptsByTeam).forEach(
    ([teamId, clutchAttempt]) => {
      const totals = playerTotals[clutchAttempt.playerId];

      if (!totals) {
        return;
      }

      totals.clutchAttempts += 1;

      const playerSurvived =
        (round.clutchSurvivors || round.aliveByTeam)[teamId]?.has(clutchAttempt.playerId) || false;

      const won =
        round.winnerTeamId === teamId && playerSurvived;

      if (won) {
        totals.clutchesWon += 1;
        round.clutch = {
          playerId: clutchAttempt.playerId,
          playerName: playerById[clutchAttempt.playerId]?.name || clutchAttempt.playerId,
          opponents: clutchAttempt.opponents,
          won: true,
        };
      }

      totals.clutchDetails.push({
        round: round.number,
        opponents: clutchAttempt.opponents,
        won,
      });
    }
  );

  round.playerStats = copyCumulativeStats(playerTotals);
  round.finalized = true;

  // Avoid saving internal Sets and parser-only structures into the match.
  round.aliveByTeam = undefined;
  round.damageToVictim = undefined;
  round.recentKills = undefined;
  round.playerHealth = undefined;
  round.clutchAttemptsByTeam = undefined;
  round.clutchSurvivors = undefined;

}

function buildPlayerAdvancedStats(totals) {
  // ADR is based only on completed rounds. This keeps the displayed ADR
  // stable when a new round starts and avoids mixing partial-round damage
  // into a completed-round average.
  const adr =
    totals.roundsPlayed === 0
      ? 0
      : totals.completedDamage / totals.roundsPlayed;

  const ctAdr =
    totals.ct.rounds === 0
      ? 0
      : totals.ct.damage / totals.ct.rounds;

  const tAdr =
    totals.t.rounds === 0
      ? 0
      : totals.t.damage / totals.t.rounds;

  const kastPercentage =
    totals.roundsPlayed === 0
      ? 0
      : (totals.kastRounds / totals.roundsPlayed) * 100;

  return {
    source: "csgo-log",
    totalDamage: totals.completedDamage,
    liveDamage: totals.damage,
    adr,
    roundsPlayed: totals.roundsPlayed,
    kastRounds: totals.kastRounds,
    kastPercentage,
    openingKills: totals.openingKills,
    openingDeaths: totals.openingDeaths,
    openingRoundWins: totals.openingRoundWins,
    openingSuccessPercentage:
      totals.openingKills + totals.openingDeaths === 0
        ? 0
        : (totals.openingKills / (totals.openingKills + totals.openingDeaths)) * 100,
    openingRoundWinPercentage:
      totals.openingKills === 0
        ? 0
        : (totals.openingRoundWins / totals.openingKills) * 100,
    tradeKills: totals.tradeKills,
    tradedDeaths: totals.tradedDeaths,
    clutchAttempts: totals.clutchAttempts,
    clutchesWon: totals.clutchesWon,
    multiKills: totals.multiKills,
    ct: {
      ...totals.ct,
      adr: ctAdr,
      kastPercentage:
        totals.ct.rounds === 0
          ? 0
          : (totals.ct.kastRounds / totals.ct.rounds) * 100,
    },
    t: {
      ...totals.t,
      adr: tAdr,
      kastPercentage:
        totals.t.rounds === 0
          ? 0
          : (totals.t.kastRounds / totals.t.rounds) * 100,
    },
    weaponKills: totals.weaponKills,
    clutchDetails: totals.clutchDetails,
    bombPlants: totals.bombPlants,
    bombDefuses: totals.bombDefuses,
  };
}

export function parseCsgoLog(
  logText,
  match,
  options = {}
) {
  const hostTimescale = Math.max(
    0.1,
    Number(options.hostTimescale ?? match?.hostTimescale) || 1
  );
  const baseTradeWindowSeconds =
    Number(options.tradeWindowSeconds) || DEFAULT_TRADE_WINDOW_SECONDS;
  const tradeWindowSeconds = baseTradeWindowSeconds / hostTimescale;

  const players = match.players || [];
  const playerByName = {};
  const playerById = {};
  const playersByTeam = {};
  const playerTotals = {};
  const teamIds = [];

  players.forEach((player) => {
    playerByName[normalizePlayerName(player.name)] = player;
    playerById[player.id] = player;
    playerTotals[player.id] = createPlayerTotals(player);

    if (!playersByTeam[player.teamId]) {
      playersByTeam[player.teamId] = [];
      teamIds.push(player.teamId);
    }

    playersByTeam[player.teamId].push(player);
  });

  const rounds = [];
  const matchedPlayerIds = new Set();
  const unknownLogPlayers = new Set();
  let segment;
  if(options.completedRosterSegment){
    const candidates=getCompletedLogSegments(logText).filter(s=>eventRosterMatches(s,players));
    if(candidates.length!==1)throw new Error(candidates.length ? 'Multiple completed matches have this roster. Select the specific match section.' : 'No completed match section matches all ten selected players.');
    segment=candidates[0];
  }else segment=getLatestMatchSegment(String(logText || ""),players);
  const lines = segment.split(/\r?\n/);

  // Logging can be enabled after the pistol round has already started. In
  // that case the new log file begins with damage/kills and the first
  // Round_Start we see actually belongs to round 2. If a Round_End appears
  // before the first Round_Start, synthesize round 1 so those opening events
  // are not discarded or shifted forward by one round.
  const firstRoundStartIndex = lines.findIndex((line) =>
    ROUND_START_PATTERN.test(line)
  );
  const firstRoundEndIndex = lines.findIndex((line) =>
    ROUND_END_PATTERN.test(line)
  );
  const startsInsideActiveRound =
    firstRoundEndIndex !== -1 &&
    (firstRoundStartIndex === -1 || firstRoundEndIndex < firstRoundStartIndex);

  let currentRound = startsInsideActiveRound
    ? createRound(1, players)
    : null;
  let roundsStarted = startsInsideActiveRound ? 1 : 0;

  if (currentRound) {
    rounds.push(currentRound);
  }
  let lastKnownTeamSides = {};
  let gameOver = false;
  let gameOverDetails = null;
  const eventCounters = {
    damage: 0,
    kills: 0,
    assists: 0,
    bombPlants: 0,
    bombDefuses: 0,
    bombExplosions: 0,
    roundWinners: 0,
  };

  lines.forEach((line) => {
    if (ROUND_START_PATTERN.test(line)) {
      // Source can emit a final Round_Start immediately after Game Over.
      // That is cleanup/reset noise, not a new playable round.
      if (gameOver) {
        return;
      }
      // A Source log can write a kill just after Round_End. Do not finalize
      // the previous round at Round_End itself; close it only when the next
      // round actually starts. This keeps late kills (including an ace's
      // fifth kill) in the round where they happened.
      if (currentRound && currentRound.roundEnded && !currentRound.finalized) {
        finalizeRound(
          currentRound,
          playerTotals,
          playerById
        );
      }

      roundsStarted += 1;
      currentRound = createRound(roundsStarted, players);
      currentRound.teamSides = { ...lastKnownTeamSides };
      rounds.push(currentRound);
      return;
    }

    const gameOverMatch = line.match(GAME_OVER_PATTERN);

    if (gameOverMatch || GAME_OVER_TRIGGER_PATTERN.test(line)) {
      gameOver = true;

      if (gameOverMatch) {
        gameOverDetails = {
          mode: gameOverMatch[1],
          map: gameOverMatch[2],
          score1: Number(gameOverMatch[3]) || 0,
          score2: Number(gameOverMatch[4]) || 0,
          minutes: Number(gameOverMatch[5]) || 0,
          time: getLineTimeLabel(line),
        };
      } else if (!gameOverDetails) {
        gameOverDetails = {
          mode: "",
          map: "",
          score1: null,
          score2: null,
          minutes: null,
          time: getLineTimeLabel(line),
        };
      }
    }

    const linePlayers = getPlayersFromLine(line);
    const teamSwitchMatch = line.match(TEAM_SWITCH_PATTERN);

    if (teamSwitchMatch) {
      const switchedPlayer =
        playerByName[normalizePlayerName(teamSwitchMatch[1])];
      const switchedSide = teamSwitchMatch[2];

      if (switchedPlayer) {
        matchedPlayerIds.add(switchedPlayer.id);
        lastKnownTeamSides[switchedPlayer.teamId] = switchedSide;

        if (teamIds.length === 2) {
          const otherTeamId = teamIds.find(
            (teamId) => teamId !== switchedPlayer.teamId
          );
          const oppositeSide = getOppositeSide(switchedSide);

          if (otherTeamId && oppositeSide) {
            lastKnownTeamSides[otherTeamId] = oppositeSide;
          }
        }

        // Source emits halftime/overtime team-switch messages after the
        // previous Round_End but before the next Round_Start. Older builds
        // wrote that new side onto the round that had already finished,
        // which made R15 look like the second-half pistol. Keep the switch
        // for the NEXT round when the current round is already ended.
        if (currentRound && !currentRound.roundEnded) {
          recordKnownSide(
            currentRound,
            switchedPlayer,
            switchedSide,
            teamIds
          );
          lastKnownTeamSides = { ...currentRound.teamSides };
        }
      } else {
        unknownLogPlayers.add(teamSwitchMatch[1]);
      }

      // The same team-switch log line also contains a player-side token for
      // the OLD side. Do not let the generic player scanner overwrite the
      // authoritative destination side we just recorded.
      return;
    }

    linePlayers.forEach((linePlayer) => {
      const player = playerByName[normalizePlayerName(linePlayer.name)];

      if (player) {
        matchedPlayerIds.add(player.id);
        lastKnownTeamSides[player.teamId] = linePlayer.side;

        if (teamIds.length === 2) {
          const otherTeamId = teamIds.find((teamId) => teamId !== player.teamId);
          const oppositeSide = getOppositeSide(linePlayer.side);

          if (otherTeamId && oppositeSide) {
            lastKnownTeamSides[otherTeamId] = oppositeSide;
          }
        }
      } else {
        unknownLogPlayers.add(linePlayer.name);
      }

      if (currentRound && !currentRound.roundEnded) {
        recordKnownSide(currentRound, player, linePlayer.side, teamIds);
        lastKnownTeamSides = { ...currentRound.teamSides };
      }
    });

    if (!currentRound) {
      return;
    }

    if (line.includes(" attacked ") && linePlayers.length >= 2) {
      eventCounters.damage += 1;
      const attacker = playerByName[
        normalizePlayerName(linePlayers[0].name)
      ];
      const victim = playerByName[
        normalizePlayerName(linePlayers[1].name)
      ];
      const damageMatch = line.match(DAMAGE_PATTERN);
      const healthMatch = line.match(HEALTH_PATTERN);

      if (victim && damageMatch) {
        const loggedDamage = Number(damageMatch[1]) || 0;
        const previousHealth = Number.isFinite(
          currentRound.playerHealth[victim.id]
        )
          ? currentRound.playerHealth[victim.id]
          : 100;

        // Source logs report the weapon's raw hit damage, which can be larger
        // than the HP the victim actually had left. ADR should count only
        // health removed, so cap each hit at the victim's known remaining HP.
        const actualHealthDamage = Math.min(
          loggedDamage,
          Math.max(0, previousHealth)
        );

        if (healthMatch) {
          currentRound.playerHealth[victim.id] =
            Math.max(0, Number(healthMatch[1]) || 0);
        } else {
          currentRound.playerHealth[victim.id] = Math.max(
            0,
            previousHealth - actualHealthDamage
          );
        }

        if (
          attacker &&
          attacker.teamId !== victim.teamId
        ) {
          const attackerRoundStats =
            currentRound.playerRoundStats[attacker.id];

          attackerRoundStats.damage += actualHealthDamage;
          playerTotals[attacker.id].damage += actualHealthDamage;

          if (!currentRound.damageToVictim[victim.id]) {
            currentRound.damageToVictim[victim.id] = {};
          }

          currentRound.damageToVictim[victim.id][attacker.id] =
            (currentRound.damageToVictim[victim.id][attacker.id] || 0) +
            actualHealthDamage;
        }
      }

      return;
    }

    if (line.includes(" assisted killing ") && linePlayers.length >= 2) {
      eventCounters.assists += 1;
      const assister = playerByName[
        normalizePlayerName(linePlayers[0].name)
      ];
      const victim = playerByName[
        normalizePlayerName(linePlayers[1].name)
      ];

      if (assister && victim) {
        const matchingKill = [...currentRound.killFeed]
          .reverse()
          .find(
            (kill) =>
              kill.victimId === victim.id &&
              !kill.assistId &&
              kill.killerId !== assister.id
          );

        if (matchingKill) {
          awardAssist(
            currentRound,
            playerTotals,
            playerById,
            matchingKill,
            assister.id
          );
        }
      }

      return;
    }

    if (BOMB_PLANT_PATTERN.test(line)) {
      const planter = linePlayers.length > 0
        ? playerByName[normalizePlayerName(linePlayers[0].name)]
        : null;

      currentRound.bomb.planted = true;
      currentRound.bomb.planterId = planter?.id || "";
      currentRound.bomb.planterName = planter?.name || linePlayers[0]?.name || "";
      currentRound.bomb.plantTime = getLineTimeLabel(line);
      eventCounters.bombPlants += 1;

      if (planter) {
        playerTotals[planter.id].bombPlants += 1;
      }

      return;
    }

    if (BOMB_DEFUSE_PATTERN.test(line)) {
      const defuser = linePlayers.length > 0
        ? playerByName[normalizePlayerName(linePlayers[0].name)]
        : null;

      currentRound.bomb.defused = true;
      currentRound.bomb.defuserId = defuser?.id || "";
      currentRound.bomb.defuserName = defuser?.name || linePlayers[0]?.name || "";
      currentRound.bomb.defuseTime = getLineTimeLabel(line);
      currentRound.winReason = "bomb_defused";
      lockClutchSurvivors(currentRound);
      eventCounters.bombDefuses += 1;

      if (defuser) {
        playerTotals[defuser.id].bombDefuses += 1;
      }

      return;
    }

    if (line.includes(" killed ") && linePlayers.length >= 2) {
      eventCounters.kills += 1;
      const killer = playerByName[
        normalizePlayerName(linePlayers[0].name)
      ];
      const victim = playerByName[
        normalizePlayerName(linePlayers[1].name)
      ];

      if (!victim) {
        return;
      }

      const victimRoundStats =
        currentRound.playerRoundStats[victim.id];

      victimRoundStats.deaths += 1;
      playerTotals[victim.id].deaths += 1;
      currentRound.aliveByTeam[victim.teamId]?.delete(victim.id);
      currentRound.playerHealth[victim.id] = 0;

      const isEnemyKill =
        killer && killer.teamId !== victim.teamId;

      let assistPlayer = null;
      let isTrade = false;
      const lineTimeSeconds = getLineTimeSeconds(line);
      const weapon = line.match(WEAPON_PATTERN)?.[1] || "unknown";
      const headshot = line.includes("(headshot)");

      if (isEnemyKill) {
        const killerRoundStats =
          currentRound.playerRoundStats[killer.id];

        killerRoundStats.kills += 1;
        playerTotals[killer.id].kills += 1;
        playerTotals[killer.id].weaponKills[weapon] =
          (playerTotals[killer.id].weaponKills[weapon] || 0) + 1;

        if (!currentRound.openingKill) {
          currentRound.openingKill = {
            killerId: killer.id,
            killerName: killer.name,
            victimId: victim.id,
            victimName: victim.name,
            weapon,
          };

          playerTotals[killer.id].openingKills += 1;
          playerTotals[victim.id].openingDeaths += 1;
        }

        const tradedKill = findTradeKill(
          currentRound,
          killer,
          victim,
          lineTimeSeconds,
          tradeWindowSeconds
        );

        if (tradedKill) {
          isTrade = true;
          playerTotals[killer.id].tradeKills += 1;

          const tradedVictimStats =
            currentRound.playerRoundStats[tradedKill.victimId];

          if (tradedVictimStats && !tradedVictimStats.wasTraded) {
            tradedVictimStats.wasTraded = true;
            playerTotals[tradedKill.victimId].tradedDeaths += 1;
          }
        }

        // Save a damage-based fallback. The explicit server-log assist line,
        // when present, is applied a few lines later and takes priority.
        assistPlayer = findDamageAssist(
          currentRound,
          killer,
          victim,
          playerById
        );

        currentRound.recentKills.push({
          killerId: killer.id,
          killerTeamId: killer.teamId,
          victimId: victim.id,
          victimTeamId: victim.teamId,
          timeSeconds: lineTimeSeconds,
        });
      }

      currentRound.killFeed.push({
        time: getLineTimeLabel(line),
        killerId: killer?.id || "",
        killerName: killer?.name || linePlayers[0].name,
        victimId: victim.id,
        victimName: victim.name,
        weapon,
        headshot,
        opening: currentRound.killFeed.length === 0 && isEnemyKill,
        trade: isTrade,
        assistId: "",
        assistName: "",
        fallbackAssistId: assistPlayer?.id || "",
        fallbackAssistName: assistPlayer?.name || "",
      });

      maybeStartClutchAttempts(currentRound, playersByTeam);
      return;
    }

    const winnerMatch = line.match(WINNER_PATTERN);

    if (winnerMatch) {
      currentRound.winnerSide = winnerMatch[1];
      currentRound.winnerTeamId = getTeamOnSide(
        currentRound,
        winnerMatch[1],
        teamIds
      );
      eventCounters.roundWinners += 1;
      lockClutchSurvivors(currentRound);

      if (line.includes("SFUI_Notice_Bomb_Defused")) {
        currentRound.winReason = "bomb_defused";
        currentRound.bomb.defused = true;
      } else if (line.includes("SFUI_Notice_Target_Bombed")) {
        currentRound.winReason = "bomb_exploded";
        currentRound.bomb.exploded = true;
        eventCounters.bombExplosions += 1;
      } else if (line.includes("SFUI_Notice_Target_Saved")) {
        currentRound.winReason = "time";
      }

      return;
    }

    if (ROUND_END_PATTERN.test(line)) {
      if (!currentRound.winnerTeamId && currentRound.winnerSide) {
        currentRound.winnerTeamId = getTeamOnSide(
          currentRound,
          currentRound.winnerSide,
          teamIds
        );
      }

      if (!currentRound.winReason && currentRound.winnerTeamId) {
        const losingTeamId = Object.keys(playersByTeam).find(
          (teamId) => teamId !== currentRound.winnerTeamId
        );
        const losingPlayersAlive = losingTeamId
          ? currentRound.aliveByTeam[losingTeamId]?.size || 0
          : 0;

        if (losingPlayersAlive === 0) {
          currentRound.winReason = "elimination";
        } else if (currentRound.winnerSide === "CT") {
          currentRound.winReason = "time";
        } else {
          currentRound.winReason = "round_win";
        }
      }

      // Do not finalize here. CS:GO can log a legitimate kill after
      // Round_End but before the next Round_Start. Mark the result as ended
      // and keep accepting events for this round.
      currentRound.roundEnded = true;
      return;
    }
  });

  // At the end of the current file snapshot, an ended round is complete for
  // display/stat purposes. On the next snapshot the whole segment is parsed
  // again, so any newly-arrived post-Round_End kills are included before this
  // finalization step.
  if (currentRound && currentRound.roundEnded && !currentRound.finalized) {
    finalizeRound(
      currentRound,
      playerTotals,
      playerById
    );
  }

  // Preserve a live, unfinished round in the UI without counting it toward
  // completed-round KAST/multikill/clutch totals yet.
  if (currentRound && !currentRound.roundEnded && !currentRound.finalized) {
    currentRound.killFeed.forEach((kill) => {
      if (!kill.assistId && kill.fallbackAssistId) {
        awardAssist(
          currentRound,
          playerTotals,
          playerById,
          kill,
          kill.fallbackAssistId
        );
      }

      delete kill.fallbackAssistId;
      delete kill.fallbackAssistName;
    });

    currentRound.playerStats = copyCumulativeStats(playerTotals);

    currentRound.aliveByTeam = undefined;
    currentRound.damageToVictim = undefined;
    currentRound.recentKills = undefined;
    currentRound.playerHealth = undefined;
    currentRound.clutchAttemptsByTeam = undefined;
    currentRound.clutchSurvivors = undefined;
  }

  const ratings = calculateRating3(readRating3Rounds(segment, players, hostTimescale));
  const playerResults = {};

  Object.values(playerTotals).forEach((totals) => {
    const advancedStats = buildPlayerAdvancedStats(totals);
    const rating3 = toStoredRating(ratings[totals.id]);
    if (rating3) advancedStats.rating3 = rating3;

    playerResults[totals.id] = {
      kills: totals.kills,
      assists: totals.assists,
      deaths: totals.deaths,
      adr: advancedStats.adr,
      advancedStats,
    };
  });

  return {
    rounds,
    players: playerResults,
    roundsStarted,
    roundsCompleted: rounds.filter(
      (round) => round.finalized
    ).length,
    gameOver,
    gameOverDetails,
    tradeWindowSeconds,
    baseTradeWindowSeconds,
    hostTimescale,
    diagnostics: {
      matchedPlayers: matchedPlayerIds.size,
      totalPlayers: players.length,
      matchedPlayerNames: [...matchedPlayerIds]
        .map((playerId) => playerById[playerId]?.name)
        .filter(Boolean),
      unknownLogPlayers: [...unknownLogPlayers],
      roundsStarted,
      roundsCompleted: rounds.filter((round) => round.finalized).length,
      winnersDetected: rounds.filter((round) => Boolean(round.winnerTeamId)).length,
      eventCounters,
      warnings: [
        ...(rounds.filter((round) => round.finalized && !round.winnerTeamId).length > 0
          ? [`${rounds.filter((round) => round.finalized && !round.winnerTeamId).length} completed round(s) have no winner.`]
          : []),
        ...(unknownLogPlayers.size > 0
          ? [`${unknownLogPlayers.size} unknown log player name(s) detected.`]
          : []),
      ],
    },
  };
}
