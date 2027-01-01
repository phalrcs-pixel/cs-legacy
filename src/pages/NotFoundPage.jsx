// What was asked for, and the list to look in instead.
const MISSING = {
  player: ["There is no player with this name on CS Legacy.", "leaderboard", "All players"],
  team: ["There is no team with this name on CS Legacy.", "team-leaderboard", "All teams"],
  match: ["There is no match at this address.", "match-history", "All matches"],
  tournament: ["There is no tournament at this address.", "tournament-history", "All tournaments"],
  currentStats: ["No tournament is being played right now, so there are no stats to show.", "tournament-history", "All tournaments"],
  place: ["The Top 20 only has places 1 to 20.", "top-20", "See the Top 20"],
};

export default function NotFoundPage({ missing, name, setPage }) {
  const [text, list, listLabel] = MISSING[missing] || ["There is nothing at this address. The link may be wrong or out of date."];
  return (
    <div className="site-page site-missing">
      <h1 className="site-title">Page not found</h1>
      <p className="site-intro">{name && <><strong>{name}</strong><br /></>}{text}</p>
      <button type="button" className="site-button" onClick={() => setPage("home")}>Go to the home page</button>
      {list && <button type="button" className="site-button is-quiet" onClick={() => setPage(list)}>{listLabel}</button>}
    </div>
  );
}
