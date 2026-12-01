function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeMap(value) {
  return normalize(value).replace(/^de_/, "").replace(/[\s_-]+/g, "");
}

function completedScore(savedMatch, teamId) {
  const match = savedMatch?.match || savedMatch;
  const teamIndex = match?.teams?.findIndex((team) => team?.id === teamId) ?? -1;
  if (teamIndex < 0) return 0;

  const stored = teamIndex === 0 ? savedMatch?.team1Score : savedMatch?.team2Score;
  if (stored !== undefined && stored !== null && Number.isFinite(Number(stored))) return Number(stored);

  return (match?.rounds || []).filter((round) => round?.winnerTeamId === teamId).length;
}

function firstRoundStartingSides(savedMatch) {
  const match = savedMatch?.match || savedMatch;
  const round = (match?.rounds || []).find((entry) => Number(entry?.number) === 1) || match?.rounds?.[0];
  if (!round || !match?.teams?.length) return null;

  const sideByTeam = { ...(round.teamSides || {}) };

  if (Object.keys(sideByTeam).length < 2) {
    (match.players || []).forEach((player) => {
      const side = round.playerRoundStats?.[player.id]?.side;
      if (side && player?.teamId && !sideByTeam[player.teamId]) {
        sideByTeam[player.teamId] = side;
      }
    });
  }

  const ctTeam = match.teams.find((team) => sideByTeam[team.id] === "CT");
  const tTeam = match.teams.find((team) => sideByTeam[team.id] === "TERRORIST");
  if (!ctTeam || !tTeam) return null;

  return { ctTeam, tTeam, match };
}

export function getStartingSideWinStats(matchHistory = [], mapName = "") {
  let ctWins = 0;
  let tWins = 0;
  const wantedMap = normalizeMap(mapName);

  matchHistory.forEach((savedMatch) => {
    if (savedMatch?.testMode || savedMatch?.ratingProtected) return;
    const parsed = firstRoundStartingSides(savedMatch);
    if (!parsed) return;

    const currentMap = normalizeMap(parsed.match?.map || savedMatch?.map);
    if (wantedMap && currentMap !== wantedMap) return;

    const ctScore = completedScore(savedMatch, parsed.ctTeam.id);
    const tScore = completedScore(savedMatch, parsed.tTeam.id);
    if (ctScore === tScore) return;

    if (ctScore > tScore) ctWins += 1;
    else tWins += 1;
  });

  const matches = ctWins + tWins;
  const ctWinRate = matches ? ctWins / matches : 0.5;

  return {
    matches,
    ctWins,
    tWins,
    ctWinRate,
    tWinRate: 1 - ctWinRate,
    recommendedSide: ctWinRate >= 0.5 ? "CT" : "TERRORIST",
  };
}

function oppositeTeam(team1, team2, actorId, actorName) {
  if (actorId && actorId === team1?.id) return team2;
  if (actorId && actorId === team2?.id) return team1;
  if (normalize(actorName) === normalize(team1?.name)) return team2;
  if (normalize(actorName) === normalize(team2?.name)) return team1;
  return null;
}

function sameSidePlanEntry(previous, next) {
  return Number(previous?.gameNumber) === Number(next?.gameNumber)
    && normalizeMap(previous?.map) === normalizeMap(next?.map)
    && normalize(previous?.method) === normalize(next?.method);
}

export function buildVetoSidePlan({
  veto,
  team1,
  team2,
  matchHistory = [],
  previousSidePlan = [],
}) {
  const selectedMaps = veto?.selectedMaps || [];
  const steps = veto?.steps || [];
  const overall = getStartingSideWinStats(matchHistory);

  return selectedMaps.map((map, index) => {
    const gameNumber = index + 1;
    const mapStep = steps.find((step) => normalizeMap(step?.map) === normalizeMap(map)
      && (step?.type === "pick" || step?.type === "decider"));
    const isDecider = mapStep?.type === "decider" || (selectedMaps.length > 1 && index === selectedMaps.length - 1);
    const mapStats = getStartingSideWinStats(matchHistory, map);

    let entry;
    if (isDecider) {
      entry = {
        gameNumber,
        map,
        method: "coin-flip",
        pickedByTeamId: null,
        pickedByTeamName: "Decider",
        chooserTeamId: null,
        chooserTeamName: "Coin flip",
        ctStartTeamId: null,
        ctStartTeamName: "",
        tStartTeamId: null,
        tStartTeamName: "",
        chosenSide: null,
        locked: false,
      };
    } else {
      const picker = mapStep?.teamId === team1?.id
        ? team1
        : mapStep?.teamId === team2?.id
          ? team2
          : normalize(mapStep?.teamName) === normalize(team1?.name)
            ? team1
            : normalize(mapStep?.teamName) === normalize(team2?.name)
              ? team2
              : (index % 2 === 0 ? team1 : team2);
      const chooser = oppositeTeam(team1, team2, picker?.id, picker?.name);
      entry = {
        gameNumber,
        map,
        method: "opponent-choice",
        pickedByTeamId: picker?.id || null,
        pickedByTeamName: picker?.name || mapStep?.teamName || "Map picker",
        chooserTeamId: chooser?.id || null,
        chooserTeamName: chooser?.name || "Opponent",
        ctStartTeamId: null,
        ctStartTeamName: "",
        tStartTeamId: null,
        tStartTeamName: "",
        chosenSide: null,
        locked: false,
      };
    }

    const prior = previousSidePlan.find((candidate) => sameSidePlanEntry(candidate, entry));
    if (prior) {
      entry = {
        ...entry,
        ctStartTeamId: prior.ctStartTeamId || null,
        ctStartTeamName: prior.ctStartTeamName || "",
        tStartTeamId: prior.tStartTeamId || null,
        tStartTeamName: prior.tStartTeamName || "",
        chosenSide: prior.chosenSide || null,
        locked: Boolean(prior.locked),
        flippedAt: prior.flippedAt || null,
      };
    }

    const evidence = mapStats.matches >= 5 ? mapStats : overall;
    entry.history = {
      mapMatches: mapStats.matches,
      mapCtWinRate: mapStats.ctWinRate,
      overallMatches: overall.matches,
      overallCtWinRate: overall.ctWinRate,
      evidenceScope: mapStats.matches >= 5 ? "map" : "overall",
      recommendedSide: evidence.recommendedSide,
      recommendedWinRate: evidence.recommendedSide === "CT" ? evidence.ctWinRate : evidence.tWinRate,
      evidenceMatches: evidence.matches,
    };

    return entry;
  });
}

function applyAssignment(entry, ctTeam, tTeam, chosenSide = null, locked = true) {
  return {
    ...entry,
    ctStartTeamId: ctTeam?.id || null,
    ctStartTeamName: ctTeam?.name || "",
    tStartTeamId: tTeam?.id || null,
    tStartTeamName: tTeam?.name || "",
    chosenSide,
    locked,
  };
}

export function setOpponentSideChoice(veto, gameNumber, chosenSide, team1, team2) {
  const normalizedSide = chosenSide === "T" ? "TERRORIST" : chosenSide;
  if (!["CT", "TERRORIST"].includes(normalizedSide)) return veto;

  const sidePlan = (veto?.sidePlan || []).map((entry) => {
    if (Number(entry.gameNumber) !== Number(gameNumber) || entry.method !== "opponent-choice") return entry;
    const chooser = entry.chooserTeamId === team1?.id ? team1 : entry.chooserTeamId === team2?.id ? team2 : null;
    const picker = entry.pickedByTeamId === team1?.id ? team1 : entry.pickedByTeamId === team2?.id ? team2 : null;
    if (!chooser || !picker) return entry;
    return normalizedSide === "CT"
      ? applyAssignment(entry, chooser, picker, "CT", false)
      : applyAssignment(entry, picker, chooser, "TERRORIST", false);
  });

  return { ...veto, sidePlan };
}

export function flipDeciderSide(veto, gameNumber, team1, team2, random = Math.random) {
  const sidePlan = (veto?.sidePlan || []).map((entry) => {
    if (Number(entry.gameNumber) !== Number(gameNumber) || entry.method !== "coin-flip") return entry;
    if (entry.locked && entry.ctStartTeamId && entry.tStartTeamId) return entry;

    const team1StartsCt = Number(random()) < 0.5;
    const ctTeam = team1StartsCt ? team1 : team2;
    const tTeam = team1StartsCt ? team2 : team1;
    return {
      ...applyAssignment(entry, ctTeam, tTeam, null, true),
      flippedAt: new Date().toISOString(),
    };
  });

  return { ...veto, sidePlan };
}

export function getVetoSideAssignment(veto, gameNumber) {
  return (veto?.sidePlan || []).find((entry) => Number(entry.gameNumber) === Number(gameNumber)) || null;
}

export function sidePlanIsReadyForGame(veto, gameNumber) {
  const assignment = getVetoSideAssignment(veto, gameNumber);
  return Boolean(assignment?.ctStartTeamId && assignment?.tStartTeamId);
}
