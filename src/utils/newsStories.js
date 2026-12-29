import { rankingTimestamp } from "./rankingTime.js";
import { calculatePlayerStats, finalizePlayerStats } from "./playerStats.js";
import { buildMatchHistoryEntries } from "./seriesHistory.js";
import { sortMatchesChronologically } from "./matchOrdering.js";
import { getCanonicalPlayerKey } from "./playerCareerStats.js";
import { getPlayerDisplayName, getPlayerVersionLabel } from "./playerIdentity.js";

export const NEWS_CATEGORIES = [
  ["all", "All"],
  ["tournaments", "Tournaments"],
  ["series", "Series"],
  ["records", "Records"],
  ["players", "Players"],
];

export function newsPriority(item) {
  const priorities = {
    championship: 100,
    "tournament-mvp": 96,
    "record-breaker": 92,
    "qualification": 90,
    "ranking-change": 88,
    "series-upset": 86,
    "series-mvp": 82,
    "series-result": 78,
    "all-stars": 76,
    upset: 72,
    ace: 68,
    clutch: 64,
    milestone: 35,
    mvp: 30,
    result: 15,
  };
  return priorities[item?.type] || 40;
}

export function newsCategory(item) {
  if (["championship", "tournament-mvp", "all-stars", "tournament-streak", "qualification"].includes(item?.type)) return "tournaments";
  if (String(item?.type || "").startsWith("series")) return "series";
  if (["record-breaker", "career-leader"].includes(item?.type)) return "records";
  return "players";
}

// Newest week first, biggest stories first within a week. Weeks are counted back
// from the newest story so the order is the same however the list arrives.
export function sortNewsStories(items) {
  const week = 1000 * 60 * 60 * 24 * 7;
  const dated = items.map((item) => ({ item, time: rankingTimestamp(item?.date) || 0 }));
  const newest = dated.reduce((latest, { time }) => Math.max(latest, time), 0);
  const weeksAgo = ({ time }) => Math.floor((newest - time) / week);
  return dated
    .sort((a, b) =>
      weeksAgo(a) - weeksAgo(b) || newsPriority(b.item) - newsPriority(a.item) || b.time - a.time)
    .map(({ item }) => item);
}

function playerLabel(player, teamName = "") {
  const name = getPlayerDisplayName(player);
  const version = getPlayerVersionLabel(player, teamName || player?.teamName);
  return version ? `${name} (${version})` : name;
}

function finalStats(savedMatch, player) {
  const match = savedMatch?.match || savedMatch;
  const raw = calculatePlayerStats(match, player);
  return finalizePlayerStats(raw, Number(player?.adr) || 0, 1);
}

function buildRecordStories(matchHistory) {
  const stories = [];
  let ratingRecord = null;
  const career = new Map();
  let killLeader = null;
  let assistLeader = null;

  sortMatchesChronologically(matchHistory || []).forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const rated = (match?.players || []).map((player) => {
      const stats = finalStats(savedMatch, player);
      return { player, stats, rating: Number(stats.playerRating) || 0 };
    });
    // Only the best performance on a map can set the record.
    const mapBest = Math.max(0, ...rated.map((entry) => entry.rating));
    rated.forEach(({ player, stats, rating }) => {
      if (rating === mapBest && rating > Number(ratingRecord?.value || 0)) {
        const previous = ratingRecord;
        ratingRecord = { value: rating, player };
        if (previous) {
          stories.push({
            id: `rating-record-${savedMatch.id}-${player.id || player.name}`,
            type: "record-breaker",
            recordKey: "single-map-rating",
            date: savedMatch.completedAt,
            headline: `${playerLabel(player)} breaks the single-map Rating record`,
            description: `${rating.toFixed(2)} Rating, passing ${playerLabel(previous.player)}’s ${previous.value.toFixed(2)}`,
            target: "match",
            savedMatch,
          });
        }
      }

      const key = getCanonicalPlayerKey(player);
      const total = career.get(key) || { player, kills: 0, assists: 0 };
      total.kills += Number(stats.totalKills) || 0;
      total.assists += Number(stats.totalAssists) || 0;
      career.set(key, total);
    });

    // Drawing level is not taking the lead: the current leader keeps a tie.
    const leaderFor = (stat, current) => [...career.entries()].reduce(
      (best, entry) => (!best || entry[1][stat] > best[1][stat] ? entry : best),
      current ? [current[0], career.get(current[0])] : null
    );
    const nextKillLeader = leaderFor("kills", killLeader);
    const nextAssistLeader = leaderFor("assists", assistLeader);
    if (killLeader && nextKillLeader && nextKillLeader[0] !== killLeader[0]) {
      stories.push({
        id: `career-kills-leader-${savedMatch.id}-${nextKillLeader[0]}`,
        type: "career-leader",
        date: savedMatch.completedAt,
        headline: `${playerLabel(nextKillLeader[1].player)} takes the all-time kills lead`,
        description: `${nextKillLeader[1].kills.toLocaleString()} career kills`,
        target: "player",
        playerName: nextKillLeader[1].player.name,
      });
    }
    if (assistLeader && nextAssistLeader && nextAssistLeader[0] !== assistLeader[0]) {
      stories.push({
        id: `career-assists-leader-${savedMatch.id}-${nextAssistLeader[0]}`,
        type: "career-leader",
        date: savedMatch.completedAt,
        headline: `${playerLabel(nextAssistLeader[1].player)} takes the all-time assists lead`,
        description: `${nextAssistLeader[1].assists.toLocaleString()} career assists`,
        target: "player",
        playerName: nextAssistLeader[1].player.name,
      });
    }
    killLeader = nextKillLeader || killLeader;
    assistLeader = nextAssistLeader || assistLeader;
  });
  return stories;
}

function getSeriesMvp(entry) {
  const totals = new Map();
  (entry.matches || []).forEach((savedMatch) => {
    const match = savedMatch?.match || savedMatch;
    const rounds = Math.max(1, (match?.rounds || []).filter((round) => round?.winnerTeamId).length);
    (match?.players || []).forEach((player) => {
      const stats = finalStats(savedMatch, player);
      const key = getCanonicalPlayerKey(player);
      const total = totals.get(key) || { player, weightedRating: 0, rounds: 0, kills: 0 };
      total.weightedRating += (Number(stats.playerRating) || 0) * rounds;
      total.rounds += rounds;
      total.kills += Number(stats.totalKills) || 0;
      totals.set(key, total);
    });
  });
  return [...totals.values()].map((total) => ({
    ...total,
    rating: total.rounds ? total.weightedRating / total.rounds : 0,
  })).sort((a, b) => b.rating - a.rating || b.kills - a.kills)[0] || null;
}

function buildSeriesStories(matchHistory) {
  const stories = [];
  buildMatchHistoryEntries(matchHistory || []).forEach((entry) => {
    if (entry.kind !== "series" || !entry.winnerName || Number(entry.bestOf) <= 1) return;
    const loser = entry.winnerName === entry.team1Name ? entry.team2Name : entry.team1Name;
    stories.push({
      id: `series-result-${entry.id}`,
      type: "series-result",
      date: entry.completedAt,
      headline: `${entry.winnerName} wins the series over ${loser}`,
      description: `${entry.team1Score}-${entry.team2Score} · BO${entry.bestOf}${entry.tournamentName ? ` · ${entry.tournamentName}` : ""}`,
      target: "series",
      series: entry.series,
    });
    const mvp = getSeriesMvp(entry);
    if (mvp) {
      stories.push({
        id: `series-mvp-${entry.id}`,
        type: "series-mvp",
        date: entry.completedAt,
        headline: `${playerLabel(mvp.player)} earns Series MVP`,
        description: `${mvp.rating.toFixed(2)} Rating · ${mvp.kills} kills · ${entry.team1Name} vs ${entry.team2Name}`,
        target: "series",
        series: entry.series,
      });
    }
  });
  return stories;
}

export function buildV25NewsStories(matchHistory = []) {
  return [...buildRecordStories(matchHistory), ...buildSeriesStories(matchHistory)];
}

export function buildCompetitionNewsStories(snapshots = [], seasonStore = null, rosterStories = []) {
  const stories = [...(rosterStories || [])];
  const latest = [...(snapshots || [])].sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0))[0];
  (latest?.rankings || []).filter((team) => team.movement !== "NEW" && Math.abs(Number(team.movement || 0)) >= 2).slice(0, 4).forEach((team) => {
    stories.push({ id: `ranking-${latest.id}-${team.name}`, type: "ranking-change", date: latest.completedAt, headline: `${team.name} ${Number(team.movement) > 0 ? "climbs" : "falls"} ${Math.abs(Number(team.movement))} places`, description: `Now #${team.rank} after ${latest.tournamentName}`, target: "team", teamName: team.name });
  });
  (seasonStore?.seasons || []).filter((season) => season.status === "Completed" && season.finalAwards).forEach((season) => {
    const awards = season.finalAwards;
    if (awards.playerOfSeason) stories.push({ id: `season-poty-${season.id}`, type: "season-award", date: season.completedAt, headline: `${playerLabel(awards.playerOfSeason)} is ${season.name} Player of the Season`, description: `${Number(awards.playerOfSeason.rating || 0).toFixed(2)} Rating`, target: "player", playerName: awards.playerOfSeason.name });
  });
  (seasonStore?.futureTournaments || []).forEach((event) => {
    (event?.slots || []).filter((slot) => slot?.team?.name && slot?.earnedAt).forEach((slot) => {
      stories.push({
        id: `qualification-${event.id}-${slot.id}`, type: "qualification", date: slot.earnedAt,
        headline: `${slot.team.name} qualify for ${event.name}`,
        description: slot.source || slot.method || "Qualification secured", target: "team", teamName: slot.team.name,
      });
    });
  });
  return stories;
}

export function featuredStoryGroup(item) {
  if (item?.type === "record-breaker") {
    return `record-breaker:${item.recordKey || "general"}`;
  }
  return item?.featuredGroup || "";
}

export function dedupeFeaturedStories(items = []) {
  const ranked = sortNewsStories(items);
  const usedGroups = new Set();
  return ranked.filter((item) => {
    const group = featuredStoryGroup(item);
    if (!group) return true;
    if (usedGroups.has(group)) return false;
    usedGroups.add(group);
    return true;
  });
}

export function selectTopHeadlines(items, limit = 4) {
  const ranked = dedupeFeaturedStories(items);
  const selected = [];
  const usedTypes = new Set();
  ranked.forEach((item) => {
    if (selected.length >= limit) return;
    if (usedTypes.has(item.type) && selected.length < 2) return;
    selected.push(item);
    usedTypes.add(item.type);
  });
  return selected;
}
