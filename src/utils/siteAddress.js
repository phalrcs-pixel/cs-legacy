import { renameCatalogTeamName } from "../data/eraRosterCatalog.js";
import { getPlayerVersions } from "./playerIdentity.js";

const LISTS = ["players", "teams", "matches"];
const SINGLE_PAGES = ["index.html", "seasons", "records", "power-rankings", "compare", "news"];
export const WRAPPED_TYPES = ["player", "team", "find"];

// Whether the site has a page of this shape. Whether the player, team, match or event in it exists is checked once the data is in.
export function isSiteAddress([section, item, part, ...rest]) {
  if (!section) return true;
  if (rest.length) return false;
  if (section === "wrapped") return !item || WRAPPED_TYPES.includes(item);
  if (section === "tournaments") return !part || part === "stats";
  if (part) return false;
  if (LISTS.includes(section)) return true;
  if (section === "tournament") return !item || item === "stats";
  if (section === "top-20") return !item || (/^\d+$/.test(item) && Number(item) >= 1 && Number(item) <= 20);
  return !item && SINGLE_PAGES.includes(section);
}

// The name a team has now, also for an address that uses an older one. Null when there is no such team.
export function teamAtAddress(directory, name) {
  return directory.find("team", name) || directory.find("team", renameCatalogTeamName(name));
}

// A plain handle also counts when only its year versions are on record.
export function playerAtAddress(directory, playerDatabase, name) {
  return directory.find("player", name) || (getPlayerVersions(playerDatabase, name).length ? name : null);
}
