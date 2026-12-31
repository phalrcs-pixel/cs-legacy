import { calculateTeamElo } from "../../src/utils/teamElo.js";

// MIBR 2026 lost insani and cannot field five players. The user chose FaZe 2026, the
// highest-ranked full team outside the event, to take its place before it played.
export const LAST_CHANCE_SWAP_MARKER = "lastChanceTeamSwap261231";
export const LAST_CHANCE_ID = "9db67b7d-56ba-493e-a87a-a918d22f4d01";
export const SWAP = Object.freeze({ out: "MIBR 2026", in: "FaZe 2026" });

export function swapLastChanceTeam({ tournament, activeTournamentMatch, teamDatabase, playerDatabase, matchHistory }, now) {
  const incoming = teamDatabase.find((team) => team.name === SWAP.in);
  const outgoing = tournament.teams.find((team) => team.name === SWAP.out);
  if (!incoming || !outgoing) throw new Error("The teams to swap were not found.");
  if (tournament.teams.some((team) => team.id === incoming.id || team.name === incoming.name)) throw new Error(`${SWAP.in} is already in the tournament.`);
  if (playerDatabase.filter((player) => player.teamId === incoming.id && player.active !== false).length !== 5) throw new Error(`${SWAP.in} does not have five players.`);

  const mine = tournament.rounds.flatMap((round) => round.matches).filter((match) => [match.team1?.id, match.team2?.id].includes(outgoing.id));
  const [match] = mine;
  if (mine.length !== 1 || match.status !== "Pending" || match.winner || match.veto || match.games?.length || match.team1SeriesWins || match.team2SeriesWins) throw new Error(`${SWAP.out} has already started playing.`);
  if (activeTournamentMatch?.matchId === match.id) throw new Error(`The ${SWAP.out} match is loaded.`);
  if (matchHistory.some((saved) => saved.tournamentId === tournament.id && [saved.team1Name, saved.team2Name].includes(SWAP.out))) throw new Error(`${SWAP.out} has a saved result.`);

  const rating = calculateTeamElo(matchHistory).find((row) => row.id === incoming.id || row.name === incoming.name)?.elo;
  if (!Number.isFinite(rating)) throw new Error(`${SWAP.in} has no team rating.`);
  const entry = { ...incoming, elo: rating, seed: outgoing.seed };
  const swap = (team) => (team?.id === outgoing.id ? { ...entry } : team);
  return {
    ...tournament,
    teams: tournament.teams.map(swap),
    rounds: tournament.rounds.map((round) => ({ ...round, matches: round.matches.map((item) => item === match ? { ...item, team1: swap(item.team1), team2: swap(item.team2) } : item) })),
    qualificationHistory: (tournament.qualificationHistory || []).map((slot) => slot.team?.id !== outgoing.id ? slot : {
      ...slot, team: { id: incoming.id, name: incoming.name }, method: "Wildcard", source: `Took the place of ${SWAP.out}`, rankingPosition: null, earnedAt: now,
      note: `${SWAP.out} could not field five players. It had qualified through ${slot.source}.`,
    }),
  };
}
