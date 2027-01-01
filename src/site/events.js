import { mapPhoto } from "./art.js";

const FORMATS = { "groups-playoffs": "groups and playoffs", "single-elimination": "single elimination", "double-elimination": "double elimination", swiss: "Swiss stage and playoffs" };
export const formatText = (format, unknown = "single elimination") => FORMATS[format] || unknown;

export function eventDay(value) {
  const at = Date.parse(value);
  return at ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : value || "";
}

// The series that decided the event, told from the champion's side.
export function finalOf(event) {
  const champion = event?.champion?.name, rounds = event?.rounds || [];
  if (!champion) return null;
  const last = rounds.at(-1);
  const series = rounds.flatMap((round) => (round.matches || []).map((match, index) => ({ match, round, index }))).findLast(({ match }) => match.isChampionship)
    || (last?.matches?.length === 1 ? { match: last.matches[0], round: last, index: 0 } : null);
  if (!series || series.match.winner?.name !== champion) return null;
  const { match } = series, first = match.winner.id === match.team1?.id;
  const order = (one, two) => (first ? [one, two] : [two, one]);
  return {
    ...series, winner: champion, loser: (first ? match.team2 : match.team1)?.name || "",
    score: order(match.team1SeriesWins ?? 0, match.team2SeriesWins ?? 0),
    maps: (match.games || []).map((game, index) => ({ id: game.completedMatchId, key: game.completedMatchId || index, map: game.map, score: game.scoreUnavailable ? null : order(game.team1Score, game.team2Score) })),
  };
}

// For each event a map from its final, avoiding the photos just before it where the final allows.
export function finalPhotos(events) {
  const used = [];
  for (const event of events) {
    const maps = (finalOf(event)?.maps || []).map((game) => game.map).filter((map) => mapPhoto(map));
    used.push(maps.findLast((map) => !used.slice(-3).includes(map)) || maps.at(-1) || "");
  }
  return used;
}

export const takenSlots = (event) => (event?.slots || []).filter((slot) => slot.team?.name);
export function openPlaces(event) {
  const open = new Map();
  (event?.slots || []).filter((slot) => !slot.team?.name).forEach((slot) => {
    const source = slot.source || slot.method || "To be decided";
    open.set(source, (open.get(source) || 0) + 1);
  });
  return [...open];
}
// "CS Legacy Masters · Top 4" reads as "CS Legacy Masters, Top 4".
export const plainSource = (text) => /^Automatic (bottom-8|wildcard)/.test(text || "") ? "Wild card" : String(text || "").replaceAll(" · ", ", ").replace(/^(Season Standings|Power Ranking|Team Rating) invite$/, (way) => ({ S: "Season standings", P: "Power Rankings", T: "Team rating" })[way[0]]);

// Who can still take an empty place in the playoffs.
export function seatText(event, source) {
  if (source?.type === "groupQualifier") {
    if (event.format === "swiss") return `Swiss stage, no. ${source.seed}`;
    return ["Group winner", "Second in a group"][Math.ceil(source.seed / (event.groupStage?.groups?.length || 1)) - 1] || "To be decided";
  }
  const from = source?.type === "match" && (event.rounds || []).flatMap((round) => round.matches || []).find((match) => match.id === source.matchId);
  if (!from?.team1 || !from.team2) return "To be decided";
  return `${source.outcome === "loser" ? "Loser of " : ""}${from.team1.name} ${source.outcome === "loser" ? "against" : "or"} ${from.team2.name}`;
}

const SEEDED_BY = { elo: "Seeded by team rating", "rating-pots": "Seeded by team rating", manual: "Seeded by hand" };

// The seeds a tournament was drawn with. A random or hand-made draw has none, and old events did not record how they were drawn.
export function seedsOf(event) {
  const by = SEEDED_BY[event?.seedingMode];
  const teams = by ? (event.teams || []).filter((team) => team?.seed > 0).sort((a, b) => a.seed - b.seed) : [];
  const places = new Map(teams.map((team) => [team.id || team.name, team.seed]));
  return { by, teams, of: (team) => (team && places.get(team.id || team.name)) || null };
}
