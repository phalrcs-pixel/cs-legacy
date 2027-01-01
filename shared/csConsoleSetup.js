function quoteBotProfileName(value) {
  const safeName = String(value || "").trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  if (!safeName) return "";
  return /^[a-z0-9_-]+$/i.test(safeName) ? safeName : `"${safeName}"`;
}

// History is saved newest first.
export function lastPlayedSpeed(matchHistory) {
  const last = (matchHistory || []).find((saved) => Number(saved?.match?.hostTimescale) > 0);
  return Number(last?.match.hostTimescale) || 1;
}

export function buildCsBotConsoleCommandGroups(match, teamOneSide = "ct") {
  const firstSide = teamOneSide === "t" ? "t" : "ct";
  const secondSide = firstSide === "ct" ? "t" : "ct";
  const hostTimescale = [1, 2, 3].includes(Number(match?.hostTimescale))
    ? Number(match.hostTimescale)
    : 1;
  const settings = [
    "mp_autoteambalance 0",
    "mp_limitteams 0",
    "mp_defuser_allocation 2",
    "bot_allow_grenades 0",
    "mp_overtime_enable 1",
    "mp_freezetime 6",
    // The game keeps this between maps, so every other map has to turn it back on.
    `sv_falldamage_scale ${/nuke/i.test(match?.map || "") ? 0 : 1}`,
    `host_timescale ${hostTimescale}`,
  ];

  const addTeam = (teamId, side) => {
    return (match?.players || [])
      .filter((player) => player.teamId === teamId && String(player.name || "").trim())
      .map((player) => `bot_add_${side} ${quoteBotProfileName(player.name)}`);
  };

  const firstTeamCommands = addTeam("team-1", firstSide);
  const secondTeamCommands = addTeam("team-2", secondSide);
  const ctCommands = firstSide === "ct" ? firstTeamCommands : secondTeamCommands;
  const tCommands = firstSide === "t" ? firstTeamCommands : secondTeamCommands;

  return [
    { id: "settings", label: "Match settings", command: settings.join("; ") },
    { id: "bots", label: "CT + T bots", command: [...ctCommands, ...tCommands].join(";") },
  ];
}

export function buildCsBotConsoleCommand(match, teamOneSide = "ct") {
  return buildCsBotConsoleCommandGroups(match, teamOneSide)
    .map((group) => group.command)
    .filter(Boolean)
    .join("; ");
}

export function getPlannedTeamOneSide(match) {
  const plannedCt = String(match?.tournamentStartingSides?.ctStartTeamName || "").trim().toLowerCase();
  const teamOne = String(match?.teams?.[0]?.name || "").trim().toLowerCase();
  const teamTwo = String(match?.teams?.[1]?.name || "").trim().toLowerCase();
  if (plannedCt && plannedCt === teamTwo) return "t";
  if (plannedCt && plannedCt === teamOne) return "ct";
  return "ct";
}
