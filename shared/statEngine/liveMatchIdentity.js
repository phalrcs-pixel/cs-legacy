function clean(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function normalizedRosterIdentity(match) {
  if (!match) return "";

  const teamNameById = new Map(
    (match.teams || []).map((team) => [String(team.id || ""), clean(team.name)])
  );

  const teams = (match.teams || [])
    .map((team) => clean(team.name))
    .filter(Boolean)
    .sort();

  const players = (match.players || [])
    .map((player) => {
      const teamName = teamNameById.get(String(player.teamId || "")) || "";
      return `${teamName}:${clean(player.name)}`;
    })
    .filter((entry) => !entry.endsWith(":"))
    .sort();

  return JSON.stringify({ teams, players });
}

export function sameRosterIdentity(left, right) {
  if (!left || !right) return false;
  return normalizedRosterIdentity(left) === normalizedRosterIdentity(right);
}

export function sameLiveMatchIdentity(left, right) {
  if (!left || !right) return false;

  const leftToken = String(left.liveSessionToken || "").trim();
  const rightToken = String(right.liveSessionToken || "").trim();

  if (leftToken && rightToken && leftToken !== rightToken) return false;
  return sameRosterIdentity(left, right);
}
