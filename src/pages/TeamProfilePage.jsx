import { useContext } from "react";
import { EventLink, LinkedText, LinkRow, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import TeamProfileView from "../site/TeamProfileView.jsx";
import "../site/profiles.css";
import { rankingTimestamp } from "../utils/rankingTime.js";
import { countTournamentTitles, formatEventTime } from "../utils/tournamentProgress.js";
import { getTeamComparison } from "../utils/matchInsights";
import { getCorrectedSideSplits, getCorrectedTeamSide } from "../utils/sideStats.js";
import { calculateTeamElo } from "../utils/teamElo.js";
import { getTeamMapPool } from "../utils/v21MatchIntelligence.js";
import { getTournamentPlacement, tournamentTierLabel } from "../utils/tournamentTier.js";
import { getPlayerDisplayName, getPlayerIdentityFields, getPlayerVersionLabel } from "../utils/playerIdentity.js";
import { buildPlayerStatsForSide } from "../utils/sideStats.js";
import { emptySpots } from "../utils/rosterCompleteness.js";
import { getTeamSeasonHonors } from "../utils/seasonEngine.js";
import ProfileSectionNav from "../components/ProfileSectionNav.jsx";
import ProfileWrapped from "../wrapped/ProfileWrapped.jsx";
import { getSavedMatchTeamOutcome } from "../utils/matchOutcome.js";

// Players without a map yet are ordered by the difficulty of their bot, which the page never shows.
const TIERS = ["Elite", "Expert", "Very Hard", "Hard", "Tough", "Normal", "Fair", "Easy"];
const tierKey = (tier) => String(tier || "").replace(/\s/g, "").toLowerCase();

function TeamProfilePage({
  matchHistory,
  tournamentHistory,
  seasonStore,
  teamDatabase = [],
  playerDatabase = [],
  lineupProfiles = [],
  selectedTeamName,
  setPage,
  backPage,
  openWrapped,
  setSelectedPlayerName,
  setPlayerProfileBackPage,
  setSelectedHistoryMatch,
  setSummaryBackPage,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const normalizedSelectedTeam =
    selectedTeamName.trim().toLowerCase();

  const seasonHonors = getTeamSeasonHonors(selectedTeamName, seasonStore, tournamentHistory, matchHistory);
  const upcomingQualifications = (seasonStore?.futureTournaments || []).flatMap((event) =>
    (event?.slots || []).filter((slot) => slot?.team?.name?.trim().toLowerCase() === selectedTeamName.trim().toLowerCase()).map((slot) => ({
      eventId: event.id, eventName: event.name, eventTier: event.tier, eventType: event.eventType || "Main Event", status: event.status,
      method: slot.method, source: slot.source, earnedAt: slot.earnedAt, rankingPosition: slot.rankingPosition,
    }))
  );

  const teamMatches = [];
  const roster = {};
  const mapTotals = {};
 
  let wins = 0;
  let losses = 0;
  let ties = 0;
  let roundsWon = 0;
  let roundsLost = 0;

  matchHistory.forEach((savedMatch) => {
    const completedMatch =
      savedMatch.match || savedMatch;

    if (
      !completedMatch ||
      !completedMatch.teams ||
      completedMatch.teams.length < 2
    ) {
      return;
    }

    const outcome = getSavedMatchTeamOutcome(savedMatch, {
      teamName: selectedTeamName,
    });

    if (!outcome) {
      return;
    }

    const { teamIndex, opponentIndex, selectedTeamScore, opponentScore, result } = outcome;

    const selectedTeam =
      completedMatch.teams[teamIndex];

    const opponentTeam =
      completedMatch.teams[opponentIndex];

    if (result === "Win") {
      wins += 1;
    } else if (result === "Loss") {
      losses += 1;
    } else {
      ties += 1;
    }

    const mapName =
  completedMatch.map ||
  savedMatch.map ||
  "Unknown Map";

if (!mapTotals[mapName]) {
  mapTotals[mapName] = {
    name: mapName,
    matches: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    roundsWon: 0,
    roundsLost: 0,
  };
}

mapTotals[mapName].matches += 1;

mapTotals[mapName].roundsWon +=
  selectedTeamScore;

mapTotals[mapName].roundsLost +=
  opponentScore;

if (result === "Win") {
  mapTotals[mapName].wins += 1;
} else if (result === "Loss") {
  mapTotals[mapName].losses += 1;
} else {
  mapTotals[mapName].ties += 1;
}

    roundsWon += selectedTeamScore;
    roundsLost += opponentScore;

teamMatches.push({
  opponent: opponentTeam.name,
  teamScore: selectedTeamScore,
  opponentScore,
  result,
  map: mapName,
  date:
    savedMatch.completedAt ||
    savedMatch.date ||
    completedMatch.completedAt ||
    completedMatch.date ||
    "",
  savedMatch,
  completedMatch,
});

    if (completedMatch.players) {
      completedMatch.players.forEach(
        (player) => {
          const playerTeamName =
            player.teamName ||
            player.team ||
            "";

          const belongsToTeamByName =
            typeof playerTeamName ===
              "string" &&
            playerTeamName
              .trim()
              .toLowerCase() ===
              normalizedSelectedTeam;

          const belongsToTeamById =
            selectedTeam.id !==
              undefined &&
            player.teamId === selectedTeam.id;

          const belongsToTeamByIndex =
            player.teamIndex === teamIndex;

          if (
            belongsToTeamByName ||
            belongsToTeamById ||
            belongsToTeamByIndex
          ) {
            const playerKey = player.name
              .trim()
              .toLowerCase();

            if (!roster[playerKey]) {
              roster[playerKey] = {
                name: player.name,
                ...getPlayerIdentityFields(player),
                matches: 0,
                ratings: [],
              };
            }

            roster[playerKey].matches += 1;
            // The same map rating the player's own profile averages.
            const rating = completedMatch.rounds && Number(buildPlayerStatsForSide(completedMatch, player, "all").playerRating);
            if (Number.isFinite(rating)) roster[playerKey].ratings.push(rating);
          }
        }
      );
    }
  });


  teamMatches.sort((a, b) => {
    const aTime = rankingTimestamp(a.date || a.savedMatch?.completedAt) || 0;
    const bTime = rankingTimestamp(b.date || b.savedMatch?.completedAt) || 0;
    return bTime - aTime;
  });

  const mapStats = Object.values(mapTotals)
  .map((map) => {
    const winPercentage =
      map.matches === 0
        ? 0
        : (map.wins / map.matches) * 100;

    return {
      ...map,
      winPercentage,
    };
  })
  .sort((mapA, mapB) => {
    if (
      mapB.winPercentage !==
      mapA.winPercentage
    ) {
      return (
        mapB.winPercentage -
        mapA.winPercentage
      );
    }

    if (mapB.wins !== mapA.wins) {
      return mapB.wins - mapA.wins;
    }

    return mapB.matches - mapA.matches;
  });


  const totalMatches = teamMatches.length;

  const winPercentage =
    totalMatches === 0
      ? 0
      : (wins / totalMatches) * 100;

  const roundDifference =
    roundsWon - roundsLost;

  const databaseTeam = teamDatabase.find((team) => team.name.trim().toLowerCase() === normalizedSelectedTeam);
  const databaseRoster = databaseTeam
    ? playerDatabase.filter((player) => player.teamId === databaseTeam.id && player.active !== false)
    : [];
  const tierByName = new Map((lineupProfiles || []).map((profile) => [String(profile.name).trim().toLowerCase(), profile.tier]));
  const tierRank = (player) => (player.tier ? TIERS.indexOf(player.tier) : TIERS.length);
  const rosterPlayers = (databaseRoster.length
    ? databaseRoster.map((player) => ({
        ...player,
        matches: roster[player.name.trim().toLowerCase()]?.matches || 0,
        ratings: roster[player.name.trim().toLowerCase()]?.ratings || [],
      }))
    : Object.values(roster)
  ).map(({ ratings = [], ...player }) => ({
    ...player,
    tier: TIERS.find((tier) => tierKey(tier) === tierKey(tierByName.get(player.name.trim().toLowerCase()))) || "",
    rating: ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null,
  })).sort((playerA, playerB) =>
    (playerB.rating ?? -1) - (playerA.rating ?? -1) || playerB.matches - playerA.matches || tierRank(playerA) - tierRank(playerB));

function calculateMatchStreaks() {
  const chronologicalMatches =
    [...teamMatches].reverse();

  let currentWinStreak = 0;
  let longestWinStreak = 0;
  let runningWinStreak = 0;

  chronologicalMatches.forEach(
    (teamMatch) => {
      if (teamMatch.result === "Win") {
        runningWinStreak += 1;

        if (
          runningWinStreak >
          longestWinStreak
        ) {
          longestWinStreak =
            runningWinStreak;
        }
      } else {
        runningWinStreak = 0;
      }
    }
  );

  for (
    let index =
      chronologicalMatches.length - 1;
    index >= 0;
    index -= 1
  ) {
    if (
      chronologicalMatches[index]
        .result === "Win"
    ) {
      currentWinStreak += 1;
    } else {
      break;
    }
  }

  return {
    currentWinStreak,
    longestWinStreak,
  };
}

const {
  currentWinStreak,
  longestWinStreak,
} = calculateMatchStreaks();

function calculateTournamentWinStreak() {
  const completedTournaments =
    [...tournamentHistory].reverse();

  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  completedTournaments.forEach(
    (tournament) => {
      const championName =
        tournament.champion?.name
          ?.trim()
          .toLowerCase();

      if (
        championName ===
        normalizedSelectedTeam
      ) {
        runningStreak += 1;

        if (
          runningStreak >
          longestStreak
        ) {
          longestStreak =
            runningStreak;
        }
      } else {
        runningStreak = 0;
      }
    }
  );

  for (
    let index =
      completedTournaments.length - 1;
    index >= 0;
    index -= 1
  ) {
    const championName =
      completedTournaments[
        index
      ].champion?.name
        ?.trim()
        .toLowerCase();

    if (
      championName ===
      normalizedSelectedTeam
    ) {
      currentStreak += 1;
    } else {
      break;
    }
  }

  return {
    currentTournamentWinStreak:
      currentStreak,

    longestTournamentWinStreak:
      longestStreak,
  };
}

const {
  currentTournamentWinStreak,
  longestTournamentWinStreak,
} = calculateTournamentWinStreak();

const teamAdvancedTotals = {
  trackedMatches: 0,
  totalDamage: 0,
  playerRounds: 0,
  kastRounds: 0,
  openingKills: 0,
  openingDeaths: 0,
  openingRoundWins: 0,
  tradeKills: 0,
  tradedDeaths: 0,
  clutchAttempts: 0,
  clutchesWon: 0,
  bombPlants: 0,
  bombDefuses: 0,
  multiKills: { two: 0, three: 0, four: 0, five: 0 },
  pistolWins: 0,
  pistolRounds: 0,
  postPlantWins: 0,
  postPlantRounds: 0,
  retakeWins: 0,
  ctWins: 0,
  tWins: 0,
  ct: { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0, kastRounds: 0 },
  t: { kills: 0, assists: 0, deaths: 0, damage: 0, rounds: 0, kastRounds: 0 },
};

const headToHeadTotals = {};

teamMatches.forEach((teamMatch) => {
  const match = teamMatch.completedMatch;
  const selectedTeam = match.teams?.find(
    (team) => team.name.trim().toLowerCase() === normalizedSelectedTeam
  );

  if (!selectedTeam) {
    return;
  }

  const opponentKey = teamMatch.opponent.trim().toLowerCase();
  if (!headToHeadTotals[opponentKey]) {
    headToHeadTotals[opponentKey] = {
      name: teamMatch.opponent,
      matches: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      roundsWon: 0,
      roundsLost: 0,
    };
  }

  const h2h = headToHeadTotals[opponentKey];
  h2h.matches += 1;
  h2h.roundsWon += teamMatch.teamScore;
  h2h.roundsLost += teamMatch.opponentScore;
  if (teamMatch.result === "Win") h2h.wins += 1;
  if (teamMatch.result === "Loss") h2h.losses += 1;
  if (teamMatch.result === "Tie") h2h.ties += 1;

  const selectedPlayers = (match.players || []).filter(
    (player) => player.teamId === selectedTeam.id
  );
  const trackedPlayers = selectedPlayers.filter(
    (player) => player.advancedStats?.source === "csgo-log"
  );

  const map = mapTotals[teamMatch.map];
  if (map && map.advancedTrackedMatches === undefined) {
    Object.assign(map, {
      advancedTrackedMatches: 0,
      totalDamage: 0,
      playerRounds: 0,
      kastRounds: 0,
      openingKills: 0,
      openingDeaths: 0,
      tradeKills: 0,
      clutchesWon: 0,
      aces: 0,
      pistolWins: 0,
      pistolRounds: 0,
      postPlantWins: 0,
      postPlantRounds: 0,
      retakeWins: 0,
      ctWins: 0,
      tWins: 0,
    });
  }

  if (trackedPlayers.length > 0) {
    teamAdvancedTotals.trackedMatches += 1;
    if (map) map.advancedTrackedMatches += 1;

    trackedPlayers.forEach((player) => {
      const advanced = player.advancedStats || {};
      teamAdvancedTotals.totalDamage += Number(advanced.totalDamage) || 0;
      teamAdvancedTotals.playerRounds += Number(advanced.roundsPlayed) || 0;
      teamAdvancedTotals.kastRounds += Number(advanced.kastRounds) || 0;
      teamAdvancedTotals.openingKills += Number(advanced.openingKills) || 0;
      teamAdvancedTotals.openingDeaths += Number(advanced.openingDeaths) || 0;
      teamAdvancedTotals.openingRoundWins += Number(advanced.openingRoundWins) || 0;
      teamAdvancedTotals.tradeKills += Number(advanced.tradeKills) || 0;
      teamAdvancedTotals.tradedDeaths += Number(advanced.tradedDeaths) || 0;
      teamAdvancedTotals.clutchAttempts += Number(advanced.clutchAttempts) || 0;
      teamAdvancedTotals.clutchesWon += Number(advanced.clutchesWon) || 0;
      teamAdvancedTotals.bombPlants += Number(advanced.bombPlants) || 0;
      teamAdvancedTotals.bombDefuses += Number(advanced.bombDefuses) || 0;

      ["two", "three", "four", "five"].forEach((key) => {
        teamAdvancedTotals.multiKills[key] += Number(advanced.multiKills?.[key]) || 0;
      });

      const splits = getCorrectedSideSplits(match, player);
      [["ct", splits.ct], ["t", splits.t]].forEach(([side, split]) => {
        if (!split) return;
        teamAdvancedTotals[side].kills += Number(split.kills) || 0;
        teamAdvancedTotals[side].assists += Number(split.assists) || 0;
        teamAdvancedTotals[side].deaths += Number(split.deaths) || 0;
        teamAdvancedTotals[side].damage += Number(split.damage) || 0;
        teamAdvancedTotals[side].rounds += Number(split.rounds) || 0;
        teamAdvancedTotals[side].kastRounds += Number(split.kastRounds) || 0;
      });

      if (map) {
        map.totalDamage += Number(advanced.totalDamage) || 0;
        map.playerRounds += Number(advanced.roundsPlayed) || 0;
        map.kastRounds += Number(advanced.kastRounds) || 0;
        map.openingKills += Number(advanced.openingKills) || 0;
        map.openingDeaths += Number(advanced.openingDeaths) || 0;
        map.tradeKills += Number(advanced.tradeKills) || 0;
        map.clutchesWon += Number(advanced.clutchesWon) || 0;
        map.aces += Number(advanced.multiKills?.five) || 0;
      }
    });

    const comparison = getTeamComparison(match).find(
      (team) => team.id === selectedTeam.id
    );

    if (comparison) {
      teamAdvancedTotals.pistolWins += comparison.pistolWins;
      teamAdvancedTotals.pistolRounds += comparison.pistolRounds;
      teamAdvancedTotals.postPlantWins += comparison.postPlantWins;
      teamAdvancedTotals.postPlantRounds += comparison.postPlantRounds;
      teamAdvancedTotals.retakeWins += comparison.retakeWins;
      teamAdvancedTotals.ctWins += comparison.ctWins;
      teamAdvancedTotals.tWins += comparison.tWins;

      if (map) {
        map.pistolWins += comparison.pistolWins;
        map.pistolRounds += comparison.pistolRounds;
        map.postPlantWins += comparison.postPlantWins;
        map.postPlantRounds += comparison.postPlantRounds;
        map.retakeWins += comparison.retakeWins;
        map.ctWins += comparison.ctWins;
        map.tWins += comparison.tWins;
      }
    }
  }
});

const teamAdr =
  teamAdvancedTotals.playerRounds === 0
    ? 0
    : teamAdvancedTotals.totalDamage / teamAdvancedTotals.playerRounds;
const teamKast =
  teamAdvancedTotals.playerRounds === 0
    ? 0
    : (teamAdvancedTotals.kastRounds / teamAdvancedTotals.playerRounds) * 100;
const teamOpeningDuels =
  teamAdvancedTotals.openingKills + teamAdvancedTotals.openingDeaths;
const teamOpeningSuccess =
  teamOpeningDuels === 0
    ? 0
    : (teamAdvancedTotals.openingKills / teamOpeningDuels) * 100;
const teamOpeningConversion =
  teamAdvancedTotals.openingKills === 0
    ? 0
    : (teamAdvancedTotals.openingRoundWins / teamAdvancedTotals.openingKills) * 100;
const teamPostPlantConversion =
  teamAdvancedTotals.postPlantRounds === 0
    ? 0
    : (teamAdvancedTotals.postPlantWins / teamAdvancedTotals.postPlantRounds) * 100;
const teamPistolPercentage =
  teamAdvancedTotals.pistolRounds === 0
    ? 0
    : (teamAdvancedTotals.pistolWins / teamAdvancedTotals.pistolRounds) * 100;
const teamSideRoundCounts = teamMatches.reduce(
  (counts, teamMatch) => {
    const match = teamMatch.completedMatch;
    const team = match.teams?.find(
      (entry) => entry.name.trim().toLowerCase() === normalizedSelectedTeam
    );

    if (!team) {
      return counts;
    }

    (match.rounds || []).forEach((round) => {
      if (!round.winnerTeamId) {
        return;
      }

      const side = getCorrectedTeamSide(match, round, team.id);
      if (side === "CT") {
        counts.ct += 1;
      } else if (side === "TERRORIST") {
        counts.t += 1;
      }
    });

    return counts;
  },
  { ct: 0, t: 0 }
);

const teamCtRoundPercentage =
  teamSideRoundCounts.ct === 0
    ? 0
    : (teamAdvancedTotals.ctWins / teamSideRoundCounts.ct) * 100;
const teamTRoundPercentage =
  teamSideRoundCounts.t === 0
    ? 0
    : (teamAdvancedTotals.tWins / teamSideRoundCounts.t) * 100;

const headToHeadStats = Object.values(headToHeadTotals).sort((a, b) => {
  if (b.matches !== a.matches) return b.matches - a.matches;
  return b.wins - a.wins;
});

// Enrich the existing map cards instead of creating a second map system.
mapStats.forEach((map) => {
  const source = mapTotals[map.name];
  if (!source) return;
  map.advancedTrackedMatches = source.advancedTrackedMatches || 0;
  map.adr = source.playerRounds
    ? source.totalDamage / source.playerRounds
    : 0;
  map.kast = source.playerRounds
    ? (source.kastRounds / source.playerRounds) * 100
    : 0;
  map.openingKills = source.openingKills || 0;
  map.openingDeaths = source.openingDeaths || 0;
  map.tradeKills = source.tradeKills || 0;
  map.clutchesWon = source.clutchesWon || 0;
  map.aces = source.aces || 0;
  map.pistolWins = source.pistolWins || 0;
  map.pistolRounds = source.pistolRounds || 0;
  map.postPlantWins = source.postPlantWins || 0;
  map.postPlantRounds = source.postPlantRounds || 0;
  map.retakeWins = source.retakeWins || 0;
  map.ctWins = source.ctWins || 0;
  map.tWins = source.tWins || 0;
});

const ratingStats = calculateTeamElo(matchHistory).find(
  (team) => team.name.trim().toLowerCase() === normalizedSelectedTeam
);
const v21MapPool = getTeamMapPool(matchHistory, selectedTeamName);
const v21MapByName = Object.fromEntries(v21MapPool.map((entry) => [entry.name, entry]));
mapStats.forEach((map) => {
  const intelligence = v21MapByName[map.name];
  map.mapRating = intelligence?.rating ?? 50;
  map.mapGrade = intelligence?.grade ?? "C";
  map.mapRatingEvents = intelligence?.events ?? 0;
  map.mapRatingProvisional = intelligence?.provisional ?? true;
});
mapStats.sort((a, b) => b.mapRating - a.mapRating || b.winPercentage - a.winPercentage);
// The header and the map list must name the same map: the highest map rating.
const bestMap = mapStats[0] || null;
const recentRatingEvents = [...(ratingStats?.ratingHistory || [])]
  .slice(-5)
  .reverse();

const playoffHistory =
  tournamentHistory
    .filter((tournament) =>
      tournament.teams?.some(
        (team) =>
          team.name
            .trim()
            .toLowerCase() ===
          normalizedSelectedTeam
      )
    )
    .map((tournament) => {
      const tournamentTeam =
        tournament.teams.find(
          (team) =>
            team.name
              .trim()
              .toLowerCase() ===
            normalizedSelectedTeam
        );

      let seriesWins = 0;
      let seriesLosses = 0;
      let finish = "Participant";

      tournament.rounds.forEach(
        (round) => {
          round.matches.forEach(
            (series) => {
              const teamWasInSeries =
                series.team1?.name
                  ?.trim()
                  .toLowerCase() ===
                  normalizedSelectedTeam ||
                series.team2?.name
                  ?.trim()
                  .toLowerCase() ===
                  normalizedSelectedTeam;

              if (
                !teamWasInSeries ||
                !series.winner
              ) {
                return;
              }

              const teamWon =
                series.winner.name
                  .trim()
                  .toLowerCase() ===
                normalizedSelectedTeam;

              if (teamWon) {
                seriesWins += 1;
              } else {
                seriesLosses += 1;

                if (
                  round.name === "Final"
                ) {
                  finish = "Runner-Up";
                } else if (
                  round.name ===
                  "Semifinals"
                ) {
                  finish = "Semifinal";
                } else if (
                  round.name ===
                  "Quarterfinals"
                ) {
                  finish = "Quarterfinal";
                } else {
                  finish = round.name;
                }
              }
            }
          );
        }
      );

      if (
        tournament.champion?.name
          ?.trim()
          .toLowerCase() ===
        normalizedSelectedTeam
      ) {
        finish = "Champion";
      }

      const resolvedFinish = getTournamentPlacement(tournament, selectedTeamName) || finish;
      return {
        id: tournament.id,
        name: tournament.name,
        finish: resolvedFinish,
        tier: tournamentTierLabel(tournament, true),
        seed: tournamentTeam?.seed,
        elo: tournamentTeam?.elo,
        seriesWins,
        seriesLosses,
        completedAt:
          tournament.completedAt,
      };
    });

if (publicSite) return (
  <TeamProfileView
    key={selectedTeamName}
    name={selectedTeamName}
    onBack={() => setPage(backPage)}
    openWrapped={openWrapped}
    matches={teamMatches}
    record={{ wins, losses, ties, roundsWon, roundsLost, roundDifference, winRate: winPercentage }}
    bestMap={bestMap}
    rating={ratingStats}
    recentRating={recentRatingEvents}
    titles={countTournamentTitles(tournamentHistory, selectedTeamName)}
    honors={seasonHonors}
    openSpots={databaseRoster.length ? emptySpots(databaseTeam, playerDatabase) : 0}
    qualifications={upcomingQualifications}
    advanced={teamAdvancedTotals.trackedMatches > 0 ? {
      figures: [
        ["ADR", teamAdr.toFixed(1)], ["KAST", `${teamKast.toFixed(1)}%`],
        ["Opening duels", `${teamAdvancedTotals.openingKills}-${teamAdvancedTotals.openingDeaths}`], ["Opening duels won", `${teamOpeningSuccess.toFixed(1)}%`],
        ["Rounds won after opening", `${teamOpeningConversion.toFixed(1)}%`], ["Trade kills", teamAdvancedTotals.tradeKills],
        ["Clutches", `${teamAdvancedTotals.clutchesWon}/${teamAdvancedTotals.clutchAttempts}`],
        ["Pistol rounds", `${teamAdvancedTotals.pistolWins}-${Math.max(0, teamAdvancedTotals.pistolRounds - teamAdvancedTotals.pistolWins)}`], ["Pistol rounds won", `${teamPistolPercentage.toFixed(1)}%`],
        ["Won after planting", `${teamPostPlantConversion.toFixed(1)}%`], ["Retakes won", teamAdvancedTotals.retakeWins],
        ["4K rounds", teamAdvancedTotals.multiKills.four], ["Aces", teamAdvancedTotals.multiKills.five],
      ],
      sides: [{ label: "CT", won: teamCtRoundPercentage, ...teamAdvancedTotals.ct }, { label: "T", won: teamTRoundPercentage, ...teamAdvancedTotals.t }],
    } : null}
    streaks={{ currentWinStreak, longestWinStreak, currentTournamentWinStreak, longestTournamentWinStreak }}
    roster={rosterPlayers}
    maps={mapStats}
    opponents={headToHeadStats}
    events={playoffHistory}
    onOpenPlayer={(name) => {
      setSelectedPlayerName(name);
      setPlayerProfileBackPage("team-profile");
      setPage("player-profile");
    }}
    onOpenMatch={(teamMatch) => {
      setSelectedHistoryMatch(teamMatch.savedMatch);
      setSummaryBackPage("previous-page"); // Returns to the section that was open.
      setPage("history-summary");
    }}
  />
);

return (
  <section className="team-profile-page">

    <div className="team-profile-top-bar">
      <button
        type="button"
        className="team-profile-back"
        onClick={() =>
          setPage(backPage)
        }
      >
        ← Back
      </button>
    </div>
    {openWrapped && <ProfileWrapped type="team" name={selectedTeamName} onOpen={openWrapped} />}

    <header className="team-profile-hero">
      <span className="team-profile-label">
        TEAM PROFILE
      </span>

      <h1>{selectedTeamName}</h1>

      <p>CS Legacy Team Profile</p>
    </header>

    {totalMatches === 0 ? (
      <div className="team-profile-empty">
        <strong>
          No team statistics yet
        </strong>

        <p>
          No completed matches were found
          for this team.
        </p>
      </div>
    ) : (
      <>

        <section className="team-featured-stats">
          <div>
            <strong>
              {winPercentage.toFixed(1)}%
            </strong>

            <span>Win Rate</span>
          </div>

          <div>
            <strong>
              {roundDifference > 0
                ? "+"
                : ""}
              {roundDifference}
            </strong>

            <span>Round Diff</span>
          </div>

          <div>
            <strong>
              {bestMap
                ? bestMap.name
                : "N/A"}
            </strong>

            <span>Best Map</span>
          </div>
        </section>

        {seasonHonors.length > 0 && (
          <section className="team-profile-section season-profile-honors">
            <div className="team-section-heading">
              <span>SEASONS</span>
              <h2>👑 Season Honors</h2>
            </div>
            <div className="season-profile-honor-list">
              {seasonHonors.map((honor, index) => (
                <div className="season-profile-honor-card" key={`${honor.seasonId}-${honor.label}-${honor.player?.name}-${index}`}>
                  <span>{honor.label.includes("Team") ? "⭐" : "🏆"}</span>
                  <div><strong>{honor.label}</strong><small><PlayerLink name={honor.player?.name}>{getPlayerDisplayName(honor.player)}</PlayerLink> · {getPlayerVersionLabel(honor.player, honor.player?.teamName)} · {honor.seasonName}</small></div>
                </div>
              ))}
            </div>
          </section>
        )}

        {upcomingQualifications.length > 0 && (
          <section className="team-profile-section team-qualifications-v262">
            <div className="team-section-heading"><span>UPCOMING EVENTS</span><h2>🎟 Qualifications</h2></div>
            <div className="team-qualification-grid-v262">{upcomingQualifications.map((qualification) => (
              <article key={`${qualification.eventId}-${qualification.source || qualification.method}`}>
                <span>{qualification.eventTier}-TIER · {qualification.eventType}</span>
                <strong><EventLink name={qualification.eventName} id={qualification.eventId} /></strong>
                <small><LinkedText>{qualification.source || qualification.method}</LinkedText>{qualification.rankingPosition ? ` · #${qualification.rankingPosition}` : ""}</small>
                <em>{qualification.status}</em>
              </article>
            ))}</div>
          </section>
        )}

        <ProfileSectionNav sections={[["team-rating-v25", "Rating"], ["team-record-v25", "Record"], ["team-roster-v25", "Roster"], ["team-maps-v25", "Maps"], ["team-playoffs-v25", "Playoffs"], ["team-history-v25", "History"]]} />
        {ratingStats && (
          <details className="team-profile-section team-rating-v20-section public-profile-disclosure-v28" id="team-rating-v25" open>
            <summary className="team-section-heading">
              <span>TEAM RATING</span>
              <h2>Team Rating</h2>
            </summary>

            <div className="team-rating-v20-summary">
              <div className="team-rating-v20-main">
                <span>Current</span>
                <strong>{ratingStats.elo}</strong>
                <small>
                  {ratingStats.ratingBand}
                  {ratingStats.provisional ? " · Provisional" : ""}
                </small>
              </div>
              <div><span>Peak</span><strong>{ratingStats.peakElo}</strong></div>
              <div><span>Low</span><strong>{ratingStats.lowestElo}</strong></div>
              <div><span>Rating Events</span><strong>{ratingStats.ratingEvents}</strong></div>
              <div><span>Tournament Titles</span><strong>{countTournamentTitles(tournamentHistory, selectedTeamName)}</strong></div>
            </div>

            {recentRatingEvents.length > 0 && (
              <div className="team-rating-v20-recent">
                <div className="team-rating-v20-recent-heading">Recent rating changes</div>
                {recentRatingEvents.map((event, index) => (
                  <div className="team-rating-v20-event" key={`${event.date}-${event.opponent}-${index}`}>
                    <div>
                      <strong><TeamLink name={event.opponent} /></strong>
                      <span>
                        {event.stage}
                        {event.isChampionship ? " · Championship 1.50×" : ""}
                        {event.seriesMultiplier < 1 ? " · BO1 0.50×" : ""}
                      </span>
                    </div>
                    <div className="team-rating-v20-event-meta">
                      <small>{event.before} → {event.after}</small>
                      <strong className={event.change > 0 ? "positive-elo" : event.change < 0 ? "negative-elo" : ""}>
                        {event.change > 0 ? "+" : ""}{event.change}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </details>
        )}

        <details className="team-profile-section public-profile-disclosure-v28" id="team-record-v25">
          <summary className="team-section-heading">
            <span>CAREER</span>
            <h2>Team Record</h2>
          </summary>

          <div className="team-record-grid">
            <div className="team-record-stat">
              <strong>
                {totalMatches}
              </strong>
              <span>Matches</span>
            </div>

            <div className="team-record-stat">
              <strong>{wins}</strong>
              <span>Wins</span>
            </div>

            <div className="team-record-stat">
              <strong>{losses}</strong>
              <span>Losses</span>
            </div>

            <div className="team-record-stat">
              <strong>{ties}</strong>
              <span>Ties</span>
            </div>

            <div className="team-record-stat">
              <strong>
                {roundsWon}
              </strong>
              <span>Rounds Won</span>
            </div>

            <div className="team-record-stat">
              <strong>
                {roundsLost}
              </strong>
              <span>Rounds Lost</span>
            </div>
          </div>
        </details>

        {teamAdvancedTotals.trackedMatches > 0 && (
          <section className="team-profile-section">
            <div className="team-section-heading">
              <span>PERFORMANCE</span>
              <h2>Advanced Team Statistics</h2>
            </div>

            <div className="team-record-grid team-advanced-grid">
              <div className="team-record-stat"><strong>{teamAdr.toFixed(1)}</strong><span>Team ADR</span></div>
              <div className="team-record-stat"><strong>{teamKast.toFixed(1)}%</strong><span>Team KAST</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.openingKills}-{teamAdvancedTotals.openingDeaths}</strong><span>Opening Duels</span></div>
              <div className="team-record-stat"><strong>{teamOpeningSuccess.toFixed(1)}%</strong><span>Opening Success</span></div>
              <div className="team-record-stat"><strong>{teamOpeningConversion.toFixed(1)}%</strong><span>Win After Opening</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.tradeKills}</strong><span>Trade Kills</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.clutchesWon}/{teamAdvancedTotals.clutchAttempts}</strong><span>Clutches</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.pistolWins}-{Math.max(0, teamAdvancedTotals.pistolRounds - teamAdvancedTotals.pistolWins)}</strong><span>Pistols · {teamPistolPercentage.toFixed(1)}%</span></div>
              <div className="team-record-stat"><strong>{teamPostPlantConversion.toFixed(1)}%</strong><span>Post-Plant Conversion</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.retakeWins}</strong><span>Retake Wins</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.multiKills.four}</strong><span>4K Rounds</span></div>
              <div className="team-record-stat"><strong>{teamAdvancedTotals.multiKills.five}</strong><span>Aces</span></div>
            </div>

            <div className="team-side-split-grid">
              <div className="team-side-split-card ct">
                <span>CT SIDE</span>
                <strong>{teamCtRoundPercentage.toFixed(1)}% round win</strong>
                <small>
                  {teamAdvancedTotals.ct.kills}/{teamAdvancedTotals.ct.assists}/{teamAdvancedTotals.ct.deaths} K/A/D · {
                    teamAdvancedTotals.ct.rounds === 0
                      ? "0.0"
                      : (teamAdvancedTotals.ct.damage / teamAdvancedTotals.ct.rounds).toFixed(1)
                  } ADR · {
                    teamAdvancedTotals.ct.rounds === 0
                      ? "0.0"
                      : ((teamAdvancedTotals.ct.kastRounds / teamAdvancedTotals.ct.rounds) * 100).toFixed(1)
                  }% KAST
                </small>
              </div>

              <div className="team-side-split-card t">
                <span>T SIDE</span>
                <strong>{teamTRoundPercentage.toFixed(1)}% round win</strong>
                <small>
                  {teamAdvancedTotals.t.kills}/{teamAdvancedTotals.t.assists}/{teamAdvancedTotals.t.deaths} K/A/D · {
                    teamAdvancedTotals.t.rounds === 0
                      ? "0.0"
                      : (teamAdvancedTotals.t.damage / teamAdvancedTotals.t.rounds).toFixed(1)
                  } ADR · {
                    teamAdvancedTotals.t.rounds === 0
                      ? "0.0"
                      : ((teamAdvancedTotals.t.kastRounds / teamAdvancedTotals.t.rounds) * 100).toFixed(1)
                  }% KAST
                </small>
              </div>
            </div>
          </section>
        )}

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>MOMENTUM</span>
            <h2>🔥 Team Streaks</h2>
          </div>

          <div className="team-streak-list">
            <div className="team-streak-row">
              <div>
                <span>🔥</span>
                <strong>
                  Current Win Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {currentWinStreak}
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>⚡</span>
                <strong>
                  Longest Win Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {longestWinStreak}
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>🏆</span>
                <strong>
                  Current Tournament Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {
                  currentTournamentWinStreak
                }
              </span>
            </div>

            <div className="team-streak-row">
              <div>
                <span>👑</span>
                <strong>
                  Longest Tournament Streak
                </strong>
              </div>

              <span className="team-streak-value">
                {
                  longestTournamentWinStreak
                }
              </span>
            </div>
          </div>
        </section>

        <section className="team-profile-section" id="team-roster-v25">
          <div className="team-section-heading">
            <span>LINEUP</span>
            <h2>👥 Roster</h2>
          </div>

          {rosterPlayers.length === 0 ? (
            <div className="team-section-empty">
              Player team information was not
              found for this roster.
            </div>
          ) : (
            <div className="team-roster-list">
              {rosterPlayers.map(
                (player) => (
                  <button
                    type="button"
                    className="team-roster-player"
                    key={player.name}
                    onClick={() => {
                      setSelectedPlayerName(
                        player.name
                      );

                      setPlayerProfileBackPage(
                        "team-profile"
                      );

                      setPage(
                        "player-profile"
                      );
                    }}
                  >
                    <div>
                      <strong>
                        {getPlayerDisplayName(player)}
                      </strong>

                      <span>
                        {getPlayerVersionLabel(player, selectedTeamName)} · {player.matches}{" "}
                        {player.matches === 1
                          ? "match"
                          : "matches"}
                        {player.rating !== null ? ` · ${player.rating.toFixed(2)} rating` : " · New"}
                      </span>
                      {player.rosterStatus && <span title={`Roster status as of ${player.rosterStatusAsOf || 'latest update'}`}>{player.rosterStatus}</span>}
                    </div>

                    <span className="team-roster-arrow">
                      ›
                    </span>
                  </button>
                )
              )}
            </div>
          )}
        </section>

        <details className="team-profile-section public-profile-disclosure-v28" id="team-maps-v25">
          <summary className="team-section-heading">
            <span>MAP POOL</span>
            <h2>🗺 Map Pool & Ratings</h2>
          </summary>

          {mapStats.length === 0 ? (
            <div className="team-section-empty">
              No map statistics available.
            </div>
          ) : (
            <div className="team-map-list">
              {mapStats.map((map) => {
                const totalRounds =
                  map.roundsWon +
                  map.roundsLost;

                const roundWinPercentage =
                  totalRounds === 0
                    ? 0
                    : (map.roundsWon /
                        totalRounds) *
                      100;

                const mapRoundDifference =
                  map.roundsWon -
                  map.roundsLost;

                return (
                  <div
                    className="team-map-profile-card"
                    key={map.name}
                  >
                    <div className="team-map-profile-heading">
                      <div>
                        <h3>
                          {map.name}
                        </h3>

                        <span>
                          {map.matches}{" "}
                          {map.matches === 1
                            ? "match"
                            : "matches"}
                        </span>
                      </div>

                      <div className="team-map-v21-badges">
                        {bestMap?.name === map.name && (
                          <span className="team-best-map-badge">BEST MAP</span>
                        )}
                        <span className={`team-map-grade-v21 grade-${String(map.mapGrade || "C").toLowerCase()}`}>
                          {map.mapGrade}
                        </span>
                      </div>
                    </div>

                    <div className="team-map-record team-map-record-v21">
                      <div>
                        <strong>
                          {map.wins}-{map.losses}{map.ties > 0 && `-${map.ties}`}
                        </strong>
                        <span>{map.winPercentage.toFixed(1)}% Win Rate</span>
                      </div>
                      <div className="team-map-rating-v21">
                        <span>Map Rating</span>
                        <strong>{map.mapRating}</strong>
                        <small>{map.mapRatingProvisional ? "Provisional" : `${map.mapRatingEvents} rated maps`}</small>
                      </div>
                    </div>

                    <div className="team-map-progress">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              0,
                              map.winPercentage
                            )
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="team-map-details">
                      <div>
                        <span>Rounds</span>
                        <strong>
                          {map.roundsWon}
                          {" - "}
                          {map.roundsLost}
                        </strong>
                      </div>

                      <div>
                        <span>
                          Round Win %
                        </span>

                        <strong>
                          {roundWinPercentage.toFixed(
                            1
                          )}
                          %
                        </strong>
                      </div>

                      <div>
                        <span>
                          Round Diff
                        </span>

                        <strong>
                          {mapRoundDifference >
                          0
                            ? "+"
                            : ""}
                          {
                            mapRoundDifference
                          }
                        </strong>
                      </div>

                      {map.advancedTrackedMatches > 0 && (
                        <>
                          <div><span>ADR</span><strong>{map.adr.toFixed(1)}</strong></div>
                          <div><span>KAST</span><strong>{map.kast.toFixed(1)}%</strong></div>
                          <div><span>Opening</span><strong>{map.openingKills}-{map.openingDeaths}</strong></div>
                          <div><span>Trades</span><strong>{map.tradeKills}</strong></div>
                          <div><span>Clutches</span><strong>{map.clutchesWon}</strong></div>
                          <div><span>Aces</span><strong>{map.aces}</strong></div>
                          <div><span>Post-Plant</span><strong>{map.postPlantRounds === 0 ? "N/A" : `${((map.postPlantWins / map.postPlantRounds) * 100).toFixed(1)}%`}</strong></div>
                          <div><span>Pistols</span><strong>{map.pistolWins}/{map.pistolRounds}</strong></div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </details>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>HEAD TO HEAD</span>
            <h2>⚔️ Opponent Records</h2>
          </div>

          {headToHeadStats.length === 0 ? (
            <div className="team-section-empty">No opponent history available.</div>
          ) : (
            <div className="team-head-to-head-list">
              {headToHeadStats.map((opponent) => (
                <div className="team-head-to-head-card" key={opponent.name}>
                  <div>
                    <strong><TeamLink name={opponent.name} /></strong>
                    <span>{opponent.matches} {opponent.matches === 1 ? "meeting" : "meetings"}</span>
                  </div>
                  <div className="team-head-to-head-record">
                    <strong>{opponent.wins}-{opponent.losses}{opponent.ties ? `-${opponent.ties}` : ""}</strong>
                    <span>{opponent.roundsWon}-{opponent.roundsLost} rounds</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>LEGACY</span>
            <h2 id="team-playoffs-v25">🏆 Playoff History</h2>
          </div>

          {playoffHistory.length === 0 ? (
            <div className="team-section-empty">
              This team has not completed a
              tournament yet.
            </div>
          ) : (
            <div className="team-playoff-list">
              {playoffHistory.map(
                (tournament) => (
                  <div
                    className={
                      tournament.finish ===
                      "Champion"
                        ? "team-playoff-card champion"
                        : "team-playoff-card"
                    }
                    key={tournament.id}
                  >
                    <div className="team-playoff-top">
                      <div>
                        <strong><EventLink name={tournament.name} id={tournament.id} /></strong>

                        {tournament.completedAt && (
                          <span>
                            {
                              tournament.completedAt
                            }
                          </span>
                        )}
                        <span className="tournament-tier-inline">{tournament.tier}</span>
                      </div>

                      <div className="team-playoff-result-stack">
                        <span
                          className={
                            tournament.finish ===
                            "Champion"
                              ? "team-playoff-finish champion"
                              : tournament.finish ===
                                  "Runner-Up"
                                ? "team-playoff-finish runner-up"
                                : "team-playoff-finish"
                          }
                        >
                          {tournament.finish === "Champion" ? "🏆 Champion" : tournament.finish}
                        </span>
                        <small className="tournament-tier-badge">{tournament.tier}</small>
                      </div>
                    </div>

                    <div className="team-playoff-details">
                      {tournament.seed && (
                        <div>
                          <span>Seed</span>

                          <strong>
                            #
                            {
                              tournament.seed
                            }
                          </strong>
                        </div>
                      )}

                      {/* Season 1 seeded on an older rating scale that means nothing today. */}
                      {tournament.elo && Number(tournament.elo) <= 100 && (
                        <div>
                          <span>Seeding Rating</span>

                          <strong>
                            {tournament.elo}
                          </strong>
                        </div>
                      )}

                      <div>
                        <span>
                          Series
                        </span>

                        <strong>
                          {
                            tournament.seriesWins
                          }
                          -
                          {
                            tournament.seriesLosses
                          }
                        </strong>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        <section className="team-profile-section">
          <div className="team-section-heading">
            <span>RECENT RESULTS</span>
            <h2 id="team-history-v25">Match History</h2>
          </div>

          <div className="team-profile-match-list">
            {teamMatches.map(
              (teamMatch, index) => (
                <LinkRow
                  label={`Open the match against ${teamMatch.opponent}`}
                  className="team-profile-match-card"
                  key={`${teamMatch.opponent}-${index}`}
                  onOpen={() => {
                    setSelectedHistoryMatch(
                      teamMatch.savedMatch
                    );

                    setSummaryBackPage(
                      "team-profile"
                    );

                    setPage(
                      "history-summary"
                    );
                  }}
                >
                  <span
                    className={
                      teamMatch.result ===
                      "Win"
                        ? "team-result-badge win"
                        : teamMatch.result ===
                            "Loss"
                          ? "team-result-badge loss"
                          : "team-result-badge tie"
                    }
                  >
                    {teamMatch.result ===
                    "Win"
                      ? "W"
                      : teamMatch.result ===
                          "Loss"
                        ? "L"
                        : "T"}
                  </span>

                  <div className="team-profile-match-info">
                    <strong>
                      vs.{" "}
                      <TeamLink name={teamMatch.opponent} />
                    </strong>

                    <span>
                      {teamMatch.map}
                      {teamMatch.date &&
                        ` • ${formatEventTime(teamMatch.date)}`}
                    </span>
                  </div>

                  <div className="team-profile-match-score">
                    <strong>
                      {
                        teamMatch.teamScore
                      }
                      -
                      {
                        teamMatch.opponentScore
                      }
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

export default TeamProfilePage;
