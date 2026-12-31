import { isQuarantinedMatch } from "./matchDataQuality.js";
import { sortMatchesChronologically } from "./matchOrdering.js";
import { getPlayerIdentityFields } from "./playerIdentity.js";

export const ROSTER_SIZE = 5;

const norm = (value) => String(value || "").trim().toLowerCase();

export const teamRoster = (team, playerDatabase = []) =>
  team?.id ? (playerDatabase || []).filter((player) => player.teamId === team.id && player.active !== false) : [];

// Without any saved players there is nothing to judge a roster by, so no team counts as short.
export const emptySpots = (team, playerDatabase = []) =>
  playerDatabase?.length ? Math.max(0, ROSTER_SIZE - teamRoster(team, playerDatabase).length) : 0;

export const isTeamPlayable = (team, playerDatabase) => emptySpots(team, playerDatabase) === 0;

export function emptySpotLabel(team, playerDatabase) {
  const open = emptySpots(team, playerDatabase);
  return !open ? "" : open === 1 ? "Empty spot" : `${open} empty spots`;
}

export function emptySpotReason(team, playerDatabase) {
  const open = emptySpots(team, playerDatabase);
  return open ? `${team.name} has ${open === 1 ? "an empty spot" : `${open} empty spots`}, so it can't play until the roster is full.` : "";
}

// Teams in a match being set up that have fewer than five places in their lineup.
export const shortLineups = (match) =>
  (match?.teams || []).filter((team) => (match.players || []).filter((player) => player.teamId === team.id).length < ROSTER_SIZE);

// The five a short team last played with, from this tournament first and otherwise from its latest match.
export function lastFullLineup(team, matchHistory = [], tournamentId = "") {
  const lineups = sortMatchesChronologically(matchHistory).reverse().flatMap((saved) => {
    if (saved?.testMode || saved?.match?.testMode || isQuarantinedMatch(saved)) return [];
    const side = (saved?.match?.teams || []).find((item) => (item.databaseTeamId && item.databaseTeamId === team?.id) || norm(item.name) === norm(team?.name));
    const players = side ? (saved.match.players || []).filter((player) => player.teamId === side.id && norm(player.name)) : [];
    return players.length === ROSTER_SIZE ? [{ tournamentId: saved.tournamentId, players }] : [];
  });
  const lineup = lineups.find((item) => tournamentId && item.tournamentId === tournamentId) || lineups[0];
  return (lineup?.players || []).map((player) => ({
    id: player.masterPlayerId || String(player.id).replace(/^team-[12]-/, ""),
    name: player.name,
    ...getPlayerIdentityFields(player),
  }));
}

// A tournament that is already running finishes with the last full five of a team that became short.
export function tournamentLineup(team, playerDatabase = [], matchHistory = [], tournamentId = "") {
  const roster = teamRoster(team, playerDatabase);
  if (roster.length >= ROSTER_SIZE) return { players: roster, saved: false };
  const saved = lastFullLineup(team, matchHistory, tournamentId);
  return saved.length ? { players: saved, saved: true } : { players: roster, saved: false };
}
