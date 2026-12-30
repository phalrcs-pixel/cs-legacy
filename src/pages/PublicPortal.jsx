import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import PlayerLeaderboardPage from "./PlayerLeaderboardPage.jsx";
import PlayerProfilePage from "./PlayerProfilePage.jsx";
import TeamLeaderboardPage from "./TeamLeaderboardPage.jsx";
import TeamProfilePage from "./TeamProfilePage.jsx";
import TournamentPage from "./TournamentPage.jsx";
import TournamentStatsPage from "./TournamentStatsPage.jsx";
import TournamentHistoryPage from "./TournamentHistoryPage.jsx";
import TournamentReplayPage from "./TournamentReplayPage.jsx";
import UpcomingEventPage from "./UpcomingEventPage.jsx";
import SeriesDetailsPage from "./SeriesDetailsPage.jsx";
import RecordsPage from "./RecordsPage.jsx";
import ComparisonPage from "./ComparisonPage.jsx";
import MatchHistoryPage from "./MatchHistoryPage.jsx";
import SummaryPage from "./SummaryPage.jsx";
import NewsFeedPage from "./NewsFeedPage.jsx";
import PublicHomePage from "./PublicHomePage.jsx";
import SeasonsPage from "./SeasonsPage.jsx";
import PowerRankingsPage from "./PowerRankingsPage.jsx";
import { getBackendLiveMatch, getPublicData } from "../services/backendClient.js";
import { normalizePublicTrackerData } from "../utils/publicData.js";
import { SiteLinksContext } from "../components/SiteLinks.jsx";
import { buildSiteDirectory } from "../utils/siteLinks.js";
import { TeamTag } from "../site/parts.jsx";
import { useTheme } from "../site/theme.js";
import "../site/site.css";

const WrappedPage = lazy(() => import("./WrappedPage.jsx"));
// The "Back" target of a page opened from a link: wherever the visitor came from.
const PREVIOUS = "previous-page";
const Top20Page = lazy(() => import("./Top20Page.jsx"));
const Top20Story = lazy(() => import("./Top20Story.jsx"));
const WRAPPED_TYPES = ["player", "team", "find"];

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function routeFromLocation() {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const segments = pathname.split("/").filter(Boolean).map(safeDecode);

  if (!segments.length) return { page: "home" };
  if (segments[0] === "players") return segments[1] ? { page: "player-profile", playerName: segments[1] } : { page: "leaderboard" };
  if (segments[0] === "teams") return segments[1] ? { page: "team-profile", teamName: segments[1] } : { page: "team-leaderboard" };
  if (segments[0] === "matches") return segments[1] ? { page: "history-summary", matchId: segments[1] } : { page: "match-history" };
  if (segments[0] === "tournaments") {
    if (segments[1] && segments[2] === "stats") return { page: "historical-tournament-stats", tournamentId: segments[1] };
    return segments[1] ? { page: "tournament-replay", tournamentId: segments[1] } : { page: "tournament-history" };
  }
  if (segments[0] === "tournament" && segments[1] === "stats") return { page: "tournament-stats" };
  if (segments[0] === "tournament") return { page: "tournament" };
  if (segments[0] === "seasons") return { page: "seasons" };
  if (segments[0] === "records") return { page: "records" };
  if (segments[0] === "power-rankings") return { page: "power-rankings" };
  if (segments[0] === "compare") return { page: "compare" };
  if (segments[0] === "news") return { page: "news-feed" };
  if (segments[0] === "top-20") return { page: "top-20", place: Number(segments[1]) || null };
  if (segments[0] === "wrapped") {
    const type = WRAPPED_TYPES.includes(segments[1]) ? segments[1] : "league";
    return { page: "wrapped", story: { type, key: segments[2] || "" } };
  }
  return { page: "home" };
}

function matchId(savedMatch) {
  return String(savedMatch?.id || savedMatch?.matchId || savedMatch?.match?.id || "").trim();
}

function routePath(page, refs) {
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
  if (page === "top-20") return refs.place ? `/top-20/${refs.place}` : "/top-20";
  if (page === "wrapped") {
    const { type = "league", key } = refs.story || {};
    return type === "league" ? "/wrapped" : `/wrapped/${type}${key ? `/${encodeURIComponent(key)}` : ""}`;
  }
  return null;
}

function findUpdatedSeries(current, nextData) {
  if (!current?.id) return current;
  const tournaments = [nextData.tournament, ...(nextData.tournamentHistory || [])].filter(Boolean);
  const owner = current.tournamentId
    ? tournaments.find((item) => String(item.id) === String(current.tournamentId))
    : null;
  if (!owner) return current;
  const updated = [
    ...(owner.groupStage?.groups || []).flatMap((group) => group.matches || []),
    ...(owner.rounds || []).flatMap((round) => round.matches || []),
  ].find((series) => series?.id === current.id);
  return updated ? { ...current, ...structuredClone(updated) } : current;
}

const NAV_ITEMS = [
  ["match-history", "Matches", ["history-summary", "series-details"]],
  ["tournament-history", "Tournaments", ["tournament-replay", "upcoming-event", "historical-tournament-stats"]],
  ["leaderboard", "Players", ["player-profile"]],
  ["team-leaderboard", "Teams", ["team-profile"]],
  ["power-rankings", "Power rankings"],
  ["top-20", "Top 20"],
];
const MORE_ITEMS = [
  ["tournament", "Current event", ["tournament-stats"]],
  ["seasons", "Seasons"],
  ["records", "Records"],
  ["compare", "Compare"],
  ["news-feed", "News"],
  ["wrapped", "2026 Wrapped"],
];

export default function PublicPortal() {
  const { next: nextTheme, switchTheme } = useTheme();
  const initialRoute = routeFromLocation();
  const [page, setPageState] = useState(initialRoute.page);
  const [state, setState] = useState("loading");
  const [story, setStoryState] = useState(initialRoute.story || { type: "league" });
  const [place, setPlaceState] = useState(initialRoute.place || null);
  const [data, setData] = useState({
    matchHistory: [],
    teamDatabase: [],
    playerDatabase: [],
    tournament: null,
    tournamentHistory: [],
    seasonStore: { version: 22, activeSeasonId: null, seasons: [] },
    powerRankingSnapshots: [],
    lineupProfiles: [],
  });
  const [liveMatch, setLiveMatch] = useState(null);
  const [selectedPlayerName, setSelectedPlayerNameState] = useState(initialRoute.playerName || "");
  const [selectedTeamName, setSelectedTeamNameState] = useState(initialRoute.teamName || "");
  const [selectedHistoryMatch, setSelectedHistoryMatchState] = useState(null);
  const [selectedTournament, setSelectedTournamentState] = useState(null);
  const [selectedSeries, setSelectedSeriesState] = useState(null);
  const [playerProfileBackPage, setPlayerProfileBackPage] = useState("home");
  const [teamProfileBackPage, setTeamProfileBackPage] = useState("home");
  const [summaryBackPage, setSummaryBackPage] = useState("match-history");
  const [tournamentReplayBackPage, setTournamentReplayBackPage] = useState("tournament-history");
  const [seriesDetailsBackPage, setSeriesDetailsBackPage] = useState("tournament");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [siteSearch, setSiteSearch] = useState("");

  const refs = useRef({
    playerName: initialRoute.playerName || "",
    teamName: initialRoute.teamName || "",
    historyMatch: null,
    tournament: null,
    story: initialRoute.story || { type: "league" },
    place: initialRoute.place || null,
  });

  function setSelectedPlayerName(value) {
    refs.current.playerName = value || "";
    setSelectedPlayerNameState(value || "");
  }

  function setSelectedTeamName(value) {
    refs.current.teamName = value || "";
    setSelectedTeamNameState(value || "");
  }

  function setSelectedHistoryMatch(value) {
    refs.current.historyMatch = value || null;
    setSelectedHistoryMatchState(value || null);
  }

  function setSelectedSeries(value) {
    setSelectedSeriesState(value);
    if (typeof value !== "function") refs.current.series = value;
  }

  function setSelectedTournament(value) {
    refs.current.tournament = value || null;
    setSelectedTournamentState(value || null);
  }

  // Match Center has no address, so its history entries remember which series was open.
  const openedSeries = useRef(new Map());

  function applyRoute(route, nextData = data) {
    const series = openedSeries.current.get(window.history.state?.series);
    if (series) { setSelectedSeries(series); setPageState("series-details"); return; }
    if (route.page === "top-20") { refs.current.place = route.place; setPlaceState(route.place); }
    if (route.story) { refs.current.story = route.story; setStoryState(route.story); }
    if (route.playerName) setSelectedPlayerName(route.playerName);
    if (route.teamName) setSelectedTeamName(route.teamName);
    if (route.matchId) {
      const match = (nextData.matchHistory || []).find((item) => matchId(item) === route.matchId);
      if (match) setSelectedHistoryMatch(match);
      else { setPageState("match-history"); return; }
    }
    if (route.tournamentId) {
      const tournament = (nextData.tournamentHistory || []).find((item) => String(item?.id || "") === route.tournamentId);
      const upcoming = !tournament && (nextData.seasonStore?.futureTournaments || []).find((item) => String(item?.id || "") === route.tournamentId);
      if (upcoming) { setSelectedTournament(upcoming); setPageState("upcoming-event"); return; }
      if (tournament) setSelectedTournament(structuredClone(tournament));
      else { setPageState("tournament-history"); return; }
    }
    setPageState(route.page);
  }

  function setPage(nextPage, { replace = false } = {}) {
    setMobileNavOpen(false);
    setSiteSearch("");
    if (nextPage === PREVIOUS) { window.history.back(); return; }
    setPageState(nextPage);
    if (nextPage === "series-details") {
      const series = `series-${openedSeries.current.size + 1}`;
      openedSeries.current.set(series, refs.current.series);
      window.history.pushState({ series }, "", window.location.pathname);
      window.scrollTo(0, 0);
      return;
    }
    const path = routePath(nextPage, refs.current);
    if (path && (path !== window.location.pathname || window.history.state?.series)) {
      window.history[replace ? "replaceState" : "pushState"]({}, "", path);
      window.scrollTo(0, 0);
    }
  }

  const openStory = useCallback((next) => {
    refs.current.story = next;
    setStoryState(next);
    setMobileNavOpen(false);
    setPageState("wrapped");
    const path = routePath("wrapped", refs.current);
    if (path === window.location.pathname) return;
    // How many stories deep the visitor is, so Close returns to the page they came from.
    const from = window.history.state?.storyDepth;
    const direct = window.location.pathname.startsWith("/wrapped") && !from;
    window.history.pushState(direct ? {} : { storyDepth: (from || 0) + 1 }, "", path);
  }, []);

  useEffect(() => {
    const onPopState = () => applyRoute(routeFromLocation(), data);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [data]);

  // Background refreshes must leave the visitor where they are. Match Center has
  // no URL of its own, so re-applying the route would throw them out of it.
  function refreshSelections(nextData) {
    const selectedId = matchId(refs.current.historyMatch);
    const match = selectedId && (nextData.matchHistory || []).find((item) => matchId(item) === selectedId);
    if (match) setSelectedHistoryMatch(match);
    const tournamentId = String(refs.current.tournament?.id || "");
    const selected = tournamentId &&
      (nextData.tournamentHistory || []).find((item) => String(item?.id || "") === tournamentId);
    if (selected) setSelectedTournament(structuredClone(selected));
    setSelectedSeries((current) => findUpdatedSeries(current, nextData));
  }

  useEffect(() => {
    let disposed = false;
    let loaded = false;
    let loading = false;
    async function load() {
      if (loading || (loaded && document.hidden)) return;
      loading = true;
      try {
        const response = await getPublicData({ onlyIfChanged: loaded });
        if (disposed || !response) return;
        const nextData = normalizePublicTrackerData(response);
        setData(nextData);
        if (loaded) refreshSelections(nextData);
        else applyRoute(routeFromLocation(), nextData);
        loaded = true;
        setState("ready");
      } catch {
        // Keep showing the last good data when a refresh fails, e.g. mid-deploy.
        if (!disposed && !loaded) setState("offline");
      } finally {
        loading = false;
      }
    }
    load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  // Only Home shows the live match. Asking for it elsewhere redrew every page every five seconds.
  const onHome = page === "home";
  useEffect(() => {
    if (!onHome) return undefined;
    let disposed = false;
    async function refresh() {
      try {
        const result = await getBackendLiveMatch();
        if (!disposed) setLiveMatch(result?.liveMatch || null);
      } catch {
        if (!disposed) setLiveMatch(null);
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [onHome]);

  function viewHistoryStats(savedMatch) {
    setSelectedHistoryMatch(savedMatch);
    setSummaryBackPage("match-history");
    setPage("history-summary");
  }

  function viewHistorySeries(series) {
    setSelectedSeries(structuredClone(series));
    setSeriesDetailsBackPage("match-history");
    setPage("series-details");
  }

  function viewTournamentReplay(tournament) {
    setSelectedTournament(structuredClone(tournament));
    setTournamentReplayBackPage("tournament-history");
    setPage("tournament-replay");
  }

  function viewTournamentStats(tournament) {
    setSelectedTournament(structuredClone(tournament));
    setPage("historical-tournament-stats");
  }

  const directory = useMemo(() => buildSiteDirectory(data), [data]);
  const siteLinks = {
    pattern: directory.pattern,
    resolve(type, value) {
      const item = directory.find(type, value);
      if (!item) return null;
      if (type === "team") return { item, href: routePath("team-profile", { teamName: item }) };
      if (type === "player") return { item, href: routePath("player-profile", { playerName: item }) };
      if (type === "match") return { item, href: routePath("history-summary", { historyMatch: item }) };
      if (item.upcoming) return { item, href: routePath("upcoming-event", { tournament: item }) };
      const live = item.id === data.tournament?.id;
      return { item, live, href: live ? "/tournament" : routePath("tournament-replay", { tournament: item }) };
    },
    open(type, { item, live }) {
      if (type === "team") { setSelectedTeamName(item); setTeamProfileBackPage(PREVIOUS); setPage("team-profile"); }
      else if (type === "player") { setSelectedPlayerName(item); setPlayerProfileBackPage(PREVIOUS); setPage("player-profile"); }
      else if (type === "match") { setSelectedHistoryMatch(item); setSummaryBackPage(PREVIOUS); setPage("history-summary"); }
      else if (item.upcoming) { setSelectedTournament(item); setPage("upcoming-event"); }
      else if (live) setPage("tournament");
      else { setSelectedTournament(structuredClone(item)); setTournamentReplayBackPage(PREVIOUS); setPage("tournament-replay"); }
    },
  };

  const found = siteSearch.trim().toLowerCase();
  const foundTeams = found ? (data.teamDatabase || []).filter((team) => team.name.toLowerCase().includes(found)).slice(0, 5) : [];
  const foundPlayers = found ? (data.playerDatabase || []).filter((player) => player.active !== false && [player.name, player.displayName, player.versionLabel].join(" ").toLowerCase().includes(found)).slice(0, 7) : [];
  const isOpen = ([target, , inside = []]) => page === target || inside.includes(page);
  const navButton = (item) => (
    <button type="button" key={item[0]} className={isOpen(item) ? "active" : ""} aria-current={page === item[0] ? "page" : undefined} onClick={(event) => {
      event.currentTarget.closest("details")?.removeAttribute("open");
      if (item[0] === "top-20") openTop20();
      else if (item[0] === "wrapped") openStory({ type: "league" });
      else setPage(item[0]);
    }}>{item[1]}</button>
  );

  // Home runs edge to edge. Other pages sit in the shared column.
  const commonShell = (content, { wide = false } = {}) => (
    <SiteLinksContext.Provider value={siteLinks}>
    <main className="app public-portal-app">
      <nav className="site-nav" aria-label="Main">
        <button className="site-mark" type="button" onClick={() => setPage("home")}>CS <b>Legacy</b></button>
        <div className="site-search">
          <input type="search" value={siteSearch} onChange={(event) => setSiteSearch(event.target.value)} placeholder="Find a player or team" aria-label="Find a player or team" />
          {found && <div className="site-found">
            {foundTeams.map((team) => <button type="button" key={team.id} onClick={() => { setSelectedTeamName(team.name); setTeamProfileBackPage(PREVIOUS); setPage("team-profile"); }}><TeamTag name={team.name} size="is-small" /><span>{team.name}</span><small>Team</small></button>)}
            {foundPlayers.map((player) => <button type="button" key={player.id} onClick={() => { setSelectedPlayerName(player.name); setPlayerProfileBackPage(PREVIOUS); setPage("player-profile"); }}><span>{player.displayName || player.name}</span><small>{player.versionLabel || "Player"}</small></button>)}
            {!foundTeams.length && !foundPlayers.length && <p>No players or teams found.</p>}
          </div>}
        </div>
        <button className="site-menu" type="button" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>{mobileNavOpen ? "Close" : "Menu"}</button>
        <div className={`site-links ${mobileNavOpen ? "open" : ""}`}>
          {NAV_ITEMS.map(navButton)}
          <details className={MORE_ITEMS.some(isOpen) ? "has-active" : ""} open={mobileNavOpen || undefined}
            onBlur={(event) => { if (!mobileNavOpen && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
            <summary>More</summary>
            <div>{MORE_ITEMS.map(navButton)}</div>
          </details>
          <button className="site-theme" type="button" onClick={switchTheme}>{nextTheme === "light" ? "Light mode" : "Dark mode"}</button>
        </div>
      </nav>
      <div className={wide ? "site-wide" : "public-portal-content-v17"}>
        {data.dataQualityIssues?.length > 0 && <aside className="season-note" role="status" style={{padding:16,border:'1px solid #997333',borderRadius:8,marginBottom:16}}>
          <strong>Match data under review</strong>
          {data.dataQualityIssues.map(issue=><p key={issue.id}>{issue.matchName}: score and player statistics unavailable; excluded from competitive stats.{issue.confirmedWinner ? ` Bracket-confirmed winner: ${issue.confirmedWinner}.` : ''}</p>)}
        </aside>}{content}</div>
      <footer className="site-foot">
        <strong>CS Legacy</strong>
        <span>{(data.matchHistory || []).length} maps, {(data.playerDatabase || []).length} players and {(data.teamDatabase || []).length} teams on record</span>
        <a href="/admin">Admin</a>
      </footer>
    </main>
    </SiteLinksContext.Provider>
  );

  function openTop20(next = null) {
    refs.current.place = next;
    setPlaceState(next);
    setPage("top-20");
  }

  if (page === "wrapped") return (
    <SiteLinksContext.Provider value={siteLinks}>
    <Suspense fallback={null}>
      <WrappedPage
        story={story}
        setStory={openStory}
        onExit={() => { const depth = window.history.state?.storyDepth; if (depth) window.history.go(-depth); else setPage("home"); }}
        onOpenMatch={(id) => {
          const saved = data.matchHistory.find((item) => matchId(item) === id);
          if (saved) viewHistoryStats(saved);
          else window.location.assign(`/matches/${encodeURIComponent(id)}`);
        }}
      />
    </Suspense>
    </SiteLinksContext.Provider>
  );
  // Without a place the Top 20 plays as a story, from 20 to 1.
  if (page === "top-20" && !place) return (
    <SiteLinksContext.Provider value={siteLinks}>
      <Suspense fallback={null}><Top20Story openPlace={openTop20} /></Suspense>
    </SiteLinksContext.Provider>
  );
  if (state === "loading") return commonShell(<div className="public-portal-state">Loading CS Legacy statistics…</div>);
  if (state === "offline") return commonShell(<div className="public-portal-state warning">Public statistics are temporarily unavailable.</div>);

  const { matchHistory, teamDatabase, playerDatabase, tournament, tournamentHistory, seasonStore, powerRankingSnapshots, lineupProfiles } = data;

  if (page === "home") return commonShell(
    <PublicHomePage
      matchHistory={matchHistory}
      tournamentHistory={tournamentHistory}
      seasonStore={seasonStore}
      powerRankingSnapshots={powerRankingSnapshots}
      liveMatch={liveMatch}
      setPage={setPage}
      setSelectedPlayerName={setSelectedPlayerName}
      setSelectedTeamName={setSelectedTeamName}
      setSelectedHistoryMatch={setSelectedHistoryMatch}
      openSeries={(series) => { viewHistorySeries(series); setSeriesDetailsBackPage(PREVIOUS); }}
      openTop20={() => openTop20()}
      openWrapped={() => openStory({ type: "league" })}
    />,
    { wide: true }
  );

  if (page === "top-20") return commonShell(
    <Suspense fallback={<div className="public-portal-state">Loading the Top 20…</div>}>
      <Top20Page
        place={place}
        setPlace={openTop20}
        onHome={() => setPage("home")}
        onOpenPlayer={(key) => siteLinks.open("player", siteLinks.resolve("player", key))}
        onOpenTeam={(name) => siteLinks.open("team", siteLinks.resolve("team", name))}
        onOpenMatch={(id) => siteLinks.open("match", siteLinks.resolve("match", id))}
      />
    </Suspense>
  );

  if (page === "upcoming-event") return commonShell(
    <UpcomingEventPage event={(seasonStore?.futureTournaments || []).find((item) => item.id === selectedTournament?.id) || selectedTournament} onBack={() => setPage("tournament-history")} />
  );

  if (page === "leaderboard") return commonShell(
    <PlayerLeaderboardPage matchHistory={matchHistory} playerDatabase={playerDatabase} setPage={setPage} setSelectedPlayerName={setSelectedPlayerName} setPlayerProfileBackPage={setPlayerProfileBackPage} seasonStore={seasonStore} tournamentHistory={tournamentHistory} publicView />
  );

  if (page === "player-profile") return commonShell(
    <PlayerProfilePage
      playerName={selectedPlayerName}
      playerDatabase={playerDatabase}
      matchHistory={matchHistory}
      tournamentHistory={tournamentHistory}
      seasonStore={seasonStore}
      powerRankingSnapshots={powerRankingSnapshots}
      setPage={setPage}
      setSelectedHistoryMatch={setSelectedHistoryMatch}
      setSummaryBackPage={setSummaryBackPage}
      backPage={playerProfileBackPage}
      openWrapped={openStory}
      setSelectedTeamName={setSelectedTeamName}
      setTeamProfileBackPage={setTeamProfileBackPage}
      setSelectedPlayerName={(name) => {
        setSelectedPlayerName(name);
        setPage("player-profile");
      }}
    />
  );

  if (page === "team-leaderboard") return commonShell(
    <TeamLeaderboardPage matchHistory={matchHistory} tournamentHistory={tournamentHistory} setPage={setPage} setSelectedTeamName={setSelectedTeamName} setTeamProfileBackPage={setTeamProfileBackPage} publicView />
  );

  if (page === "team-profile") return commonShell(
    <TeamProfilePage
      matchHistory={matchHistory}
      tournamentHistory={tournamentHistory}
      seasonStore={seasonStore}
      teamDatabase={teamDatabase}
      playerDatabase={playerDatabase}
      selectedTeamName={selectedTeamName}
      setPage={setPage}
      backPage={teamProfileBackPage}
      openWrapped={openStory}
      setSelectedPlayerName={setSelectedPlayerName}
      setPlayerProfileBackPage={setPlayerProfileBackPage}
      setSelectedHistoryMatch={setSelectedHistoryMatch}
      setSummaryBackPage={setSummaryBackPage}
    />
  );

  if (page === "tournament") return commonShell(
    <TournamentPage
      tournament={tournament}
      setTournament={() => {}}
      resetTournament={() => {}}
      matchHistory={matchHistory}
      teamDatabase={teamDatabase}
      setPage={setPage}
      backPage="home"
      startTournamentMatch={() => {}}
      setSelectedSeries={setSelectedSeries}
      setSeriesDetailsBackPage={setSeriesDetailsBackPage}
      onOpenStats={() => setPage("tournament-stats")}
      readOnly
    />
  );

  if (page === "tournament-stats" && tournament) return commonShell(
    <TournamentStatsPage tournament={tournament} matchHistory={matchHistory} setPage={setPage} setSelectedPlayerName={setSelectedPlayerName} setPlayerProfileBackPage={setPlayerProfileBackPage} />
  );

  if (page === "historical-tournament-stats" && selectedTournament) return commonShell(
    <TournamentStatsPage tournament={selectedTournament} matchHistory={matchHistory} setPage={setPage} backPage="tournament-history" profileBackPage="historical-tournament-stats" setSelectedPlayerName={setSelectedPlayerName} setPlayerProfileBackPage={setPlayerProfileBackPage} />
  );

  if (page === "seasons") return commonShell(
    <SeasonsPage seasonStore={seasonStore} setSeasonStore={() => {}} tournament={tournament} tournamentHistory={tournamentHistory} matchHistory={matchHistory} setPage={setPage} setSelectedPlayerName={setSelectedPlayerName} setPlayerProfileBackPage={setPlayerProfileBackPage} setSelectedTeamName={setSelectedTeamName} setTeamProfileBackPage={setTeamProfileBackPage} viewTournamentReplay={viewTournamentReplay} readOnly />
  );

  if (page === "records") return commonShell(
    <RecordsPage
      matchHistory={matchHistory}
      tournamentHistory={tournamentHistory}
      setPage={setPage}
      setSelectedPlayerName={setSelectedPlayerName}
      setPlayerProfileBackPage={setPlayerProfileBackPage}
      setSelectedTeamName={setSelectedTeamName}
      setTeamProfileBackPage={setTeamProfileBackPage}
      setSelectedHistoryMatch={setSelectedHistoryMatch}
      setSummaryBackPage={setSummaryBackPage}
    />
  );

  if (page === "power-rankings") return commonShell(
    <PowerRankingsPage
      setPage={setPage}
      matchHistory={matchHistory}
      teamDatabase={teamDatabase}
      playerDatabase={playerDatabase}
      snapshots={powerRankingSnapshots}
      setSelectedTeamName={setSelectedTeamName}
      setTeamProfileBackPage={setTeamProfileBackPage}
      setSelectedPlayerName={setSelectedPlayerName}
      setPlayerProfileBackPage={setPlayerProfileBackPage}
      seasonStore={seasonStore}
      tournamentHistory={tournamentHistory}
      tournament={tournament}
    />
  );

  if (page === "compare") return commonShell(<ComparisonPage setPage={setPage} matchHistory={matchHistory} playerDatabase={playerDatabase} teamDatabase={teamDatabase} />);

  if (page === "match-history") return commonShell(
    <MatchHistoryPage
      matchHistory={matchHistory}
      setPage={setPage}
      viewHistoryStats={viewHistoryStats}
      viewHistorySeries={viewHistorySeries}
      deleteHistoryMatch={() => {}}
      clearMatchHistory={() => {}}
      toggleMatchFavorite={() => {}}
      updateMatchNotes={() => {}}
      readOnly
    />
  );

  if (page === "history-summary" && selectedHistoryMatch) return commonShell(
    <SummaryPage
      match={selectedHistoryMatch.match ? { ...selectedHistoryMatch.match, completedAt: selectedHistoryMatch.completedAt } : selectedHistoryMatch}
      setMatch={() => {}}
      setPage={setPage}
      readOnly
      backPage={summaryBackPage}
      playerProfileBackPage="history-summary"
      setSelectedPlayerName={setSelectedPlayerName}
      setPlayerProfileBackPage={setPlayerProfileBackPage}
      setSelectedTeamName={setSelectedTeamName}
      setTeamProfileBackPage={setTeamProfileBackPage}
      teamProfileBackPage="history-summary"
      matchHistory={matchHistory}
      teamDatabase={teamDatabase}
      playerDatabase={playerDatabase}
      botProfileStore={{ profiles: lineupProfiles, calibrationScope: seasonStore.activeSeasonId ? `season:${seasonStore.activeSeasonId}` : "all" }}
      seasonStore={seasonStore}
      tournamentHistory={tournamentHistory}
    />
  );

  if (page === "tournament-history") return commonShell(
    <TournamentHistoryPage
      tournamentHistory={tournamentHistory}
      matchHistory={matchHistory}
      setPage={setPage}
      deleteTournament={() => {}}
      clearTournamentHistory={() => {}}
      viewTournamentReplay={viewTournamentReplay}
      viewTournamentStats={viewTournamentStats}
      readOnly
    />
  );

  if (page === "tournament-replay" && selectedTournament) return commonShell(
    <TournamentReplayPage matchHistory={matchHistory} tournament={selectedTournament} setPage={setPage} setSelectedSeries={setSelectedSeries} setSeriesDetailsBackPage={setSeriesDetailsBackPage} backPage={tournamentReplayBackPage} />
  );

  if (page === "series-details") return commonShell(
    <SeriesDetailsPage
      selectedSeries={selectedSeries}
      matchHistory={matchHistory}
      teamDatabase={teamDatabase}
      playerDatabase={playerDatabase}
      botProfileStore={{
        profiles: lineupProfiles,
        calibrationScope: seasonStore.activeSeasonId ? `season:${seasonStore.activeSeasonId}` : "all",
      }}
      seasonStore={seasonStore}
      tournamentHistory={tournamentHistory}
      setPage={setPage}
      setSelectedHistoryMatch={(_, saved) => setSelectedHistoryMatch(saved)}
      setSummaryBackPage={setSummaryBackPage}
      backPage={seriesDetailsBackPage}
    />
  );

  if (page === "news-feed") return commonShell(
    <NewsFeedPage
      matchHistory={matchHistory}
      tournamentHistory={tournamentHistory}
      setPage={setPage}
      setSelectedPlayerName={setSelectedPlayerName}
      setPlayerProfileBackPage={setPlayerProfileBackPage}
      setSelectedTeamName={setSelectedTeamName}
      setTeamProfileBackPage={setTeamProfileBackPage}
      setSelectedHistoryMatch={setSelectedHistoryMatch}
      setSummaryBackPage={setSummaryBackPage}
      setSelectedTournament={setSelectedTournament}
      setTournamentReplayBackPage={setTournamentReplayBackPage}
      setSelectedSeries={setSelectedSeries}
      setSeriesDetailsBackPage={setSeriesDetailsBackPage}
      powerRankingSnapshots={powerRankingSnapshots}
      seasonStore={seasonStore}
      publicView
    />
  );

  return commonShell(<button type="button" onClick={() => setPage("home")}>← Home</button>);
}
