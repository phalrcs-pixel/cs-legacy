import "../site/admin.css";
import { useContext, useEffect, useMemo, useState } from "react";
import { formatEventTime, getSavedMatchMvpName } from "../utils/tournamentProgress.js";
import { rankingTimestamp } from "../utils/rankingTime.js";
import { buildMatchHistoryEntries } from "../utils/seriesHistory.js";
import { EventLink, LinkedText, LinkRow, MatchLink, PlayerLink, SiteLinksContext, TeamLink } from "../components/SiteLinks.jsx";
import { MapPhoto, TeamTag } from "../site/parts.jsx";
import "../site/matches.css";

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function getMatchPlayers(savedMatch) {
  return (savedMatch?.match?.players || []).map((player) => player.name);
}

function historyTime(value) {
  const parsed = rankingTimestamp(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function entryTime(entry) {
  if (entry.kind === "match") {
    return historyTime(entry.savedMatch?.completedAt || entry.savedMatch?.date);
  }
  return Math.max(0, ...(entry.matches || []).map((match) => historyTime(match.completedAt || match.date)));
}

function entryMargin(entry) {
  if (entry.kind === "series") return Math.abs(Number(entry.team1Score) - Number(entry.team2Score));
  return Math.abs(Number(entry.savedMatch?.team1Score || 0) - Number(entry.savedMatch?.team2Score || 0));
}

const HISTORY_PAGE_SIZE = 25;
const PHOTO_RESULTS = 3;

// "9/22/2026, 7:02:58 PM" is stored as local time, so the day is read from the same text.
function splitTime(value) {
  const [day = "", clock = ""] = formatEventTime(value).split(", ");
  const [month, date, year] = day.split("/").map(Number);
  if (!year || !clock) return { day, clock };
  return { day: new Date(year, month - 1, date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), clock: clock.replace(/:\d\d(?= )/, "") };
}

// A series and a single map in one shape for the public results feed.
function toResult(entry) {
  if (entry.kind === "series") return {
    key: entry.key, series: entry.series, winner: entry.winnerName, teams: [entry.team1Name, entry.team2Name], scores: [entry.team1Score, entry.team2Score],
    event: entry.tournamentName, stage: entry.tournamentRound, bestOf: entry.bestOf, maps: entry.series.games, completedAt: entry.completedAt,
  };
  const saved = entry.savedMatch;
  return {
    key: entry.key, saved, winner: saved.winnerName, teams: [saved.team1Name, saved.team2Name], scores: [saved.team1Score, saved.team2Score],
    event: saved.tournamentName, stage: saved.tournamentRound, maps: [{ map: saved.map || "Unknown map" }], completedAt: saved.completedAt,
  };
}

// The last map of each result, unless a tile beside it already shows that map.
function photosFor(results) {
  const used = [];
  results.forEach(({ maps }) => used.push((maps.findLast((game) => !used.includes(game.map)) || maps.at(-1))?.map));
  return used;
}

function ResultFacts({ result, showDay }) {
  const { saved, event, stage, bestOf, maps, winner } = result, mvp = saved && getSavedMatchMvpName(saved), { day, clock } = splitTime(result.completedAt);
  return <div>
    <span className="mx-where">{event ? <EventLink name={event} /> : saved ? <LinkedText>{saved.matchName || "Untitled match"}</LinkedText> : null}{stage && `, ${stage}`}</span>
    <span className="mx-maps">
      {bestOf && <span>Best of {bestOf}</span>}
      {maps.map((game, index) => <span key={game.completedMatchId || index}>{saved ? game.map : <MatchLink id={game.completedMatchId}>{game.map} {game.team1Score}-{game.team2Score}</MatchLink>}</span>)}
      {mvp && <span>MVP <PlayerLink name={mvp} /></span>}
      {(!winner || winner === "Tie") && <span>{saved ? "Tie" : "Not finished"}</span>}
      {saved?.isUpset && <span>{saved.upsetLevel || "Upset"}, {saved.eloDifference} rating difference</span>}
      {clock && <span>{showDay ? `${day}, ${clock}` : clock}</span>}
    </span>
  </div>;
}

function MatchHistoryPage({
  matchHistory,
  setPage,
  deleteHistoryMatch,
  clearMatchHistory,
  viewHistoryStats,
  viewHistorySeries,
  toggleMatchFavorite,
  updateMatchNotes,
  readOnly = false,
}) {
  const publicSite = Boolean(useContext(SiteLinksContext));
  const [searchText, setSearchText] = useState("");
  const [mapFilter, setMapFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [playerFilter, setPlayerFilter] = useState("all");
  const [tournamentFilter, setTournamentFilter] = useState("all");
  const [winnerFilter, setWinnerFilter] = useState("all");
  const [formatFilter, setFormatFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const historyEntries = useMemo(() => buildMatchHistoryEntries(matchHistory), [matchHistory]);

  const maps = useMemo(
    () => [...new Set(matchHistory.map((item) => item.map).filter(Boolean))].sort(),
    [matchHistory]
  );
  const teams = useMemo(
    () =>
      [...new Set(
        matchHistory.flatMap((item) => [item.team1Name, item.team2Name]).filter(Boolean)
      )].sort(),
    [matchHistory]
  );
  const players = useMemo(
    () => [...new Set(matchHistory.flatMap(getMatchPlayers).filter(Boolean))].sort(),
    [matchHistory]
  );
  const tournaments = useMemo(
    () =>
      [...new Set(matchHistory.map((item) => item.tournamentName).filter(Boolean))].sort(),
    [matchHistory]
  );

  const filteredMatches = useMemo(() => {
    const searchValue = normalize(searchText);
    const from = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
    const to = toDate ? new Date(`${toDate}T23:59:59`) : null;

    const result = matchHistory.filter((savedMatch) => {
      const matchPlayers = getMatchPlayers(savedMatch);
      const searchable = [
        savedMatch.matchName,
        savedMatch.team1Name,
        savedMatch.team2Name,
        savedMatch.map,
        savedMatch.tournamentName,
        savedMatch.notes,
        ...matchPlayers,
      ]
        .map(normalize)
        .join(" ");

      const matchesSearch = !searchValue || searchable.includes(searchValue);
      const matchesMap = mapFilter === "all" || savedMatch.map === mapFilter;
      const matchesTeam =
        teamFilter === "all" ||
        savedMatch.team1Name === teamFilter ||
        savedMatch.team2Name === teamFilter;
      const matchesPlayer =
        playerFilter === "all" || matchPlayers.includes(playerFilter);
      const matchesTournament =
        tournamentFilter === "all" ||
        (tournamentFilter === "standalone"
          ? !savedMatch.tournamentId
          : savedMatch.tournamentName === tournamentFilter);
      const matchesWinner =
        winnerFilter === "all" || savedMatch.winnerName === winnerFilter;
      const matchesFormat =
        formatFilter === "all" ||
        Number(savedMatch.seriesBestOf || savedMatch.tournamentMatch?.seriesBestOf || (!savedMatch.tournamentId ? 1 : 0)) === Number(formatFilter.replace("bo", ""));
      const matchesSource =
        sourceFilter === "all" ||
        (sourceFilter === "tracked"
          ? (savedMatch.match?.players || []).some(
              (player) => player.advancedStats?.source === "csgo-log"
            )
          : !(savedMatch.match?.players || []).some(
              (player) => player.advancedStats?.source === "csgo-log"
            ));
      const matchesFavorite = !favoritesOnly || Boolean(savedMatch.favorite);

      let matchesDate = true;
      if (from || to) {
        const date = new Date(savedMatch.completedAt || savedMatch.date || 0);
        if (Number.isNaN(date.getTime())) {
          matchesDate = false;
        } else {
          if (from && date < from) matchesDate = false;
          if (to && date > to) matchesDate = false;
        }
      }

      return (
        matchesSearch &&
        matchesMap &&
        matchesTeam &&
        matchesPlayer &&
        matchesTournament &&
        matchesWinner &&
        matchesFormat &&
        matchesSource &&
        matchesFavorite &&
        matchesDate
      );
    });

    return [...result].sort((a, b) => {
      if (sortOrder === "oldest") {
        return (rankingTimestamp(a.completedAt) || 0) - (rankingTimestamp(b.completedAt) || 0);
      }
      if (sortOrder === "closest") {
        const marginA = Math.abs((a.team1Score || 0) - (a.team2Score || 0));
        const marginB = Math.abs((b.team1Score || 0) - (b.team2Score || 0));
        return marginA - marginB;
      }
      if (sortOrder === "largest-margin") {
        const marginA = Math.abs((a.team1Score || 0) - (a.team2Score || 0));
        const marginB = Math.abs((b.team1Score || 0) - (b.team2Score || 0));
        return marginB - marginA;
      }
      return (rankingTimestamp(b.completedAt) || 0) - (rankingTimestamp(a.completedAt) || 0);
    });
  }, [
    matchHistory,
    searchText,
    mapFilter,
    teamFilter,
    playerFilter,
    tournamentFilter,
    winnerFilter,
    formatFilter,
    sourceFilter,
    favoritesOnly,
    fromDate,
    toDate,
    sortOrder,
  ]);

  const visibleEntries = useMemo(() => {
    const visibleIds = new Set(filteredMatches.map((match) => String(match.id)));
    const visible = historyEntries.filter((entry) => entry.kind === "match"
      ? visibleIds.has(String(entry.savedMatch?.id))
      : entry.matches.some((match) => visibleIds.has(String(match.id))));
    return [...visible].sort((a, b) => {
      if (sortOrder === "oldest") return entryTime(a) - entryTime(b);
      if (sortOrder === "closest") return entryMargin(a) - entryMargin(b) || entryTime(b) - entryTime(a);
      if (sortOrder === "largest-margin") return entryMargin(b) - entryMargin(a) || entryTime(b) - entryTime(a);
      return entryTime(b) - entryTime(a);
    });
  }, [filteredMatches, historyEntries, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(visibleEntries.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * HISTORY_PAGE_SIZE;
  const pagedEntries = visibleEntries.slice(pageStart, pageStart + HISTORY_PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchText,
    mapFilter,
    teamFilter,
    playerFilter,
    tournamentFilter,
    winnerFilter,
    formatFilter,
    sourceFilter,
    favoritesOnly,
    fromDate,
    toDate,
    sortOrder,
  ]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const activeFilterCount = [
    mapFilter !== "all",
    teamFilter !== "all",
    playerFilter !== "all",
    tournamentFilter !== "all",
    winnerFilter !== "all",
    formatFilter !== "all",
    sourceFilter !== "all",
    favoritesOnly,
    Boolean(fromDate),
    Boolean(toDate),
  ].filter(Boolean).length;

  function resetFilters() {
    setSearchText("");
    setMapFilter("all");
    setTeamFilter("all");
    setPlayerFilter("all");
    setTournamentFilter("all");
    setWinnerFilter("all");
    setFormatFilter("all");
    setSourceFilter("all");
    setFavoritesOnly(false);
    setFromDate("");
    setToDate("");
    setSortOrder("newest");
  }

  if (publicSite) {
    const results = pagedEntries.map(toResult), tiles = results.slice(0, PHOTO_RESULTS), photos = photosFor(tiles);
    const byDay = sortOrder === "newest" || sortOrder === "oldest";
    const days = [];
    results.slice(PHOTO_RESULTS).forEach((result) => {
      const day = byDay ? splitTime(result.completedAt).day : "";
      if (days.at(-1)?.day !== day) days.push({ day, results: [] });
      days.at(-1).results.push(result);
    });
    const open = (result) => (result.saved ? viewHistoryStats(result.saved) : viewHistorySeries(result.series));
    const label = (result) => `Open ${result.teams.join(" against ")}`;
    // Single maps can be starred, noted and deleted. A series is managed from its own page.
    const controls = ({ saved }) => (!readOnly && saved ? <div className="ctl-match">
      <button type="button" className="ctl-button" aria-pressed={Boolean(saved.favorite)} onClick={() => toggleMatchFavorite(saved.id)}>{saved.favorite ? "★ Favorite" : "☆ Favorite"}</button>
      <input aria-label={`Note about ${saved.matchName || "this match"}`} placeholder="Add a note" value={saved.notes || ""} onChange={(event) => updateMatchNotes(saved.id, event.target.value)} />
      <button type="button" className="ctl-button is-danger" onClick={() => deleteHistoryMatch(saved.id)}>Delete</button>
    </div> : null);
    const tone = (result, name) => (name === result.winner ? "is-winner" : "");
    const all = (list) => list.map((value) => [value, value]);
    const filters = [
      ["Map", mapFilter, setMapFilter, [["all", "All maps"], ...all(maps)]],
      ["Team", teamFilter, setTeamFilter, [["all", "All teams"], ...all(teams)]],
      ["Player", playerFilter, setPlayerFilter, [["all", "All players"], ...all(players)]],
      ["Tournament", tournamentFilter, setTournamentFilter, [["all", "All matches"], ["standalone", "No tournament"], ...all(tournaments)]],
      ["Winner", winnerFilter, setWinnerFilter, [["all", "Any winner"], ...all([...teams, "Tie"])]],
      ["Format", formatFilter, setFormatFilter, [["all", "All formats"], ["bo1", "Best of 1"], ["bo3", "Best of 3"], ["bo5", "Best of 5"]]],
      ["Stats from", sourceFilter, setSourceFilter, [["all", "Anywhere"], ["tracked", "CS:GO game log"], ["manual", "Entered by hand"]]],
    ];
    return (
      <div className="site-page mx">
        <button type="button" className="site-back" onClick={() => setPage("home")}>Home</button>
        <h1 className="site-title">Matches</h1>
        <div className="mx-tools">
          <label className="site-field">Search<input type="search" placeholder="Match, team, player or tournament" value={searchText} onChange={(event) => setSearchText(event.target.value)} /></label>
          <label className="site-field">Order<select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="closest">Closest score</option><option value="largest-margin">Largest margin</option>
          </select></label>
          <button type="button" className="site-button is-quiet" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((isOpen) => !isOpen)}>Filters{activeFilterCount > 0 && ` (${activeFilterCount})`}</button>
          {activeFilterCount > 0 && <button type="button" className="site-button is-quiet" onClick={resetFilters}>Reset</button>}
          {!readOnly && <label className="ctl-check"><input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} />Favorites only</label>}
          {!readOnly && matchHistory.length > 0 && <button type="button" className="ctl-button is-danger" onClick={clearMatchHistory}>Delete all matches</button>}
        </div>
        {filtersOpen && <div className="mx-filters">
          {filters.map(([name, value, change, options]) => <label className="site-field" key={name}>{name}<select value={value} onChange={(event) => change(event.target.value)}>{options.map(([id, text]) => <option value={id} key={id}>{text}</option>)}</select></label>)}
          <label className="site-field">From<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
          <label className="site-field">To<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
        </div>}

        {!results.length ? <p role="status">{matchHistory.length ? "No matches fit this search." : "No matches yet."}</p> : <>
          <ol className="mx-tiles">{tiles.map((result, index) => <li key={result.key}>
            <LinkRow className="mx-tile on-photo" label={label(result)} onOpen={() => open(result)}>
              <MapPhoto map={photos[index]} small={index > 0} />
              {result.teams.map((name, side) => <p key={side} className={tone(result, name)}><TeamTag name={name} /><TeamLink name={name} /><b>{result.scores[side]}</b></p>)}
              <ResultFacts result={result} showDay />
            </LinkRow>{controls(result)}
          </li>)}</ol>
          {days.map(({ day, results: list }, index) => <div key={`${day}-${index}`}>
            {day ? <h2 className="mx-day">{day}</h2> : <div className="mx-day" />}
            <ol>{list.map((result) => <li key={result.key}><LinkRow className="mx-row" label={label(result)} onOpen={() => open(result)}>
              <span className={`mx-team ${tone(result, result.teams[0])}`}><TeamTag name={result.teams[0]} /><TeamLink name={result.teams[0]} /></span>
              <span className="mx-result">{result.scores.map((score, side) => <b key={side} className={tone(result, result.teams[side])}>{score}</b>)}</span>
              <span className={`mx-team ${tone(result, result.teams[1])}`}><TeamTag name={result.teams[1]} /><TeamLink name={result.teams[1]} /></span>
              <ResultFacts result={result} showDay={!byDay} />
            </LinkRow>{controls(result)}</li>)}</ol>
          </div>)}
          {totalPages > 1 && <nav className="mx-pages" aria-label="Match pages">
            <button type="button" className="site-button is-quiet" disabled={safePage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>Previous</button>
            <span>{pageStart + 1}-{Math.min(pageStart + HISTORY_PAGE_SIZE, visibleEntries.length)} of {visibleEntries.length}</span>
            <button type="button" className="site-button is-quiet" disabled={safePage >= totalPages} onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}>Next</button>
          </nav>}
        </>}
      </div>
    );
  }

  return (
    <section className="match-history-page">
      <div className="match-history-top-bar">
        <button type="button" className="match-history-back" onClick={() => setPage("home")}>
          ← Home
        </button>

        {!readOnly && matchHistory.length > 0 && (
          <button type="button" className="match-history-clear" onClick={clearMatchHistory}>
            Clear
          </button>
        )}
      </div>

      <header className="match-history-hero">
        <span className="match-history-label">CS LEGACY</span>
        <h1>Match History</h1>
        <p>{readOnly ? "Browse completed matches, results, MVPs, and detailed stats." : "Browse completed matches, favorites, notes, results, MVPs, and detailed stats."}</p>
      </header>

      <section className="match-history-filter-card match-history-filter-card-advanced">
        <div className="match-history-filter-group match-history-search-wide">
          <label htmlFor="history-search">Search matches</label>
          <input
            id="history-search"
            type="text"
            placeholder={readOnly ? "Search match, team, player, or tournament..." : "Search match, team, player, tournament, or notes..."}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
        </div>

        <div className="match-history-filter-toolbar">
          <button type="button" onClick={() => setFiltersOpen((open) => !open)}>
            Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""} {filtersOpen ? "▲" : "▼"}
          </button>
          {!readOnly && (
            <label className="history-favorite-toggle">
              <input
                type="checkbox"
                checked={favoritesOnly}
                onChange={(event) => setFavoritesOnly(event.target.checked)}
              />
              ★ Favorites only
            </label>
          )}
          <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="closest">Closest score</option>
            <option value="largest-margin">Largest margin</option>
          </select>
          {activeFilterCount > 0 && (
            <button type="button" className="history-reset-filters" onClick={resetFilters}>
              Reset
            </button>
          )}
        </div>

        {filtersOpen && (
          <div className="match-history-advanced-grid">
            <label>
              <span>Map</span>
              <select value={mapFilter} onChange={(event) => setMapFilter(event.target.value)}>
                <option value="all">All Maps</option>
                {maps.map((map) => <option value={map} key={map}>{map}</option>)}
              </select>
            </label>
            <label>
              <span>Team</span>
              <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
                <option value="all">All Teams</option>
                {teams.map((team) => <option value={team} key={team}>{team}</option>)}
              </select>
            </label>
            <label>
              <span>Player</span>
              <select value={playerFilter} onChange={(event) => setPlayerFilter(event.target.value)}>
                <option value="all">All Players</option>
                {players.map((player) => <option value={player} key={player}>{player}</option>)}
              </select>
            </label>
            <label>
              <span>Tournament</span>
              <select value={tournamentFilter} onChange={(event) => setTournamentFilter(event.target.value)}>
                <option value="all">All Matches</option>
                <option value="standalone">Standalone</option>
                {tournaments.map((name) => <option value={name} key={name}>{name}</option>)}
              </select>
            </label>
            <label>
              <span>Winner</span>
              <select value={winnerFilter} onChange={(event) => setWinnerFilter(event.target.value)}>
                <option value="all">Any Winner</option>
                {[...teams, "Tie"].map((team) => <option value={team} key={team}>{team}</option>)}
              </select>
            </label>
            <label>
              <span>Format</span>
              <select value={formatFilter} onChange={(event) => setFormatFilter(event.target.value)}>
                <option value="all">All Formats</option>
                <option value="bo1">BO1</option>
                <option value="bo3">BO3</option>
                <option value="bo5">BO5</option>
              </select>
            </label>
            <label>
              <span>Tracking Source</span>
              <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}>
                <option value="all">All Sources</option>
                <option value="tracked">CS:GO Log Tracked</option>
                <option value="manual">Manual / Legacy</option>
              </select>
            </label>
            <label>
              <span>From</span>
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label>
              <span>To</span>
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
          </div>
        )}
      </section>

      {visibleEntries.length === 0 ? (
        <div className="match-history-empty">
          <strong>{matchHistory.length === 0 ? "No completed matches yet" : "No matches found"}</strong>
          <p>{matchHistory.length === 0 ? "Complete a match to build your history." : "Try changing your search or filters."}</p>
        </div>
      ) : (
        <section className="match-history-section">
          <div className="match-history-section-heading">
            <span>RESULTS</span>
            <h2>{visibleEntries.length} {visibleEntries.length === 1 ? "Series" : "Series / Matches"}</h2>
            <small>Showing {pageStart + 1}-{Math.min(pageStart + HISTORY_PAGE_SIZE, visibleEntries.length)} of {visibleEntries.length}</small>
          </div>

          <div className="match-history-list">
            {pagedEntries.map((entry) => {
              if (entry.kind === "series") {
                const format = `BO${entry.bestOf}`;
                const team1Won = entry.winnerName === entry.team1Name;
                const team2Won = entry.winnerName === entry.team2Name;
                return (
                  <article className={`match-history-card history-series-card ${entry.favorite ? "favorite" : ""}`} key={entry.key}>
                    <div className="match-history-card-top"><div><span>{format} · {entry.maps.length} map{entry.maps.length === 1 ? "" : "s"}</span><h2><TeamLink name={entry.team1Name} /> vs <TeamLink name={entry.team2Name} /></h2></div>{entry.completedAt && <span className="match-history-date">{formatEventTime(entry.completedAt)}</span>}</div>
                    <div className="match-history-tournament-tag"><EventLink name={entry.tournamentName} />{entry.tournamentRound ? ` · ${entry.tournamentRound}` : ""}</div>
                    <div className="match-history-scoreboard">
                      <div className={team1Won ? "match-history-team winner" : "match-history-team"}><span><TeamLink name={entry.team1Name} /></span><strong>{entry.team1Score}</strong></div>
                      <span className="match-history-score-divider">-</span>
                      <div className={team2Won ? "match-history-team winner right" : "match-history-team right"}><strong>{entry.team2Score}</strong><span><TeamLink name={entry.team2Name} /></span></div>
                    </div>
                    <div className="history-series-maps">{entry.series.games.map((game) => <span key={game.completedMatchId}><MatchLink id={game.completedMatchId}>Map {game.gameNumber}: {game.map} · {game.team1Score}-{game.team2Score}</MatchLink></span>)}</div>
                    <div className="match-history-actions"><button type="button" className="match-history-view" onClick={() => viewHistorySeries(entry.series)}>Open Match Center <span>›</span></button></div>
                  </article>
                );
              }
              const savedMatch = entry.savedMatch;
              const team1Won = savedMatch.winnerName === savedMatch.team1Name;
              const team2Won = savedMatch.winnerName === savedMatch.team2Name;

              return (
                <article className={`match-history-card ${savedMatch.favorite ? "favorite" : ""}`} key={savedMatch.id}>
                  <div className="match-history-card-top">
                    <div>
                      <span>{savedMatch.map || "Unknown Map"}</span>
                      <h2><LinkedText>{savedMatch.matchName || "Untitled Match"}</LinkedText></h2>
                    </div>
                    <div className="match-history-card-top-actions">
                      {savedMatch.completedAt && <span className="match-history-date">{formatEventTime(savedMatch.completedAt)}</span>}
                      {!readOnly && (
                        <button
                          type="button"
                          className={`match-favorite-button ${savedMatch.favorite ? "active" : ""}`}
                          onClick={() => toggleMatchFavorite(savedMatch.id)}
                          aria-label={savedMatch.favorite ? "Remove from favorites" : "Add to favorites"}
                          title={savedMatch.favorite ? "Remove from favorites" : "Add to favorites"}
                        >
                          {savedMatch.favorite ? "★" : "☆"}
                        </button>
                      )}
                    </div>
                  </div>

                  {savedMatch.tournamentName && (
                    <div className="match-history-tournament-tag">
                      <EventLink name={savedMatch.tournamentName} />{savedMatch.tournamentRound ? ` · ${savedMatch.tournamentRound}` : ""}
                    </div>
                  )}

                  <div className="match-history-scoreboard">
                    <div className={team1Won ? "match-history-team winner" : "match-history-team"}>
                      <span><TeamLink name={savedMatch.team1Name} /></span><strong>{savedMatch.team1Score}</strong>
                    </div>
                    <span className="match-history-score-divider">-</span>
                    <div className={team2Won ? "match-history-team winner right" : "match-history-team right"}>
                      <strong>{savedMatch.team2Score}</strong><span><TeamLink name={savedMatch.team2Name} /></span>
                    </div>
                  </div>

                  <div className="match-history-meta">
                    <div><span>Winner</span><strong><TeamLink name={savedMatch.winnerName || "Tie"} /></strong></div>
                    <div><span>MVP</span><strong><PlayerLink name={getSavedMatchMvpName(savedMatch) || "N/A"} /></strong></div>
                  </div>

                  {savedMatch.isUpset && (
                    <div className="match-history-upset">
                      <span>😱 {savedMatch.upsetLevel || "Upset"}</span>
                      <small>{savedMatch.eloDifference} rating difference</small>
                    </div>
                  )}

                  {!readOnly && (
                    <label className="match-notes-field">
                      <span>Match Notes</span>
                      <textarea
                        rows="2"
                        placeholder="Add a note about this match..."
                        value={savedMatch.notes || ""}
                        onChange={(event) => updateMatchNotes(savedMatch.id, event.target.value)}
                      />
                    </label>
                  )}

                  <div className="match-history-actions">
                    <button type="button" className="match-history-view" onClick={() => viewHistoryStats(savedMatch)}>
                      View Stats <span>›</span>
                    </button>
                    {!readOnly && (
                      <button type="button" className="match-history-delete" onClick={() => deleteHistoryMatch(savedMatch.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav className="match-history-pagination" aria-label="Match History pages">
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={safePage <= 1}
              >
                ← Previous
              </button>
              <span>Page {safePage} of {totalPages}</span>
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={safePage >= totalPages}
              >
                Next →
              </button>
            </nav>
          )}
        </section>
      )}
    </section>
  );
}

export default MatchHistoryPage;
