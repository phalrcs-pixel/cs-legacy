// Public addresses. Admin pages use them too, so a name opens the same page in a new tab.
export function matchId(savedMatch) {
  return String(savedMatch?.id || savedMatch?.matchId || savedMatch?.match?.id || "").trim();
}

export function routePath(page, refs) {
  if (page === "home") return "/";
  if (page === "leaderboard") return "/players";
  if (page === "player-profile" && refs.playerName) return `/players/${encodeURIComponent(refs.playerName)}`;
  if (page === "team-leaderboard") return "/teams";
  if (page === "team-profile" && refs.teamName) return `/teams/${encodeURIComponent(refs.teamName)}`;
  if (page === "match-history") return "/matches";
  if (page === "history-summary" && refs.historyMatch) {
    const id = matchId(refs.historyMatch);
    if (id) return `/matches/${encodeURIComponent(id)}`;
  }
  if (page === "tournament-history") return "/tournaments";
  if ((page === "tournament-replay" || page === "upcoming-event") && refs.tournament?.id) return `/tournaments/${encodeURIComponent(refs.tournament.id)}`;
  if (page === "historical-tournament-stats" && refs.tournament?.id) return `/tournaments/${encodeURIComponent(refs.tournament.id)}/stats`;
  if (page === "tournament") return "/tournament";
  if (page === "tournament-stats") return "/tournament/stats";
  if (page === "seasons") return "/seasons";
  if (page === "records") return "/records";
  if (page === "power-rankings") return "/power-rankings";
  if (page === "compare") return "/compare";
  if (page === "news-feed") return "/news";
  if (page === "season-awards") return refs.awardSeason ? `/awards/${encodeURIComponent(refs.awardSeason)}` : "/awards";
  if (page === "top-20") return refs.place ? `/top-20/${refs.place}` : "/top-20";
  if (page === "wrapped") {
    const { type = "league", key } = refs.story || {};
    return type === "league" ? "/wrapped" : `/wrapped/${type}${key ? `/${encodeURIComponent(key)}` : ""}`;
  }
  return null;
}
