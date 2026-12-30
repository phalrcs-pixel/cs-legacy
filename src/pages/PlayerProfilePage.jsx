import { EventLink, LinkedText, LinkRow, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import RatingScaleNote from "../components/RatingScaleNote.jsx";
import { useContext, useState } from "react";
import { buildPlayerStatsForSide } from "../utils/sideStats.js";
import { getPlayerMatchups } from "../utils/v19Insights.js";
import { calculateTournamentSummary, getPlayerSeasonHonors } from "../utils/seasonEngine.js";
import ProfileSectionNav from "../components/ProfileSectionNav.jsx";
import ProfileWrapped from "../wrapped/ProfileWrapped.jsx";
import { getTournamentPlacement, tournamentTierLabel } from "../utils/tournamentTier.js";
import {
  findPlayerProfile,
  getPlayerDisplayName,
  getPlayerVersionLabel,
  getPlayerVersions,
  playerVersionMatchesMatch,
} from "../utils/playerIdentity.js";
import { getSavedMatchTeamOutcome } from "../utils/matchOutcome.js";
import { getHistoricalOpponentRank, getTournamentStageMetadata } from "../utils/statScopes.js";
import PlayerProfileView from "../site/PlayerProfileView.jsx";
import "../site/profiles.css";

// Every profile shows the same event awards, so they are worked out once for the loaded history.
const awardsByHistory = new WeakMap();
function tournamentAwards(tournament, matchHistory) {
  let known = awardsByHistory.get(matchHistory);
  if (known?.size !== matchHistory.length) awardsByHistory.set(matchHistory, known = { size: matchHistory.length, events: new WeakMap() });
  if (!known.events.has(tournament)) known.events.set(tournament, calculateTournamentSummary(tournament, matchHistory));
  return known.events.get(tournament);
}

function clampSkill(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

function metricScore(value, floor, ceiling) {
  if (ceiling <= floor) return 50;
  return clampSkill(((Number(value) - floor) / (ceiling - floor)) * 100);
}

function weightedSkill(parts) {
  const totalWeight = parts.reduce((sum, [, weight]) => sum + weight, 0) || 1;
  return parts.reduce((sum, [score, weight]) => sum + clampSkill(score) * weight, 0) / totalWeight;
}

function sampleAdjustedSkill(rawScore, mapsPlayed) {
  // Shrink tiny samples toward neutral rather than letting a few hot maps create a 95+ skill.
  const confidence = Math.min(1, Math.max(0, Number(mapsPlayed) || 0) / 15);
  return clampSkill(50 + (rawScore - 50) * confidence);
}

function trackedSkillScore(rawScore, mapsPlayed, hasCategoryData = true) {
  // A skill with no tracked category activity should be 0, not a sample-shrunk
  // neutral score. This matters most for AWPing, clutching, and openings.
  if (!hasCategoryData) return 0;
  return sampleAdjustedSkill(rawScore, mapsPlayed);
}

function skillDetail(label, value, score) {
  return {
    label,
    value,
    score: clampSkill(score),
  };
}

function summarizeProfileRows(rows = []) {
  const totals = rows.reduce((summary, row) => {
    const stats = row.overallStats || row.stats || {};
    summary.maps += 1;
    summary.wins += row.didWin ? 1 : 0;
    summary.losses += row.result === "Loss" ? 1 : 0;
    summary.kills += Number(stats.kills) || 0;
    summary.assists += Number(stats.assists) || 0;
    summary.deaths += Number(stats.deaths) || 0;
    summary.ratingTotal += Number(stats.rating) || 0;
    summary.adrTotal += Number(stats.adr) || 0;
    summary.kastTotal += Number(stats.kasPercentage) || 0;
    summary.rounds += Number(stats.roundsPlayed) || 0;
    summary.damage += Number(stats.totalDamage) || 0;
    summary.kastRounds += Number(stats.kasRounds) || 0;
    summary.trackedMaps += stats.isLogTracked ? 1 : 0;
    summary.openingKills += Number(stats.openingKills) || 0;
    summary.openingDeaths += Number(stats.openingDeaths) || 0;
    summary.clutchesWon += Number(stats.clutchesWon) || 0;
    return summary;
  }, {
    maps: 0, wins: 0, losses: 0, kills: 0, assists: 0, deaths: 0,
    ratingTotal: 0, adrTotal: 0, kastTotal: 0, rounds: 0, damage: 0, kastRounds: 0,
    trackedMaps: 0, openingKills: 0, openingDeaths: 0, clutchesWon: 0,
  });

  const weightedTracked = totals.maps > 0 && totals.trackedMaps === totals.maps && totals.rounds > 0;
  return {
    ...totals,
    record: `${totals.wins}-${totals.losses}`,
    rating: totals.maps ? totals.ratingTotal / totals.maps : 0,
    adr: weightedTracked ? totals.damage / totals.rounds : totals.maps ? totals.adrTotal / totals.maps : 0,
    kast: weightedTracked ? (totals.kastRounds / totals.rounds) * 100 : totals.maps ? totals.kastTotal / totals.maps : 0,
    kd: totals.deaths ? totals.kills / totals.deaths : totals.kills,
  };
}

function PlayerProfilePage({
  playerName,
  playerDatabase = [],
  matchHistory,
  tournamentHistory,
  seasonStore,
  powerRankingSnapshots = [],
  setPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
  backPage,
  openWrapped,
  setSelectedTeamName,
  setTeamProfileBackPage,
  setSelectedPlayerName,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [profileSideFilter, setProfileSideFilter] = useState("all");
  const [expandedSkill, setExpandedSkill] = useState("");

function getPlayerStats(player, match, sideFilter = profileSideFilter) {
  const totals = buildPlayerStatsForSide(match, player, sideFilter);
  const totalDamage = sideFilter === "all"
    ? Number(player.advancedStats?.totalDamage) || 0
    : Number(totals.selectedDamage) || 0;

  return {
    kills: totals.totalKills,
    assists: totals.totalAssists,
    deaths: totals.totalDeaths,
    roundsPlayed: totals.roundsPlayed,
    kasPercentage: totals.kasPercentage,
    kasRounds: totals.kasRounds || 0,
    adr: Number(totals.averageAdr) || 0,
    rating: totals.playerRating === "N/A" ? 0 : Number(totals.playerRating),
    totalDamage,
    openingKills: totals.openingKills || 0,
    openingDeaths: totals.openingDeaths || 0,
    openingRoundWins: totals.openingRoundWins || 0,
    openingSuccessPercentage: totals.openingSuccessPercentage || 0,
    openingRoundWinPercentage: totals.openingRoundWinPercentage || 0,
    tradeKills: totals.tradeKills || 0,
    tradedDeaths: totals.tradedDeaths || 0,
    clutchAttempts: totals.clutchAttempts || 0,
    clutchesWon: totals.clutchesWon || 0,
    clutchDetails: totals.clutchDetails || [],
    twoKillRounds: totals.twoKillRounds || 0,
    threeKillRounds: totals.threeKillRounds || 0,
    fourKillRounds: totals.fourKillRounds || 0,
    fiveKillRounds: totals.fiveKillRounds || 0,
    ctSplit: totals.ctSplit,
    tSplit: totals.tSplit,
    weaponKills: totals.weaponKills || {},
    bombPlants: totals.bombPlants || 0,
    bombDefuses: totals.bombDefuses || 0,
    isLogTracked: totals.isLogTracked,
  };
}

  const normalizedPlayerName =
    (playerName || "").trim().toLowerCase();

  const selectedProfile = findPlayerProfile(playerDatabase, playerName) || { name: playerName };
  const profileDisplayName = getPlayerDisplayName(selectedProfile);
  const playerVersions = getPlayerVersions(playerDatabase, selectedProfile);

  const seasonHonors = getPlayerSeasonHonors(selectedProfile, seasonStore, tournamentHistory, matchHistory);

  const matchResults = [];

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch.players ||
      !completedMatch.rounds
    ) {
      return;
    }

    const player =
      completedMatch.players.find(
        (currentPlayer) =>
          playerVersionMatchesMatch(selectedProfile, currentPlayer, completedMatch)
      );

    if (!player) {
      return;
    }

const stats = getPlayerStats(
    player,
    completedMatch
);
const overallStats = profileSideFilter === "all"
  ? stats
  : getPlayerStats(player, completedMatch, "all");

    if (!stats || !overallStats) {
      return;
    }

const playerTeam = completedMatch.teams.find(
  (team) => team.id === player.teamId
);

const playerTeamName = playerTeam
  ? playerTeam.name
  : "";
const historicalOpponent = getHistoricalOpponentRank(
  savedMatch,
  player.teamId,
  playerTeamName,
  powerRankingSnapshots
);
const stageMetadata = getTournamentStageMetadata(savedMatch);

const outcome = getSavedMatchTeamOutcome(savedMatch, {
  teamId: player.teamId,
  teamName: playerTeamName,
});

if (!outcome) {
  return;
}

 matchResults.push({
  id: savedMatch.id,
  savedMatch,

  matchName:
    savedMatch.matchName ||
    completedMatch.matchName ||
    "Unnamed Match",

  map:
    savedMatch.map ||
    completedMatch.map ||
    "Unknown Map",

  team1Score:
    outcome.team1Score,

  team2Score:
    outcome.team2Score,

  completedAt:
    savedMatch.completedAt,

  result: outcome.result,
  didWin: outcome.result === "Win",

  stats,
  overallStats,
  tournamentId: savedMatch.tournamentId || null,
  tournamentName: savedMatch.tournamentName || "",
  tournamentRound: savedMatch.tournamentRound || savedMatch.tournamentMatch?.stageName || "",
  stageMetadata,
  playerTeamName,
  opponentTeamName: completedMatch.teams[outcome.opponentIndex]?.name || "",
  ownScore: [outcome.selectedTeamScore, outcome.opponentScore],
  opponentName: historicalOpponent.opponent?.name || "",
  opponentRank: historicalOpponent.rank,
  opponentRankingEvent: historicalOpponent.snapshot?.tournamentName || "",

  fullMatch: {
    ...completedMatch,
    completedAt: savedMatch.completedAt,
  },
});
  });

matchResults.sort((a, b) => {
  const aTime = Date.parse(a.completedAt || a.fullMatch?.completedAt || "") || 0;
  const bTime = Date.parse(b.completedAt || b.fullMatch?.completedAt || "") || 0;
  return bTime - aTime;
});

const totals = matchResults.reduce(
  (currentTotals, match) => {
    currentTotals.kills +=
      match.stats.kills;

    currentTotals.assists +=
      match.stats.assists;

    currentTotals.deaths +=
      match.stats.deaths;

    currentTotals.adr +=
      match.stats.adr;

    currentTotals.rating +=
      match.stats.rating;

    currentTotals.kas +=
      Number(
        match.stats.kasPercentage
      ) || 0;

    return currentTotals;
  },
  {
    kills: 0,
    assists: 0,
    deaths: 0,
    adr: 0,
    rating: 0,
    kas: 0,
  }
);

const trackedAdvancedTotals = matchResults.reduce(
  (currentTotals, match) => {
    if (!match.stats.isLogTracked) {
      return currentTotals;
    }

    currentTotals.matches += 1;
    currentTotals.openingKills += match.stats.openingKills;
    currentTotals.openingDeaths += match.stats.openingDeaths;
    currentTotals.tradeKills += match.stats.tradeKills;
    currentTotals.tradedDeaths += match.stats.tradedDeaths;
    currentTotals.clutchesWon += match.stats.clutchesWon;
    currentTotals.clutchAttempts += match.stats.clutchAttempts;
    currentTotals.trackedDeaths += match.stats.deaths;
    currentTotals.totalDamage += match.stats.totalDamage;
    currentTotals.roundsPlayed += match.stats.roundsPlayed;
    currentTotals.kastRounds += match.stats.kasRounds;
    currentTotals.openingRoundWins += match.stats.openingRoundWins;
    currentTotals.bombPlants += match.stats.bombPlants;
    currentTotals.bombDefuses += match.stats.bombDefuses;
    currentTotals.clutchDetails.push(...(match.stats.clutchDetails || []));
    currentTotals.twoKillRounds += match.stats.twoKillRounds;
    currentTotals.threeKillRounds += match.stats.threeKillRounds;
    currentTotals.fourKillRounds += match.stats.fourKillRounds;
    currentTotals.fiveKillRounds += match.stats.fiveKillRounds;

    [
      ["ct", match.stats.ctSplit],
      ["t", match.stats.tSplit],
    ].forEach(([side, split]) => {
      if (!split) {
        return;
      }

      currentTotals[side].kills += Number(split.kills) || 0;
      currentTotals[side].assists += Number(split.assists) || 0;
      currentTotals[side].deaths += Number(split.deaths) || 0;
      currentTotals[side].damage += Number(split.damage) || 0;
      currentTotals[side].rounds += Number(split.rounds) || 0;
      currentTotals[side].kastRounds += Number(split.kastRounds) || 0;
    });

    Object.entries(match.stats.weaponKills || {}).forEach(
      ([weapon, kills]) => {
        currentTotals.weaponKills[weapon] =
          (currentTotals.weaponKills[weapon] || 0) + Number(kills || 0);
      }
    );

    return currentTotals;
  },
  {
    matches: 0,
    openingKills: 0,
    openingDeaths: 0,
    tradeKills: 0,
    tradedDeaths: 0,
    clutchesWon: 0,
    clutchAttempts: 0,
    trackedDeaths: 0,
    totalDamage: 0,
    roundsPlayed: 0,
    kastRounds: 0,
    openingRoundWins: 0,
    bombPlants: 0,
    bombDefuses: 0,
    clutchDetails: [],
    twoKillRounds: 0,
    threeKillRounds: 0,
    fourKillRounds: 0,
    fiveKillRounds: 0,
    ct: { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0, kastRounds: 0 },
    t: { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0, kastRounds: 0 },
    weaponKills: {},
  }
);

const hasTrackedAdvancedStats = trackedAdvancedTotals.matches > 0;

const careerCtAdr =
  trackedAdvancedTotals.ct.rounds === 0
    ? 0
    : trackedAdvancedTotals.ct.damage / trackedAdvancedTotals.ct.rounds;

const careerTAdr =
  trackedAdvancedTotals.t.rounds === 0
    ? 0
    : trackedAdvancedTotals.t.damage / trackedAdvancedTotals.t.rounds;

const careerWeaponKills = Object.entries(
  trackedAdvancedTotals.weaponKills
)
  .sort(([, killsA], [, killsB]) => killsB - killsA)
  .slice(0, 8);

const careerOpeningDuels =
  trackedAdvancedTotals.openingKills + trackedAdvancedTotals.openingDeaths;

const careerOpeningSuccess =
  careerOpeningDuels === 0
    ? 0
    : (trackedAdvancedTotals.openingKills / careerOpeningDuels) * 100;

const careerOpeningConversion =
  trackedAdvancedTotals.openingKills === 0
    ? 0
    : (trackedAdvancedTotals.openingRoundWins /
        trackedAdvancedTotals.openingKills) *
      100;

const careerTradedDeathPercentage =
  trackedAdvancedTotals.trackedDeaths === 0
    ? 0
    : (trackedAdvancedTotals.tradedDeaths / trackedAdvancedTotals.trackedDeaths) * 100;

const careerCtKast =
  trackedAdvancedTotals.ct.rounds === 0
    ? 0
    : (trackedAdvancedTotals.ct.kastRounds /
        trackedAdvancedTotals.ct.rounds) *
      100;

const careerTKast =
  trackedAdvancedTotals.t.rounds === 0
    ? 0
    : (trackedAdvancedTotals.t.kastRounds /
        trackedAdvancedTotals.t.rounds) *
      100;

const careerClutchBreakdown = {
  1: { attempts: 0, wins: 0 },
  2: { attempts: 0, wins: 0 },
  3: { attempts: 0, wins: 0 },
  4: { attempts: 0, wins: 0 },
  5: { attempts: 0, wins: 0 },
};

trackedAdvancedTotals.clutchDetails.forEach((detail) => {
  const opponents = Math.min(5, Math.max(1, Number(detail.opponents) || 1));
  careerClutchBreakdown[opponents].attempts += 1;

  if (detail.won) {
    careerClutchBreakdown[opponents].wins += 1;
  }
});

const playerMapTotals = {};

matchResults.forEach((match) => {
  const mapName = match.map || "Unknown Map";

  if (!playerMapTotals[mapName]) {
    playerMapTotals[mapName] = {
      name: mapName,
      matches: 0,
      wins: 0,
      losses: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      ratingTotal: 0,
      adrTotal: 0,
      kasTotal: 0,
      trackedDamage: 0,
      trackedRounds: 0,
      trackedKastRounds: 0,
      trackedMatches: 0,
      openingKills: 0,
      openingDeaths: 0,
      tradeKills: 0,
      clutchesWon: 0,
      aces: 0,
    };
  }

  const map = playerMapTotals[mapName];
  map.matches += 1;
  map.wins += match.result === "Win" ? 1 : 0;
  map.losses += match.result === "Loss" ? 1 : 0;
  map.kills += match.stats.kills;
  map.assists += match.stats.assists;
  map.deaths += match.stats.deaths;
  map.ratingTotal += match.stats.rating;
  map.adrTotal += match.stats.adr;
  map.kasTotal += Number(match.stats.kasPercentage) || 0;
  map.openingKills += match.stats.openingKills;
  map.openingDeaths += match.stats.openingDeaths;
  map.tradeKills += match.stats.tradeKills;
  map.clutchesWon += match.stats.clutchesWon;
  map.aces += match.stats.fiveKillRounds;

  if (match.stats.isLogTracked) {
    map.trackedMatches += 1;
    map.trackedDamage += match.stats.totalDamage;
    map.trackedRounds += match.stats.roundsPlayed;
    map.trackedKastRounds += match.stats.kasRounds;
  }
});

const playerMapStats = Object.values(playerMapTotals)
  .map((map) => {
    const useWeightedTracked =
      map.trackedMatches === map.matches && map.trackedRounds > 0;
    const openingDuels = map.openingKills + map.openingDeaths;

    return {
      ...map,
      winPercentage: map.matches === 0 ? 0 : (map.wins / map.matches) * 100,
      kd: map.deaths === 0 ? map.kills : map.kills / map.deaths,
      rating: map.matches === 0 ? 0 : map.ratingTotal / map.matches,
      adr: useWeightedTracked
        ? map.trackedDamage / map.trackedRounds
        : map.matches === 0
          ? 0
          : map.adrTotal / map.matches,
      kast: useWeightedTracked
        ? (map.trackedKastRounds / map.trackedRounds) * 100
        : map.matches === 0
          ? 0
          : map.kasTotal / map.matches,
      openingSuccess:
        openingDuels === 0 ? 0 : (map.openingKills / openingDuels) * 100,
    };
  })
  .sort((mapA, mapB) => {
    if (mapB.rating !== mapA.rating) {
      return mapB.rating - mapA.rating;
    }

    return mapB.matches - mapA.matches;
  });

const recentForm = matchResults.slice(0, 10);
const recentFormRating =
  recentForm.length === 0
    ? 0
    : recentForm.reduce((sum, match) => sum + match.stats.rating, 0) /
      recentForm.length;
const recentFormAdr =
  recentForm.length === 0
    ? 0
    : recentForm.reduce((sum, match) => sum + match.stats.adr, 0) /
      recentForm.length;

const stagePerformance = [
  ["Group Stage", (row) => row.stageMetadata?.isGroup],
  ["Playoffs", (row) => row.stageMetadata?.isPlayoff],
  ["Quarterfinals", (row) => row.stageMetadata?.isQuarterfinal],
  ["Semifinals", (row) => row.stageMetadata?.isSemifinal],
  ["Finals", (row) => row.stageMetadata?.isFinal],
].map(([label, predicate]) => ({
  label,
  ...summarizeProfileRows(matchResults.filter(predicate)),
}));

const rankedOpponentRows = matchResults.filter((row) => Number.isFinite(Number(row.opponentRank)) && Number(row.opponentRank) > 0);
const opponentStrengthStats = [5, 10, 20, 30, 50].map((threshold) => ({
  threshold,
  ...summarizeProfileRows(rankedOpponentRows.filter((row) => Number(row.opponentRank) <= threshold)),
}));
const unrankedOpponentMaps = matchResults.length - rankedOpponentRows.length;

const tournamentEventGroups = new Map();
matchResults.forEach((row) => {
  if (!row.tournamentId) return;
  if (!tournamentEventGroups.has(row.tournamentId)) tournamentEventGroups.set(row.tournamentId, []);
  tournamentEventGroups.get(row.tournamentId).push(row);
});
const tournamentEventStats = [...tournamentEventGroups.entries()].map(([tournamentId, rows]) => {
  const archivedTournament = (tournamentHistory || []).find((item) => item?.id === tournamentId);
  const overall = summarizeProfileRows(rows);
  const groups = summarizeProfileRows(rows.filter((row) => row.stageMetadata?.isGroup));
  const playoffs = summarizeProfileRows(rows.filter((row) => row.stageMetadata?.isPlayoff));
  const teamName = rows.find((row) => row.playerTeamName)?.playerTeamName || "";
  return {
    tournamentId,
    name: archivedTournament?.name || rows.find((row) => row.tournamentName)?.tournamentName || "Tournament",
    tier: archivedTournament ? tournamentTierLabel(archivedTournament) : "",
    placement: archivedTournament && teamName ? getTournamentPlacement(archivedTournament, teamName) : "",
    teamName,
    completedAt: archivedTournament?.completedAt || rows[0]?.completedAt || "",
    overall,
    groups,
    playoffs,
  };
}).sort((a, b) => (Date.parse(b.completedAt || "") || 0) - (Date.parse(a.completedAt || "") || 0));

const careerHighs = {
  kills: null,
  assists: null,
  adr: null,
  rating: null,
  multikills: null,
};

matchResults.forEach((match) => {
  if (
    !careerHighs.kills ||
    match.stats.kills >
      careerHighs.kills.stats.kills
  ) {
    careerHighs.kills = match;
  }

  if (
    !careerHighs.assists ||
    match.stats.assists >
      careerHighs.assists.stats.assists
  ) {
    careerHighs.assists = match;
  }

  if (
    !careerHighs.adr ||
    match.stats.adr >
      careerHighs.adr.stats.adr
  ) {
    careerHighs.adr = match;
  }

  if (
    !careerHighs.rating ||
    match.stats.rating >
      careerHighs.rating.stats.rating
  ) {
    careerHighs.rating = match;
  }
});

function openCareerHigh(match) {
  if (!match) {
    return;
  }

  setSelectedHistoryMatch(
    match.fullMatch
  );

  setSummaryBackPage(
    "player-profile"
  );

  setPage("history-summary");
}
  
  const matchesPlayed = matchResults.length;

const wins = matchResults.filter(
  (match) => match.result === "Win"
).length;

const losses = matchResults.filter(
  (match) => match.result === "Loss"
).length;

const ties = matchResults.filter(
  (match) => match.result === "Tie"
).length;

const winPercentage =
  matchesPlayed === 0
    ? 0
    : (wins / matchesPlayed) * 100;

  const careerKd =
    totals.deaths === 0
      ? totals.kills
      : totals.kills / totals.deaths;

const allMatchesLogTracked =
  trackedAdvancedTotals.matches === matchesPlayed &&
  trackedAdvancedTotals.roundsPlayed > 0;

const averageAdr =
  allMatchesLogTracked
    ? trackedAdvancedTotals.totalDamage / trackedAdvancedTotals.roundsPlayed
    : matchesPlayed === 0
      ? 0
      : totals.adr / matchesPlayed;

const averageKas =
  allMatchesLogTracked
    ? (trackedAdvancedTotals.kastRounds / trackedAdvancedTotals.roundsPlayed) * 100
    : matchesPlayed === 0
      ? 0
      : totals.kas / matchesPlayed;

const averageRating =
  matchesPlayed === 0
    ? 0
    : totals.rating / matchesPlayed;

function getKasLevel(kas) {
  if (kas < 60) {
    return "bad";
  }

  if (kas < 75) {
    return "okay";
  }

  return "great";
}

function getAdrLevel(adr) {
  if (adr < 65) {
    return "bad";
  }

  if (adr < 80) {
    return "okay";
  }

  return "great";
}

function getRatingLevel(rating) {
  if (rating < 0.9) {
    return "bad";
  }

  if (rating < 1.1) {
    return "okay";
  }

  return "great";
}

  const bestMatch =
    matchResults.length === 0
      ? null
      : matchResults.reduce(
          (best, current) =>
            current.stats.rating >
            best.stats.rating
              ? current
              : best
        );

  let mvpCount = 0;

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch.players ||
      !completedMatch.rounds
    ) {
      return;
    }

    let highestRating = -Infinity;
    let mvpName = "";

    completedMatch.players.forEach(
      (player) => {
// Match MVP always uses the whole match, whatever side is selected.
const stats = getPlayerStats(
    player,
    completedMatch,
    "all"
);

        if (
          stats &&
          stats.rating > highestRating
        ) {
          highestRating = stats.rating;
          mvpName = player.name;
        }
      }
    );

    if (
      (mvpName || "")
        .trim()
        .toLowerCase() ===
      normalizedPlayerName
    ) {
      mvpCount += 1;
    }
  });

const milestoneLevels = {
  kills: [
    100,
    250,
    500,
    1000,
    1500,
    2000,
    2500,
    5000,
  ],

  assists: [
    100,
    250,
    500,
    1000,
  ],

  matches: [
    10,
    25,
    50,
    100,
    250,
  ],

  mvps: [
    5,
    10,
    25,
    50,
    100,
  ],
};

function getReachedMilestones(
  value,
  milestones
) {
  return milestones.filter(
    (milestone) =>
      value >= milestone
  );
}

const reachedMilestones = {
  kills: getReachedMilestones(
    totals.kills,
    milestoneLevels.kills
  ),

  assists: getReachedMilestones(
    totals.assists,
    milestoneLevels.assists
  ),

  matches: getReachedMilestones(
    matchesPlayed,
    milestoneLevels.matches
  ),

  mvps: getReachedMilestones(
    mvpCount,
    milestoneLevels.mvps
  ),
};

const playerMilestones = [
  ...reachedMilestones.kills.map(
    (milestone) => ({
      id: `kills-${milestone}`,
      icon: "🎯",
      label:
        `${milestone.toLocaleString()} Career Kills`,
    })
  ),

  ...reachedMilestones.assists.map(
    (milestone) => ({
      id: `assists-${milestone}`,
      icon: "🤝",
      label:
        `${milestone.toLocaleString()} Career Assists`,
    })
  ),

  ...reachedMilestones.matches.map(
    (milestone) => ({
      id: `matches-${milestone}`,
      icon: "🎮",
      label:
        `${milestone} Matches Played`,
    })
  ),

  ...reachedMilestones.mvps.map(
    (milestone) => ({
      id: `mvps-${milestone}`,
      icon: "⭐",
      label:
        `${milestone} Match MVPs`,
    })
  ),
];

const resolvedTournamentHistory = (tournamentHistory || []).map((tournament) => {
  const derived = tournamentAwards(tournament, matchHistory || []);
  const tournamentPlayerMatch = (matchHistory || []).find((savedMatch) => {
    if (savedMatch?.tournamentId !== tournament.id) return false;
    const completedMatch = savedMatch?.match || savedMatch;
    return (completedMatch?.players || []).some((player) => player?.name?.trim().toLowerCase() === normalizedPlayerName);
  });
  const completedMatch = tournamentPlayerMatch?.match || tournamentPlayerMatch;
  const tournamentPlayer = (completedMatch?.players || []).find((player) => player?.name?.trim().toLowerCase() === normalizedPlayerName);
  const tournamentTeam = tournamentPlayer ? (completedMatch?.teams || []).find((team) => team.id === tournamentPlayer.teamId) : null;
  return {
    ...tournament,
    resolvedTier: tournamentTierLabel(tournament, true),
    resolvedPlacement: tournamentTeam?.name ? getTournamentPlacement(tournament, tournamentTeam.name) : "Participant",
    resolvedMvp: derived.mvp || null,
    resolvedAllStarTeam: derived.allStarTeam || [],
    resolvedEvps: derived.evps || [],
  };
});

const tournamentMvps = resolvedTournamentHistory.filter(
  (tournament) =>
    tournament.resolvedMvp?.name?.trim().toLowerCase() === normalizedPlayerName
);

const tournamentAllStars = resolvedTournamentHistory.filter((tournament) =>
  (tournament.resolvedAllStarTeam || []).some(
    (candidate) => candidate?.name?.trim().toLowerCase() === normalizedPlayerName
  )
);

const tournamentEvps = resolvedTournamentHistory.filter((tournament) =>
  (tournament.resolvedEvps || []).some(
    (candidate) => candidate?.name?.trim().toLowerCase() === normalizedPlayerName
  )
);

const tournamentChampionships =
  resolvedTournamentHistory.filter(
    (tournament) => {
      if (!tournament.champion) {
        return false;
      }

      return tournamentMatchesPlayerTeam(
        tournament
      );
    }
  );

function tournamentMatchesPlayerTeam(
  tournament
) {
  const tournamentMatches =
    matchHistory.filter(
      (savedMatch) =>
        savedMatch.tournamentId ===
        tournament.id
    );

  return tournamentMatches.some(
    (savedMatch) => {
      const completedMatch =
        savedMatch.match;

      if (!completedMatch) {
        return false;
      }

      const player =
        completedMatch.players.find(
          (currentPlayer) =>
            currentPlayer.name
              .trim()
              .toLowerCase() ===
            normalizedPlayerName
        );

      if (!player) {
        return false;
      }

      const playerTeam =
        completedMatch.teams.find(
          (team) =>
            team.id === player.teamId
        );

      if (!playerTeam) {
        return false;
      }

      return (
        playerTeam.name
          .trim()
          .toLowerCase() ===
        tournament.champion.name
          .trim()
          .toLowerCase()
      );
    }
  );
}

const currentTeamName =
  matchResults.length > 0
    ? (() => {
        const mostRecentMatch =
          matchHistory.find(
            (savedMatch) => {
              const completedMatch =
                savedMatch.match ||
                savedMatch;

              return completedMatch.players?.some(
                (player) =>
                  player.name
                    .trim()
                    .toLowerCase() ===
                  normalizedPlayerName
              );
            }
          );

        const completedMatch =
          mostRecentMatch?.match ||
          mostRecentMatch;

        const player =
          completedMatch?.players?.find(
            (currentPlayer) =>
              currentPlayer.name
                .trim()
                .toLowerCase() ===
              normalizedPlayerName
          );

        const team =
          completedMatch?.teams?.find(
            (currentTeam) =>
              currentTeam.id ===
              player?.teamId
          );

        return team?.name || "";
      })()
    : "";

const careerMatchups = getPlayerMatchups(matchHistory, playerName).slice(0, 12);
const careerRounds = matchResults.reduce(
  (sum, result) => sum + (Number(result.stats.roundsPlayed) || 0),
  0
);
const killsPerRound = careerRounds === 0 ? 0 : totals.kills / careerRounds;
const assistsPerRound = careerRounds === 0 ? 0 : totals.assists / careerRounds;
const deathsPerRound = careerRounds === 0 ? 0 : totals.deaths / careerRounds;
const threePlusKillRounds =
  trackedAdvancedTotals.threeKillRounds +
  trackedAdvancedTotals.fourKillRounds +
  trackedAdvancedTotals.fiveKillRounds;
const multiKillImpact =
  trackedAdvancedTotals.roundsPlayed === 0
    ? 0
    : ((trackedAdvancedTotals.twoKillRounds +
        trackedAdvancedTotals.threeKillRounds +
        trackedAdvancedTotals.fourKillRounds +
        trackedAdvancedTotals.fiveKillRounds) /
        trackedAdvancedTotals.roundsPlayed) *
      100;
const clutchSuccess =
  trackedAdvancedTotals.clutchAttempts === 0
    ? 0
    : (trackedAdvancedTotals.clutchesWon / trackedAdvancedTotals.clutchAttempts) * 100;

const trackedRounds = Math.max(0, Number(trackedAdvancedTotals.roundsPlayed) || 0);
const openingAttemptsPerRound = trackedRounds === 0 ? 0 : careerOpeningDuels / trackedRounds;
const openingKillsPerRound = trackedRounds === 0 ? 0 : trackedAdvancedTotals.openingKills / trackedRounds;
const openingKd = trackedAdvancedTotals.openingDeaths === 0
  ? trackedAdvancedTotals.openingKills
  : trackedAdvancedTotals.openingKills / trackedAdvancedTotals.openingDeaths;
const tradeKillsPerRound = trackedRounds === 0 ? 0 : trackedAdvancedTotals.tradeKills / trackedRounds;
const awpKills = Object.entries(trackedAdvancedTotals.weaponKills || {}).reduce((sum, [weapon, kills]) => {
  const key = String(weapon || "").toLowerCase();
  return sum + (key.includes("awp") ? Number(kills) || 0 : 0);
}, 0);
const awpKillsPerRound = trackedRounds === 0 ? 0 : awpKills / trackedRounds;
const awpKillShare = totals.kills === 0 ? 0 : (awpKills / totals.kills) * 100;

const basePerformanceScore = weightedSkill([
  [metricScore(averageRating, 0.78, 1.42), 0.45],
  [metricScore(averageAdr, 55, 100), 0.30],
  [metricScore(averageKas, 55, 80), 0.25],
]);
const firepowerRaw = weightedSkill([
  [basePerformanceScore, 0.55],
  [metricScore(killsPerRound, 0.45, 0.90), 0.30],
  [metricScore(multiKillImpact, 5, 28), 0.15],
]);
const entryRaw = weightedSkill([
  [metricScore(openingAttemptsPerRound, 0.05, 0.24), 0.30],
  [metricScore(careerOpeningSuccess, 38, 65), 0.35],
  [basePerformanceScore, 0.20],
  [metricScore(careerOpeningConversion, 45, 80), 0.15],
]);
const tradingRaw = weightedSkill([
  [metricScore(tradeKillsPerRound, 0.03, 0.18), 0.45],
  [metricScore(careerTradedDeathPercentage, 10, 35), 0.35],
  [metricScore(assistsPerRound, 0.08, 0.25), 0.20],
]);
const openingRaw = weightedSkill([
  [metricScore(openingKd, 0.65, 1.65), 0.35],
  [metricScore(careerOpeningSuccess, 38, 65), 0.30],
  [metricScore(openingKillsPerRound, 0.03, 0.16), 0.20],
  [metricScore(careerOpeningConversion, 45, 80), 0.15],
]);
const clutchDifficultyPoints = Object.entries(careerClutchBreakdown).reduce(
  (sum, [opponents, row]) => sum + row.wins * Number(opponents),
  0
);
const clutchPointsPerMap = matchesPlayed === 0 ? 0 : clutchDifficultyPoints / matchesPlayed;
const clutchRaw = weightedSkill([
  [metricScore(clutchSuccess, 5, 40), 0.45],
  [metricScore(clutchPointsPerMap, 0, 1.5), 0.35],
  [basePerformanceScore, 0.20],
]);
const awpingRaw = weightedSkill([
  [metricScore(awpKillsPerRound, 0.02, 0.42), 0.50],
  [metricScore(awpKillShare, 5, 55), 0.25],
  [basePerformanceScore, 0.25],
]);

const hasOpeningData = careerOpeningDuels > 0;
const hasTradingData = trackedAdvancedTotals.tradeKills > 0 || totals.assists > 0;
const hasClutchData = trackedAdvancedTotals.clutchAttempts > 0;
const hasAwpData = awpKills > 0;

const playerSkillRatings = [
  {
    id: "firepower", icon: "⚡", label: "Firepower",
    score: trackedSkillScore(firepowerRaw, matchesPlayed, trackedRounds > 0),
    details: [
      skillDetail("Kills / round", killsPerRound.toFixed(2), metricScore(killsPerRound, 0.45, 0.90)),
      skillDetail("ADR", averageAdr.toFixed(1), metricScore(averageAdr, 55, 100)),
      skillDetail("Multi-kill rounds", `${multiKillImpact.toFixed(1)}%`, metricScore(multiKillImpact, 5, 28)),
      skillDetail("Rating", averageRating.toFixed(2), metricScore(averageRating, 0.78, 1.42)),
    ],
  },
  {
    id: "entrying", icon: "🚪", label: "Entrying",
    score: trackedSkillScore(entryRaw, matchesPlayed, hasOpeningData),
    details: [
      skillDetail("Opening attempts / round", openingAttemptsPerRound.toFixed(2), metricScore(openingAttemptsPerRound, 0.05, 0.24)),
      skillDetail("Opening success", `${careerOpeningSuccess.toFixed(1)}%`, metricScore(careerOpeningSuccess, 38, 65)),
      skillDetail("Win after opening kill", `${careerOpeningConversion.toFixed(1)}%`, metricScore(careerOpeningConversion, 45, 80)),
      skillDetail("Opening K-D", `${trackedAdvancedTotals.openingKills}-${trackedAdvancedTotals.openingDeaths}`, metricScore(openingKd, 0.65, 1.65)),
    ],
  },
  {
    id: "trading", icon: "↔", label: "Trading",
    score: trackedSkillScore(tradingRaw, matchesPlayed, hasTradingData),
    details: [
      skillDetail("Trade kills / round", tradeKillsPerRound.toFixed(2), metricScore(tradeKillsPerRound, 0.03, 0.18)),
      skillDetail("Trade kills", String(trackedAdvancedTotals.tradeKills), metricScore(tradeKillsPerRound, 0.03, 0.18)),
      skillDetail("Deaths traded", `${careerTradedDeathPercentage.toFixed(1)}%`, metricScore(careerTradedDeathPercentage, 10, 35)),
      skillDetail("Assists / round", assistsPerRound.toFixed(2), metricScore(assistsPerRound, 0.08, 0.25)),
    ],
  },
  {
    id: "opening", icon: "🎯", label: "Opening",
    score: trackedSkillScore(openingRaw, matchesPlayed, hasOpeningData),
    details: [
      skillDetail("Opening K-D", `${trackedAdvancedTotals.openingKills}-${trackedAdvancedTotals.openingDeaths}`, metricScore(openingKd, 0.65, 1.65)),
      skillDetail("Opening success", `${careerOpeningSuccess.toFixed(1)}%`, metricScore(careerOpeningSuccess, 38, 65)),
      skillDetail("Opening kills / round", openingKillsPerRound.toFixed(2), metricScore(openingKillsPerRound, 0.03, 0.16)),
      skillDetail("Round conversion", `${careerOpeningConversion.toFixed(1)}%`, metricScore(careerOpeningConversion, 45, 80)),
    ],
  },
  {
    id: "clutching", icon: "🧊", label: "Clutching",
    score: trackedSkillScore(clutchRaw, matchesPlayed, hasClutchData),
    details: [
      skillDetail("Clutches won", `${trackedAdvancedTotals.clutchesWon}/${trackedAdvancedTotals.clutchAttempts}`, metricScore(clutchSuccess, 5, 40)),
      skillDetail("Clutch success", `${clutchSuccess.toFixed(1)}%`, metricScore(clutchSuccess, 5, 40)),
      skillDetail("Difficulty points", clutchDifficultyPoints.toFixed(0), metricScore(clutchPointsPerMap, 0, 1.5)),
      ...[1, 2, 3, 4, 5].map((opponents) => {
        const row = careerClutchBreakdown[opponents];
        const pct = row.attempts === 0 ? 0 : (row.wins / row.attempts) * 100;
        return skillDetail(`1v${opponents}`, `${row.wins}/${row.attempts}`, row.attempts === 0 ? 0 : metricScore(pct, 0, Math.max(25, 70 - (opponents - 1) * 10)));
      }),
    ],
  },
  {
    id: "awping", icon: "🔭", label: "AWPing",
    score: trackedSkillScore(awpingRaw, matchesPlayed, hasAwpData),
    details: [
      skillDetail("AWP kills", String(awpKills), hasAwpData ? metricScore(awpKillsPerRound, 0.02, 0.42) : 0),
      skillDetail("AWP kills / round", awpKillsPerRound.toFixed(2), hasAwpData ? metricScore(awpKillsPerRound, 0.02, 0.42) : 0),
      skillDetail("AWP kill share", `${awpKillShare.toFixed(1)}%`, hasAwpData ? metricScore(awpKillShare, 5, 55) : 0),
      skillDetail("Overall rating", averageRating.toFixed(2), hasAwpData ? metricScore(averageRating, 0.78, 1.42) : 0),
    ],
  },
];

if (publicSite) return (
  <PlayerProfileView
    key={playerName}
    playerName={playerName}
    normalizedName={normalizedPlayerName}
    profile={selectedProfile}
    displayName={profileDisplayName}
    teamName={currentTeamName}
    versions={playerVersions}
    side={profileSideFilter}
    setSide={setProfileSideFilter}
    onBack={() => setPage(backPage)}
    openWrapped={openWrapped}
    onVersion={(name) => setSelectedPlayerName?.(name)}
    onOpenMatch={(result) => {
      // The saved record carries the id, so the match gets its own address and the browser's Back returns here.
      setSelectedHistoryMatch(result.savedMatch);
      setSummaryBackPage("previous-page");
      setPage("history-summary");
    }}
    matches={matchResults}
    form={{ matches: recentForm, rating: recentFormRating, adr: recentFormAdr }}
    figures={{ rating: averageRating, adr: averageAdr, kd: careerKd }}
    levels={[
      { label: "KAST", value: `${averageKas.toFixed(1)}%`, number: averageKas, max: 100, okay: 60, great: 75, level: getKasLevel(averageKas) },
      { label: "ADR", value: averageAdr.toFixed(1), number: averageAdr, max: 120, okay: 65, great: 80, level: getAdrLevel(averageAdr) },
      { label: "Rating", value: averageRating.toFixed(2), number: averageRating, max: 1.5, okay: 0.9, great: 1.1, level: getRatingLevel(averageRating) },
    ]}
    tracked={hasTrackedAdvancedStats}
    record={{ wins, losses, ties, winRate: winPercentage, kills: totals.kills, assists: totals.assists, deaths: totals.deaths }}
    stages={stagePerformance}
    opponents={rankedOpponentRows.length ? opponentStrengthStats : null}
    unrankedMaps={unrankedOpponentMaps}
    events={tournamentEventStats}
    skills={playerSkillRatings}
    expandedSkill={expandedSkill}
    setExpandedSkill={setExpandedSkill}
    sides={[
      { id: "ct", ...trackedAdvancedTotals.ct, adr: careerCtAdr, kast: careerCtKast },
      { id: "t", ...trackedAdvancedTotals.t, adr: careerTAdr, kast: careerTKast },
    ]}
    weapons={{ plants: trackedAdvancedTotals.bombPlants, defuses: trackedAdvancedTotals.bombDefuses, kills: careerWeaponKills }}
    matchups={careerMatchups.map((matchup) => ({ ...matchup, versionLabel: matchup.versionLabel || getPlayerVersionLabel(findPlayerProfile(playerDatabase, matchup.name)) }))}
    mvpCount={mvpCount}
    awards={{ titles: tournamentChampionships, mvps: tournamentMvps, allStars: tournamentAllStars, evps: tournamentEvps }}
    maps={playerMapStats}
    highs={careerHighs}
    honors={seasonHonors}
    milestones={playerMilestones}
  />
);

return (
  <section className="player-profile-page">
    <div className="player-profile-top-bar">
      <button
        type="button"
        className="player-profile-back"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← Back
      </button>
    </div>
    {openWrapped && <ProfileWrapped type="player" name={playerName} onOpen={openWrapped} />}

<header className="player-profile-hero">
  <span className="player-profile-label">
    PLAYER PROFILE
  </span>

  <h1>{profileDisplayName}</h1>

  {getPlayerVersionLabel(selectedProfile, currentTeamName) && (
    <span className="player-profile-era-badge">
      {getPlayerVersionLabel(selectedProfile, currentTeamName)}
    </span>
  )}

  {currentTeamName && (
    <button
      type="button"
      className="player-current-team"
      onClick={() => {
        setSelectedTeamName(
          currentTeamName
        );

        setTeamProfileBackPage(
          "player-profile"
        );

        setPage(
          "team-profile"
        );
      }}
    >
      {currentTeamName}
    </button>
  )}

  <p>Career Player Profile</p>
</header>

    {playerVersions.length > 1 && (
      <section className="player-version-navigation" aria-label="Player versions">
        <div>
          <span>PLAYER VERSIONS</span>
          <strong>Separate profiles and statistics</strong>
        </div>
        <div className="player-version-links">
          {playerVersions.map((version) => (
            <button
              type="button"
              key={version.id || version.name}
              className={version.name === playerName ? "active" : ""}
              onClick={() => setSelectedPlayerName?.(version.name)}
            >
              {getPlayerVersionLabel(version)}
            </button>
          ))}
        </div>
      </section>
    )}

    <div className="player-profile-side-filter">
      <span>STAT SPLIT</span>
      <div className="side-filter-toggle" role="group" aria-label="Player profile side stats">
        {[
          ["all", "Both"],
          ["ct", "CT"],
          ["t", "T"],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            className={profileSideFilter === value ? "active" : ""}
            onClick={() => setProfileSideFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>

    {matchesPlayed === 0 ? (
      <div className="player-profile-empty">
        <strong>
          No career statistics yet
        </strong>

        <p>
          No completed matches were found
          for this player.
        </p>
      </div>
    ) : (
      <>
        <section className="player-featured-stats">
          <div>
            <strong>
              {averageRating.toFixed(2)}
            </strong>
            <span>Rating</span>
          </div>

          <div>
            <strong>
              {averageAdr.toFixed(1)}
            </strong>
            <span>ADR</span>
          </div>

          <div>
            <strong>
              {careerKd.toFixed(2)}
            </strong>
            <span>K/D</span>
          </div>
        </section>

<ProfileSectionNav sections={[["player-overview-v25", "Overview"], ["player-splits-v2610", "Stage splits"], ["player-opponents-v2610", "Vs rankings"], ["player-career-v25", "Career"], ["player-awards-v25", "Awards"], ["player-maps-v25", "Maps"], ["player-form-v25", "Recent form"], ["player-history-v25", "History"]]} />
<section className="player-performance-section" id="player-overview-v25">
  <div className="player-section-heading">
    <span>PERFORMANCE</span>
    <h2>Performance Ratings</h2>
  </div>

<div className="player-performance-card">
  <PerformanceBar
    label="KAST"
    value={`${averageKas.toFixed(1)}%`}
    numericValue={averageKas}
    maxValue={100}
    okayStart={60}
    greatStart={75}
    level={getKasLevel(
      averageKas
    )}
  />

  <PerformanceBar
    label="ADR"
    value={averageAdr.toFixed(1)}
    numericValue={averageAdr}
    maxValue={120}
    okayStart={65}
    greatStart={80}
    level={getAdrLevel(
      averageAdr
    )}
  />

  <PerformanceBar
    label="Rating"
    value={averageRating.toFixed(2)}
    numericValue={averageRating}
    maxValue={1.5}
    okayStart={0.9}
    greatStart={1.1}
    level={getRatingLevel(
      averageRating
    )}
  />
</div>
</section>

        <section className="player-profile-section v2610-stage-section" id="player-splits-v2610">
          <div className="player-section-heading">
            <span>TOURNAMENT SPLITS</span>
            <h2>Stage Performance</h2>
          </div>
          <p className="player-section-description-v19">Career performance split by where the map was played in a tournament.</p>
          <div className="table-container">
            <table className="summary-table v2610-split-table">
              <thead><tr><th>Stage</th><th>Maps</th><th>W-L</th><th>Rating</th><th>K/D</th><th>ADR</th><th>KAST</th></tr></thead>
              <tbody>
                {stagePerformance.map((row) => (
                  <tr key={row.label} className={row.maps === 0 ? "v2610-muted-row" : ""}>
                    <td><strong>{row.label}</strong></td><td>{row.maps}</td><td>{row.maps ? row.record : "—"}</td>
                    <td>{row.maps ? row.rating.toFixed(2) : "—"}</td><td>{row.maps ? row.kd.toFixed(2) : "—"}</td>
                    <td>{row.maps ? row.adr.toFixed(1) : "—"}</td><td>{row.maps ? `${row.kast.toFixed(1)}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="player-profile-section v2610-opponent-section" id="player-opponents-v2610">
          <div className="player-section-heading">
            <span>HISTORICAL OPPONENT STRENGTH</span>
            <h2>Performance vs Ranked Teams</h2>
          </div>
          <p className="player-section-description-v19">Uses the most recent official Power Ranking snapshot available before each match. A #3 opponent counts in Top 5, Top 10, Top 20, Top 30, and Top 50.</p>
          {rankedOpponentRows.length === 0 ? (
            <div className="player-section-empty">No matches have a prior Power Ranking snapshot yet.</div>
          ) : (
            <div className="table-container">
              <table className="summary-table v2610-split-table">
                <thead><tr><th>Opponent rank</th><th>Maps</th><th>W-L</th><th>Rating</th><th>K/D</th><th>ADR</th><th>KAST</th></tr></thead>
                <tbody>
                  {opponentStrengthStats.map((row) => (
                    <tr key={row.threshold} className={row.maps === 0 ? "v2610-muted-row" : ""}>
                      <td><strong>vs Top {row.threshold}</strong></td><td>{row.maps}</td><td>{row.maps ? row.record : "—"}</td>
                      <td>{row.maps ? row.rating.toFixed(2) : "—"}</td><td>{row.maps ? row.kd.toFixed(2) : "—"}</td>
                      <td>{row.maps ? row.adr.toFixed(1) : "—"}</td><td>{row.maps ? `${row.kast.toFixed(1)}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {unrankedOpponentMaps > 0 && <small className="v2610-ranking-note">{unrankedOpponentMaps} career map{unrankedOpponentMaps === 1 ? "" : "s"} excluded because no earlier ranking snapshot was available.</small>}
        </section>

        {tournamentEventStats.length > 0 && (
          <details className="player-profile-section public-profile-disclosure-v28 v2610-event-history">
            <summary className="player-section-heading">
              <span>EVENT HISTORY</span>
              <h2>Tournament Performance</h2>
            </summary>
            <div className="v2610-event-list">
              {tournamentEventStats.map((event) => (
                <article className="v2610-event-card" key={event.tournamentId}>
                  <div className="v2610-event-head"><div><strong><EventLink name={event.name} id={event.id} /></strong><span>{[event.tier, event.placement].filter(Boolean).join(" · ")}</span></div><b>{event.overall.rating.toFixed(2)}</b></div>
                  <div className="v2610-event-main"><span>{event.overall.maps} maps</span><span>{event.overall.adr.toFixed(1)} ADR</span><span>{event.overall.kd.toFixed(2)} K/D</span><span>{event.overall.kast.toFixed(1)}% KAST</span></div>
                  <div className="v2610-event-splits">
                    <span>Groups <b>{event.groups.maps ? event.groups.rating.toFixed(2) : "—"}</b></span>
                    <span>Playoffs <b>{event.playoffs.maps ? event.playoffs.rating.toFixed(2) : "—"}</b></span>
                  </div>
                </article>
              ))}
            </div>
          </details>
        )}

        <details className="player-profile-section public-profile-disclosure-v28" id="player-career-v25">
          <summary className="player-section-heading">
            <span>CAREER</span>
            <h2>Career Statistics</h2>
          </summary>
          <RatingScaleNote />

          <div className="player-career-grid">
            <div className="player-career-stat">
              <strong>
                {matchesPlayed}
              </strong>
              <span>Matches</span>
            </div>

            <div className="player-career-stat">
              <strong>{wins}</strong>
              <span>Wins</span>
            </div>

            <div className="player-career-stat">
              <strong>{losses}</strong>
              <span>Losses</span>
            </div>

            {ties > 0 && (
              <div className="player-career-stat">
                <strong>{ties}</strong>
                <span>Ties</span>
              </div>
            )}

            <div className="player-career-stat">
              <strong>
                {winPercentage.toFixed(1)}%
              </strong>
              <span>Win Rate</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.kills}
              </strong>
              <span>Kills</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.assists}
              </strong>
              <span>Assists</span>
            </div>

            <div className="player-career-stat">
              <strong>
                {totals.deaths}
              </strong>
              <span>Deaths</span>
            </div>
          </div>
        </details>

        {hasTrackedAdvancedStats && (
          <section className="player-profile-section player-skill-section-v22">
            <div className="player-section-heading">
              <span>PLAYER SKILLS</span>
              <h2>Skill Ratings</h2>
            </div>
            <p className="player-section-description-v19">
              Six 0–100 ratings built only from stats this tracker records. Small samples are pulled toward 50 until the player reaches 15 maps; categories with no tracked activity score 0.
            </p>

            <div className="player-skill-grid-v22">
              {playerSkillRatings.map((skill) => {
                const open = expandedSkill === skill.id;
                return (
                  <article className={open ? "player-skill-card-v22 open" : "player-skill-card-v22"} key={skill.id}>
                    <button
                      type="button"
                      className="player-skill-toggle-v22"
                      onClick={() => setExpandedSkill(open ? "" : skill.id)}
                      aria-expanded={open}
                    >
                      <span className="player-skill-icon-v22">{skill.icon}</span>
                      <span className="player-skill-name-v22">{skill.label}</span>
                      <strong>{Math.round(skill.score)}</strong>
                      <span className="player-skill-chevron-v22">{open ? "⌃" : "⌄"}</span>
                    </button>
                    <div className="player-skill-meter-v22"><span style={{ width: `${skill.score}%` }} /></div>
                    {open && (
                      <div className="player-skill-details-v22">
                        {skill.details.map((detail) => (
                          <div className="player-skill-detail-row-v229" key={`${skill.id}-${detail.label}`}>
                            <span className="player-skill-detail-label-v229">{detail.label}</span>
                            <strong className="player-skill-detail-value-v229">{detail.value}</strong>
                            <div className="player-skill-detail-meter-v229" aria-label={`${detail.label} ${Math.round(detail.score)} out of 100`}>
                              <span style={{ width: `${detail.score}%` }} />
                            </div>
                            <small>{Math.round(detail.score)}</small>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <details className="player-tracked-context-v22">
              <summary>Additional tracked context</summary>
              <div className="player-career-grid">
                {profileSideFilter !== "t" && (
                  <div className="player-career-stat"><strong>{trackedAdvancedTotals.ct.kills}/{trackedAdvancedTotals.ct.assists}/{trackedAdvancedTotals.ct.deaths}</strong><span>CT · {careerCtAdr.toFixed(1)} ADR · {careerCtKast.toFixed(1)}% KAST</span></div>
                )}
                {profileSideFilter !== "ct" && (
                  <div className="player-career-stat"><strong>{trackedAdvancedTotals.t.kills}/{trackedAdvancedTotals.t.assists}/{trackedAdvancedTotals.t.deaths}</strong><span>T · {careerTAdr.toFixed(1)} ADR · {careerTKast.toFixed(1)}% KAST</span></div>
                )}
                <div className="player-career-stat"><strong>{trackedAdvancedTotals.bombPlants}</strong><span>Bomb Plants</span></div>
                <div className="player-career-stat"><strong>{trackedAdvancedTotals.bombDefuses}</strong><span>Bomb Defuses</span></div>
              </div>
              <div className="player-log-weapons"><span>Weapon Kills</span><strong>{careerWeaponKills.length === 0 ? "None" : careerWeaponKills.map(([weapon, kills]) => `${weapon} ${kills}`).join(" · ")}</strong></div>
            </details>
          </section>
        )}

        {careerMatchups.length > 0 && (
          <details className="player-profile-section player-matchups-section-v19 public-profile-disclosure-v28">
            <summary className="player-section-heading">
              <span>HEAD TO HEAD</span>
              <h2>Most Frequent Duels</h2>
            </summary>

            <p className="player-section-description-v19">
              Direct kill/death matchups from log-tracked rounds across this player's career.
            </p>

            <div className="player-matchup-table-wrap-v19">
              <table className="player-matchup-table-v19">
                <thead>
                  <tr>
                    <th>Opponent</th>
                    <th>Duels</th>
                    <th>K-D</th>
                    <th>Duel Win %</th>
                    <th>Opening</th>
                    <th>HS Kills</th>
                    <th>Trades</th>
                    <th>Top Weapon</th>
                  </tr>
                </thead>
                <tbody>
                  {careerMatchups.map((matchup) => (
                    <tr key={matchup.key}>
                      <td><strong><PlayerLink name={matchup.name}>{getPlayerDisplayName(matchup)}</PlayerLink></strong><small>{matchup.versionLabel ? `${matchup.versionLabel} · ` : ""}{matchup.matches} {matchup.matches === 1 ? "match" : "matches"}</small></td>
                      <td>{matchup.duels}</td>
                      <td><strong>{matchup.kills}-{matchup.deaths}</strong></td>
                      <td>{matchup.winRate.toFixed(1)}%</td>
                      <td>{matchup.openingRecord}</td>
                      <td>{matchup.headshotKills}</td>
                      <td>{matchup.tradeKills}</td>
                      <td>{matchup.topWeapon}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        <section className="player-profile-section" id="player-awards-v25">
          <div className="player-section-heading">
            <span>AWARDS</span>
            <h2>Accolades</h2>
          </div>

          <div className="player-accolades">
            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  ⭐
                </span>

                <span>Match MVPs</span>
              </div>

              <strong>
                {mvpCount}
              </strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  🥇
                </span>

                <span>
                  Tournament MVPs
                </span>
              </div>

              <strong>
                {tournamentMvps.length}
              </strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">🌟</span>
                <span>Tournament All-Star Selections</span>
              </div>
              <strong>{tournamentAllStars.length}</strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">✨</span>
                <span>Tournament EVPs</span>
              </div>
              <strong>{tournamentEvps.length}</strong>
            </div>

            <div className="player-accolade-row">
              <div>
                <span className="player-accolade-icon">
                  🏆
                </span>

                <span>
                  Tournament Titles
                </span>
              </div>

              <strong>
                {
                  tournamentChampionships.length
                }
              </strong>
            </div>
          </div>
        </section>

        <details className="player-profile-section public-profile-disclosure-v28" id="player-maps-v25">
          <summary className="player-section-heading">
            <span>MAP POOL</span>
            <h2>🗺 Map Performance</h2>
          </summary>

          {playerMapStats.length === 0 ? (
            <div className="player-section-empty">No map statistics available.</div>
          ) : (
            <div className="player-map-stats-list">
              {playerMapStats.map((map) => (
                <div className="player-map-stat-card" key={map.name}>
                  <div className="player-map-stat-heading">
                    <div>
                      <h3>{map.name}</h3>
                      <span>{map.matches} {map.matches === 1 ? "match" : "matches"} · {map.wins}-{map.losses}</span>
                    </div>
                    <strong>{map.rating.toFixed(2)}</strong>
                  </div>

                  <div className="player-map-stat-grid">
                    <div><strong>{map.adr.toFixed(1)}</strong><span>ADR</span></div>
                    <div><strong>{map.kast.toFixed(1)}%</strong><span>KAST</span></div>
                    <div><strong>{map.kd.toFixed(2)}</strong><span>K/D</span></div>
                    <div><strong>{map.openingKills}-{map.openingDeaths}</strong><span>Opening</span></div>
                    <div><strong>{map.tradeKills}</strong><span>Trades</span></div>
                    <div><strong>{map.clutchesWon}</strong><span>Clutches</span></div>
                    <div><strong>{map.aces}</strong><span>Aces</span></div>
                    <div><strong>{map.winPercentage.toFixed(1)}%</strong><span>Win Rate</span></div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </details>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>PERSONAL BESTS</span>
            <h2>🔥 Career Highs</h2>
          </div>

          <div className="player-career-high-grid">
            <LinkRow
              label={"Open this match"}
              className="player-career-high"
              onOpen={() =>
                openCareerHigh(
                  careerHighs.kills
                )
              }
            >
              <span>Most Kills</span>

              <strong>
                {careerHighs.kills
                  ?.stats.kills ?? 0}
              </strong>

              <small><LinkedText>{careerHighs.kills?.matchName}</LinkedText></small>
            </LinkRow>

            <LinkRow
              label={"Open this match"}
              className="player-career-high"
              onOpen={() =>
                openCareerHigh(
                  careerHighs.assists
                )
              }
            >
              <span>Most Assists</span>

              <strong>
                {careerHighs.assists
                  ?.stats.assists ?? 0}
              </strong>

              <small><LinkedText>{careerHighs.assists?.matchName}</LinkedText></small>
            </LinkRow>

            <LinkRow
              label={"Open this match"}
              className="player-career-high"
              onOpen={() =>
                openCareerHigh(
                  careerHighs.adr
                )
              }
            >
              <span>Highest ADR</span>

              <strong>
                {careerHighs.adr
                  ? careerHighs.adr.stats.adr.toFixed(
                      1
                    )
                  : "0.0"}
              </strong>

              <small><LinkedText>{careerHighs.adr?.matchName}</LinkedText></small>
            </LinkRow>

            <LinkRow
              label={"Open this match"}
              className="player-career-high"
              onOpen={() =>
                openCareerHigh(
                  careerHighs.rating
                )
              }
            >
              <span>
                Highest Rating
              </span>

              <strong>
                {careerHighs.rating
                  ? careerHighs.rating.stats.rating.toFixed(
                      2
                    )
                  : "0.00"}
              </strong>

              <small><LinkedText>{careerHighs.rating?.matchName}</LinkedText></small>
            </LinkRow>
          </div>
        </section>

        {bestMatch && (
          <section className="player-profile-section">
            <div className="player-section-heading">
              <span>
                TOP PERFORMANCE
              </span>
              <h2>Best Match</h2>
            </div>

            <LinkRow
              label={`Open ${bestMatch.matchName}`}
              className="player-best-match"
              onOpen={() =>
                openCareerHigh(bestMatch)
              }
            >
              <div className="player-best-match-top">
                <div>
                  <strong>
                    <LinkedText>{bestMatch.matchName}</LinkedText>
                  </strong>

                  <span>
                    {bestMatch.map}
                  </span>
                </div>

                <div className="player-best-rating">
                  <strong>
                    {bestMatch.stats.rating.toFixed(
                      2
                    )}
                  </strong>

                  <span>Rating</span>
                </div>
              </div>

              <div className="player-best-match-stats">
                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .kills
                    }
                  </strong>
                  <span>K</span>
                </div>

                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .assists
                    }
                  </strong>
                  <span>A</span>
                </div>

                <div>
                  <strong>
                    {
                      bestMatch.stats
                        .deaths
                    }
                  </strong>
                  <span>D</span>
                </div>

                <div>
                  <strong>
                    {bestMatch.stats.adr.toFixed(
                      1
                    )}
                  </strong>
                  <span>ADR</span>
                </div>
              </div>
            </LinkRow>
          </section>
        )}

        <section className="player-profile-section season-profile-honors">
          <div className="player-section-heading">
            <span>SEASONS</span>
            <h2>👑 Season Honors</h2>
          </div>
          {seasonHonors.length === 0 ? (
            <div className="player-section-empty">No completed-season honors yet.</div>
          ) : (
            <div className="season-profile-honor-list">
              {seasonHonors.map((honor, index) => (
                <div className="season-profile-honor-card" key={`${honor.seasonId}-${honor.label}-${index}`}>
                  <span>{honor.label.includes("Team") ? "⭐" : "🏆"}</span>
                  <div><strong>{honor.label}</strong><small>{honor.seasonName} · {Number(honor.player?.rating || 0).toFixed(2)} RTG</small></div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>LEGACY</span>
            <h2>
              🏆 Tournament Achievements
            </h2>
          </div>

          {tournamentMvps.length === 0 &&
          tournamentAllStars.length === 0 &&
          tournamentEvps.length === 0 &&
          tournamentChampionships.length === 0 ? (
            <div className="player-section-empty">
              No tournament achievements
              yet.
            </div>
          ) : (
            <div className="player-achievement-list">
              {tournamentMvps.map(
                (tournament) => (
                  <div
                    className="player-achievement-card"
                    key={`mvp-${tournament.id}`}
                  >
                    <div className="player-achievement-icon">
                      ⭐
                    </div>

                    <div className="player-achievement-info">
                      <strong>
                        Tournament MVP
                      </strong>

                      <span><EventLink name={tournament.name} id={tournament.id} /></span>
                      <em className="player-tournament-meta">{tournament.resolvedTier} · {tournament.resolvedPlacement}</em>

                      {tournament.resolvedMvp && (
                        <small>
                          {Number(tournament.resolvedMvp.rating || 0).toFixed(2)} Rating • {Number(tournament.resolvedMvp.kills || 0).toLocaleString()} Kills
                        </small>
                      )}
                    </div>
                  </div>
                )
              )}

              {tournamentAllStars.map((tournament) => {
                const selection = (tournament.resolvedAllStarTeam || []).find(
                  (candidate) => candidate?.name?.trim().toLowerCase() === normalizedPlayerName
                );
                return (
                  <div className="player-achievement-card" key={`allstar-${tournament.id}`}>
                    <div className="player-achievement-icon">🌟</div>
                    <div className="player-achievement-info">
                      <strong>Tournament All-Star Team</strong>
                      <span><EventLink name={tournament.name} id={tournament.id} /></span>
                      <em className="player-tournament-meta">{tournament.resolvedTier} · {tournament.resolvedPlacement}</em>
                      {selection && <small>{Number(selection.rating || 0).toFixed(2)} Rating • {Number(selection.kills || 0).toLocaleString()} Kills</small>}
                    </div>
                  </div>
                );
              })}

              {tournamentEvps.map((tournament) => {
                const selection = (tournament.resolvedEvps || []).find(
                  (candidate) => candidate?.name?.trim().toLowerCase() === normalizedPlayerName
                );
                return (
                  <div className="player-achievement-card" key={`evp-${tournament.id}`}>
                    <div className="player-achievement-icon">✨</div>
                    <div className="player-achievement-info">
                      <strong>Tournament EVP</strong>
                      <span><EventLink name={tournament.name} id={tournament.id} /></span>
                      <em className="player-tournament-meta">{tournament.resolvedTier} · {tournament.resolvedPlacement}</em>
                      {selection && <small>{Number(selection.rating || 0).toFixed(2)} Rating • {Number(selection.kills || 0).toLocaleString()} Kills</small>}
                    </div>
                  </div>
                );
              })}

              {tournamentChampionships.map(
                (tournament) => (
                  <div
                    className="player-achievement-card champion"
                    key={`title-${tournament.id}`}
                  >
                    <div className="player-achievement-icon">
                      🏆
                    </div>

                    <div className="player-achievement-info">
                      <strong>
                        Tournament Champion
                      </strong>

                      <span><EventLink name={tournament.name} id={tournament.id} /></span>
                      <em className="player-tournament-meta">{tournament.resolvedTier} · {tournament.resolvedPlacement}</em>

                      <small><TeamLink name={tournament.champion?.name} /></small>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>PROGRESS</span>
            <h2>🏅 Career Milestones</h2>
          </div>

          {playerMilestones.length === 0 ? (
            <div className="player-section-empty">
              No milestones reached yet.
            </div>
          ) : (
            <div className="player-milestone-list">
              {playerMilestones.map(
                (milestone) => (
                  <div
                    className="player-milestone-item"
                    key={milestone.id}
                  >
                    <span>
                      {milestone.icon}
                    </span>

                    <strong>
                      {milestone.label}
                    </strong>

                    <span className="player-milestone-check">
                      ✓
                    </span>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>RECENT FORM</span>
            <h2 id="player-form-v25">Last 10 Matches</h2>
          </div>

          <div className="player-recent-form-summary">
            <div><strong>{recentFormRating.toFixed(2)}</strong><span>Rating</span></div>
            <div><strong>{recentFormAdr.toFixed(1)}</strong><span>ADR</span></div>
            <div>
              <strong>
                {recentForm.filter((match) => match.result === "Win").length}-
                {recentForm.filter((match) => match.result === "Loss").length}
                {recentForm.some((match) => match.result === "Tie")
                  ? `-${recentForm.filter((match) => match.result === "Tie").length}`
                  : ""}
              </strong>
              <span>Record</span>
            </div>
          </div>

          <div className="player-recent-form-strip">
            {recentForm.map((match) => (
              <button
                type="button"
                key={`form-${match.id}`}
                className={`player-recent-form-match ${match.result.toLowerCase()}`}
                onClick={() => {
                  setSelectedHistoryMatch(match.fullMatch);
                  setSummaryBackPage("player-profile");
                  setPage("history-summary");
                }}
              >
                <span>{match.result === "Win" ? "W" : match.result === "Loss" ? "L" : "T"}</span>
                <strong>{match.stats.rating.toFixed(2)}</strong>
                <small>{match.map}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="player-profile-section">
          <div className="player-section-heading">
            <span>
              RECENT RESULTS
            </span>

            <h2 id="player-history-v25">Match History</h2>
          </div>

          <div className="player-match-list">
            {matchResults.map(
              (match) => (
                <LinkRow
                  label={`Open ${match.matchName}`}
                  className="player-match-card"
                  key={match.id}
                  onOpen={() => {
                    setSelectedHistoryMatch(
                      match.fullMatch
                    );

                    setSummaryBackPage(
                      "player-profile"
                    );

                    setPage(
                      "history-summary"
                    );
                  }}
                >
                  <div className="player-match-result">
                    <span
                      className={
                        `player-result-badge ${match.result.toLowerCase()}`
                      }
                    >
                      {match.result === "Win" ? "W" : match.result === "Loss" ? "L" : "T"}
                    </span>
                  </div>

                  <div className="player-match-info">
                    <strong>
                      <LinkedText>{match.matchName}</LinkedText>
                    </strong>

                    <span>
                      {match.map}
                    </span>
                  </div>

                  <div className="player-match-score">
                    <strong>
                      {match.team1Score}
                      {" - "}
                      {match.team2Score}
                    </strong>

                    <span>›</span>
                  </div>
                </LinkRow>
              )
            )}
          </div>
        </section>
      </>
    )}
  </section>
);
}

function PerformanceBar({
  label,
  value,
  numericValue,
  maxValue,
  okayStart,
  greatStart,
  level,
}) {
  const safeValue = Math.min(
    maxValue,
    Math.max(0, numericValue)
  );

  const rawMarkerPosition =
    (safeValue / maxValue) * 100;

  // Keeps the circle fully inside the bar.
  const markerPosition = Math.min(
    99,
    Math.max(1, rawMarkerPosition)
  );

  const okayPosition =
    (okayStart / maxValue) * 100;

  const greatPosition =
    (greatStart / maxValue) * 100;

  const badLabelPosition =
    okayPosition / 2;

  const okayLabelPosition =
    okayPosition +
    (greatPosition - okayPosition) / 2;

  const greatLabelPosition =
    greatPosition +
    (100 - greatPosition) / 2;

  const barBackground = `
    linear-gradient(
      90deg,
      #e26666 0%,
      #e26666 ${okayPosition}%,
      #e0b54a ${okayPosition}%,
      #e0b54a ${greatPosition}%,
      #55c97a ${greatPosition}%,
      #55c97a 100%
    )
  `;

  return (
    <div className="performance-stat">
      <div className="performance-stat-top">
        <span>{label}</span>

        <strong>{value}</strong>
      </div>

      <div
        className="performance-bar"
        style={{
          background: barBackground,
        }}
      >
        <div
          className="performance-marker"
          style={{
            left: `${markerPosition}%`,
          }}
        />
      </div>

      <div className="performance-labels">
        <span
          className="bad"
          style={{
            left: `${badLabelPosition}%`,
          }}
        >
          Bad
        </span>

        <span
          className="okay"
          style={{
            left: `${okayLabelPosition}%`,
          }}
        >
          Okay
        </span>

        <span
          className="great"
          style={{
            left: `${greatLabelPosition}%`,
          }}
        >
          Great
        </span>
      </div>

      <div
        className={`performance-result ${level}`}
      >
        {level === "bad"
          ? "Bad"
          : level === "okay"
            ? "Okay"
            : "Great"}
      </div>
    </div>
  );
}

export default PlayerProfilePage;
