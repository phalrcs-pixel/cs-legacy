import { SiteFooter } from "./site/SiteFooter.jsx";
import {snapshotBotProfileForMatch} from './utils/botCalibration.js';
import {applyRosterProfileRelease} from './utils/rosterProfileRelease.js';
import MatchDataRecovery from "./components/MatchDataRecovery.jsx";
import { prepareRankingPolicy } from "./utils/rankingPolicy.js";
import { auditSavedMatch, reusedCompletedLog } from "./utils/matchDataQuality.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SiteLinksContext } from "./components/SiteLinks.jsx";
import { buildSiteDirectory } from "./utils/siteLinks.js";
import { routePath } from "./utils/siteRoutes.js";
import { seasonSlug } from "./awards/showData.js";
import { useTheme } from "./site/theme.js";
import "./site/site.css";
import "./App.css";
import HomePage from "./pages/HomePage";
import PublicHomePage from "./pages/PublicHomePage.jsx";
import NewMatchPage from "./pages/NewMatchPage";
import LiveMatchPage from "./pages/LiveMatchPage";
import SummaryPage from "./pages/SummaryPage";
import MatchHistoryPage from "./pages/MatchHistoryPage";
import PlayerLeaderboardPage from "./pages/PlayerLeaderboardPage";
import PlayerProfilePage from "./pages/PlayerProfilePage";
import TeamLeaderboardPage from "./pages/TeamLeaderboardPage";
import TeamProfilePage from "./pages/TeamProfilePage";
import TournamentPage from "./pages/TournamentPage";
import TournamentHistoryPage from "./pages/TournamentHistoryPage";
import TournamentReplayPage from "./pages/TournamentReplayPage";
import SeriesDetailsPage from "./pages/SeriesDetailsPage";
import BulkAddPage from "./pages/BulkAddPage";
import {
  calculatePlayerStats,
  finalizePlayerStats,
} from "./utils/playerStats";
import RecordsPage from "./pages/RecordsPage";
import TournamentStatsPage
  from "./pages/TournamentStatsPage";
import NewsFeedPage
  from "./pages/NewsFeedPage";
import DataCenterPage from "./pages/DataCenterPage";
import BotProfileCenterPage from "./pages/BotProfileCenterPage";
import PowerRankingsPage from "./pages/PowerRankingsPage";
import ComparisonPage from "./pages/ComparisonPage";
import TestLabPage from "./pages/TestLabPage";
import SeasonsPage from "./pages/SeasonsPage";
import {
  assignTournamentToSeason,
  calculateTournamentSummary,
  getTournamentSeasonOwner,
  normalizeSeasonStore,
} from "./utils/seasonEngine.js";
import {
  rebuildCumulativeStats,
  rebuildEditedAdvancedStats,
} from "./utils/matchInsights";
import {
  DATA_FORMAT_VERSION,
  createSyncBackup,
  createTournamentPackage,
  mergeImportedMatches,
  mergeImportedTournament,
  normalizeFullBackup,
} from "./utils/dataPortability";
import { lastPlayedSpeed } from "./utils/csConsoleSetup.js";
import { createGameLaunch, nextPlayableSeries } from "./utils/automaticMatches.js";
import { AutomaticMatchesControl, NextMatchCountdown } from "./components/AutomaticMatches.jsx";
import { useBackendSync } from "./hooks/useBackendSync";
import { clearBackendLiveMatch, getBackendItem } from "./services/backendClient.js";
import { calculateTeamElo, getUpsetLevelFromRatings } from "./utils/teamElo.js";
import { getBracketMapLinks, getMatchMvpName } from "./utils/tournamentProgress.js";
import SyncWarning from "./components/SyncWarning.jsx";
import { getCanonicalPlayerKey } from "./utils/playerCareerStats.js";
import { reconstructTournamentMapFromLog } from "./utils/tournamentLogRecovery.js";
import { resolveSeriesGameMatch } from "./utils/seriesMatchResolver.js";
import { swissRoundStarted } from "./utils/swissStage.js";
import { prepareSeriesVeto } from "./utils/automaticSeriesSetup.js";
import SiteSearch from "./site/SiteSearch.jsx";
import {
  applyCompletedMapToTournament,
  getTournamentSeries,
  reconcileTournamentFromMatchHistory,
  resolveTournamentParticipants,
  winsNeeded,
} from "./utils/tournamentEngine.js";
import { getVetoSideAssignment } from "./utils/vetoSideSelection.js";
import {
  applyEraRosterCatalog,
  isEraRosterCatalogCurrent,
  migrateMatchHistoryTeamNames,
  migrateSavedMatchTeamNames,
  migrateSeasonStoreTeamNames,
  migrateTournamentHistoryTeamNames,
  migrateTournamentTeamNames,
  ROSTER_CATALOG_VERSION,
} from "./data/eraRosterCatalog.js";
import { getPlayerIdentityFields } from "./utils/playerIdentity.js";
import { ensurePowerRankingSnapshots } from "./utils/competitiveBalance.js";
import { ROSTER_SIZE, emptySpotReason, isTeamPlayable, teamRoster, tournamentLineup } from "./utils/rosterCompleteness.js";
import { awardTournamentQualifications } from "./utils/qualificationEngine.js";

// Screens only the admin has. Every other page is the public site's own page with admin controls added,
// so a change to a public page is a change to the admin as well.
const ADMIN_ONLY_PAGES = new Set(["new-match", "live-match", "test-lab", "bulk-add", "data-center", "bot-profile-center"]);

const ADMIN_NAV_SECTIONS = [
  {
    label: "Competition",
    items: [
      ["home", "Overview"],
      ["new-match", "New Match"],
      ["tournament", "Tournament"],
      ["seasons", "Seasons"],
      ["test-lab", "Testing Lab"],
    ],
  },
  {
    label: "Analysis",
    items: [
      ["leaderboard", "Players"],
      ["team-leaderboard", "Teams"],
      ["power-rankings", "Power Rankings"],
      ["records", "Records"],
      ["compare", "Compare"],
    ],
  },
  {
    label: "Archive",
    items: [
      ["match-history", "Matches"],
      ["tournament-history", "Tournaments"],
      ["news-feed", "News Feed"],
    ],
  },
  {
    label: "Management",
    items: [
      ["bulk-add", "Teams & Players"],
      ["bot-profile-center", "Lineup Profiles"],
      ["data-center", "Data Center"],
    ],
  },
];

function adminNavigationPage(page) {
  if (["live-match", "summary"].includes(page)) return "new-match";
  if (["player-profile"].includes(page)) return "leaderboard";
  if (["team-profile"].includes(page)) return "team-leaderboard";
  if (["series-details", "tournament-stats"].includes(page)) return "tournament";
  if (["history-summary"].includes(page)) return "match-history";
  if (["tournament-replay", "historical-tournament-stats"].includes(page)) return "tournament-history";
  return page;
}

const HOSTED_DATABASE_KEYS = new Set([
  "savedCounterStrikeMatch",
  "counterStrikeMatchHistory",
  "counterStrikeTeams",
  "counterStrikePlayers",
  "counterStrikeTournament",
  "counterStrikeTournamentHistory",
  "counterStrikeActiveTournamentMatch",
  "csmtTestLab",
  "csmtSeasonStore",
  "csmtBotProfileStore",
  "csmtPowerRankingSnapshots",
]);

let hostedDatabaseAuthoritative = false;

function safeLocalStorageSet(key, value) {
  if (hostedDatabaseAuthoritative && HOSTED_DATABASE_KEYS.has(key)) {
    localStorage.removeItem(key);
    return true;
  }
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    if (error?.name === "QuotaExceededError" || error?.code === 22 || error?.code === 1014) {
      console.warn(`[CSMT] Browser storage full; could not cache ${key}. Hosted database sync will continue.`);
      return false;
    }
    throw error;
  }
}

const initialMatch = {
  matchName: "",
  map: "",
  hostTimescale: 1,
  teams: [
    {
      id: "team-1",
      name: "Team 1",
    },
    {
      id: "team-2",
      name: "Team 2",
    },
  ],
  players: [
    { id: "player-1", name: "Bot 1", teamId: "team-1", adr: 0 },
    { id: "player-2", name: "Bot 2", teamId: "team-1", adr: 0 },
    { id: "player-3", name: "Bot 3", teamId: "team-1", adr: 0 },
    { id: "player-4", name: "Bot 4", teamId: "team-1", adr: 0 },
    { id: "player-5", name: "Bot 5", teamId: "team-1", adr: 0 },

    { id: "player-6", name: "Bot 6", teamId: "team-2", adr: 0 },
    { id: "player-7", name: "Bot 7", teamId: "team-2", adr: 0 },
    { id: "player-8", name: "Bot 8", teamId: "team-2", adr: 0 },
    { id: "player-9", name: "Bot 9", teamId: "team-2", adr: 0 },
    { id: "player-10", name: "Bot 10", teamId: "team-2", adr: 0 },
  ],
  rounds: [
    {
      number: 1,
      winnerTeamId: "",
      playerStats: {
        "player-1": { kills: 0, assists:0, deaths: 0,},
        "player-2": { kills: 0, assists:0, deaths: 0,},
        "player-3": { kills: 0, assists:0, deaths: 0,},
        "player-4": { kills: 0, assists:0, deaths: 0,},
        "player-5": { kills: 0, assists:0, deaths: 0,},
        "player-6": { kills: 0, assists:0, deaths: 0,},
        "player-7": { kills: 0, assists:0, deaths: 0,},
        "player-8": { kills: 0, assists:0, deaths: 0,},
        "player-9": { kills: 0, assists:0, deaths: 0,},
        "player-10": { kills: 0, assists:0, deaths: 0,},
      },
    },
  ],
};

// A new match starts at the speed of the last one played, so trades and KAST
// are not timed at 1x just because the speed was left alone.
function createEmptyMatch(matchHistory) {
  return { ...structuredClone(initialMatch), hostTimescale: lastPlayedSpeed(matchHistory) };
}

function loadArchivedMatchDetails(id){return getBackendItem('matches',id);}

function getSavedMatch() {
  const savedMatchString = localStorage.getItem(
    "savedCounterStrikeMatch"
  );

  if (!savedMatchString) {
    return null;
  }

  try {
    return JSON.parse(savedMatchString);
  } catch {
    localStorage.removeItem("savedCounterStrikeMatch");
    return null;
  }
}

function normalizeMatchLabel(value) {
  return String(value || "").trim().toLowerCase();
}

function savedTournamentMapAlreadyRecorded(tournament, savedMatch) {
  const match = savedMatch?.match;
  if (!tournament || !match?.matchName) return false;

  const savedName = normalizeMatchLabel(match.matchName);
  const refs = [];

  (tournament.groupStage?.groups || []).forEach((group) => {
    (group.matches || []).forEach((series) => {
      refs.push({ series, stageName: group.name || series.bracket || "Tournament" });
    });
  });

  (tournament.rounds || []).forEach((round) => {
    (round.matches || []).forEach((series) => {
      refs.push({ series, stageName: round.name || series.bracket || "Tournament" });
    });
  });

  return refs.some(({ series, stageName }) => {
    if (!series?.team1 || !series?.team2) return false;
    return (series.games || []).some((game) => {
      const expected = [
        tournament.name,
        stageName,
        `${series.team1.name} vs ${series.team2.name}`,
        `Map ${Number(game.gameNumber) || 1}`,
      ].filter(Boolean).join(" - ");
      return normalizeMatchLabel(expected) === savedName;
    });
  });
}

function getTestLab() {
  const stored = localStorage.getItem("csmtTestLab");
  if (!stored) {
    return { version: 1, activeSeries: null, seriesHistory: [] };
  }

  try {
    const parsed = JSON.parse(stored);
    return {
      version: 1,
      activeSeries: parsed?.activeSeries || null,
      seriesHistory: Array.isArray(parsed?.seriesHistory)
        ? parsed.seriesHistory.slice(0, 3)
        : [],
    };
  } catch {
    localStorage.removeItem("csmtTestLab");
    return { version: 1, activeSeries: null, seriesHistory: [] };
  }
}

function validateTournamentMatchLink(tournament, activeRef, candidateMatch) {
  if (!activeRef) return { valid: false, reason: "missing-link" };
  if (!tournament) return { valid: false, reason: "missing-tournament" };
  if (!candidateMatch?.teams?.[0] || !candidateMatch?.teams?.[1]) {
    return { valid: false, reason: "missing-teams" };
  }

  const located = getTournamentSeries(tournament, activeRef);
  const series = located?.series;
  if (!series?.team1 || !series?.team2) {
    return { valid: false, reason: "series-not-found" };
  }

  const currentTeam1Id = String(candidateMatch.teams[0].databaseTeamId || "").trim();
  const currentTeam2Id = String(candidateMatch.teams[1].databaseTeamId || "").trim();
  const expectedTeam1Id = String(series.team1.id || "").trim();
  const expectedTeam2Id = String(series.team2.id || "").trim();

  const idsAvailable = Boolean(
    currentTeam1Id && currentTeam2Id && expectedTeam1Id && expectedTeam2Id
  );
  const teamsMatch = idsAvailable
    ? currentTeam1Id === expectedTeam1Id && currentTeam2Id === expectedTeam2Id
    : normalizeMatchLabel(candidateMatch.teams[0].name) ===
        normalizeMatchLabel(series.team1.name) &&
      normalizeMatchLabel(candidateMatch.teams[1].name) ===
        normalizeMatchLabel(series.team2.name);

  if (!teamsMatch) {
    return { valid: false, reason: "team-mismatch", located };
  }

  const expectedGameNumber = (series.games || []).length + 1;
  const linkedGameNumber = Number(activeRef.gameNumber || expectedGameNumber);
  if (linkedGameNumber !== expectedGameNumber) {
    return { valid: false, reason: "game-number-mismatch", located };
  }

  const expectedMap = series.veto?.selectedMaps?.[linkedGameNumber - 1] || "";
  if (
    expectedMap &&
    candidateMatch.map &&
    normalizeMatchLabel(expectedMap) !== normalizeMatchLabel(candidateMatch.map)
  ) {
    return { valid: false, reason: "map-mismatch", located };
  }

  return { valid: true, reason: "ok", located };
}

function getMatchHistory() {
  const historyString = localStorage.getItem(
    "counterStrikeMatchHistory"
  );

  if (!historyString) {
    return [];
  }

  try {
    return JSON.parse(historyString);
  } catch {
    localStorage.removeItem(
      "counterStrikeMatchHistory"
    );

    return [];
  }
}

function getTeamDatabase() {
  const savedTeams = localStorage.getItem(
    "counterStrikeTeams"
  );

  if (!savedTeams) {
    return [];
  }

  try {
    return JSON.parse(savedTeams);
  } catch {
    localStorage.removeItem(
      "counterStrikeTeams"
    );

    return [];
  }
}

function getPlayerDatabase() {
  const savedPlayers = localStorage.getItem(
    "counterStrikePlayers"
  );

  if (!savedPlayers) {
    return [];
  }

  try {
    return JSON.parse(savedPlayers);
  } catch {
    localStorage.removeItem(
      "counterStrikePlayers"
    );

    return [];
  }
}

function getInitialRosterData(hostedData) {
  const teams = Array.isArray(hostedData?.teamDatabase)
    ? structuredClone(hostedData.teamDatabase)
    : getTeamDatabase();
  const players = Array.isArray(hostedData?.playerDatabase)
    ? structuredClone(hostedData.playerDatabase)
    : getPlayerDatabase();
  if (isEraRosterCatalogCurrent(teams)) {
    safeLocalStorageSet(
      "counterStrikeRosterCatalogVersion",
      String(ROSTER_CATALOG_VERSION)
    );
    return { teams, players, migrated: false };
  }

  const migrated = applyEraRosterCatalog(teams, players);
  safeLocalStorageSet(
    "counterStrikeRosterCatalogVersion",
    String(ROSTER_CATALOG_VERSION)
  );
  return { ...migrated, migrated: true };
}

function getTournament() {
  const savedTournament =
    localStorage.getItem(
      "counterStrikeTournament"
    );

  if (!savedTournament) {
    return null;
  }

  try {
    return JSON.parse(savedTournament);
  } catch {
    localStorage.removeItem(
      "counterStrikeTournament"
    );
    return null;
  }
}

function getTournamentHistory() {
  const savedHistory = localStorage.getItem(
    "counterStrikeTournamentHistory"
  );

  if (!savedHistory) {
    return [];
  }

  try {
    return JSON.parse(savedHistory);
  } catch {
    localStorage.removeItem(
      "counterStrikeTournamentHistory"
    );

    return [];
  }
}

function getSeasonStore() {
  try {
    return normalizeSeasonStore(JSON.parse(localStorage.getItem("csmtSeasonStore") || "null"));
  } catch {
    localStorage.removeItem("csmtSeasonStore");
    return normalizeSeasonStore(null);
  }
}

function getActiveTournamentMatch() {
  const saved = localStorage.getItem("counterStrikeActiveTournamentMatch");
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch {
    localStorage.removeItem("counterStrikeActiveTournamentMatch");
    return null;
  }
}

function getBotProfileStore() {
  try {
    return JSON.parse(localStorage.getItem("csmtBotProfileStore") || "null");
  } catch {
    localStorage.removeItem("csmtBotProfileStore");
    return null;
  }
}

function getPowerRankingSnapshots() {
  try {
    const parsed = JSON.parse(localStorage.getItem("csmtPowerRankingSnapshots") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    localStorage.removeItem("csmtPowerRankingSnapshots");
    return [];
  }
}

function App({ hostedBootstrap = null, onSignOut = null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { next: nextTheme, switchTheme } = useTheme();
  hostedDatabaseAuthoritative = Boolean(hostedBootstrap);
  const hostedData = hostedBootstrap?.data || null;
  const [initialRosterData] = useState(() => getInitialRosterData(hostedData));
  const [savedMatchOnLoad] = useState(() =>
    migrateSavedMatchTeamNames(hostedData?.currentMatch
      ? structuredClone(hostedData.currentMatch)
      : getSavedMatch())
  );

  const [match, setMatchState] = useState(() =>
    savedMatchOnLoad?.match
      ? savedMatchOnLoad.match
      : createEmptyMatch(hostedData?.matchHistory)
  );

  const [page, setPage] = useState(() =>
    savedMatchOnLoad?.match ? "live-match" : "home"
  );

  const [currentRoundIndex, setCurrentRoundIndex] =
    useState(() => savedMatchOnLoad?.currentRoundIndex ?? 0);

  // Keep live-following separate from the selected round index. Inferring
  // "live" from whether the user happens to be on the newest round caused
  // a race where clicking Next could move one round and an incoming log
  // snapshot could immediately move another round.
  const [isFollowingLiveRound, setIsFollowingLiveRound] = useState(true);
  const isFollowingLiveRoundRef = useRef(true);
  const finishedMatchSessionRef = useRef("");

  useEffect(() => {
    isFollowingLiveRoundRef.current = isFollowingLiveRound;
  }, [isFollowingLiveRound]);

  useEffect(() => {
    if (page === "new-match") {
      finishedMatchSessionRef.current = "";
    }
  }, [page]);

  const [lastSavedAt, setLastSavedAt] = useState(
    savedMatchOnLoad?.savedAt || ""
  );

  const [autoMatches, setAutoMatches] = useState(() => sessionStorage.getItem("csmtAutomaticMatches") === "on");
  const [autoMatchesMessage, setAutoMatchesMessage] = useState("");

  const [hasSavedMatch, setHasSavedMatch] = useState(
    () => Boolean(savedMatchOnLoad?.match) || localStorage.getItem("savedCounterStrikeMatch") !== null
  );

  const [matchHistory, setMatchHistory] = useState(() =>
    migrateMatchHistoryTeamNames(Array.isArray(hostedData?.matchHistory)
      ? structuredClone(hostedData.matchHistory)
      : getMatchHistory())
  );

  const [testLab, setTestLab] = useState(() =>
    hostedData?.testLab
      ? structuredClone(hostedData.testLab)
      : getTestLab()
  );
 
  const [selectedHistoryMatch, setSelectedHistoryMatch] =
  useState(null);

  const [selectedPlayerName, setSelectedPlayerName] = useState(null);

const [summaryBackPage, setSummaryBackPage] =
  useState("match-history");

const [liveSummaryBackPage, setLiveSummaryBackPage] =
  useState(savedMatchOnLoad?.match?.testMode ? "test-lab" : "live-match");

const [playerProfileBackPage, setPlayerProfileBackPage] =
  useState("leaderboard");

const [
  selectedTeamName,
  setSelectedTeamName,
] = useState("");

const [
  teamProfileBackPage,
  setTeamProfileBackPage,
] = useState("team-leaderboard");

const [
  activeTournamentMatch,
  setActiveTournamentMatch,
] = useState(() =>
  hostedData?.activeTournamentMatch
    ? structuredClone(hostedData.activeTournamentMatch)
    : getActiveTournamentMatch()
);

const [tournament, setTournament] =
  useState(() =>
    resolveTournamentParticipants(migrateTournamentTeamNames(hostedData?.tournament
      ? structuredClone(hostedData.tournament)
      : getTournament()))
  );

const [
  tournamentHistory,
  setTournamentHistory,
] = useState(() =>
  migrateTournamentHistoryTeamNames(Array.isArray(hostedData?.tournamentHistory)
    ? structuredClone(hostedData.tournamentHistory)
    : getTournamentHistory())
);

const [seasonStore, setSeasonStore] = useState(() =>
  normalizeSeasonStore(migrateSeasonStoreTeamNames(hostedData?.seasonStore || getSeasonStore()))
);

const [botProfileStore, setBotProfileStore] = useState(() =>
  hostedData?.botProfileStore
    ? structuredClone(hostedData.botProfileStore)
    : getBotProfileStore()
);

const botProfileStoreRef = useRef(botProfileStore);
botProfileStoreRef.current = botProfileStore;
const setMatch = useCallback((update) => {
  setMatchState(previous => {
    const next=typeof update === 'function' ? update(previous) : update;
    const hasPlayed=(next?.rounds || []).some(round=>round.winnerTeamId);
    return !hasPlayed && next?.players?.length
      ? snapshotBotProfileForMatch({...next,botProfileSnapshot:null},botProfileStoreRef.current)
      : next;
  });
}, []);

const [powerRankingSnapshots, setPowerRankingSnapshots] = useState(() =>
  Array.isArray(hostedData?.powerRankingSnapshots)
    ? structuredClone(hostedData.powerRankingSnapshots)
    : getPowerRankingSnapshots()
);

useEffect(() => {
  if (!tournament || !matchHistory.length) return;
  const reconciliation = reconcileTournamentFromMatchHistory(tournament, matchHistory);
  if (!reconciliation.repaired) return;
  setTournament(reconciliation.tournament);
  const linksByMatchId = new Map(
    reconciliation.links.map((link) => [String(link.savedMatchId), link])
  );
  setMatchHistory((currentHistory) => currentHistory.map((savedMatch) => {
    const link = linksByMatchId.get(String(savedMatch.id));
    if (!link) return savedMatch;
    return {
      ...savedMatch,
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      tournamentRound: link.stageName,
      seriesBestOf: link.bestOf,
      tournamentMatch: {
        ...(savedMatch.tournamentMatch || {}),
        matchId: link.seriesId,
        gameNumber: link.gameNumber,
        seriesBestOf: link.bestOf,
        stageName: link.stageName,
      },
    };
  }));
}, [tournament, matchHistory]);

const [
  selectedTournament,
  setSelectedTournament,
] = useState(null);

const [selectedSeries, setSelectedSeries] =
  useState(null);

const [
  seriesDetailsBackPage,
  setSeriesDetailsBackPage,
] = useState("tournament");

const [
  tournamentReplayBackPage,
  setTournamentReplayBackPage,
] = useState("tournament-history");

const [tournamentStatsTournament, setTournamentStatsTournament] = useState(null);
const [tournamentStatsBackPage, setTournamentStatsBackPage] = useState("tournament");

const [
  teamDatabase,
  setTeamDatabase,
] = useState(() =>
  initialRosterData.teams
);

const [
  playerDatabase,
  setPlayerDatabase,
] = useState(() =>
  initialRosterData.players
);

useEffect(() => {
  safeLocalStorageSet(
    "counterStrikeTeams",
    JSON.stringify(teamDatabase)
  );
}, [teamDatabase]);

useEffect(() => {
  safeLocalStorageSet(
    "counterStrikePlayers",
    JSON.stringify(playerDatabase)
  );
}, [playerDatabase]);

useEffect(() => {
  if (activeTournamentMatch) {
    safeLocalStorageSet(
      "counterStrikeActiveTournamentMatch",
      JSON.stringify(activeTournamentMatch)
    );
  } else {
    localStorage.removeItem("counterStrikeActiveTournamentMatch");
  }
}, [activeTournamentMatch]);

// v21.3: a tournament link is valid only while the live match still matches
// the exact tournament series. Editing teams/map or resuming an unrelated
// match automatically detaches the stale link before it can corrupt a bracket.
useEffect(() => {
  if (!activeTournamentMatch) return;
  if (match?.testMode) {
    setActiveTournamentMatch(null);
    return;
  }
  if (page !== "new-match" && page !== "live-match") return;

  const validation = validateTournamentMatchLink(
    tournament,
    activeTournamentMatch,
    match
  );
  if (!validation.valid) {
    setActiveTournamentMatch(null);
  }
}, [
  activeTournamentMatch,
  match?.testMode,
  match?.map,
  match?.teams?.[0]?.name,
  match?.teams?.[0]?.databaseTeamId,
  match?.teams?.[1]?.name,
  match?.teams?.[1]?.databaseTeamId,
  page,
  tournament,
]);

useEffect(() => {
  if (tournament) {
    safeLocalStorageSet(
      "counterStrikeTournament",
      JSON.stringify(tournament)
    );
  } else {
    localStorage.removeItem(
      "counterStrikeTournament"
    );
  }
}, [tournament]);

useEffect(() => {
  safeLocalStorageSet(
    "counterStrikeTournamentHistory",
    JSON.stringify(tournamentHistory)
  );
}, [tournamentHistory]);

useEffect(() => {
  safeLocalStorageSet("csmtSeasonStore", JSON.stringify(seasonStore));
}, [seasonStore]);

useEffect(() => {
  if (botProfileStore) {
    safeLocalStorageSet("csmtBotProfileStore", JSON.stringify(botProfileStore));
  } else {
    localStorage.removeItem("csmtBotProfileStore");
  }
}, [botProfileStore]);

useEffect(() => {
  safeLocalStorageSet("csmtPowerRankingSnapshots", JSON.stringify(powerRankingSnapshots));
}, [powerRankingSnapshots]);

useEffect(() => {
  const events=[...tournamentHistory.filter(t=>t.id!==tournament?.id),...(tournament?.id?[tournament]:[])];
  const prepared=prepareRankingPolicy(matchHistory,events,teamDatabase,seasonStore);
  if(prepared.matchHistory.some((m,i)=>m!==matchHistory[i]) || prepared.tournaments.some((t,i)=>t!==events[i])) {
    setMatchHistory(prepared.matchHistory);
    setTournamentHistory(previous=>previous.map(t=>prepared.tournaments.find(e=>e.id===t.id)||t));
    if(tournament?.id)setTournament(prepared.tournaments.find(t=>t.id===tournament.id)||tournament);
    return;
  }
  setPowerRankingSnapshots((previous) => {
    const next = ensurePowerRankingSnapshots(
      previous,
      tournamentHistory,
      matchHistory,
      teamDatabase
    );
    const previousSignature = previous
      .map((snapshot) => `${snapshot.tournamentId}:${snapshot.version || 0}`)
      .join("|");
    const nextSignature = next
      .map((snapshot) => `${snapshot.tournamentId}:${snapshot.version || 0}`)
      .join("|");
    return previousSignature === nextSignature ? previous : next;
  });
}, [tournamentHistory, tournament, matchHistory, teamDatabase, seasonStore]);

useEffect(() => {
  if (!tournament?.id || tournament.status === "Completed") return;
  setSeasonStore((previous) => {
    const activeId = previous?.activeSeasonId;
    if (!activeId || getTournamentSeasonOwner(previous, tournament.id)) return previous;
    const activeSeason = (previous.seasons || []).find((season) => season.id === activeId);
    if (!activeSeason || activeSeason.status === "Completed") return previous;
    try {
      return assignTournamentToSeason(previous, activeId, tournament.id);
    } catch {
      return previous;
    }
  });
}, [tournament?.id, tournament?.status]);

useEffect(() => {
  if (
    !tournament ||
    tournament.status !== "Completed" ||
    !tournament.champion?.name
  ) {
    return;
  }

const tournamentAwards = calculateTournamentSummary(tournament, matchHistory);

  setTournamentHistory(
    (previousHistory) => {
      const storedTournament = previousHistory.find(
        (savedTournament) => savedTournament.id === tournament.id
      );
      const alreadyStored = Boolean(storedTournament);
const completedTournament = {
  ...structuredClone(tournament),

  rewardDefinition: tournament.rewardDefinition ? { ...structuredClone(tournament.rewardDefinition), frozen: true, frozenAt: tournament.rewardDefinition.frozenAt || storedTournament?.rewardDefinition?.frozenAt || new Date().toISOString() } : null,

  mvp: tournamentAwards.mvp,

  allStarTeam: tournamentAwards.allStarTeam,
  evps: tournamentAwards.evps,
  recap: tournamentAwards.recap,
  awardPolicy: tournamentAwards.awardPolicy,

  // This runs again on every later history change: keep the real finish time.
  completedAt:
    tournament.completedAt ||
    storedTournament?.completedAt ||
    new Date().toLocaleString(),
};

      // Opening Admin on a finished event must not count as a change to save.
      if (alreadyStored && JSON.stringify(completedTournament) === JSON.stringify(storedTournament)) {
        return previousHistory;
      }

      if (alreadyStored) {
        return previousHistory.map(
          (savedTournament) =>
            savedTournament.id ===
            tournament.id
              ? completedTournament
              : savedTournament
        );
      }

      return [
        completedTournament,
        ...previousHistory,
      ];
    }
  );

  setSeasonStore((previous) => {
    let updated = previous;
    if (tournament.qualificationReward?.targetTournamentId) {
      const targetId = tournament.qualificationReward.targetTournamentId;
      updated = { ...updated, futureTournaments: (updated.futureTournaments || []).map((event) => {
        if (event.id !== targetId) return event;
        const result = awardTournamentQualifications(event, tournament, { scope: tournament.qualificationReward.scope || "champion", slotsAwarded: tournament.qualificationReward.slotsAwarded || 1, allowPassDown: tournament.qualificationReward.allowPassDown });
        return JSON.stringify(result.event) === JSON.stringify(event) ? event : result.event;
      }) };
      if (updated.futureTournaments.every((event, index) => event === previous.futureTournaments?.[index])) updated = previous;
    }
    const activeId = updated?.activeSeasonId;
    if (!activeId) return updated;
    const activeSeason = (updated.seasons || []).find((season) => season.id === activeId);
    if (!activeSeason || activeSeason.status === "Completed") return updated;
    if ((activeSeason.tournamentIds || []).includes(tournament.id)) return updated;
    if (getTournamentSeasonOwner(updated, tournament.id)) return updated;
    try {
      return assignTournamentToSeason(updated, activeId, tournament.id);
    } catch {
      // Never rewrite a completed season automatically. The Seasons page can
      // explicitly resolve an old assignment before this tournament is moved.
      return updated;
    }
  });
}, [tournament, matchHistory]);

useEffect(() => {
  if (
    page !== "new-match" &&
    page !== "live-match"
  ) {
    return;
  }

  const timeoutId = setTimeout(() => {
    const savedAt = new Date().toLocaleTimeString();

    const savedMatch = {
      match,
      currentRoundIndex,
      savedAt,
    };

    safeLocalStorageSet(
      "savedCounterStrikeMatch",
      JSON.stringify(savedMatch)
    );

    setLastSavedAt(savedAt);
    setHasSavedMatch(true);
  }, 500);

  return () => clearTimeout(timeoutId);
}, [match, currentRoundIndex, page]);

useEffect(() => {
  safeLocalStorageSet(
    "counterStrikeMatchHistory",
    JSON.stringify(matchHistory)
  );
}, [matchHistory]);

useEffect(() => {
  safeLocalStorageSet(
    "csmtTestLab",
    JSON.stringify(testLab)
  );
}, [testLab]);

function deleteHistoryMatch(matchId) {
  const linkedEvent = [tournament, ...tournamentHistory].find((event) =>
    event && getBracketMapLinks(event).has(String(matchId)));
  if (linkedEvent) {
    window.alert(
      `This map is part of the ${linkedEvent.name} bracket, so it cannot be deleted on its own. The bracket result would no longer have a match behind it.`
    );
    return;
  }

  const confirmed = window.confirm(
    "Delete this match from your history?"
  );

  if (confirmed) {
    setMatchHistory((previousHistory) =>
      previousHistory.filter(
        (savedMatch) => savedMatch.id !== matchId
      )
    );
  }
}

function deleteTournament(tournamentId) {
  const confirmed = window.confirm(
    "Delete this tournament from history?"
  );

  if (confirmed) {
    setTournamentHistory((previousHistory) =>
      previousHistory.filter(
        (savedTournament) =>
          savedTournament.id !== tournamentId
      )
    );
  }
}

function clearTournamentHistory() {
  const confirmed = window.confirm(
    "Delete your entire tournament history?"
  );

  if (confirmed) {
    setTournamentHistory([]);
  }
}

function clearMatchHistory() {
  const confirmed = window.confirm(
    "Delete your entire match history?"
  );

  if (confirmed) {
    setMatchHistory([]);
  }
}

function toggleMatchFavorite(matchId) {
  setMatchHistory((previousHistory) =>
    previousHistory.map((savedMatch) =>
      savedMatch.id === matchId
        ? {
            ...savedMatch,
            favorite: !savedMatch.favorite,
          }
        : savedMatch
    )
  );
}

function updateMatchNotes(matchId, notes) {
  setMatchHistory((previousHistory) =>
    previousHistory.map((savedMatch) =>
      savedMatch.id === matchId
        ? {
            ...savedMatch,
            notes,
          }
        : savedMatch
    )
  );
}

function importMatchJson(payload) {
  const result = mergeImportedMatches(
    matchHistory,
    [payload]
  );

  setMatchHistory(result.matches);

  const importedMatch =
    result.matches[0];

  return {
    imported: result.imported > 0,
    skipped: result.skipped > 0,
    name:
      result.imported > 0
        ? importedMatch?.matchName || "Imported Match"
        : payload?.matchName ||
          payload?.match?.matchName ||
          "Match",
  };
}

function importTournamentJson(payload) {
  const result = mergeImportedTournament({
    packagePayload: payload,
    tournamentHistory,
    matchHistory,
  });

  setTournamentHistory(
    result.tournamentHistory
  );
  setMatchHistory(result.matchHistory);

  return result;
}

function createTournamentExport(
  tournamentId
) {
  const selected =
    tournament?.id === tournamentId
      ? tournament
      : tournamentHistory.find(
          (savedTournament) =>
            savedTournament.id ===
            tournamentId
        );

  if (!selected) {
    throw new Error(
      "That tournament could not be found."
    );
  }

  const payload =
    createTournamentPackage(
      selected,
      matchHistory
    );

  return {
    tournament: selected,
    payload,
    matchCount: payload.matches.length,
  };
}

function createAppBackup() {
  // Autosync only needs a stable view over the current React state. Avoid
  // deep-cloning the entire historical database on every render; explicit
  // export/restore operations still use createSyncBackup().
  return {
    kind: "cs-legacy-backup",
    version: DATA_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      currentMatch: hasSavedMatch
        ? {
            match,
            currentRoundIndex,
            savedAt: lastSavedAt,
          }
        : null,
      matchHistory,
      teamDatabase,
      playerDatabase,
      tournament,
      tournamentHistory,
      activeTournamentMatch,
      testLab,
      seasonStore,
      botProfileStore,
      powerRankingSnapshots,
    },
  };
}


function restoreAppBackup(payload) {
  const restored =
    applyRosterProfileRelease(normalizeFullBackup(payload));
  const restoredCurrentMatch = migrateSavedMatchTeamNames(restored.currentMatch);
  const restoredRoster = isEraRosterCatalogCurrent(restored.teamDatabase)
    ? {
        teams: restored.teamDatabase,
        players: restored.playerDatabase,
      }
    : applyEraRosterCatalog(restored.teamDatabase, restored.playerDatabase);

  safeLocalStorageSet(
    "counterStrikeRosterCatalogVersion",
    String(ROSTER_CATALOG_VERSION)
  );

  setMatchHistory(
    migrateMatchHistoryTeamNames(restored.matchHistory)
  );
  setTeamDatabase(
    restoredRoster.teams
  );
  setPlayerDatabase(
    restoredRoster.players
  );
  setTournament(
    resolveTournamentParticipants(migrateTournamentTeamNames(restored.tournament))
  );
  setTournamentHistory(
    migrateTournamentHistoryTeamNames(restored.tournamentHistory)
  );
  setActiveTournamentMatch(
    restored.activeTournamentMatch
  );
  setTestLab(
    restored.testLab || { version: 1, activeSeries: null, seriesHistory: [] }
  );
  setSeasonStore(normalizeSeasonStore(migrateSeasonStoreTeamNames(restored.seasonStore)));
  setBotProfileStore(restored.botProfileStore || null);
  setPowerRankingSnapshots(restored.powerRankingSnapshots || []);

  if (restoredCurrentMatch?.match) {
    setMatch(
      restoredCurrentMatch.match
    );
    setCurrentRoundIndex(
      restoredCurrentMatch
        .currentRoundIndex ?? 0
    );
    setLastSavedAt(
      restoredCurrentMatch.savedAt ||
        ""
    );
    setHasSavedMatch(true);

    safeLocalStorageSet(
      "savedCounterStrikeMatch",
      JSON.stringify(
        restoredCurrentMatch
      )
    );
  } else {
    setMatch(createEmptyMatch(matchHistory));
    setCurrentRoundIndex(0);
    setLastSavedAt("");
    setHasSavedMatch(false);
    localStorage.removeItem(
      "savedCounterStrikeMatch"
    );
  }

  setSelectedHistoryMatch(null);
  setSelectedTournament(null);
  setSelectedSeries(null);
  setPage("home");

  return {
    matches:
      restored.matchHistory.length,
    teams:
      restoredRoster.teams.length,
    players:
      restoredRoster.players.length,
    tournaments:
      restored.tournamentHistory
        .length,
  };
}

  const backendSync = useBackendSync({
    backup: createAppBackup(),
    match,
    currentRoundIndex,
    isLivePage:
      page === "live-match" ||
      (page === "summary" && liveSummaryBackPage === "live-match"),
    authoritativeBackend: Boolean(hostedBootstrap),
    initialServerRevision: hostedBootstrap?.serverRevision ?? null,
    forceInitialPersistentSync: Boolean(hostedBootstrap && initialRosterData.migrated),
  });

  function updatePlayerName(playerId, newName) {
  setMatch((previousMatch) => {
    const updatedPlayers = previousMatch.players.map((player) => {
      if (player.id === playerId) {
        return {
          ...player,
          name: newName,
        };
      }

      return player;
    });

    return {
      ...previousMatch,
      players: updatedPlayers,
    };
  });
}

  function updateTeamName(teamIndex, newName) {
  setMatch((previousMatch) => {
    const updatedTeams = [...previousMatch.teams];

    updatedTeams[teamIndex] = {
      ...updatedTeams[teamIndex],
      name: newName,
    };

    return {
      ...previousMatch,
      teams: updatedTeams,
    };
  });
}
function updatePlayerRoundStat(playerId, statName, newValue) {
  setMatch((previousMatch) => {
    const updatedRounds = previousMatch.rounds.map((round, index) => {
      if (index !== currentRoundIndex) {
        return round;
      }

      return {
        ...round,
        playerStats: {
          ...round.playerStats,
          [playerId]: {
            ...round.playerStats[playerId],
            [statName]: newValue,
          },
        },
      };
    });

    return {
      ...previousMatch,
      rounds: updatedRounds,
    };
  });
}

function createEmptyPlayerStats(players) {
  const playerStats = {};

  players.forEach((player) => {
    playerStats[player.id] = {
      kills: 0,
      assists: 0,
      deaths: 0,
    };
  });

  return playerStats;
}

function goToNextRound() {
  // Do not call setCurrentRoundIndex from inside a setMatch updater.
  // React StrictMode may run updater callbacks twice in development, which
  // made one Next click advance two rounds. Keep navigation side effects
  // outside the match-state updater so every click moves exactly once.
  if (currentRoundIndex < match.rounds.length - 1) {
    isFollowingLiveRoundRef.current = false;
    setIsFollowingLiveRound(false);
    setCurrentRoundIndex((previousIndex) =>
      Math.min(previousIndex + 1, match.rounds.length - 1)
    );
    return;
  }

  const team1Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-1"
  ).length;

  const team2Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-2"
  ).length;

  if (team1Score >= 16 || team2Score >= 16) {
    return;
  }

  if (match.rounds.length >= 30) {
    return;
  }

  const newRound = {
    number: match.rounds.length + 1,
    winnerTeamId: "",
    playerStats: structuredClone(
      match.rounds[match.rounds.length - 1].playerStats
    ),
  };

  setMatch((previousMatch) => ({
    ...previousMatch,
    rounds: [...previousMatch.rounds, newRound],
  }));

  setCurrentRoundIndex(match.rounds.length);
}

function loadTeamIntoMatch(
  teamIndex,
  databaseTeamId
) {
  const selectedTeam =
    teamDatabase.find(
      (team) =>
        team.id === databaseTeamId
    );

  if (!selectedTeam) {
    return;
  }
  if (!isTeamPlayable(selectedTeam, playerDatabase)) {
    window.alert(emptySpotReason(selectedTeam, playerDatabase));
    return;
  }

  const selectedPlayers = teamRoster(selectedTeam, playerDatabase);

  const matchTeamId =
    teamIndex === 0
      ? "team-1"
      : "team-2";

  setMatch((previousMatch) => {
    const updatedTeams =
      previousMatch.teams.map(
        (team, index) => {
          if (index !== teamIndex) {
            return team;
          }

          return {
            ...team,
            name: selectedTeam.name,
            databaseTeamId:
              selectedTeam.id,
          };
        }
      );

    const otherTeamPlayers =
      previousMatch.players.filter(
        (player) =>
          player.teamId !==
          matchTeamId
      );

    const loadedPlayers =
      selectedPlayers.map(
        (player) => ({
          id:
            `${matchTeamId}-${player.id}`,
          masterPlayerId: player.id,
          name: player.name,
          ...getPlayerIdentityFields(player),
          teamId: matchTeamId,
          adr: 0,
        })
      );

    const updatedPlayers = [
      ...otherTeamPlayers,
      ...loadedPlayers,
    ];

    return {
      ...previousMatch,
      teams: updatedTeams,
      players: updatedPlayers,
      rounds: [
        {
          number: 1,
          winnerTeamId: "",
          playerStats:
            createEmptyPlayerStats(
              updatedPlayers
            ),
        },
      ],
    };
  });

  setCurrentRoundIndex(0);
}

function goToPreviousRound() {
  if (currentRoundIndex > 0) {
    isFollowingLiveRoundRef.current = false;
    setIsFollowingLiveRound(false);
    setCurrentRoundIndex((previousIndex) =>
      Math.max(0, previousIndex - 1)
    );
  }
}

function goToLiveRound() {
  isFollowingLiveRoundRef.current = true;
  setIsFollowingLiveRound(true);
  setCurrentRoundIndex(Math.max(0, match.rounds.length - 1));
}

function deleteCurrentRound() {
  if (match.rounds.length === 1) {
    window.alert("You must keep at least one round.");
    return;
  }

  const confirmed = window.confirm(
    `Delete Round ${currentRound.number}?`
  );

  if (!confirmed) {
    return;
  }

  setMatch((previousMatch) => {
    const updatedRounds = previousMatch.rounds
      .filter((_, index) => index !== currentRoundIndex)
      .map((round, index) => ({
        ...round,
        number: index + 1,
      }));

    return {
      ...previousMatch,
      rounds: updatedRounds,
    };
  });

  setCurrentRoundIndex((previousIndex) =>
    Math.max(0, previousIndex - 1)
  );
}

const currentRound =
  match.rounds[currentRoundIndex] || match.rounds[0];
function updateRoundWinner(teamId) {
  setMatch((previousMatch) => {
    const updatedRounds = previousMatch.rounds.map(
      (round, index) => {
        if (index !== currentRoundIndex) {
          return round;
        }

        return {
          ...round,
          winnerTeamId: teamId,
        };
      }
    );

    return {
      ...previousMatch,
      rounds: updatedRounds,
    };
  });
}

function updatePlayerAdr(playerId, newAdr) {
  setMatch((previousMatch) => {
    return {
      ...previousMatch,
      players: previousMatch.players.map((player) => {
        if (player.id === playerId) {
          return {
            ...player,
            adr: newAdr,
          };
        }

        return player;
      }),
    };
  });
}

const applyCsgoLogSnapshot = useCallback((snapshot, fileName) => {
  if (!snapshot || !Array.isArray(snapshot.rounds)) {
    return;
  }

  setMatch((previousMatch) => {
    const updatedPlayers = previousMatch.players.map((player) => {
      const trackedPlayer = snapshot.players?.[player.id];

      if (!trackedPlayer) {
        return player;
      }

      return {
        ...player,
        adr: Number(trackedPlayer.adr.toFixed(1)),
        advancedStats: trackedPlayer.advancedStats,
      };
    });

    const snapshotRounds =
      snapshot.rounds.length > 0
        ? snapshot.rounds
        : previousMatch.rounds;

    const roundsWithOverrides = snapshotRounds.map((round) => {
      const override = previousMatch.manualRoundOverrides?.[round.number];

      return override
        ? { ...round, ...structuredClone(override) }
        : round;
    });

    const rebuiltRounds = previousMatch.manualRoundOverrides
      ? rebuildCumulativeStats(roundsWithOverrides, updatedPlayers)
      : roundsWithOverrides;

    const playersWithOverrides = previousMatch.manualRoundOverrides
      ? rebuildEditedAdvancedStats(updatedPlayers, rebuiltRounds)
      : updatedPlayers;

    return {
      ...previousMatch,
      players: playersWithOverrides,
      rounds: rebuiltRounds,
      logTracking: {
        source: "csgo-log",
        fileName: fileName || "",
        roundsStarted: snapshot.roundsStarted || 0,
        roundsCompleted: snapshot.roundsCompleted || 0,
        gameOver: Boolean(snapshot.gameOver),
        gameOverDetails: snapshot.gameOverDetails || null,
        tradeWindowSeconds: snapshot.tradeWindowSeconds || 4,
        baseTradeWindowSeconds: snapshot.baseTradeWindowSeconds || 4,
        hostTimescale: snapshot.hostTimescale || previousMatch.hostTimescale || 1,
        diagnostics: snapshot.diagnostics || {},
      },
    };
  });

  if (snapshot.rounds.length > 0) {
    const nextLastRoundIndex = snapshot.rounds.length - 1;

    setCurrentRoundIndex((previousIndex) =>
      isFollowingLiveRoundRef.current
        ? nextLastRoundIndex
        : Math.min(previousIndex, nextLastRoundIndex)
    );
  }
}, []);

function clearActiveTournamentLink() {
  setActiveTournamentMatch(null);
  localStorage.removeItem("counterStrikeActiveTournamentMatch");
}

function startStandardMatchSetup() {
  clearActiveTournamentLink();
  setMatch(createEmptyMatch(matchHistory));
  setCurrentRoundIndex(0);
  isFollowingLiveRoundRef.current = true;
  setIsFollowingLiveRound(true);
  setLiveSummaryBackPage("live-match");
  setPage("new-match");
}

function startTestSeries({ team1Id, team2Id, totalGames = 5 }) {
  const team1 = teamDatabase.find((team) => team.id === team1Id);
  const team2 = teamDatabase.find((team) => team.id === team2Id);
  const team1Players = teamRoster(team1, playerDatabase);
  const team2Players = teamRoster(team2, playerDatabase);

  if (!team1 || !team2 || team1.id === team2.id) {
    window.alert("Choose two different saved teams for the test series.");
    return;
  }
  if (team1Players.length === 0 || team2Players.length === 0) {
    window.alert("Both test teams need saved players before you can start.");
    return;
  }
  const shortTestTeam = [team1, team2].find((team) => !isTeamPlayable(team, playerDatabase));
  if (shortTestTeam) {
    window.alert(emptySpotReason(shortTestTeam, playerDatabase));
    return;
  }

  const archived = testLab?.activeSeries?.matches?.length
    ? [
        {
          ...testLab.activeSeries,
          archivedAt: new Date().toISOString(),
        },
        ...(testLab.seriesHistory || []),
      ].slice(0, 3)
    : testLab?.seriesHistory || [];

  clearActiveTournamentLink();
  setTestLab({
    version: 1,
    activeSeries: {
      id: crypto.randomUUID(),
      team1Id: team1.id,
      team1Name: team1.name,
      team2Id: team2.id,
      team2Name: team2.name,
      totalGames: Math.max(1, Math.min(9, Number(totalGames) || 5)),
      createdAt: new Date().toISOString(),
      matches: [],
    },
    seriesHistory: archived,
  });
}

function startNextTestMatch(mapName, hostTimescale = 1, gameLaunch = null) {
  const series = testLab?.activeSeries;
  if (!series) {
    window.alert("Create a test series first.");
    return;
  }

  const completedCount = series.matches?.length || 0;
  if (completedCount >= Number(series.totalGames || 0)) {
    window.alert("This test series is already complete.");
    return;
  }

  const team1 = teamDatabase.find((team) => team.id === series.team1Id);
  const team2 = teamDatabase.find((team) => team.id === series.team2Id);
  const team1Players = teamRoster(team1, playerDatabase);
  const team2Players = teamRoster(team2, playerDatabase);

  if (!team1 || !team2 || team1Players.length === 0 || team2Players.length === 0) {
    window.alert(
      "One of the saved test rosters is missing. Update the team/player database and try again."
    );
    return;
  }

  const shortTestTeam = [team1, team2].find((team) => !isTeamPlayable(team, playerDatabase));
  if (shortTestTeam) {
    window.alert(emptySpotReason(shortTestTeam, playerDatabase));
    return;
  }

  const gameNumber = completedCount + 1;
  const players = [
    ...team1Players.map((player) => ({
      id: `team-1-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      ...getPlayerIdentityFields(player),
      teamId: "team-1",
      adr: 0,
    })),
    ...team2Players.map((player) => ({
      id: `team-2-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      ...getPlayerIdentityFields(player),
      teamId: "team-2",
      adr: 0,
    })),
  ];

  const testMatch = {
    ...createEmptyMatch(matchHistory),
    testMode: true,
    ratingProtected: true,
    testSeriesId: series.id,
    testGameNumber: gameNumber,
    testTotalGames: series.totalGames,
    liveSessionToken: crypto.randomUUID(),
    ...(gameLaunch ? { gameLaunch } : {}),
    matchName:
      `TEST LAB - ${team1.name} vs ${team2.name} - ` +
      `Game ${gameNumber} of ${series.totalGames}`,
    map: mapName || "Mirage",
    hostTimescale,
    teams: [
      {
        id: "team-1",
        databaseTeamId: team1.id,
        name: team1.name,
      },
      {
        id: "team-2",
        databaseTeamId: team2.id,
        name: team2.name,
      },
    ],
    players,
    rounds: [
      {
        number: 1,
        winnerTeamId: "",
        playerStats: createEmptyPlayerStats(players),
      },
    ],
  };

  clearActiveTournamentLink();
  setMatch(testMatch);
  setCurrentRoundIndex(0);
  isFollowingLiveRoundRef.current = true;
  setIsFollowingLiveRound(true);
  setLiveSummaryBackPage("test-lab");
  setPage("live-match");
}

function archiveActiveTestSeries() {
  const activeSeries = testLab?.activeSeries;
  if (!activeSeries) return;

  setTestLab((previous) => ({
    version: 1,
    activeSeries: null,
    seriesHistory: activeSeries.matches?.length
      ? [
          {
            ...activeSeries,
            archivedAt: new Date().toISOString(),
          },
          ...(previous?.seriesHistory || []),
        ].slice(0, 3)
      : previous?.seriesHistory || [],
  }));
}

function clearTestLab() {
  const confirmed = window.confirm(
    "Clear the active test series and all archived Test Lab results? Competitive Match History will not be changed."
  );
  if (!confirmed) return;

  setTestLab({ version: 1, activeSeries: null, seriesHistory: [] });
  localStorage.removeItem("csmtTestLab");
}

function viewTestStats(savedMatch) {
  if (!savedMatch?.match) return;
  setSelectedHistoryMatch({
    ...structuredClone(savedMatch.match),
    completedAt: savedMatch.completedAt,
  });
  setSummaryBackPage("test-lab");
  setPage("history-summary");
}

function resetMatch() {
  const confirmed = window.confirm(
    "Are you sure you want to clear this match?"
  );

  if (confirmed) {
    clearActiveTournamentLink();
    setMatch(createEmptyMatch(matchHistory));
    setCurrentRoundIndex(0);
    isFollowingLiveRoundRef.current = true;
    setIsFollowingLiveRound(true);
    setPage("home");
  }
}

function loadMatch() {
  const savedMatchString = localStorage.getItem(
    "savedCounterStrikeMatch"
  );

  if (!savedMatchString) {
    window.alert("There is no saved match.");
    return;
  }

  const savedMatch = JSON.parse(savedMatchString);
  const savedToken = String(savedMatch?.match?.liveSessionToken || "").trim();
  const isTestMatch = Boolean(savedMatch?.match?.testMode);
  const alreadyCompleted =
    !isTestMatch &&
    ((savedToken && matchHistory.some((item) => String(item?.id || "").trim() === savedToken)) ||
      savedTournamentMapAlreadyRecorded(tournament, savedMatch));

  if (alreadyCompleted) {
    localStorage.removeItem("savedCounterStrikeMatch");
    setHasSavedMatch(false);
    setLastSavedAt("");
    window.alert("That tournament map is already completed, so it cannot be resumed. Start the next map from the tournament bracket instead.");
    return;
  }

  if (isTestMatch) {
    clearActiveTournamentLink();
    setLiveSummaryBackPage("test-lab");
  } else {
    if (activeTournamentMatch) {
      const validation = validateTournamentMatchLink(
        tournament,
        activeTournamentMatch,
        savedMatch.match
      );
      if (!validation.valid) {
        clearActiveTournamentLink();
      }
    }
    setLiveSummaryBackPage("live-match");
  }

  setMatch(savedMatch.match);
  setCurrentRoundIndex(savedMatch.currentRoundIndex || 0);
  isFollowingLiveRoundRef.current = false;
  setIsFollowingLiveRound(false);
  setPage("live-match");
}

async function deleteSavedMatch() {
  const confirmed = window.confirm(
    "Delete your saved match and reset the current match?"
  );

  if (confirmed) {
    // The same match would start again 15 seconds later.
    changeAutoMatches(false, autoMatches ? "Paused because you deleted the match." : "");
    clearActiveTournamentLink();
    localStorage.removeItem(
      "savedCounterStrikeMatch"
    );

    setHasSavedMatch(false);
    setMatch(createEmptyMatch(matchHistory));
    setCurrentRoundIndex(0);
    isFollowingLiveRoundRef.current = true;
    setIsFollowingLiveRound(true);
    setPage("home");

    try {
      await clearBackendLiveMatch();
      window.alert("Saved match deleted.");
    } catch {
      window.alert("The match is closed here, but the server could not be reached. It may open again after a refresh.");
    }
  }
}

function updateTournamentSeriesVeto(seriesId, veto) {
  if (!seriesId || !veto) return;

  setTournament((previousTournament) => {
    if (!previousTournament) return previousTournament;
    const updated = structuredClone(previousTournament);
    let changed = false;

    (updated.groupStage?.groups || []).forEach((group) => {
      (group.matches || []).forEach((series) => {
        if (series.id === seriesId) {
          series.veto = structuredClone(veto);
          changed = true;
        }
      });
    });

    (updated.rounds || []).forEach((round) => {
      (round.matches || []).forEach((series) => {
        if (series.id === seriesId) {
          series.veto = structuredClone(veto);
          changed = true;
        }
      });
    });

    return changed ? updated : previousTournament;
  });

  setSelectedSeries((previousSeries) =>
    previousSeries?.id === seriesId
      ? { ...previousSeries, veto: structuredClone(veto) }
      : previousSeries
  );
}

function startTournamentMatch(refOrRoundIndex, legacyMatchIndex, directToTracker = false, gameLaunch = null) {
  if (!tournament) return;

  const requestedRef =
    typeof refOrRoundIndex === "object"
      ? refOrRoundIndex
      : {
          stageType: "bracket",
          roundIndex: refOrRoundIndex,
          matchIndex: legacyMatchIndex,
        };

  const located = getTournamentSeries(
    tournament,
    requestedRef
  );

  if (!located) {
    window.alert("Tournament series could not be found.");
    return;
  }

  let bracketMatch = located.series;
  const bestOf = bracketMatch.bestOf || 3;

  if (
    !bracketMatch.team1 ||
    !bracketMatch.team2 ||
    bracketMatch.winner ||
    (bracketMatch.games || []).length >= bestOf
  ) {
    return;
  }

  const previousGame =
    bracketMatch.games?.[
      bracketMatch.games.length - 1
    ];

  const previousSavedMatch =
    previousGame
      ? matchHistory.find(
          (savedMatch) =>
            savedMatch.id ===
            previousGame.completedMatchId
        )
      : null;

  let team1Players;
  let team2Players;

  if (previousSavedMatch?.match) {
    team1Players =
      previousSavedMatch.match.players
        .filter(
          (player) =>
            player.teamId === "team-1"
        )
        .map((player) => ({
          id:
            player.masterPlayerId ||
            player.id.replace(
              "team-1-",
              ""
            ),
          name: player.name,
          ...getPlayerIdentityFields(player),
        }));

    team2Players =
      previousSavedMatch.match.players
        .filter(
          (player) =>
            player.teamId === "team-2"
        )
        .map((player) => ({
          id:
            player.masterPlayerId ||
            player.id.replace(
              "team-2-",
              ""
            ),
          name: player.name,
          ...getPlayerIdentityFields(player),
        }));
  } else {
    const lineup1 = tournamentLineup(bracketMatch.team1, playerDatabase, matchHistory, tournament.id);
    const lineup2 = tournamentLineup(bracketMatch.team2, playerDatabase, matchHistory, tournament.id);
    team1Players = lineup1.players;
    team2Players = lineup2.players;

    const shortTeam = [[bracketMatch.team1, team1Players], [bracketMatch.team2, team2Players]]
      .find(([, players]) => players.length > 0 && players.length < ROSTER_SIZE);
    if (shortTeam) {
      window.alert(emptySpotReason(shortTeam[0], playerDatabase));
      return;
    }
    // An old five can include someone who now plays for the opponent.
    const shared = (lineup1.saved || lineup2.saved) &&
      team1Players.find((player) => team2Players.some((other) => other.id === player.id));
    if (shared) {
      window.alert(`${shared.displayName || shared.name} is in both lineups because of a roster move. Fill the empty spot before you play this match.`);
      return;
    }
  }

  if (
    team1Players.length === 0 ||
    team2Players.length === 0
  ) {
    window.alert(
      "One of these teams does not have saved players."
    );
    return;
  }

  const gameNumber =
    (bracketMatch.games || []).length + 1;

  // Runs the veto and picks the sides. Anything already chosen in Preview / Veto stays.
  const veto = prepareSeriesVeto({
    series: { ...bracketMatch, tournamentId: tournament?.id || "", tournamentName: tournament?.name || "" },
    matchHistory,
  });
  bracketMatch = { ...bracketMatch, veto };
  updateTournamentSeriesVeto(bracketMatch.id, veto);

  const sideAssignment = getVetoSideAssignment(bracketMatch.veto, gameNumber);
  const vetoHasMapOrder = Boolean(bracketMatch.veto?.selectedMaps?.length);

  if (vetoHasMapOrder && (!sideAssignment?.ctStartTeamId || !sideAssignment?.tStartTeamId)) {
    setSelectedSeries({ ...structuredClone(bracketMatch), tournamentId: tournament?.id || "", tournamentName: tournament?.name || "" });
    setSeriesDetailsBackPage("tournament");
    setPage("series-details");
    window.alert(
      `Set the starting side for Map ${gameNumber} in Preview / Veto first. ` +
      `Map picks let the opponent choose; the final decider uses a locked 50/50 coin flip.`
    );
    return;
  }

  const newPlayers = [
    ...team1Players.map((player) => ({
      id: `team-1-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      ...getPlayerIdentityFields(player),
      teamId: "team-1",
      adr: 0,
    })),
    ...team2Players.map((player) => ({
      id: `team-2-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      ...getPlayerIdentityFields(player),
      teamId: "team-2",
      adr: 0,
    })),
  ];

  const stageName = located.stageName || "Tournament";

  const newMatch = {
    ...createEmptyMatch(matchHistory),
    // v21.1: create the canonical session before the tournament map ever
    // reaches New Match. This prevents the browser and desktop companion from
    // independently observing two session IDs during the handoff.
    liveSessionToken: crypto.randomUUID(),
    ...(gameLaunch ? { gameLaunch } : {}),
    matchName:
      `${tournament.name} - ` +
      `${stageName} - ` +
      `${bracketMatch.team1.name} vs ` +
      `${bracketMatch.team2.name} - ` +
      `Map ${gameNumber}`,
    map: bracketMatch.veto?.selectedMaps?.[gameNumber - 1] || "",
    tournamentStartingSides: sideAssignment
      ? {
          gameNumber,
          method: sideAssignment.method,
          pickedByTeamId: sideAssignment.pickedByTeamId || null,
          pickedByTeamName: sideAssignment.pickedByTeamName || "",
          chooserTeamId: sideAssignment.chooserTeamId || null,
          chooserTeamName: sideAssignment.chooserTeamName || "",
          ctStartTeamId: sideAssignment.ctStartTeamId,
          ctStartTeamName: sideAssignment.ctStartTeamName,
          ctTrackerTeamId: sideAssignment.ctStartTeamId === bracketMatch.team1.id ? "team-1" : "team-2",
          tStartTeamId: sideAssignment.tStartTeamId,
          tStartTeamName: sideAssignment.tStartTeamName,
          tTrackerTeamId: sideAssignment.tStartTeamId === bracketMatch.team1.id ? "team-1" : "team-2",
          flippedAt: sideAssignment.flippedAt || null,
        }
      : null,
    tournamentContext: {
      stageType: located.stageType,
      stageName,
      roundIndex: located.roundIndex,
      groupIndex: located.groupIndex,
      groupId: located.group?.id,
      matchIndex: located.matchIndex,
      matchId: bracketMatch.id,
      seriesBestOf: bestOf,
      gameNumber,
      bracket: bracketMatch.bracket || located.round?.bracket || "Tournament",
      isChampionship: Boolean(bracketMatch.isChampionship),
      startingSides: sideAssignment
        ? {
            ctStartTeamId: sideAssignment.ctStartTeamId,
            ctStartTeamName: sideAssignment.ctStartTeamName,
            tStartTeamId: sideAssignment.tStartTeamId,
            tStartTeamName: sideAssignment.tStartTeamName,
            method: sideAssignment.method,
          }
        : null,
    },
    teams: [
      {
        id: "team-1",
        databaseTeamId: bracketMatch.team1.id,
        name: bracketMatch.team1.name,
      },
      {
        id: "team-2",
        databaseTeamId: bracketMatch.team2.id,
        name: bracketMatch.team2.name,
      },
    ],
    players: newPlayers,
    rounds: [
      {
        number: 1,
        winnerTeamId: "",
        playerStats:
          createEmptyPlayerStats(newPlayers),
      },
    ],
  };

  setMatch(newMatch);
  setCurrentRoundIndex(0);

  setActiveTournamentMatch({
    stageType: located.stageType,
    stageName,
    roundIndex: located.roundIndex,
    groupIndex: located.groupIndex,
    groupId: located.group?.id,
    matchIndex: located.matchIndex,
    matchId: bracketMatch.id,
    seriesBestOf: bestOf,
    gameNumber,
    bracket: bracketMatch.bracket || located.round?.bracket || "Tournament",
    isChampionship: Boolean(bracketMatch.isChampionship),
    startingSides: sideAssignment
      ? {
          ctStartTeamId: sideAssignment.ctStartTeamId,
          ctStartTeamName: sideAssignment.ctStartTeamName,
          tStartTeamId: sideAssignment.tStartTeamId,
          tStartTeamName: sideAssignment.tStartTeamName,
          method: sideAssignment.method,
        }
      : null,
  });

  setPage(directToTracker ? "live-match" : "new-match");
  return true;
}

function updateTournamentFromMatch(
  winnerName,
  team1Score,
  team2Score,
  completedMatchId,
  mapName
) {
  if (!activeTournamentMatch) {
    return;
  }

  setTournament((previousTournament) => {
    if (!previousTournament) return previousTournament;

    // v18 series use stable match IDs and source-driven bracket routing.
    if (
      previousTournament.version >= 18 ||
      activeTournamentMatch.matchId ||
      activeTournamentMatch.stageType === "group"
    ) {
      return applyCompletedMapToTournament(
        previousTournament,
        activeTournamentMatch,
        {
          winnerName,
          team1Score,
          team2Score,
          completedMatchId,
          mapName,
          team1Name: match.teams?.[0]?.name || "",
          team2Name: match.teams?.[1]?.name || "",
          team1Id: match.teams?.[0]?.databaseTeamId || "",
          team2Id: match.teams?.[1]?.databaseTeamId || "",
          gameNumber:
            activeTournamentMatch.gameNumber,
        }
      );
    }

    // Backwards compatibility for tournaments created before v18.
    const updatedTournament =
      structuredClone(previousTournament);

    const {
      roundIndex,
      matchIndex,
      gameNumber,
    } = activeTournamentMatch;

    const currentSeries =
      updatedTournament.rounds[
        roundIndex
      ].matches[matchIndex];

    const gameAlreadySaved =
      currentSeries.games.some(
        (game) =>
          game.completedMatchId ===
          completedMatchId
      );

    if (gameAlreadySaved) {
      return updatedTournament;
    }

    currentSeries.games.push({
      gameNumber,
      map: mapName,
      team1Score,
      team2Score,
      winner: winnerName,
      completedMatchId,
    });

    if (team1Score > team2Score) {
      currentSeries.team1SeriesWins += 1;
    } else if (team2Score > team1Score) {
      currentSeries.team2SeriesWins += 1;
    }

    const requiredWins = winsNeeded(
      currentSeries.bestOf || 3
    );

    const team1WonSeries =
      currentSeries.team1SeriesWins >=
      requiredWins;

    const team2WonSeries =
      currentSeries.team2SeriesWins >=
      requiredWins;

    if (!team1WonSeries && !team2WonSeries) {
      currentSeries.status = "In Progress";
      return updatedTournament;
    }

    const seriesWinner = team1WonSeries
      ? currentSeries.team1
      : currentSeries.team2;

    currentSeries.winner = seriesWinner;
    currentSeries.status = "Completed";

    const finalRoundIndex =
      updatedTournament.rounds.length - 1;

    if (roundIndex === finalRoundIndex) {
      updatedTournament.champion =
        seriesWinner;
      updatedTournament.status =
        "Completed";
      return updatedTournament;
    }

    const nextMatchIndex =
      Math.floor(matchIndex / 2);

    const nextMatch =
      updatedTournament.rounds[
        roundIndex + 1
      ].matches[nextMatchIndex];

    if (matchIndex % 2 === 0) {
      nextMatch.team1 = seriesWinner;
    } else {
      nextMatch.team2 = seriesWinner;
    }

    updatedTournament.status =
      "In Progress";

    return updatedTournament;
  });
}

function finishMatch() {
  const quality=auditSavedMatch({match});
  if(reusedCompletedLog(match,matchHistory,match.liveSessionToken)){
    quality.valid=false;quality.issues.push('This log already belongs to another saved match.');
  }
  if(!quality.valid && !match.testMode){
    window.alert(`Cannot save this match: ${quality.issues.join(" ")} Re-import the correct match log before ending the match.`);
    return;
  }
  const finishSessionKey =
    String(match.liveSessionToken || "").trim() ||
    [
      match.matchName,
      match.map,
      match.teams?.[0]?.name,
      match.teams?.[1]?.name,
    ].join("|");

  if (
    finishSessionKey &&
    finishedMatchSessionRef.current === finishSessionKey
  ) {
    return;
  }

  // Test Lab matches can never be tournament matches. Tournament matches carry
  // an immutable context inside the live match as well as the UI-level active
  // reference. The embedded copy is the durable fallback if a refresh, restore,
  // or sync race clears the separate activeTournamentMatch state.
  const embeddedTournamentMatch = match?.tournamentContext || null;
  let effectiveTournamentMatch = match.testMode
    ? null
    : activeTournamentMatch || embeddedTournamentMatch;

  if (match.testMode && activeTournamentMatch) {
    clearActiveTournamentLink();
  }

  // v21.3: never finalize a tournament result unless the current teams, map,
  // and expected game number still match the linked bracket series. This is
  // the final guard after the automatic stale-link detachment effect.
  if (effectiveTournamentMatch) {
    const validation = validateTournamentMatchLink(
      tournament,
      effectiveTournamentMatch,
      match
    );

    if (!validation.valid) {
      clearActiveTournamentLink();
      finishedMatchSessionRef.current = "";
      window.alert(
        "This match no longer matches the linked tournament series, so the tournament link was removed. Nothing was saved to the bracket. Press End Match again if you want to save this as a normal match."
      );
      return;
    }
  }

  // Do not mark this session finished until the completed match has actually
  // been persisted. If anything fails while constructing/finalizing a
  // recovered snapshot, the End Match button must remain retryable.
  const currentEloRankings = calculateTeamElo(matchHistory);

  const currentEloByTeam = new Map(
    currentEloRankings.map((team) => [
      team.name.trim().toLowerCase(),
      team.elo,
    ])
  );

  const team1EloBefore =
    currentEloByTeam.get(
      match.teams[0].name.trim().toLowerCase()
    ) ?? 50;

  const team2EloBefore =
    currentEloByTeam.get(
      match.teams[1].name.trim().toLowerCase()
    ) ?? 50;

  const team1Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-1"
  ).length;

  const team2Score = match.rounds.filter(
    (round) => round.winnerTeamId === "team-2"
  ).length;

  let winnerName = "Tie";

  if (team1Score > team2Score) {
    winnerName = match.teams[0].name;
  } else if (team2Score > team1Score) {
    winnerName = match.teams[1].name;
  }

  let winnerElo = null;
  let loserElo = null;

  if (team1Score > team2Score) {
    winnerElo = team1EloBefore;
    loserElo = team2EloBefore;
  } else if (team2Score > team1Score) {
    winnerElo = team2EloBefore;
    loserElo = team1EloBefore;
  }

  const isUpset =
    winnerElo !== null &&
    loserElo !== null &&
    winnerElo < loserElo;

  const eloDifference = isUpset
    ? loserElo - winnerElo
    : 0;

  const upsetLevel = isUpset
    ? getUpsetLevelFromRatings(winnerElo, loserElo)
    : null;

  if (effectiveTournamentMatch && winnerName === "Tie") {
    window.alert("Tournament matches cannot end in a tie.");
    finishedMatchSessionRef.current = "";
    return;
  }

  const mvpName = getMatchMvpName(match);

  const { gameLaunch: _gameLaunch, ...playedMatch } = match;
  const matchWithProfileMetadata = {
    ...playedMatch,
    players:(match.players || []).map(player => {
      const profile=match.botProfileSnapshot?.profiles?.[String(player.name || '').trim().toLowerCase()];
      return profile ? {...player,botTier:profile.tier,botRole:profile.role,botConfigSignature:profile.configSignature} : player;
    }),
  };

  const activeSeriesForCompletedMatch = effectiveTournamentMatch && tournament
    ? getTournamentSeries(tournament, effectiveTournamentMatch)?.series || null
    : null;
  const completedTournamentMatch = effectiveTournamentMatch
    ? {
        ...structuredClone(effectiveTournamentMatch),
        ...(activeSeriesForCompletedMatch?.veto?.selectedMaps?.length
          ? { seriesVeto: structuredClone(activeSeriesForCompletedMatch.veto) }
          : {}),
      }
    : null;

  const completedMatch = {
    tournamentName: effectiveTournamentMatch
      ? tournament?.name || null
      : null,
    tournamentId: effectiveTournamentMatch
      ? tournament?.id || null
      : null,
    id: String(match.liveSessionToken || "").trim() || crypto.randomUUID(),
    matchName: match.matchName,
    map: match.map,
    team1Name: match.teams[0].name,
    team2Name: match.teams[1].name,
    team1Score,
    team2Score,
    winnerName,
    mvpName,
    completedAt: new Date().toLocaleString(),
    team1EloBefore,
    team2EloBefore,
    isUpset,
    upsetLevel,
    eloDifference,
    tournamentRound: effectiveTournamentMatch
      ? effectiveTournamentMatch.stageName ||
        tournament?.rounds?.[effectiveTournamentMatch.roundIndex]?.name ||
        null
      : null,
    seriesBestOf: effectiveTournamentMatch
      ? effectiveTournamentMatch.seriesBestOf || 3
      : null,
    tournamentMatch: completedTournamentMatch,
    testMode: Boolean(match.testMode),
    ratingProtected: Boolean(match.testMode),
    testSeriesId: match.testMode ? match.testSeriesId || null : null,
    testGameNumber: match.testMode ? Number(match.testGameNumber) || 1 : null,
    testTotalGames: match.testMode ? Number(match.testTotalGames) || 1 : null,
    botProfileRevision: match.botProfileSnapshot ? {
      id:match.botProfileSnapshot.revisionId || null,
      fileName:match.botProfileSnapshot.fileName || 'botprofile.db',
      activatedAt:match.botProfileSnapshot.recordedAt || null,
      calibrationScope:'player',
    } : null,
    match: structuredClone(matchWithProfileMetadata),
  };

  if (match.testMode) {
    const existingSeries =
      testLab?.activeSeries?.id === match.testSeriesId
        ? testLab.activeSeries
        : null;

    const baseSeries = existingSeries || {
      id: match.testSeriesId || crypto.randomUUID(),
      team1Id: match.teams?.[0]?.databaseTeamId || null,
      team1Name: match.teams?.[0]?.name || "Team 1",
      team2Id: match.teams?.[1]?.databaseTeamId || null,
      team2Name: match.teams?.[1]?.name || "Team 2",
      totalGames: Number(match.testTotalGames) || Number(match.testGameNumber) || 1,
      createdAt: new Date().toISOString(),
      matches: [],
    };

    const alreadySaved = (baseSeries.matches || []).some(
      (savedMatch) => savedMatch.id === completedMatch.id
    );
    const nextMatches = alreadySaved
      ? baseSeries.matches || []
      : [...(baseSeries.matches || []), completedMatch];

    const updatedTestLab = {
      version: 1,
      activeSeries: {
        ...baseSeries,
        matches: nextMatches,
        updatedAt: new Date().toISOString(),
      },
      seriesHistory: testLab?.seriesHistory || [],
    };

    setTestLab(updatedTestLab);
    safeLocalStorageSet("csmtTestLab", JSON.stringify(updatedTestLab));

    // Test results are intentionally excluded from Match History, Team Elo,
    // map ratings, records, career stats, news, and tournament calculations.
    void backendSync.syncBackupNow?.(
      createSyncBackup({
        currentMatch: null,
        matchHistory,
        teamDatabase,
        playerDatabase,
        tournament,
        tournamentHistory,
        activeTournamentMatch: null,
        testLab: updatedTestLab,
        seasonStore,
        botProfileStore,
        powerRankingSnapshots,
      })
    );

    localStorage.removeItem("savedCounterStrikeMatch");
    setHasSavedMatch(false);
    setLastSavedAt("");
    finishedMatchSessionRef.current = finishSessionKey;
    clearActiveTournamentLink();

    void backendSync.completeLiveSession?.();

    setLiveSummaryBackPage("test-lab");
    setPage("summary");
    return;
  }

  const updatedMatchHistory = [
    completedMatch,
    ...matchHistory,
  ];

  // Persist Match History and the bracket mutation as one coherent snapshot.
  // v26.5.2 fixes a race where the durable backup could contain the completed
  // match while still containing the pre-map tournament bracket. That made later
  // maps look like normal matches and left the series stuck In Progress.
  safeLocalStorageSet(
    "counterStrikeMatchHistory",
    JSON.stringify(updatedMatchHistory)
  );
  setMatchHistory(updatedMatchHistory);

  let tournamentAfterCompletion = tournament;
  if (effectiveTournamentMatch && tournament) {
    tournamentAfterCompletion = applyCompletedMapToTournament(
      tournament,
      effectiveTournamentMatch,
      {
        winnerName,
        team1Score,
        team2Score,
        completedMatchId: completedMatch.id,
        mapName: match.map,
        team1Name: match.teams?.[0]?.name || "",
        team2Name: match.teams?.[1]?.name || "",
        team1Id: match.teams?.[0]?.databaseTeamId || "",
        team2Id: match.teams?.[1]?.databaseTeamId || "",
        gameNumber: effectiveTournamentMatch.gameNumber,
      }
    );
    setTournament(tournamentAfterCompletion);
    setSelectedSeries((previousSeries) => {
      if (!previousSeries || String(previousSeries.id || "") !== String(effectiveTournamentMatch.matchId || "")) {
        return previousSeries;
      }
      const refreshed = locateActiveTournamentSeries(tournamentAfterCompletion, previousSeries.id)?.series;
      return refreshed
        ? {
            ...previousSeries,
            ...structuredClone(refreshed),
            tournamentId: tournamentAfterCompletion.id || previousSeries.tournamentId || "",
            tournamentName: tournamentAfterCompletion.name || previousSeries.tournamentName || "",
          }
        : previousSeries;
    });
    safeLocalStorageSet(
      "counterStrikeTournament",
      JSON.stringify(tournamentAfterCompletion)
    );
  }

  // A completed match should not remain the durable current-match snapshot.
  // The exact bracket state produced by this map is included in the same backup.
  void backendSync.syncBackupNow?.(
    createSyncBackup({
      currentMatch: null,
      matchHistory: updatedMatchHistory,
      teamDatabase,
      playerDatabase,
      tournament: tournamentAfterCompletion,
      tournamentHistory,
      activeTournamentMatch: effectiveTournamentMatch,
      testLab,
      seasonStore,
      botProfileStore,
      powerRankingSnapshots,
    })
  );

  // Completed matches must never remain resumable.
  localStorage.removeItem("savedCounterStrikeMatch");
  setHasSavedMatch(false);
  setLastSavedAt("");

  finishedMatchSessionRef.current = finishSessionKey;

  void backendSync.completeLiveSession?.();

  setLiveSummaryBackPage(
    effectiveTournamentMatch ? "tournament" : "live-match"
  );
  setPage("summary");
}

async function recoverSeriesMapFromLog(series, game, file) {
  if (!file) {
    throw new Error("Choose a CS:GO .log file first.");
  }

  if (!tournament || !series?.id) {
    throw new Error("This recovery tool is only available for the active tournament.");
  }

  let tournamentRef = null;

  for (const group of tournament.groupStage?.groups || []) {
    const located = getTournamentSeries(tournament, {
      stageType: "group",
      groupId: group.id,
      matchId: series.id,
    });
    if (located) {
      tournamentRef = located;
      break;
    }
  }

  if (!tournamentRef) {
    tournamentRef = getTournamentSeries(tournament, {
      matchId: series.id,
    });
  }

  if (!tournamentRef) {
    throw new Error("The selected tournament series could not be found in the active bracket.");
  }

  const logText = await file.text();
  const result = reconstructTournamentMapFromLog({
    logText,
    fileName: file.name,
    selectedSeries: series,
    game,
    tournament,
    matchHistory,
    playerDatabase,
    tournamentRef,
  });

  if (result.alreadyRecovered) {
    return {
      alreadyRecovered: true,
      completedMatch: result.completedMatch,
      roundsCompleted: result.completedMatch?.match?.logTracking?.roundsCompleted || 0,
    };
  }

  const completedMatch = result.completedMatch;
  const updatedMatchHistory = [
    completedMatch,
    ...matchHistory.filter(
      (savedMatch) => String(savedMatch?.id || "") !== String(completedMatch.id)
    ),
  ];

  let nextTournament = tournament;
  if (!String(game.completedMatchId || "").trim()) {
    nextTournament = structuredClone(tournament);
    let nextRef = null;

    for (const group of nextTournament.groupStage?.groups || []) {
      const located = getTournamentSeries(nextTournament, {
        stageType: "group",
        groupId: group.id,
        matchId: series.id,
      });
      if (located) {
        nextRef = located;
        break;
      }
    }

    if (!nextRef) {
      nextRef = getTournamentSeries(nextTournament, { matchId: series.id });
    }

    const targetGame = nextRef?.series?.games?.find(
      (candidate) => Number(candidate.gameNumber) === Number(game.gameNumber)
    );
    if (targetGame) {
      targetGame.completedMatchId = completedMatch.id;
      setTournament(nextTournament);
      setSelectedSeries((previousSeries) => {
        if (!previousSeries || previousSeries.id !== series.id) return previousSeries;
        return {
          ...previousSeries,
          games: (previousSeries.games || []).map((candidate) =>
            Number(candidate.gameNumber) === Number(game.gameNumber)
              ? { ...candidate, completedMatchId: completedMatch.id }
              : candidate
          ),
        };
      });
    }
  }

  safeLocalStorageSet(
    "counterStrikeMatchHistory",
    JSON.stringify(updatedMatchHistory)
  );
  setMatchHistory(updatedMatchHistory);

  const recoveryBackup = createSyncBackup({
    currentMatch: hasSavedMatch
      ? {
          match,
          currentRoundIndex,
          savedAt: lastSavedAt,
        }
      : null,
    matchHistory: updatedMatchHistory,
    teamDatabase,
    playerDatabase,
    tournament: nextTournament,
    tournamentHistory,
    activeTournamentMatch,
    testLab,
    seasonStore,
    botProfileStore,
    powerRankingSnapshots,
  });

  const syncResult = await backendSync.syncBackupNow?.(recoveryBackup);
  if (syncResult === false) {
    throw new Error("The match was rebuilt locally, but Railway did not confirm the save. Try the recovery again once the connection is stable.");
  }

  return {
    alreadyRecovered: false,
    completedMatch,
    roundsCompleted: result.snapshot?.roundsCompleted || 0,
    matchedPlayers: result.snapshot?.diagnostics?.matchedPlayers || 0,
  };
}


function locateActiveTournamentSeries(inputTournament, seriesId) {
  if (!inputTournament || !seriesId) return null;
  for (const group of inputTournament.groupStage?.groups || []) {
    const located = getTournamentSeries(inputTournament, {
      stageType: "group",
      groupId: group.id,
      matchId: seriesId,
    });
    if (located) return located;
  }
  return getTournamentSeries(inputTournament, { matchId: seriesId });
}

function hydrateSeriesFromTournamentSources(series) {
  if (!series?.id) return structuredClone(series);

  const requestedTournamentId = String(series.tournamentId || "").trim();
  const sources = [
    tournament,
    ...(tournamentHistory || []),
  ].filter(Boolean);
  const orderedSources = requestedTournamentId
    ? [
        ...sources.filter((candidate) => String(candidate?.id || "").trim() === requestedTournamentId),
        ...sources.filter((candidate) => String(candidate?.id || "").trim() !== requestedTournamentId),
      ]
    : sources;

  for (const candidateTournament of orderedSources) {
    if (requestedTournamentId && String(candidateTournament?.id || "").trim() !== requestedTournamentId) continue;
    const located = locateActiveTournamentSeries(candidateTournament, series.id);
    if (!located?.series) continue;

    const authoritative = structuredClone(located.series);
    return {
      ...structuredClone(series),
      ...authoritative,
      tournamentId: candidateTournament.id || series.tournamentId || "",
      tournamentName: candidateTournament.name || series.tournamentName || "",
      roundName: series.roundName || located.stageName || "",
      matchNumber: series.matchNumber,
      sourceRef: series.sourceRef,
    };
  }

  return structuredClone(series);
}

function recalculateSeriesAfterGameEdit(series) {
  const games = series.games || [];
  let team1Wins = 0;
  let team2Wins = 0;
  games.forEach((savedGame) => {
    if (Number(savedGame.team1Score) > Number(savedGame.team2Score)) team1Wins += 1;
    else if (Number(savedGame.team2Score) > Number(savedGame.team1Score)) team2Wins += 1;
  });

  series.team1SeriesWins = team1Wins;
  series.team2SeriesWins = team2Wins;
  const requiredWins = winsNeeded(series.bestOf || 3);
  if (team1Wins >= requiredWins) {
    series.winner = series.team1;
    series.status = "Completed";
  } else if (team2Wins >= requiredWins) {
    series.winner = series.team2;
    series.status = "Completed";
  } else {
    series.winner = null;
    series.status = games.length > 0 ? "In Progress" : "Pending";
  }
}

function hasPlayedGslDependentMatch(tournamentRef) {
  if (tournamentRef?.stageType !== "group") return false;
  // Every result of a Swiss round decides who meets whom in the next.
  const swissRound = tournamentRef.series?.swissRound;
  if (swissRound) return swissRoundStarted((tournamentRef.group.matches || []).filter((match) => match.swissRound > swissRound));
  if (tournamentRef.group?.format !== "GSL") return false;
  const sourceId = tournamentRef.series?.id;
  return (tournamentRef.group.matches || []).some((match) =>
    (match.team1Source?.matchId === sourceId || match.team2Source?.matchId === sourceId) &&
    ((match.games || []).length > 0 || match.status === "Completed")
  );
}

async function reconnectSavedTournamentMatch(series, savedMatch) {
  if (!tournament || !series?.id) throw new Error("Reconnect is only available for the active tournament.");
  if (!savedMatch?.id) throw new Error("The saved match could not be identified.");

  let nextTournament = structuredClone(tournament);
  const nextRef = locateActiveTournamentSeries(nextTournament, series.id);
  if (!nextRef?.series) throw new Error("The selected tournament series could not be found.");

  const normalize = (value) => String(value || "").trim().toLowerCase();
  const team1Name = nextRef.series.team1?.name || "";
  const team2Name = nextRef.series.team2?.name || "";
  const savedTeam1 = savedMatch.team1Name || savedMatch.match?.teams?.[0]?.name || "";
  const savedTeam2 = savedMatch.team2Name || savedMatch.match?.teams?.[1]?.name || "";
  const direct = normalize(savedTeam1) === normalize(team1Name) && normalize(savedTeam2) === normalize(team2Name);
  const reverse = normalize(savedTeam1) === normalize(team2Name) && normalize(savedTeam2) === normalize(team1Name);
  if (!direct && !reverse) throw new Error("That saved match does not belong to these two teams.");

  if ((nextRef.series.games || []).some((game) => String(game.completedMatchId || "") === String(savedMatch.id))) {
    throw new Error("That match is already attached to this series.");
  }

  const embeddedRounds = Array.isArray(savedMatch.match?.rounds) ? savedMatch.match.rounds : [];
  const embedded1 = embeddedRounds.filter((round) => round?.winnerTeamId === "team-1").length;
  const embedded2 = embeddedRounds.filter((round) => round?.winnerTeamId === "team-2").length;
  const raw1 = Number.isFinite(Number(savedMatch.team1Score)) ? Number(savedMatch.team1Score) : embedded1;
  const raw2 = Number.isFinite(Number(savedMatch.team2Score)) ? Number(savedMatch.team2Score) : embedded2;
  const team1Score = direct ? raw1 : raw2;
  const team2Score = direct ? raw2 : raw1;
  if (team1Score === team2Score) throw new Error("The saved match does not contain a completed winner.");

  const nameGameMatch = String(savedMatch.matchName || savedMatch.match?.matchName || "")
    .match(/\bMap\s+(\d+)\b/i);
  const nameGameNumber = Number(nameGameMatch?.[1]);
  const requestedGameNumber = Number(
    savedMatch.tournamentMatch?.gameNumber ||
    savedMatch.match?.tournamentContext?.gameNumber ||
    nameGameNumber
  );
  const usedNumbers = new Set((nextRef.series.games || []).map((game) => Number(game.gameNumber)));
  let gameNumber = Number.isFinite(requestedGameNumber) && requestedGameNumber > 0 ? requestedGameNumber : (nextRef.series.games || []).length + 1;
  if (usedNumbers.has(gameNumber)) gameNumber = Math.max(0, ...usedNumbers) + 1;

  const recoveredGame = {
    gameNumber,
    map: savedMatch.map || savedMatch.match?.map || "Unknown Map",
    team1Score,
    team2Score,
    winner: team1Score > team2Score ? team1Name : team2Name,
    completedMatchId: savedMatch.id,
  };
  nextRef.series.games = [...(nextRef.series.games || []), recoveredGame].sort((a, b) => Number(a.gameNumber) - Number(b.gameNumber));
  recalculateSeriesAfterGameEdit(nextRef.series);
  nextTournament = resolveTournamentParticipants(nextTournament);

  setTournament(nextTournament);
  setSelectedSeries({ ...structuredClone(locateActiveTournamentSeries(nextTournament, series.id)?.series || nextRef.series), tournamentId: nextTournament?.id || "", tournamentName: nextTournament?.name || "" });

  const repairBackup = createSyncBackup({
    currentMatch: hasSavedMatch ? { match, currentRoundIndex, savedAt: lastSavedAt } : null,
    matchHistory,
    teamDatabase,
    playerDatabase,
    tournament: nextTournament,
    tournamentHistory,
    activeTournamentMatch: null,
    testLab,
    seasonStore,
    botProfileStore,
    powerRankingSnapshots,
  });
  const syncResult = await backendSync.syncBackupNow?.(repairBackup);
  if (syncResult === false) {
    throw new Error("The match was reattached locally, but Railway did not confirm the save. Try again once the connection is stable.");
  }
  setActiveTournamentMatch(null);
  return { game: recoveredGame };
}

async function repairSeriesMapFromLog(series, game, file) {
  if (!file) throw new Error("Choose the full CS:GO .log file first.");
  if (!tournament || !series?.id) throw new Error("Repair is only available for the active tournament.");

  const tournamentRef = locateActiveTournamentSeries(tournament, series.id);
  if (!tournamentRef) throw new Error("The selected tournament series could not be found.");
  const originalSavedMatch = resolveSeriesGameMatch(matchHistory, series, game);
  if (!originalSavedMatch) throw new Error("No saved match exists for this map. Use Recover Stats From Log instead.");

  const logText = await file.text();
  const historyWithoutOriginal = matchHistory.filter(
    (savedMatch) => String(savedMatch?.id || "") !== String(originalSavedMatch.id)
  );
  const result = reconstructTournamentMapFromLog({
    logText,
    fileName: file.name,
    selectedSeries: series,
    game,
    tournament,
    matchHistory: historyWithoutOriginal,
    playerDatabase,
    tournamentRef,
    allowReplace: true,
  });

  const completedMatch = result.completedMatch;
  if (!completedMatch || completedMatch.winnerName === "Tie") {
    throw new Error("The selected log did not produce a completed winner.");
  }

  const oldWinner = String(game.winner || "").trim().toLowerCase();
  const newWinner = String(completedMatch.winnerName || "").trim().toLowerCase();
  if ((tournamentRef.stageType !== "group" || hasPlayedGslDependentMatch(tournamentRef)) && oldWinner && oldWinner !== newWinner) {
    throw new Error("This repair changes the winner of a bracket series or a GSL series after a dependent match has started. Void/replay the later match first.");
  }

  let nextTournament = structuredClone(tournament);
  const nextRef = locateActiveTournamentSeries(nextTournament, series.id);
  const targetGame = nextRef?.series?.games?.find(
    (candidate) => Number(candidate.gameNumber) === Number(game.gameNumber)
  );
  if (!targetGame) throw new Error("The tournament game could not be updated.");

  targetGame.map = completedMatch.map || targetGame.map;
  targetGame.team1Score = completedMatch.team1Score;
  targetGame.team2Score = completedMatch.team2Score;
  targetGame.winner = completedMatch.winnerName;
  targetGame.completedMatchId = originalSavedMatch.id;
  completedMatch.id = originalSavedMatch.id;
  recalculateSeriesAfterGameEdit(nextRef.series);
  nextTournament = resolveTournamentParticipants(nextTournament);

  const updatedMatchHistory = [
    completedMatch,
    ...historyWithoutOriginal,
  ];

  setTournament(nextTournament);
  setSelectedSeries({ ...structuredClone(locateActiveTournamentSeries(nextTournament, series.id)?.series || nextRef.series), tournamentId: nextTournament?.id || "", tournamentName: nextTournament?.name || "" });
  setMatchHistory(updatedMatchHistory);
  safeLocalStorageSet("counterStrikeMatchHistory", JSON.stringify(updatedMatchHistory));

  const repairBackup = createSyncBackup({
    currentMatch: hasSavedMatch ? { match, currentRoundIndex, savedAt: lastSavedAt } : null,
    matchHistory: updatedMatchHistory,
    teamDatabase,
    playerDatabase,
    tournament: nextTournament,
    tournamentHistory,
    activeTournamentMatch,
    testLab,
    seasonStore,
    botProfileStore,
    powerRankingSnapshots,
  });
  const syncResult = await backendSync.syncBackupNow?.(repairBackup);
  if (syncResult === false) {
    throw new Error("The repair was applied locally, but Railway did not confirm the save. Try again once the connection is stable.");
  }

  return {
    completedMatch,
    roundsCompleted: result.snapshot?.roundsCompleted || completedMatch.match?.logTracking?.roundsCompleted || 0,
    matchedPlayers: result.snapshot?.diagnostics?.matchedPlayers || 10,
  };
}

async function voidGroupSeriesMapForReplay(series, game) {
  if (!tournament || !series?.id) throw new Error("Void/replay is only available for the active tournament.");
  const tournamentRef = locateActiveTournamentSeries(tournament, series.id);
  if (!tournamentRef) throw new Error("The selected tournament series could not be found.");
  if (tournamentRef.stageType !== "group") {
    throw new Error("Automatic void/replay is currently limited to group-stage matches so later bracket routing cannot be corrupted.");
  }
  if (hasPlayedGslDependentMatch(tournamentRef)) {
    throw new Error("A later match in this stage already depends on this result. Void/replay the later match first.");
  }

  const originalSavedMatch = resolveSeriesGameMatch(matchHistory, series, game);
  if (!originalSavedMatch) throw new Error("No saved match exists for this map.");

  let nextTournament = structuredClone(tournament);
  const nextRef = locateActiveTournamentSeries(nextTournament, series.id);
  nextRef.series.games = (nextRef.series.games || []).filter(
    (candidate) => Number(candidate.gameNumber) !== Number(game.gameNumber)
  );
  recalculateSeriesAfterGameEdit(nextRef.series);
  nextTournament = resolveTournamentParticipants(nextTournament);

  const updatedMatchHistory = matchHistory.filter(
    (savedMatch) => String(savedMatch?.id || "") !== String(originalSavedMatch.id)
  );

  setTournament(nextTournament);
  setSelectedSeries({ ...structuredClone(locateActiveTournamentSeries(nextTournament, series.id)?.series || nextRef.series), tournamentId: nextTournament?.id || "", tournamentName: nextTournament?.name || "" });
  setMatchHistory(updatedMatchHistory);
  setActiveTournamentMatch(null);
  safeLocalStorageSet("counterStrikeMatchHistory", JSON.stringify(updatedMatchHistory));

  const repairBackup = createSyncBackup({
    currentMatch: hasSavedMatch ? { match, currentRoundIndex, savedAt: lastSavedAt } : null,
    matchHistory: updatedMatchHistory,
    teamDatabase,
    playerDatabase,
    tournament: nextTournament,
    tournamentHistory,
    activeTournamentMatch: null,
    testLab,
    seasonStore,
    botProfileStore,
    powerRankingSnapshots,
  });
  const syncResult = await backendSync.syncBackupNow?.(repairBackup);
  if (syncResult === false) {
    throw new Error("The match was voided locally, but Railway did not confirm the save.");
  }

  return { removedMatchId: originalSavedMatch.id };
}

async function viewHistoryStats(savedMatch) {
  let resolved = savedMatch;

  if (hostedBootstrap && savedMatch?.id && (savedMatch?._archiveCompact || savedMatch?.match?.archiveCompact)) {
    try {
      const full = await getBackendItem("matches", savedMatch.id);
      if (full?.match) resolved = full;
    } catch (error) {
      console.warn("[CSMT] Could not load full archived match detail; using compact history data.", error);
    }
  }

  setSelectedHistoryMatch({
    ...(resolved.match || resolved),
    completedAt: resolved.completedAt,
  });

  setSummaryBackPage("match-history");
  setPage("history-summary");
}

function viewHistorySeries(series) {
  setSelectedSeries(hydrateSeriesFromTournamentSources(series));
  setSeriesDetailsBackPage("match-history");
  setPage("series-details");
}

function returnToTournament() {
  setActiveTournamentMatch(null);
  setMatch(createEmptyMatch(matchHistory));
  setCurrentRoundIndex(0);
  setPage("tournament");
}

function resetTournament() {
  setTournament(null);
  setActiveTournamentMatch(null);
  setMatch(createEmptyMatch(matchHistory));
  setCurrentRoundIndex(0);
}

function viewTournamentReplay(
  savedTournament
) {
  setSelectedTournament(
    structuredClone(savedTournament)
  );

  setTournamentReplayBackPage(
    "tournament-history"
  );

  setPage("tournament-replay");
}

function viewTournamentStats(savedTournament) {
  setTournamentStatsTournament(structuredClone(savedTournament));
  setTournamentStatsBackPage("tournament-history");
  setPage("tournament-stats");
}

  const activeAdminPage = adminNavigationPage(page);
  const openPage = (target) => { setMenuOpen(false); setPage(target); window.scrollTo(0, 0); };
  const adminOnly = ADMIN_ONLY_PAGES.has(page) || (page === "tournament" && !tournament);
  const directory = useMemo(() => buildSiteDirectory({ matchHistory, teamDatabase, playerDatabase, tournament, tournamentHistory, seasonStore }),
    [matchHistory, teamDatabase, playerDatabase, tournament, tournamentHistory, seasonStore]);
  const backFrom = { "player-profile": "leaderboard", "team-profile": "team-leaderboard", "history-summary": "match-history", "tournament-replay": "tournament-history" }[page] || page;
  const siteLinks = {
    pattern: directory?.pattern,
    resolve(type, value) {
      const item = directory?.find(type, value);
      if (!item) return null;
      const live = type === "event" && item.id === tournament?.id;
      if (type === "team") return { item, href: routePath("team-profile", { teamName: item }) };
      if (type === "player") return { item, href: routePath("player-profile", { playerName: item }) };
      if (type === "match") return { item, href: routePath("history-summary", { historyMatch: item }) };
      if (item.upcoming) return { item, href: routePath("upcoming-event", { tournament: item }) };
      return { item, live, href: live ? "/tournament" : routePath("tournament-replay", { tournament: item }) };
    },
    async open(type, { item, live }) {
      if (type === "team") { setSelectedTeamName(item); setTeamProfileBackPage(backFrom); openPage("team-profile"); }
      else if (type === "player") { setSelectedPlayerName(item); setPlayerProfileBackPage(backFrom); openPage("player-profile"); }
      else if (type === "match") { await viewHistoryStats(item); setSummaryBackPage(backFrom); }
      else if (item.upcoming) openPage("seasons");
      else if (live) openPage("tournament");
      else { setSelectedTournament(structuredClone(item)); setTournamentReplayBackPage(backFrom); openPage("tournament-replay"); }
    },
  };

  // Automatic matches: after a result is saved, the next series starts in the game.
  const nextSeries = autoMatches ? nextPlayableSeries(tournament) : null;
  const matchOpen = hasSavedMatch || page === "live-match" || page === "new-match";
  const changeAutoMatches = (on, message = "") => {
    // Only for this tab, so opening Admin another day never starts a match.
    sessionStorage.setItem("csmtAutomaticMatches", on ? "on" : "off");
    setAutoMatches(on);
    setAutoMatchesMessage(message);
  };
  const startAutomaticMatch = () => {
    if (!startTournamentMatch(nextSeries.ref, undefined, true, createGameLaunch())) {
      changeAutoMatches(false, `${nextSeries.series.team1.name} vs ${nextSeries.series.team2.name} could not start, so automatic matches are paused.`);
    }
  };

  return (
    <main className="app public-portal-app admin-app-v24">
      {nextSeries && !matchOpen && <NextMatchCountdown next={nextSeries} ready={backendSync.status.state === "synced"} onStart={startAutomaticMatch} onPause={(problem) => changeAutoMatches(false, problem)} />}
      <SyncWarning status={backendSync.status} enabled={backendSync.enabled} />
      <nav className="site-nav" aria-label="Admin navigation">
        <button className="site-mark" type="button" onClick={() => openPage("home")}>CS <b>Legacy</b> <span>Admin</span></button>
        <SiteSearch key={page} teams={teamDatabase} players={playerDatabase}
          onTeam={(name) => { setSelectedTeamName(name); setTeamProfileBackPage(backFrom); openPage("team-profile"); }}
          onPlayer={(name) => { setSelectedPlayerName(name); setPlayerProfileBackPage(backFrom); openPage("player-profile"); }} />
        <button className="site-menu" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? "Close" : "Menu"}</button>
        <div className={`site-links admin-links ${menuOpen ? "open" : ""}`}>
          {ADMIN_NAV_SECTIONS.map((section) => (
            <details key={section.label} className={section.items.some(([target]) => target === activeAdminPage) ? "has-active" : ""} open={menuOpen || undefined}
              onToggle={(event) => { if (event.currentTarget.open && !menuOpen) event.currentTarget.parentElement.querySelectorAll("details[open]").forEach((other) => { if (other !== event.currentTarget) other.open = false; }); }}
              onBlur={(event) => { if (!menuOpen && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
              <summary>{section.label}</summary>
              <div>{section.items.map(([target, label]) => (
                <button className={activeAdminPage === target ? "active" : ""} type="button" key={target} aria-current={page === target ? "page" : undefined}
                  onClick={(event) => { event.currentTarget.closest("details").open = false; openPage(target); }}>{label}</button>
              ))}</div>
            </details>
          ))}
          <button className="site-theme" type="button" onClick={switchTheme}>{nextTheme === "light" ? "Light mode" : "Dark mode"}</button>
          <a href="/" target="_blank" rel="noreferrer">Public site</a>
          {onSignOut && <button type="button" onClick={onSignOut}>Sign out</button>}
        </div>
      </nav>

      <SiteLinksContext.Provider value={siteLinks}>
      <div className={page === "home" ? "site-wide" : adminOnly ? "admin-workspace-v24" : "public-portal-content-v17"}>
<MatchDataRecovery issues={hostedData?.dataQualityIssues || []} />
{page === "home" && <>
  <HomePage
    setPage={openPage}
    hasSavedMatch={hasSavedMatch}
    loadMatch={loadMatch}
    onStartNewMatch={startStandardMatchSetup}
    tournament={tournament}
    seasonStore={seasonStore}
    backendSync={backendSync}
  />
  <PublicHomePage
    matchHistory={matchHistory}
    tournamentHistory={tournamentHistory}
    seasonStore={seasonStore}
    powerRankingSnapshots={powerRankingSnapshots}
    setPage={openPage}
    setSelectedPlayerName={setSelectedPlayerName}
    setSelectedTeamName={setSelectedTeamName}
    setSelectedHistoryMatch={(saved) => { setSelectedHistoryMatch(saved); viewHistoryStats(saved).then(() => setSummaryBackPage("home")); }}
    openSeries={(series) => { viewHistorySeries(series); setSeriesDetailsBackPage("home"); }}
    openTop20={() => window.open("/top-20", "_blank", "noopener")}
    openWrapped={() => window.open("/wrapped", "_blank", "noopener")}
  />
</>}

{page === "new-match" && (
  <NewMatchPage
    match={match}
    setMatch={setMatch}
    setPage={setPage}
    updatePlayerName={
      updatePlayerName
    }
    updateTeamName={updateTeamName}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    loadTeamIntoMatch={
      loadTeamIntoMatch
    }
  />
)}
{page === "live-match" && (
  <LiveMatchPage
    match={match}
    setPage={setPage}
    currentRound={currentRound}
    currentRoundIndex={currentRoundIndex}
    goToPreviousRound={goToPreviousRound}
    goToNextRound={goToNextRound}
    goToLiveRound={goToLiveRound}
    isFollowingLiveRound={isFollowingLiveRound}
    updatePlayerRoundStat={updatePlayerRoundStat}
    updateRoundWinner={updateRoundWinner}
    loadMatch={loadMatch}
    deleteSavedMatch={deleteSavedMatch}
    lastSavedAt={lastSavedAt}
    finishMatch={finishMatch}
    openStats={() => {
      setLiveSummaryBackPage(match.testMode ? "test-lab" : "live-match");
      setPage("summary");
    }}
    deleteCurrentRound={deleteCurrentRound}
    applyCsgoLogSnapshot={applyCsgoLogSnapshot}
    matchHistory={matchHistory}
    onLaunchInGame={() => setMatch((previous) => ({ ...previous, gameLaunch: createGameLaunch(previous.gameLaunch?.teamOneSide) }))}
    backendSync={backendSync}
  />
)}

{page === "summary" && (
<SummaryPage
  match={match}
  setMatch={setMatch}
  setPage={setPage}
  readOnly={false}
  resultSaved={Boolean(match.liveSessionToken) && matchHistory.some((saved) => String(saved.id) === String(match.liveSessionToken))}
  updatePlayerAdr={updatePlayerAdr}
  resetMatch={resetMatch}
  backPage={liveSummaryBackPage}
  playerProfileBackPage="summary"
  setSelectedPlayerName={setSelectedPlayerName}
  setPlayerProfileBackPage={setPlayerProfileBackPage}
  setSelectedTeamName={setSelectedTeamName}
  setTeamProfileBackPage={setTeamProfileBackPage}
  teamProfileBackPage="summary"
  returnToTournament={returnToTournament}
  matchHistory={matchHistory}
  teamDatabase={teamDatabase}
  playerDatabase={playerDatabase}
  botProfileStore={botProfileStore}
  seasonStore={seasonStore}
  tournamentHistory={tournamentHistory}
/>
)}

{page === "match-history" && (
  <MatchHistoryPage
    matchHistory={matchHistory}
    setPage={setPage}
    deleteHistoryMatch={deleteHistoryMatch}
    clearMatchHistory={clearMatchHistory}
    viewHistoryStats={viewHistoryStats}
    viewHistorySeries={viewHistorySeries}
    toggleMatchFavorite={toggleMatchFavorite}
    updateMatchNotes={updateMatchNotes}
  />
)}

{page === "history-summary" &&
  selectedHistoryMatch && (
<SummaryPage
  match={
  selectedHistoryMatch.match ||
  selectedHistoryMatch}
  setMatch={setSelectedHistoryMatch}
  setPage={setPage}
  readOnly={true}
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
botProfileStore={botProfileStore}
seasonStore={seasonStore}
tournamentHistory={tournamentHistory}
/>
  )}

{page === "leaderboard" && (
  <PlayerLeaderboardPage
    matchHistory={matchHistory}
    playerDatabase={playerDatabase}
    setPage={setPage}
    setSelectedPlayerName={setSelectedPlayerName}
    setPlayerProfileBackPage={setPlayerProfileBackPage}
    seasonStore={seasonStore}
    tournamentHistory={tournamentHistory}
  />
)}

{page === "player-profile" && (
<PlayerProfilePage
  playerName={selectedPlayerName}
  playerDatabase={playerDatabase}
  matchHistory={matchHistory}
  tournamentHistory={
    tournamentHistory
  }
  seasonStore={seasonStore}
  powerRankingSnapshots={powerRankingSnapshots}
  setPage={setPage}
  setSelectedHistoryMatch={
    setSelectedHistoryMatch
  }
  setSummaryBackPage={
    setSummaryBackPage
  }
  backPage={
    playerProfileBackPage
  }
  setSelectedTeamName={
    setSelectedTeamName
  }
  setTeamProfileBackPage={
    setTeamProfileBackPage
  }
  setSelectedPlayerName={setSelectedPlayerName}
/>
)}

{page === "team-leaderboard" && (
  <TeamLeaderboardPage
    matchHistory={matchHistory}
    tournamentHistory={tournamentHistory}
    setPage={setPage}
    setSelectedTeamName={
      setSelectedTeamName
    }
    setTeamProfileBackPage={
      setTeamProfileBackPage
    }
  />
)}

{page === "team-profile" && (
<TeamProfilePage
  matchHistory={matchHistory}
  tournamentHistory={tournamentHistory}
  seasonStore={seasonStore}
  teamDatabase={teamDatabase}
  playerDatabase={playerDatabase}
  selectedTeamName={selectedTeamName}
    setPage={setPage}
    backPage={teamProfileBackPage}
    setSelectedPlayerName={
      setSelectedPlayerName
    }
    setPlayerProfileBackPage={
      setPlayerProfileBackPage
    }
    setSelectedHistoryMatch={
  setSelectedHistoryMatch
}
setSummaryBackPage={
  setSummaryBackPage
}
  />
)}

{page === "tournament" && (
<TournamentPage
  automaticMatches={<AutomaticMatchesControl on={autoMatches} message={autoMatchesMessage} onChange={changeAutoMatches} />}
  tournament={tournament}
  setTournament={setTournament}
  resetTournament={resetTournament}
  matchHistory={matchHistory}
  teamDatabase={teamDatabase}
  playerDatabase={playerDatabase}
  setPage={setPage}
  backPage="home"
  startTournamentMatch={
    startTournamentMatch
  }
  setSelectedSeries={
    setSelectedSeries
  }
  setSeriesDetailsBackPage={
    setSeriesDetailsBackPage
  }
  onOpenStats={() => {
    setTournamentStatsTournament(tournament);
    setTournamentStatsBackPage("tournament");
    setPage("tournament-stats");
  }}
  seasonStore={seasonStore}
  setSeasonStore={setSeasonStore}
  powerRankingSnapshots={powerRankingSnapshots}
  tournamentHistory={tournamentHistory}
/>
)}

{page === "tournament-history" && (
  <TournamentHistoryPage
    tournamentHistory={tournamentHistory}
    setPage={setPage}
    deleteTournament={deleteTournament}
    clearTournamentHistory={
      clearTournamentHistory
    }
    viewTournamentReplay={viewTournamentReplay}
    viewTournamentStats={viewTournamentStats}
    matchHistory={matchHistory}
  />
)}

{page === "tournament-replay" && (
  <TournamentReplayPage
    matchHistory={matchHistory}
    tournament={selectedTournament}
    setPage={setPage}
    setSelectedSeries={
      setSelectedSeries
    }
    setSeriesDetailsBackPage={
      setSeriesDetailsBackPage
    }
    backPage={
      tournamentReplayBackPage
    }
  />
)}

{page === "series-details" && (
  <SeriesDetailsPage
    selectedSeries={selectedSeries}
    loadMatchDetails={hostedBootstrap ? loadArchivedMatchDetails : undefined}
    matchHistory={matchHistory}
    setPage={setPage}
    setSelectedHistoryMatch={
      setSelectedHistoryMatch
    }
    setSummaryBackPage={
      setSummaryBackPage
    }
    backPage={seriesDetailsBackPage}
    onRecoverMissingMap={recoverSeriesMapFromLog}
    onReconnectSavedMatch={seriesDetailsBackPage === "tournament" ? reconnectSavedTournamentMatch : null}
    onRepairCompletedMap={seriesDetailsBackPage === "tournament" ? repairSeriesMapFromLog : null}
    onVoidGroupMap={seriesDetailsBackPage === "tournament" ? voidGroupSeriesMapForReplay : null}
    onUpdateVeto={seriesDetailsBackPage === "tournament" ? updateTournamentSeriesVeto : null}
    onStartSeries={seriesDetailsBackPage === "tournament" ? (ref) => startTournamentMatch(ref, undefined, false) : null}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    botProfileStore={botProfileStore}
    seasonStore={seasonStore}
    tournamentHistory={tournamentHistory}
  />
)}

{page === "bulk-add" && (
  <BulkAddPage
    teamDatabase={teamDatabase}
    setTeamDatabase={setTeamDatabase}
    playerDatabase={playerDatabase}
    setPlayerDatabase={
      setPlayerDatabase
    }
    setPage={setPage}
  />
)}


{page === "seasons" && (
  <SeasonsPage
    openAwards={(season) => window.open(routePath("season-awards", { awardSeason: seasonSlug(season) }), "_blank", "noopener")}
    seasonStore={seasonStore}
    setSeasonStore={setSeasonStore}
    tournamentHistory={tournamentHistory}
    tournament={tournament}
    matchHistory={matchHistory}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    backendSync={backendSync}
    setPage={setPage}
    setSelectedPlayerName={setSelectedPlayerName}
    setPlayerProfileBackPage={setPlayerProfileBackPage}
    setSelectedTeamName={setSelectedTeamName}
    setTeamProfileBackPage={setTeamProfileBackPage}
    viewTournamentReplay={viewTournamentReplay}
  />
)}

{page === "records" && (
  <RecordsPage
    matchHistory={matchHistory}
    tournamentHistory={tournamentHistory}
    setPage={setPage}

    setSelectedPlayerName={
      setSelectedPlayerName
    }
    setPlayerProfileBackPage={
      setPlayerProfileBackPage
    }

    setSelectedTeamName={
      setSelectedTeamName
    }
    setTeamProfileBackPage={
      setTeamProfileBackPage
    }

    setSelectedHistoryMatch={
      setSelectedHistoryMatch
    }
    setSummaryBackPage={
      setSummaryBackPage
    }
  />
)}

{page === "tournament-stats" &&
  (tournamentStatsTournament || tournament) && (
    <TournamentStatsPage
      tournament={tournamentStatsTournament || tournament}
      matchHistory={matchHistory}
      setPage={setPage}
      backPage={tournamentStatsBackPage}
      setSelectedPlayerName={
        setSelectedPlayerName
      }
      setPlayerProfileBackPage={
        setPlayerProfileBackPage
      }
    />
)}

{page === "news-feed" && (
<NewsFeedPage
  matchHistory={matchHistory}
  tournamentHistory={
    tournamentHistory
  }
  setPage={setPage}

  setSelectedPlayerName={
    setSelectedPlayerName
  }
  setPlayerProfileBackPage={
    setPlayerProfileBackPage
  }

  setSelectedTeamName={
    setSelectedTeamName
  }
  setTeamProfileBackPage={
    setTeamProfileBackPage
  }

  setSelectedHistoryMatch={
    setSelectedHistoryMatch
  }
  setSummaryBackPage={
    setSummaryBackPage
  }

  setSelectedTournament={
    setSelectedTournament
  }
  setTournamentReplayBackPage={
  setTournamentReplayBackPage
  }
  setSelectedSeries={setSelectedSeries}
  setSeriesDetailsBackPage={setSeriesDetailsBackPage}
  powerRankingSnapshots={powerRankingSnapshots}
  seasonStore={seasonStore}
/>
)}

{page === "compare" && (
  <ComparisonPage
    setPage={setPage}
    matchHistory={matchHistory}
    playerDatabase={playerDatabase}
    teamDatabase={teamDatabase}
  />
)}

{page === "test-lab" && (
  <TestLabPage
    defaultSpeed={lastPlayedSpeed(matchHistory)}
    testLab={testLab}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    setPage={setPage}
    startTestSeries={startTestSeries}
    startNextTestMatch={startNextTestMatch}
    archiveActiveTestSeries={archiveActiveTestSeries}
    clearTestLab={clearTestLab}
    viewTestStats={viewTestStats}
  />
)}

{page === "data-center" && (
  <DataCenterPage
    setPage={setPage}
    matchHistory={matchHistory}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    tournament={tournament}
    tournamentHistory={tournamentHistory}
    onImportMatch={importMatchJson}
    onImportTournament={importTournamentJson}
    onCreateTournamentExport={createTournamentExport}
    onCreateFullBackup={createAppBackup}
    onRestoreFullBackup={restoreAppBackup}
    backendSync={backendSync}
  />
)}

{page === "bot-profile-center" && (
  <BotProfileCenterPage
    setPage={setPage}
    store={botProfileStore}
    setStore={setBotProfileStore}
    playerDatabase={playerDatabase}
    teamDatabase={teamDatabase}
    matchHistory={matchHistory}
    seasonStore={seasonStore}
    tournamentHistory={tournamentHistory}
  />
)}

{page === "power-rankings" && (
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
)}
      </div>
      </SiteLinksContext.Provider>
      <SiteFooter name="CS Legacy Admin">
        <span>{hasSavedMatch ? "Match session saved" : "Ready for next match"}</span>
        <span>{matchHistory.length} maps, {playerDatabase.filter((player) => player.active !== false).length} active players and {teamDatabase.length} teams on record</span>
      </SiteFooter>
    </main>
  );
}

export default App;
