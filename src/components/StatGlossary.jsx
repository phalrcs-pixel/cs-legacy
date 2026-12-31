const DEFINITIONS = [
  ["Rating", "From Season 2, a 3.0-style rating built from kills, damage, KAST, Round Swing and the equipment each player had. 1.00 is an average map. Season 1 and maps without a game log keep the original formula."],
  ["Round Swing", "A player’s average change to their team’s round-win chance per round."],
  ["Forecast", "Each side’s chance to win, from the team ratings, how strong the two lineups are, and how their players have rated so far. Map results count a little."],
  ["Adjusted Rating", "Normal player Rating with a small schedule-strength adjustment. The original Rating is never replaced."],
  ["Strength of Schedule", "The average continuous rating of the opponents a team faced. It does not use tournament-tier buckets."],
  ["Power Score", "60% team rating, 25% opponent-adjusted form over 20 series, and 15% average opponent rating. Event importance and pre-event field strength weight new results; frozen historical snapshots retain their original model."],
  ["BO1 protection", "Single-map results receive less team-rating weight because one map carries more upset variance."],
];

export default function StatGlossary({ terms = [] }) {
  const wanted = terms.length ? DEFINITIONS.filter(([term]) => terms.includes(term)) : DEFINITIONS;
  return (
    <details className="stat-glossary-v25">
      <summary>How these statistics work</summary>
      <div>{wanted.map(([term, definition]) => <p key={term}><strong>{term}</strong><span>{definition}</span></p>)}</div>
    </details>
  );
}
