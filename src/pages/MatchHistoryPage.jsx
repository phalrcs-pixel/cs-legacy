import { useState } from "react";

function MatchHistoryPage({
  matchHistory,
  setPage,
  deleteHistoryMatch,
  clearMatchHistory,
  viewHistoryStats,
}) {

const [searchText, setSearchText] = useState("");
const [mapFilter, setMapFilter] = useState("all");

const maps = [
  ...new Set(
    matchHistory
      .map((savedMatch) => savedMatch.map)
      .filter((map) => map)
  ),
];

const filteredMatches = matchHistory.filter((savedMatch) => {
  const searchValue = searchText.toLowerCase();

  const matchesSearch =
    savedMatch.matchName.toLowerCase().includes(searchValue) ||
    savedMatch.team1Name.toLowerCase().includes(searchValue) ||
    savedMatch.team2Name.toLowerCase().includes(searchValue);

  const matchesMap =
    mapFilter === "all" ||
    savedMatch.map === mapFilter;

  return matchesSearch && matchesMap;
});

return (
  <section className="match-history-page">
    <div className="match-history-top-bar">
      <button
        type="button"
        className="match-history-back"
        onClick={() =>
          setPage("home")
        }
      >
        ← Home
      </button>

      {matchHistory.length > 0 && (
        <button
          type="button"
          className="match-history-clear"
          onClick={clearMatchHistory}
        >
          Clear
        </button>
      )}
    </div>

    <header className="match-history-hero">
      <span className="match-history-label">
        CS LEGACY
      </span>

      <h1>Match History</h1>

      <p>
        Browse completed matches, results,
        MVPs, and detailed stats.
      </p>
    </header>

    <section className="match-history-filter-card">
      <div className="match-history-filter-group">
        <label htmlFor="history-search">
          Search matches
        </label>

        <input
          id="history-search"
          type="text"
          placeholder="Search match or team..."
          value={searchText}
          onChange={(event) =>
            setSearchText(
              event.target.value
            )
          }
        />
      </div>

      <div className="match-history-filter-group">
        <label htmlFor="history-map-filter">
          Filter by map
        </label>

        <select
          id="history-map-filter"
          value={mapFilter}
          onChange={(event) =>
            setMapFilter(
              event.target.value
            )
          }
        >
          <option value="all">
            All Maps
          </option>

          {maps.map((map) => (
            <option
              key={map}
              value={map}
            >
              {map}
            </option>
          ))}
        </select>
      </div>
    </section>

    {filteredMatches.length === 0 ? (
      <div className="match-history-empty">
        <strong>
          {matchHistory.length === 0
            ? "No completed matches yet"
            : "No matches found"}
        </strong>

        <p>
          {matchHistory.length === 0
            ? "Complete a match to build your history."
            : "Try changing your search or map filter."}
        </p>
      </div>
    ) : (
      <section className="match-history-section">
        <div className="match-history-section-heading">
          <span>RESULTS</span>

          <h2>
            {filteredMatches.length}{" "}
            {filteredMatches.length === 1
              ? "Match"
              : "Matches"}
          </h2>
        </div>

        <div className="match-history-list">
          {filteredMatches.map(
            (savedMatch) => {
              const team1Won =
                savedMatch.winnerName ===
                savedMatch.team1Name;

              const team2Won =
                savedMatch.winnerName ===
                savedMatch.team2Name;

              return (
                <article
                  className="match-history-card"
                  key={savedMatch.id}
                >
                  <div className="match-history-card-top">
                    <div>
                      <span>
                        {savedMatch.map ||
                          "Unknown Map"}
                      </span>

                      <h2>
                        {savedMatch.matchName ||
                          "Untitled Match"}
                      </h2>
                    </div>

                    {savedMatch.completedAt && (
                      <span className="match-history-date">
                        {savedMatch.completedAt}
                      </span>
                    )}
                  </div>

                  <div className="match-history-scoreboard">
                    <div
                      className={
                        team1Won
                          ? "match-history-team winner"
                          : "match-history-team"
                      }
                    >
                      <span>
                        {
                          savedMatch.team1Name
                        }
                      </span>

                      <strong>
                        {
                          savedMatch.team1Score
                        }
                      </strong>
                    </div>

                    <span className="match-history-score-divider">
                      -
                    </span>

                    <div
                      className={
                        team2Won
                          ? "match-history-team winner right"
                          : "match-history-team right"
                      }
                    >
                      <strong>
                        {
                          savedMatch.team2Score
                        }
                      </strong>

                      <span>
                        {
                          savedMatch.team2Name
                        }
                      </span>
                    </div>
                  </div>

                  <div className="match-history-meta">
                    <div>
                      <span>Winner</span>

                      <strong>
                        {savedMatch.winnerName ||
                          "Tie"}
                      </strong>
                    </div>

                    <div>
                      <span>MVP</span>

                      <strong>
                        {savedMatch.mvpName ||
                          "N/A"}
                      </strong>
                    </div>
                  </div>

                  {savedMatch.isUpset && (
                    <div className="match-history-upset">
                      <span>
                        😱{" "}
                        {savedMatch.upsetLevel ||
                          "Upset"}
                      </span>

                      <small>
                        {
                          savedMatch.eloDifference
                        }{" "}
                        Elo difference
                      </small>
                    </div>
                  )}

                  <div className="match-history-actions">
                    <button
                      type="button"
                      className="match-history-view"
                      onClick={() =>
                        viewHistoryStats(
                          savedMatch
                        )
                      }
                    >
                      View Stats
                      <span>›</span>
                    </button>

                    <button
                      type="button"
                      className="match-history-delete"
                      onClick={() =>
                        deleteHistoryMatch(
                          savedMatch.id
                        )
                      }
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            }
          )}
        </div>
      </section>
    )}
  </section>
);
}

export default MatchHistoryPage;