import { buildPlayerStatsForSide } from "./sideStats.js";

export function buildTestLabPlayerStats(matches = [], sideFilter = "all") {
  const byPlayer = new Map();

  matches.forEach((savedMatch) => {
    const currentMatch = savedMatch?.match;
    if (!currentMatch?.players || !currentMatch?.rounds) return;

    currentMatch.players.forEach((player) => {
      const finalStats = buildPlayerStatsForSide(
        currentMatch,
        player,
        sideFilter
      );
      const key = String(
        player.masterPlayerId || player.name || player.id
      ).trim();
      if (!key) return;

      const team = currentMatch.teams?.find(
        (candidate) => candidate.id === player.teamId
      );
      const previous = byPlayer.get(key) || {
        key,
        name: player.name,
        teamName: team?.name || "",
        maps: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        roundsPlayed: 0,
        kastRounds: 0,
        openingKills: 0,
        openingDeaths: 0,
        adrRoundTotal: 0,
        ratingTotal: 0,
        ratingMaps: 0,
      };

      const roundsPlayed = Number(finalStats.roundsPlayed) || 0;
      const averageAdr = Number(finalStats.averageAdr) || 0;

      previous.maps += 1;
      previous.kills += Number(finalStats.totalKills) || 0;
      previous.deaths += Number(finalStats.totalDeaths) || 0;
      previous.assists += Number(finalStats.totalAssists) || 0;
      previous.roundsPlayed += roundsPlayed;
      previous.kastRounds += Number(finalStats.kasRounds) || 0;
      previous.openingKills += Number(finalStats.openingKills) || 0;
      previous.openingDeaths += Number(finalStats.openingDeaths) || 0;
      previous.adrRoundTotal += averageAdr * roundsPlayed;

      const rating = Number(finalStats.playerRating);
      if (Number.isFinite(rating)) {
        previous.ratingTotal += rating;
        previous.ratingMaps += 1;
      }

      byPlayer.set(key, previous);
    });
  });

  return [...byPlayer.values()]
    .map((entry) => {
      const openingDuels = entry.openingKills + entry.openingDeaths;

      return {
        ...entry,
        averageAdr:
          entry.roundsPlayed > 0
            ? entry.adrRoundTotal / entry.roundsPlayed
            : 0,
        kastPercentage:
          entry.roundsPlayed > 0
            ? (entry.kastRounds / entry.roundsPlayed) * 100
            : 0,
        openingSuccessPercentage:
          openingDuels > 0
            ? (entry.openingKills / openingDuels) * 100
            : 0,
        averageRating:
          entry.ratingMaps > 0
            ? entry.ratingTotal / entry.ratingMaps
            : 0,
        kd:
          entry.deaths > 0
            ? entry.kills / entry.deaths
            : entry.kills,
      };
    })
    .sort(
      (a, b) =>
        b.averageRating - a.averageRating ||
        b.kills - a.kills ||
        a.name.localeCompare(b.name)
    );
}
