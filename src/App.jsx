import { useEffect, useState } from "react";
import "./App.css";
import HomePage from "./pages/HomePage";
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

const initialMatch = {
  matchName: "",
  map: "",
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
function calculateTournamentAwards(
  tournamentId,
  matchHistory,
  championName
) {
  const tournamentMatches =
    matchHistory.filter(
      (savedMatch) =>
        savedMatch.tournamentId ===
        tournamentId
    );

  const playerTotals = {};

  tournamentMatches.forEach(
    (savedMatch) => {
      const savedMatchData =
        savedMatch.match;

      if (!savedMatchData) {
        return;
      }

      savedMatchData.players.forEach(
        (player) => {
          const playerKey =
            player.masterPlayerId ||
            player.name.toLowerCase();

          const teamName =
            savedMatchData.teams.find(
              (team) =>
                team.id === player.teamId
            )?.name || "";

          if (!playerTotals[playerKey]) {
            playerTotals[playerKey] = {
              id: playerKey,
              name: player.name,
              teamName,
              maps: 0,
              kills: 0,
              assists: 0,
              deaths: 0,
              totalAdr: 0,
              totalRating: 0,
            };
          }

          const rawStats =
            calculatePlayerStats(
              savedMatchData,
              player
            );

          const finalStats =
            finalizePlayerStats(
              rawStats,
              Number(player.adr) || 0,
              1
            );

          const rating =
            finalStats.playerRating === "N/A"
              ? 0
              : Number(
                  finalStats.playerRating
                );

          playerTotals[playerKey].maps += 1;

          playerTotals[playerKey].kills +=
            rawStats.totalKills;

          playerTotals[playerKey].assists +=
            rawStats.totalAssists;

          playerTotals[playerKey].deaths +=
            rawStats.totalDeaths;

          playerTotals[playerKey].totalAdr +=
            Number(player.adr) || 0;

          playerTotals[playerKey].totalRating +=
            rating;
        }
      );
    }
  );

  const players =
    Object.values(playerTotals)
      .map((player) => {
        const rating =
          player.maps === 0
            ? 0
            : player.totalRating /
              player.maps;

        const adr =
          player.maps === 0
            ? 0
            : player.totalAdr /
              player.maps;

        const kd =
          player.deaths === 0
            ? player.kills
            : player.kills /
              player.deaths;

        return {
          ...player,
          rating: Number(
            rating.toFixed(2)
          ),
          adr: Number(
            adr.toFixed(1)
          ),
          kd: Number(
            kd.toFixed(2)
          ),
        };
      })
      .sort((playerA, playerB) => {
        if (
          playerB.rating !==
          playerA.rating
        ) {
          return (
            playerB.rating -
            playerA.rating
          );
        }

        if (
          playerB.kills !==
          playerA.kills
        ) {
          return (
            playerB.kills -
            playerA.kills
          );
        }

        return (
          playerA.deaths -
          playerB.deaths
        );
      });

const normalizedChampionName =
  championName
    ?.trim()
    .toLowerCase();

const championPlayers =
  players.filter(
    (player) =>
      player.teamName
        .trim()
        .toLowerCase() ===
      normalizedChampionName
  );

return {
  mvp: championPlayers[0] || null,
  allStarTeam: players.slice(0, 5),
};
}

function getUpsetLevel(eloDifference) {
  if (eloDifference >= 1000) {
    return "Massive Upset";
  }

  if (eloDifference >= 500) {
    return "Major Upset";
  }

  if (eloDifference >= 250) {
    return "Upset";
  }

  if (eloDifference > 0) {
    return "Minor Upset";
  }

  return null;
}

function App() {
  const [savedMatchOnLoad] = useState(() => getSavedMatch());

  const [match, setMatch] = useState(() =>
    savedMatchOnLoad?.match
      ? savedMatchOnLoad.match
      : structuredClone(initialMatch)
  );

  const [page, setPage] = useState(() =>
    savedMatchOnLoad?.match ? "live-match" : "home"
  );

  const [currentRoundIndex, setCurrentRoundIndex] =
    useState(() => savedMatchOnLoad?.currentRoundIndex ?? 0);

  const [lastSavedAt, setLastSavedAt] = useState(
    savedMatchOnLoad?.savedAt || ""
  );

  const [hasSavedMatch, setHasSavedMatch] = useState(
    () => localStorage.getItem("savedCounterStrikeMatch") !== null
  );

  const [matchHistory, setMatchHistory] = useState(
    () => getMatchHistory()
  );
 
  const [selectedHistoryMatch, setSelectedHistoryMatch] =
  useState(null);

  const [selectedPlayerName, setSelectedPlayerName] = useState(null);

const [summaryBackPage, setSummaryBackPage] =
  useState("match-history");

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
] = useState(null);

const [tournament, setTournament] =
  useState(() => getTournament());

const [
  tournamentHistory,
  setTournamentHistory,
] = useState(() => getTournamentHistory());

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

const [
  teamDatabase,
  setTeamDatabase,
] = useState(() => getTeamDatabase());

const [
  playerDatabase,
  setPlayerDatabase,
] = useState(() => getPlayerDatabase());

useEffect(() => {
  localStorage.setItem(
    "counterStrikeTeams",
    JSON.stringify(teamDatabase)
  );
}, [teamDatabase]);

useEffect(() => {
  localStorage.setItem(
    "counterStrikePlayers",
    JSON.stringify(playerDatabase)
  );
}, [playerDatabase]);

useEffect(() => {
  if (tournament) {
    localStorage.setItem(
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
  localStorage.setItem(
    "counterStrikeTournamentHistory",
    JSON.stringify(tournamentHistory)
  );
}, [tournamentHistory]);

useEffect(() => {
  if (
    !tournament ||
    tournament.status !== "Completed" ||
    !tournament.champion?.name
  ) {
    return;
  }

const tournamentAwards =
  calculateTournamentAwards(
    tournament.id,
    matchHistory,
    tournament.champion.name
  );

  setTournamentHistory(
    (previousHistory) => {
      const alreadyStored =
        previousHistory.some(
          (savedTournament) =>
            savedTournament.id ===
            tournament.id
        );
const completedTournament = {
  ...structuredClone(tournament),

  mvp: tournamentAwards.mvp,

  allStarTeam:
    tournamentAwards.allStarTeam,

  completedAt:
    new Date().toLocaleString(),
};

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
}, [tournament, matchHistory]);

useEffect(() => {
  if (
    page !== "new-match" &&
    page !== "live-match" &&
    page !== "summary"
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

    localStorage.setItem(
      "savedCounterStrikeMatch",
      JSON.stringify(savedMatch)
    );

    setLastSavedAt(savedAt);
    setHasSavedMatch(true);
  }, 500);

  return () => clearTimeout(timeoutId);
}, [match, currentRoundIndex, page]);

useEffect(() => {
  localStorage.setItem(
    "counterStrikeMatchHistory",
    JSON.stringify(matchHistory)
  );
}, [matchHistory]);

function deleteHistoryMatch(matchId) {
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
  setMatch((previousMatch) => {
    const team1Score = previousMatch.rounds.filter(
      (round) => round.winnerTeamId === "team-1"
    ).length;

    const team2Score = previousMatch.rounds.filter(
      (round) => round.winnerTeamId === "team-2"
    ).length;

    if (team1Score >= 16 || team2Score >= 16) {
      return previousMatch;
    }

    if (currentRoundIndex < previousMatch.rounds.length - 1) {
      setCurrentRoundIndex((previousIndex) => previousIndex + 1);
      return previousMatch;
    }

    if (previousMatch.rounds.length >= 30) {
      return previousMatch;
    }

    const newRound = {
      number: previousMatch.rounds.length + 1,
      winnerTeamId: "",
  playerStats: structuredClone(
  previousMatch.rounds[
    previousMatch.rounds.length - 1
  ].playerStats
),
    };

    setCurrentRoundIndex(previousMatch.rounds.length);

    return {
      ...previousMatch,
      rounds: [...previousMatch.rounds, newRound],
    };
  });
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

  const selectedPlayers =
    playerDatabase.filter(
      (player) =>
        player.teamId ===
        databaseTeamId
    );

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
    setCurrentRoundIndex(currentRoundIndex - 1);
  }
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

function resetMatch() {
  const confirmed = window.confirm(
    "Are you sure you want to clear this match?"
  );

  if (confirmed) {
    setMatch(structuredClone(initialMatch));
    setCurrentRoundIndex(0);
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

  setMatch(savedMatch.match);
  setCurrentRoundIndex(savedMatch.currentRoundIndex || 0);
  setPage("live-match");
}

function deleteSavedMatch() {
  const confirmed = window.confirm(
    "Delete your saved match and reset the current match?"
  );

  if (confirmed) {
    localStorage.removeItem(
      "savedCounterStrikeMatch"
    );

    setHasSavedMatch(false);
    setMatch(structuredClone(initialMatch));
    setCurrentRoundIndex(0);
    setPage("home");

    window.alert("Saved match deleted.");
  }
}

function startTournamentMatch(
  roundIndex,
  matchIndex
) {
  const bracketMatch =
    tournament.rounds[roundIndex]
      .matches[matchIndex];

  if (
    !bracketMatch.team1 ||
    !bracketMatch.team2 ||
    bracketMatch.winner ||
    (bracketMatch.games || []).length >= 3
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
      }));
} else {
  team1Players = playerDatabase.filter(
    (player) =>
      player.teamId ===
      bracketMatch.team1.id
  );

  team2Players = playerDatabase.filter(
    (player) =>
      player.teamId ===
      bracketMatch.team2.id
  );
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

  const newPlayers = [
    ...team1Players.map((player) => ({
      id: `team-1-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      teamId: "team-1",
      adr: 0,
    })),

    ...team2Players.map((player) => ({
      id: `team-2-${player.id}`,
      masterPlayerId: player.id,
      name: player.name,
      teamId: "team-2",
      adr: 0,
    })),
  ];

  const newMatch = {
    ...structuredClone(initialMatch),

    matchName:
      `${tournament.name} - ` +
      `${tournament.rounds[roundIndex].name} - ` +
      `${bracketMatch.team1.name} vs ` +
      `${bracketMatch.team2.name} - ` +
      `Map ${gameNumber}`,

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
    roundIndex,
    matchIndex,
    gameNumber,
  });

  setPage("new-match");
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
    const team1WonSeries =
      currentSeries.team1SeriesWins === 2;

    const team2WonSeries =
      currentSeries.team2SeriesWins === 2;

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

const team1DatabaseId =
  match.teams[0].databaseTeamId;

const team2DatabaseId =
  match.teams[1].databaseTeamId;

const team1DatabaseTeam =
  teamDatabase.find(
    (team) =>
      team.id === team1DatabaseId
  );

const team2DatabaseTeam =
  teamDatabase.find(
    (team) =>
      team.id === team2DatabaseId
  );

const team1EloBefore =
  Number(team1DatabaseTeam?.elo) ||
  5000;

const team2EloBefore =
  Number(team2DatabaseTeam?.elo) ||
  5000;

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

const eloDifference =
  isUpset
    ? loserElo - winnerElo
    : 0;

const upsetLevel =
  isUpset
    ? getUpsetLevel(eloDifference)
    : null;

if (
  activeTournamentMatch &&
  winnerName === "Tie"
) {
  window.alert(
    "Tournament matches cannot end in a tie."
  );

  return;
}

let mvpName = "";
let highestRating = -Infinity;

match.players.forEach((player) => {
  const rawStats = calculatePlayerStats(
    match,
    player
  );

  const finalStats = finalizePlayerStats(
    rawStats,
    Number(player.adr) || 0,
    1
  );

  const rating =
    finalStats.playerRating === "N/A"
      ? null
      : Number(finalStats.playerRating);

  if (
    rating !== null &&
    rating > highestRating
  ) {
    highestRating = rating;
    mvpName = player.name;
  }
});

  const completedMatch = {

    tournamentName:
    activeTournamentMatch
      ? tournament.name
      : null,
    
    tournamentId:
  activeTournamentMatch
    ? tournament.id
    : null,
    
    id: crypto.randomUUID(),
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



  tournamentRound:
    activeTournamentMatch
      ? tournament.rounds[
          activeTournamentMatch.roundIndex
        ].name
      : null,

  tournamentMatch:
    activeTournamentMatch
      ? activeTournamentMatch
      : null,

  match: structuredClone(match),
  };

  setMatchHistory((previousHistory) => [
    completedMatch,
    ...previousHistory,
  ]);

if (activeTournamentMatch) {
  updateTournamentFromMatch(
  winnerName,
  team1Score,
  team2Score,
  completedMatch.id,
  match.map
);
}

  setPage("summary");
}

function viewHistoryStats(savedMatch) {
  setSelectedHistoryMatch({
    ...savedMatch.match,
    completedAt: savedMatch.completedAt,
  });

  setSummaryBackPage("match-history");
  setPage("history-summary");
}

function returnToTournament() {
  setActiveTournamentMatch(null);
  setMatch(structuredClone(initialMatch));
  setCurrentRoundIndex(0);
  setPage("tournament");
}

function resetTournament() {
  setTournament(null);
  setActiveTournamentMatch(null);
  setMatch(structuredClone(initialMatch));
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

  return (
    <main className="app">
{page === "home" && (
  <HomePage
    setPage={setPage}
    hasSavedMatch={hasSavedMatch}
    loadMatch={loadMatch}
    teamDatabase={teamDatabase}
    playerDatabase={playerDatabase}
    setSelectedPlayerName={
      setSelectedPlayerName
    }
    setSelectedTeamName={
      setSelectedTeamName
    }
    setPlayerProfileBackPage={
      setPlayerProfileBackPage
    }
    setTeamProfileBackPage={
      setTeamProfileBackPage
    }
  />
)}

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
    updatePlayerRoundStat={updatePlayerRoundStat}
    updateRoundWinner={updateRoundWinner}
    loadMatch={loadMatch}
    deleteSavedMatch={deleteSavedMatch}
    lastSavedAt={lastSavedAt}
    finishMatch={finishMatch}
    deleteCurrentRound={deleteCurrentRound}
  />
)}

{page === "summary" && (
<SummaryPage
  match={match}
  setMatch={setMatch}
  setPage={setPage}
  readOnly={false}
  updatePlayerAdr={updatePlayerAdr}
  resetMatch={resetMatch}
  backPage={
    activeTournamentMatch
      ? "tournament"
      : "live-match"
  }
  playerProfileBackPage="summary"
  setSelectedPlayerName={setSelectedPlayerName}
  setPlayerProfileBackPage={setPlayerProfileBackPage}
  setSelectedTeamName={setSelectedTeamName}
  setTeamProfileBackPage={setTeamProfileBackPage}
  teamProfileBackPage="summary"
  returnToTournament={returnToTournament}
/>
)}

{page === "match-history" && (
  <MatchHistoryPage
    matchHistory={matchHistory}
    setPage={setPage}
    deleteHistoryMatch={deleteHistoryMatch}
    clearMatchHistory={clearMatchHistory}
    viewHistoryStats={viewHistoryStats}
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
/>
  )}

{page === "leaderboard" && (
  <PlayerLeaderboardPage
    matchHistory={matchHistory}
    setPage={setPage}
    setSelectedPlayerName={setSelectedPlayerName}
    setPlayerProfileBackPage={setPlayerProfileBackPage}
  />
)}

{page === "player-profile" && (
<PlayerProfilePage
  playerName={selectedPlayerName}
  matchHistory={matchHistory}
  tournamentHistory={
    tournamentHistory
  }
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
/>
)}

{page === "team-leaderboard" && (
  <TeamLeaderboardPage
    matchHistory={matchHistory}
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
  tournament={tournament}
  setTournament={setTournament}
  resetTournament={resetTournament}
  matchHistory={matchHistory}
  teamDatabase={teamDatabase}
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
    viewTournamentReplay={
      viewTournamentReplay
    }
  />
)}

{page === "tournament-replay" && (
  <TournamentReplayPage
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
    matchHistory={matchHistory}
    setPage={setPage}
    setSelectedHistoryMatch={
      setSelectedHistoryMatch
    }
    setSummaryBackPage={
      setSummaryBackPage
    }
    backPage={seriesDetailsBackPage}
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
  tournament && (
    <TournamentStatsPage
      tournament={tournament}
      matchHistory={matchHistory}
      setPage={setPage}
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
/>
)}

    </main>
  );
}


export default App;