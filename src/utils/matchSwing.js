import { getCorrectedTeamSide } from "./sideStats.js";

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const logit = (value) => Math.log(clamp(value, 0.001, 0.999) / (1 - clamp(value, 0.001, 0.999)));
const logistic = (value) => 1 / (1 + Math.exp(-value));
const normalizeMap = (value) => String(value || "").toLowerCase().replace(/^de_/, "").replace(/[\s_-]+/g, "");

function isMapFinished(score1, score2) {
  if (Math.min(score1, score2) < 15) return Math.max(score1, score2) >= 16;
  return Math.max(score1, score2) >= 19 && Math.abs(score1 - score2) >= 2;
}

// T wins about two rounds in three here, so these limits only stop broken data.
// Held near even, T players were paid for rounds their side usually wins, and CT players charged for them.
const limitCtRate = (rate) => clamp(rate, 0.2, 0.8);

// Scanning the whole history once per match made season pages take many seconds.
// The rate only depends on the history and the map, so count it once per history.
const sideWinsCache = new WeakMap();

// How often CT wins a round on this map. A map with few rounds leans on every map together,
// and a short history leans on an even split. The live page (liveSeries.js) uses the same rule, unrounded.
export function historicalCtRoundRate(matchHistory, mapName) {
  const history = Array.isArray(matchHistory) ? matchHistory : [];
  let wins = sideWinsCache.get(history);
  if (wins?.size !== history.length) {
    wins = { size: history.length, ...countSideWins(history) };
    sideWinsCache.set(history, wins);
  }
  const here = wins.byMap.get(normalizeMap(mapName)) || { ct: 0, rounds: 0 };
  const overall = (wins.all.ct + 100) / (wins.all.rounds + 200);
  return {
    rounds: here.rounds,
    // Whole percents, so one new match does not nudge every old number and make the server redo them all.
    rate: limitCtRate(Math.round((here.ct + overall * 300) / (here.rounds + 300) * 100) / 100),
  };
}

function countSideWins(history) {
  const all = { ct: 0, rounds: 0 };
  const byMap = new Map();
  history.forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const map = normalizeMap(match?.map || savedMatch?.map);
    if (!byMap.has(map)) byMap.set(map, { ct: 0, rounds: 0 });
    const here = byMap.get(map);
    (match?.rounds || []).forEach((round) => {
      if (!round?.winnerTeamId) return;
      const winnerSide = getCorrectedTeamSide(match, round, round.winnerTeamId);
      if (winnerSide !== "CT" && winnerSide !== "TERRORIST") return;
      [all, here].forEach((count) => {
        count.rounds += 1;
        if (winnerSide === "CT") count.ct += 1;
      });
    });
  });
  return { all, byMap };
}

function probabilityEngine(match, baselineRoundChance, ctRoundRate) {
  const memo = new Map();

  function team1RoundChance(roundNumber) {
    const side = getCorrectedTeamSide(match, { number: roundNumber }, "team-1");
    const sideChance = side === "CT" ? ctRoundRate : side === "TERRORIST" ? 1 - ctRoundRate : 0.5;
    return clamp(logistic(logit(baselineRoundChance) + logit(sideChance)), 0.08, 0.92);
  }

  function winChance(score1, score2) {
    if (isMapFinished(score1, score2)) return score1 > score2 ? 1 : 0;
    if (score1 + score2 >= 70) return logistic((score1 - score2) * 1.4 + logit(baselineRoundChance));
    const key = `${score1}:${score2}`;
    if (memo.has(key)) return memo.get(key);
    const p = team1RoundChance(score1 + score2 + 1);
    const result = p * winChance(score1 + 1, score2) + (1 - p) * winChance(score1, score2 + 1);
    memo.set(key, result);
    return result;
  }

  return winChance;
}

export function calculateMatchSwing({
  match,
  matchHistory = [],
  initialTeam1Probability = 0.5,
}) {
  const rounds = (match?.rounds || []).filter((round) => round?.winnerTeamId);
  const sideEvidence = historicalCtRoundRate(matchHistory, match?.map);
  const targetInitial = clamp(Number(initialTeam1Probability) || 0.5, 0.05, 0.95);

  let low = 0.2;
  let high = 0.8;
  for (let iteration = 0; iteration < 22; iteration += 1) {
    const middle = (low + high) / 2;
    const initial = probabilityEngine(match, middle, sideEvidence.rate)(0, 0);
    if (initial < targetInitial) low = middle;
    else high = middle;
  }

  const winChance = probabilityEngine(match, (low + high) / 2, sideEvidence.rate);
  let score1 = 0;
  let score2 = 0;
  let before = winChance(0, 0);
  const points = [{ round: 0, team1Probability: before, team2Probability: 1 - before }];

  const swings = rounds.map((round) => {
    if (round.winnerTeamId === "team-1") score1 += 1;
    if (round.winnerTeamId === "team-2") score2 += 1;
    const after = isMapFinished(score1, score2) ? (score1 > score2 ? 1 : 0) : winChance(score1, score2);
    const team1Change = after - before;
    const winnerIndex = round.winnerTeamId === "team-1" ? 0 : 1;
    const swing = {
      roundNumber: Number(round.number) || score1 + score2,
      winnerTeamId: round.winnerTeamId,
      winnerTeamName: match?.teams?.[winnerIndex]?.name || `Team ${winnerIndex + 1}`,
      beforeTeam1Probability: before,
      afterTeam1Probability: after,
      team1Change,
      winnerSwing: Math.abs(team1Change),
      score1,
      score2,
    };
    points.push({ round: swing.roundNumber, team1Probability: after, team2Probability: 1 - after });
    before = after;
    return swing;
  });

  const biggest = [...swings].sort((a, b) => b.winnerSwing - a.winnerSwing)[0] || null;
  return {
    initialTeam1Probability: points[0].team1Probability,
    points,
    swings,
    biggest,
    ctRoundRate: sideEvidence.rate,
    sideEvidenceRounds: sideEvidence.rounds,
  };
}

export function calculatePlayerWpa(match, swingAnalysis) {
  const playerById = new Map((match?.players || []).map((player) => [String(player.id), player]));
  const playerByName = new Map((match?.players || []).map((player) => [String(player.name || "").toLowerCase(), player]));
  const totals = new Map((match?.players || []).map((player) => [String(player.id), {
    playerId: player.id,
    playerName: player.name,
    teamId: player.teamId,
    wpa: 0,
    roundsCredited: 0,
    biggestRound: null,
  }]));

  const findPlayer = (id, name) => playerById.get(String(id || "")) || playerByName.get(String(name || "").toLowerCase());
  const completedRounds = (match?.rounds || []).filter((round) => round?.winnerTeamId);
  const roundSwingByNumber = new Map((swingAnalysis?.swings || []).map((swing) => [Number(swing.roundNumber), swing]));

  const rounds = completedRounds.map((round) => {
    const swing = roundSwingByNumber.get(Number(round.number));
    const winnerPlayers = (match?.players || []).filter((player) => player.teamId === round.winnerTeamId);
    const loserPlayers = (match?.players || []).filter((player) => player.teamId !== round.winnerTeamId);
    const weights = new Map(winnerPlayers.map((player) => [String(player.id), 0]));
    const lossWeights = new Map(loserPlayers.map((player) => [String(player.id), 0]));
    const addWeight = (id, name, value) => {
      const player = findPlayer(id, name);
      if (!player || player.teamId !== round.winnerTeamId) return;
      weights.set(String(player.id), (weights.get(String(player.id)) || 0) + value);
    };

    (round.killFeed || []).forEach((kill) => {
      addWeight(kill.killerId, kill.killerName, 1 + (kill.opening ? 1 : 0) + (kill.trade ? 0.35 : 0));
      addWeight(kill.assistId, kill.assistName, 0.45);
      const victim = findPlayer(kill.victimId, kill.victimName);
      if (victim && victim.teamId !== round.winnerTeamId) {
        lossWeights.set(String(victim.id), (lossWeights.get(String(victim.id)) || 0) + 1 + (kill.opening ? 1 : 0));
      }
    });
    if (round.clutch?.won) addWeight(round.clutch.playerId, round.clutch.playerName, 1.5 + Math.min(5, Number(round.clutch.opponents) || 1) * 0.65);
    if (round.bomb?.planted) addWeight(round.bomb.planterId, round.bomb.planterName, 0.6);
    if (round.bomb?.defused) addWeight(round.bomb.defuserId, round.bomb.defuserName, 1.1);

    let weightTotal = [...weights.values()].reduce((sum, value) => sum + value, 0);
    if (!weightTotal && winnerPlayers.length) {
      winnerPlayers.forEach((player) => weights.set(String(player.id), 1));
      weightTotal = winnerPlayers.length;
    }

    const roundWpa = Math.abs(Number(swing?.winnerSwing) || 0);
    let lossWeightTotal = [...lossWeights.values()].reduce((sum, value) => sum + value, 0);
    if (!lossWeightTotal && loserPlayers.length) {
      loserPlayers.forEach((player) => lossWeights.set(String(player.id), 1));
      lossWeightTotal = loserPlayers.length;
    }

    const applyContribution = (player, value) => {
      const total = totals.get(String(player.id));
      if (total && value !== 0) {
        total.wpa += value;
        total.roundsCredited += 1;
        if (!total.biggestRound || Math.abs(value) > Math.abs(total.biggestRound.wpa)) total.biggestRound = { roundNumber: Number(round.number), wpa: value };
      }
      return { playerId: player.id, playerName: player.name, teamId: player.teamId, wpa: value };
    };
    const positiveContributions = winnerPlayers.map((player) => {
      const value = weightTotal ? roundWpa * ((weights.get(String(player.id)) || 0) / weightTotal) : 0;
      return applyContribution(player, value);
    }).filter((entry) => entry.wpa > 0);
    const negativeContributions = loserPlayers.map((player) => {
      const value = lossWeightTotal ? -roundWpa * ((lossWeights.get(String(player.id)) || 0) / lossWeightTotal) : 0;
      return applyContribution(player, value);
    }).filter((entry) => entry.wpa < 0);
    const contributions = [...positiveContributions, ...negativeContributions]
      .sort((a, b) => b.wpa - a.wpa);

    return { roundNumber: Number(round.number), teamSwing: roundWpa, contributions };
  });

  return {
    rounds,
    players: [...totals.values()].sort((a, b) => b.wpa - a.wpa),
  };
}

function roundStateProbability({ teamId, alive1, alive2, ctTeamId, bombPlanted, ctRate }) {
  if (alive1 <= 0) return teamId === "team-1" ? 0 : 1;
  if (alive2 <= 0) return teamId === "team-1" ? 1 : 0;
  const team1IsCt = ctTeamId === "team-1";
  const baseTeam1 = team1IsCt ? ctRate : 1 - ctRate;
  const terroristTeamId = team1IsCt ? "team-2" : "team-1";
  const bombEffect = bombPlanted ? (terroristTeamId === "team-1" ? 0.85 : -0.85) : 0;
  const value = logit(baseTeam1) + (alive1 - alive2) * 0.92 + bombEffect;
  const team1Probability = logistic(value);
  return teamId === "team-1" ? team1Probability : 1 - team1Probability;
}

export function formatRoundSwing(value){
  return value==null || !Number.isFinite(Number(value)) ? '—' : `${Number(value)>=0?'+':''}${Number(value).toFixed(1)}%`;
}
export function calculatePlayerRoundSwing(match, swingAnalysis) {
  if(match?.archiveCompact)return {available:false,rounds:[],players:[],roundsPlayed:0};
  const players = match?.players || [];
  const completedRounds = (match?.rounds || []).filter((round) => round?.winnerTeamId);
  const playerById = new Map(players.map((player) => [String(player.id), player]));
  const playerByName = new Map(players.map((player) => [String(player.name || "").toLowerCase(), player]));
  const totals = new Map(players.map((player) => [String(player.id), {
    playerId: player.id,
    playerName: player.name,
    teamId: player.teamId,
    totalSwing: 0,
    wpa: 0,
    roundsCredited: 0,
    biggestRound: null,
  }]));
  const findPlayer = (id, name) => playerById.get(String(id || "")) || playerByName.get(String(name || "").toLowerCase());
  const ctRate = limitCtRate(Number(swingAnalysis?.ctRoundRate) || 0.5);

  const rounds = completedRounds.map((round) => {
    let alive1 = players.filter((player) => player.teamId === "team-1").length || 5;
    let alive2 = players.filter((player) => player.teamId === "team-2").length || 5;
    const ctTeamId = getCorrectedTeamSide(match, round, "team-1") === "CT" ? "team-1" : "team-2";
    const contributions = new Map(players.map((player) => [String(player.id), 0]));
    const add = (player, value) => {
      if (!player || !Number.isFinite(value)) return;
      contributions.set(String(player.id), (contributions.get(String(player.id)) || 0) + value);
    };

    (round.killFeed || []).forEach((kill) => {
      const killer = findPlayer(kill.killerId, kill.killerName);
      const victim = findPlayer(kill.victimId, kill.victimName);
      if (!killer || !victim || killer.teamId === victim.teamId) return;
      const before = roundStateProbability({ teamId: killer.teamId, alive1, alive2, ctTeamId, bombPlanted: false, ctRate });
      if (victim.teamId === "team-1") alive1 = Math.max(0, alive1 - 1);
      if (victim.teamId === "team-2") alive2 = Math.max(0, alive2 - 1);
      const after = roundStateProbability({ teamId: killer.teamId, alive1, alive2, ctTeamId, bombPlanted: false, ctRate });
      const value = Math.max(0, after - before);
      const assister = findPlayer(kill.assistId || kill.fallbackAssistId, kill.assistName || kill.fallbackAssistName);
      const assistShare = assister && assister.teamId === killer.teamId ? (kill.trade ? 0.25 : 0.2) : 0;
      add(killer, value * (1 - assistShare));
      add(assister, value * assistShare);
      add(victim, -value);
    });

    const currentWinnerChance = roundStateProbability({ teamId: round.winnerTeamId, alive1, alive2, ctTeamId, bombPlanted: Boolean(round.bomb?.planted), ctRate });
    const remainder = Math.max(0, 1 - currentWinnerChance);
    const winners = players.filter((player) => player.teamId === round.winnerTeamId);
    const losers = players.filter((player) => player.teamId !== round.winnerTeamId);
    const winnerWeights = winners.map((player) => Math.max(0.15, contributions.get(String(player.id)) || 0));
    const loserWeights = losers.map((player) => Math.max(0.15, -(contributions.get(String(player.id)) || 0)));
    const winnerTotal = winnerWeights.reduce((sum, value) => sum + value, 0) || 1;
    const loserTotal = loserWeights.reduce((sum, value) => sum + value, 0) || 1;
    winners.forEach((player, index) => add(player, remainder * winnerWeights[index] / winnerTotal));
    losers.forEach((player, index) => add(player, -remainder * loserWeights[index] / loserTotal));

    const roundContributions = players.map((player) => {
      const value = contributions.get(String(player.id)) || 0;
      const total = totals.get(String(player.id));
      total.totalSwing += value;
      if (value !== 0) total.roundsCredited += 1;
      if (!total.biggestRound || Math.abs(value) > Math.abs(total.biggestRound.wpa)) total.biggestRound = { roundNumber: Number(round.number), wpa: value };
      return { playerId: player.id, playerName: player.name, teamId: player.teamId, wpa: value };
    }).sort((a, b) => b.wpa - a.wpa);
    return { roundNumber: Number(round.number), teamSwing: remainder, contributions: roundContributions };
  });

  totals.forEach((total) => {
    total.wpa = completedRounds.length ? total.totalSwing / completedRounds.length : 0;
  });
  return { rounds, players: [...totals.values()].sort((a, b) => b.wpa - a.wpa), roundsPlayed: completedRounds.length };
}

export function summarizePlayerRoundSwingBySide(match, roundSwing, sideFilter = "all") {
  if(roundSwing?.available===false)return new Map();
  if (sideFilter === "all") {
    return new Map((roundSwing?.players || []).map((player) => [String(player.playerId), player]));
  }
  const wantedSide = sideFilter === "ct" ? "CT" : "TERRORIST";
  const players = match?.players || [];
  const totals = new Map(players.map((player) => [String(player.id), { ...player, playerId: player.id, playerName: player.name, totalSwing: 0, roundsPlayed: 0, wpa: 0 }]));
  const roundByNumber = new Map((match?.rounds || []).map((round) => [Number(round.number), round]));
  (roundSwing?.rounds || []).forEach((entry) => {
    const round = roundByNumber.get(Number(entry.roundNumber));
    entry.contributions.forEach((contribution) => {
      const player = totals.get(String(contribution.playerId));
      if (!player || getCorrectedTeamSide(match, round, player.teamId) !== wantedSide) return;
      player.totalSwing += Number(contribution.wpa) || 0;
      player.roundsPlayed += 1;
    });
  });
  totals.forEach((player) => {
    player.wpa = player.roundsPlayed ? player.totalSwing / player.roundsPlayed : 0;
  });
  return totals;
}
