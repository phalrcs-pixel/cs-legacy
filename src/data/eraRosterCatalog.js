import { makeUniqueInternalPlayerName, versionLabelFor } from "../utils/playerIdentity.js";

export const ROSTER_CATALOG_VERSION = 2218;

// A place nobody has filled yet. Every team lists five entries, so a missing
// player must be written down as EMPTY_SPOT and can never slip in by accident.
export const EMPTY_SPOT = null;

// A player version whose bot name must stay the same on every database:
// as("sh1ro", 2021) is shown as "sh1ro" and plays as the bot "sh1ro_2021".
const as = (displayName, suffix) => ({ displayName, internalName: `${displayName}_${suffix}` });
const era = (year, ...names) => names.map((name) => as(name, year));

// A team of today has no year in its name, so it never needs a new one. It still answers to the name
// it had in 2026, and its era stays: new bot names and the order of a player's versions use it.
const formerNames = (name, era) => (/ \d{4}$/.test(name) ? [] : [`${name} ${era}`]);

const current = (name, era, players, aliases = [], shortName = name.replace(/\s+\d{4}$/, "")) => ({
  name, era: String(era), players, aliases: [...aliases, ...formerNames(name, era)], shortName, preserveNames: true,
});

const expansion = (name, era, players, shortName = name.replace(/\s+\d{4}$/, "")) => ({
  name, era: String(era), players, aliases: formerNames(name, era), shortName, preserveNames: false,
});

export const ERA_ROSTER_CATALOG = [
  current("Legacy", 2026, ["try", { displayName: "HUASOPEEK", internalName: "HUASOPEEK_2026_legacy" }, "latto", "dumau", "arT"], ["Legacy"]),
  current("M80", 2026, ["Lake", "JBa", "s1n", "Swisher", "slaxz-"], ["M80"]),
  current("fnatic", 2026, ["mazay", "cairne", "jackasmo", "jambo", "fEAR"]),
  current("MIBR", 2026, ["venomzera", EMPTY_SPOT, "tomaszin", "nqz", "LNZ"], ["MIBR"]),
  current("Envy", 2026, ["Graviti", "Kursy", "misutaaa", "Lucky", "Maka"], ["3DMAX", "3DMAX 2026"]),
  current("B8", 2026, ["s1zzi", "esenthial", "kensizor", "npl", EMPTY_SPOT], ["B8"]),
  current("paiN", 2026, ["snow", { displayName: "n1ssim", internalName: "n1ssim_2026" }, "Rkzinho", "biguzera", { displayName: "gtw", internalName: "gtw" }], ["paiN"]),
  current("GamerLegion 2023", 2023, [{ displayName: "siuhy", internalName: "siuhy_2023" }, "isak", "Keoz", "acoR", "iM"], ["GamerLegion Legacy"]),
  current("Eternal Fire 2024", 2024, [{ displayName: "XANTARES", internalName: "XANTARES_2024" }, "Calyx", "Wicadia", "MAJ3R", "woxic"], ["Eternal Fire Legacy"]),
  current("Outsiders 2022", 2022, ["Qikert", "n0rb3r7", "fame", "FL1T", "Jame"]),
  current("Luminosity 2016", 2016, [{ displayName: "FalleN", internalName: "FalleN_2016" }, "fnx", "TACO", "fer", "coldzera"], ["SK Gaming Legacy", "SK Gaming 2016"], "Luminosity"),
  current("North 2018", 2018, ["mertz", "Kjaerbye", "valde", "aizy", "MSL"], ["North Legacy"]),
  current("Renegades 2019", 2019, ["jkaem", "Gratisfaction", "Liazz", "AZR", "jks"]),
  current("The MongolZ", 2026, ["910", { displayName: "nin9", internalName: "nin9_2026" }, { displayName: "cobrazera", internalName: "cobrazera_2026" }, "Techno", "bLitz"], ["The MongolZ"]),
  current("BIG 2020", 2020, ["k1to", "tiziaN", "XANTARES", "syrsoN", "tabseN"]),
  current("Heroic 2021", 2021, ["refrezh", { displayName: "TeSeS", internalName: "TeSeS_2021" }, "sjuush", "stavn", "cadiaN"]),
  current("G2", 2026, ["MATYS", "HeavyGod", "r1nkle", "NertZ", "huNter-"], ["G2"]),
  current("MOUZ 2024", 2024, ["xertioN", "Brollan", "Jimpphat", "torzsi", "siuhy"]),
  current("EnVyUs 2015", 2015, [{ displayName: "apEX", internalName: "apEX_2015" }, "kioShiMa", "NBK-", "kennyS", "Happy"], ["EnVyUs Legacy"]),
  current("Gambit 2017", 2017, ["Hobbit", "mou", "AdreN", "Dosia", "Zeus"]),
  current("ENCE 2019", 2019, ["xseveN", "Aerial", "sergej", "allu", "Aleksib"]),
  current("Virtus.pro 2014", 2014, ["byali", "Snax", "TaZ", "NEO", "pashaBiceps"]),
  current("Fnatic 2015", 2015, ["KRIMZ", "JW", "flusha", "olofmeister", "pronax"]),
  current("NiP 2014", 2014, ["friberg", "Fifflaren", "Xizt", "GeT_RiGhT", "f0rest"]),
  current("Spirit", 2026, ["donk", { displayName: "syph0", internalName: "syph0_2026_spirit" }, "tN1R", "magixx", "sh1ro"], ["Spirit"]),
  current("Vitality", 2026, ["mezii", "flameZ", "ZywOo", "ropz", "apEX"], ["Vitality"]),
  current("Falcons", 2026, ["kyousuke", "m0NESY", "TeSeS", "NiKo", "karrigan"], ["Falcons"]),
  current("FURIA", 2026, ["YEKINDAR", "molodoy", "FalleN", "KSCERATO", "yuurih"], ["FURIA"]),
  current("NAVI 2021", 2021, ["b1t", "Boombl4", "Perfecto", "electronic", "s1mple"]),
  current("Astralis 2018", 2018, ["Magisk", "gla1ve", "Xyp9x", "dupreeh", "device"], ["Astralis Prime"]),
  current("Liquid 2019", 2019, [{ displayName: "Stewie2K", internalName: "Stewie2K_2019" }, "NAF", "Twistzz", "EliGE", "nitr0"], ["Liquid 2019 Alt"]),
  current("Cloud9 2018", 2018, ["Skadoodle", "RUSH", "autimatic", "Stewie2K", "tarik"]),

  expansion("FaZe 2022", 2022, ["karrigan", "Twistzz", "broky", "ropz", "rain"]),
  expansion("G2 2023", 2023, ["HooXi", "huNter-", "NiKo", "jks", "m0NESY"]),
  expansion("FUT", 2026, ["xfl0ud", "dem0n", "Krabeni", { displayName: "SunPayus", internalName: "SunPayus_2026" }, "dziugss"]),
  expansion("9z", 2026, ["max", "dgt", EMPTY_SPOT, "luchov", EMPTY_SPOT]),
  expansion("FaZe", 2026, ["frozen", "Twistzz", "Neityu", "jcobbb", "JBOEN"]),
  expansion("Astralis", 2026, [{ displayName: "siuhy", internalName: "siuhy_2026" }, "phzy", EMPTY_SPOT, EMPTY_SPOT, "ryu"]),
  expansion("BETBOOM", 2026, ["Boombl4", "zorte", "S1ren", "d1Ledez", "Magnojez"]),
  expansion("PARIVISION", 2026, ["FL1T", "Jame", "xiELO", "zweih", "HObbit"]),
  expansion("GamerLegion", 2026, [{ displayName: "shalfey", internalName: "shalfey_2026" }, EMPTY_SPOT, "Tauson", "FL4MUS", "hypex"]),
  expansion("Liquid", 2026, ["NAF", "EliGE", "malbsMd", "JT", "Jorko"]),
  expansion("BIG", 2026, ["tabseN", "JDC", "faveN", "blameF", "gr1ks"]),
  expansion("HEROIC", 2026, ["Brollan", "nilo", "susp", "MartinezSa", "Chr1zN"]),
  expansion("NiP", 2026, ["stavn", "sjuush", "adamb", "xKacpersky", "Krimbo"]),
  expansion("100 Thieves", 2026, ["device", "rain", "Gizmy", "sirah", "poiii"]),
  expansion("BC.Game", 2026, ["s1mple", "asap", "Magisk", "Senzu", "mzinho"], "BC.Game"),
  expansion("AVANGAR 2019", 2019, ["Jame", "buster", "qikert", "SANJI", "AdreN"]),
  expansion("Apeks 2023", 2023, ["jkaem", "jL", "nawwk", "STYKO", "kyxsan"]),
  expansion("Into the Breach 2023", 2023, ["Thomas", "CYPHER", "volt", "rallen", "CRUC1AL"]),
  expansion("Copenhagen Flames 2021", 2021, ["HooXi", "nicoodoz", "roeJ", "jabbi", "Zyphon"]),
  expansion("Bad News Eagles 2022", 2022, ["SENER1", "gxx-", "juanflatroo", "sinnopsyy", "rigoN"]),
  expansion("CR4ZY 2019", 2019, ["huNter-", "nexa", "ottoNd", "EspiranTo", "LETN1"]),
  expansion("Immortals 2017", 2017, ["HEN1", "LUCAS1", "kNgV-", "boltz", "steel"]),
  expansion("NRG 2019", 2019, ["stanislaw", "tarik", "Brehze", "Ethan", "CeRq"]),
  expansion("Complexity 2020", 2020, ["blameF", "k0nfig", "poizon", "RUSH", "oBo"]),
  expansion("Lynn Vision", 2026, ["Westmelon", EMPTY_SPOT, "Starry", "EmiliaQAQ", "C4LLM3SU3"]),
  expansion("TYLOO", 2026, ["JamYoung", { displayName: "z4KR", internalName: "z4KR_2026_tyloo" }, "Mercury", { displayName: "L1haNg", internalName: "L1haNg_2026" }, "Zero"]),
  expansion("JiJieHao", 2026, ["m1N1", "sinnopsyy", "Bibu", "CacaNito", EMPTY_SPOT]),
  expansion("HOTU", 2026, ["n0rb3r7", "kade0", "mizu", "dwushka", "frontales"]),
  expansion("Inner Circle", 2026, ["cptkurtka023", "headtr1ck", "zeRRoFIX", EMPTY_SPOT, { displayName: "L1seYoung", internalName: "L1seYoung_2026" }]),
  expansion("magic", 2026, ["MaSvAl", "sFade8", "AW", { displayName: "lattykk", internalName: "lattykk_2026" }, "tenzy"]),
  expansion("SAW", 2026, ["MUTiRiS", { displayName: "Jayy2s", internalName: "Jayy2s_2026" }, "story", "ewjerkz", "krazy"]),
  expansion("Nemiga", 2026, ["KaiR0N-", "Xant3r", "robo", "khaN", EMPTY_SPOT]),

  // Added with roster release 270101.
  expansion("FaZe 2018", 2018, era(2018, "NiKo", "rain", "GuardiaN", "olofmeister", "karrigan")),
  expansion("Gambit 2021", 2021, era(2021, "sh1ro", "Ax1Le", "HObbit", "nafany", "interz")),
  expansion("Liquid 2016", 2016, era(2016, "s1mple", "Hiko", "EliGE", "nitr0", "jdm64")),
  expansion("VeryGames 2013", 2013, era(2013, "shox", "NBK-", "ScreaM", "SmithZz", "Ex6TenZ")),
  expansion("iBUYPOWER 2014", 2014, era(2014, "swag", "Skadoodle", "steel", "DaZeD", "AZK")),
  expansion("NiP 2021", 2021, era(2021, "device", "REZ", "Plopski", "hampus", "LNZ")),
  expansion("NAVI 2015", 2015, era(2015, "GuardiaN", "flamie", "seized", "Edward", "Zeus")),
  expansion("Cloud9 2015", 2015, era(2015, "Skadoodle", "n0thing", "shroud", "fREAKAZOiD", "sgares")),
  expansion("mousesports 2019", 2019, era(2019, "ropz", "woxic", "frozen", "karrigan", "chrisJ")),
  expansion("MOUZ", 2026, era(2026, "Spinx", "xertioN", "PR", "xelex", "torzsi")),
  expansion("NAVI", 2026, era(2026, "w0nderful", "b1t", "makazze", "iM", "Aleksib")),
  expansion("Aurora", 2026, era(2026, "Wicadia", "Jimpphat", "XANTARES", "woxic", "kyxsan")),
  expansion("1win", 2026, era(2026, "Ax1Le", "fame", "ArtFr0st", "BELCHONOKK", "nafany")),
];

for (const entry of ERA_ROSTER_CATALOG) {
  if (entry.players.length !== 5) throw new Error(`${entry.name} must list five entries; use EMPTY_SPOT for an open place.`);
}

export const catalogPlayers = (entry) => entry.players.filter((player) => player !== EMPTY_SPOT);

const TEAM_NAME_MIGRATIONS = new Map(
  ERA_ROSTER_CATALOG.flatMap((entry) =>
    (entry.aliases || []).map((alias) => [norm(alias), entry.name])
  )
);

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

function slug(value) {
  return norm(value).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function playerSpec(value) {
  return typeof value === "string" ? { displayName: value } : value;
}

export function renameCatalogTeamName(value) {
  return TEAM_NAME_MIGRATIONS.get(norm(value)) || value;
}

const CURRENT_TEAMS = new Set(ERA_ROSTER_CATALOG.filter((entry) => formerNames(entry.name, entry.era).length).map((entry) => norm(entry.name)));
export const isCurrentTeam = (name) => CURRENT_TEAMS.has(norm(name));

// "2026 · Spirit" was the label of a player on a team of today; now it is "Spirit".
export function renameCurrentLabel(label) {
  const [, era, club] = /^(\d{4}) · (.+)$/.exec(String(label || "")) || [];
  const name = club && renameCatalogTeamName(`${club} ${era}`);
  return isCurrentTeam(name) ? name : label;
}

// Text people typed, and evidence that has to stay as it was.
const KEEP_TEXT = new Set(["notes", "fileName", "recoveryFileName", "recoveredBackupName", "botProfileStore", "botProfileRevision"]);
const YEAR_NAMES = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${[...TEAM_NAME_MIGRATIONS.keys()].filter((name) => / 2026$/.test(name))
  .sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}_])`, "giu");

// "Final - Cloud9 2018 vs Spirit 2026" becomes "Final - Cloud9 2018 vs Spirit", wherever a team of today is
// named inside a saved value. IDs and bot names are written differently and stay. Returns the same value when nothing changes.
export function renameTeams(value, key = "") {
  if (typeof value === "string") {
    if (key === "versionLabel") return renameCurrentLabel(value);
    return value.length < 600 && value.includes(" 2026") ? value.replace(YEAR_NAMES, renameCatalogTeamName) : value;
  }
  if (!value || typeof value !== "object") return value;
  let copy = null;
  for (const name of Object.keys(value)) {
    if (KEEP_TEXT.has(name)) continue;
    const next = renameTeams(value[name], Array.isArray(value) ? key : name);
    if (next !== value[name]) { copy ||= Array.isArray(value) ? [...value] : { ...value }; copy[name] = next; }
  }
  return copy || value;
}

// Teams were renamed after some matches were saved. A stale winner name matches
// neither team, which hides the winner and drops the win from team records.
function repairWinnerName(savedMatch) {
  const saved = norm(savedMatch?.winnerName);
  const names = [savedMatch?.team1Name, savedMatch?.team2Name];
  if (!saved || saved === "tie" || !names[0] || !names[1]) return;
  if (names.some((name) => norm(name) === saved)) return;
  const score1 = Number(savedMatch.team1Score);
  const score2 = Number(savedMatch.team2Score);
  if (!Number.isFinite(score1) || !Number.isFinite(score2) || score1 === score2) return;
  savedMatch.winnerName = score1 > score2 ? names[0] : names[1];
}

export function migrateSavedMatchTeamNames(savedMatch) {
  const migrated = structuredClone(savedMatch);
  const match = migrated?.match || migrated;
  (match?.teams || []).forEach((team) => {
    team.name = renameCatalogTeamName(team.name);
  });
  ["team1Name", "team2Name", "winnerTeamName", "loserTeamName"].forEach((key) => {
    if (typeof migrated?.[key] === "string") migrated[key] = renameCatalogTeamName(migrated[key]);
  });
  repairWinnerName(migrated);
  return migrated;
}

// The same renames without a deep copy, for a freshly downloaded history that nothing else holds.
export function renameSavedMatchTeams(savedMatch) {
  if (!savedMatch) return savedMatch;
  const match = savedMatch.match || savedMatch;
  const teams = match.teams?.map((team) => ({ ...team, name: renameCatalogTeamName(team.name) }));
  const renamed = savedMatch.match ? { ...savedMatch, match: teams ? { ...match, teams } : match } : { ...savedMatch, ...(teams && { teams }) };
  ["team1Name", "team2Name", "winnerTeamName", "loserTeamName"].forEach((key) => {
    if (typeof renamed[key] === "string") renamed[key] = renameCatalogTeamName(renamed[key]);
  });
  repairWinnerName(renamed);
  return renamed;
}

export function migrateMatchHistoryTeamNames(matchHistory = []) {
  return (Array.isArray(matchHistory) ? matchHistory : []).map(migrateSavedMatchTeamNames);
}

const TEAM_OBJECT_KEYS = new Set(["team", "team1", "team2", "winner", "loser", "champion", "opponent"]);
const TEAM_ARRAY_KEYS = new Set(["teams", "participants", "seededTeams"]);

function migrateTeamReferences(value, context = "root") {
  if (Array.isArray(value)) {
    return value.map((item) => migrateTeamReferences(item, context === "team-array" ? "team-object" : context));
  }
  if (!value || typeof value !== "object") return value;

  const copy = { ...value };
  if (context === "team-object" && typeof copy.name === "string") {
    copy.name = renameCatalogTeamName(copy.name);
  }
  if (typeof copy.teamName === "string") copy.teamName = renameCatalogTeamName(copy.teamName);
  if (typeof copy.championName === "string") copy.championName = renameCatalogTeamName(copy.championName);

  Object.entries(copy).forEach(([key, child]) => {
    if (key === "name" || key === "teamName" || key === "championName") return;
    const nextContext = TEAM_OBJECT_KEYS.has(key)
      ? "team-object"
      : TEAM_ARRAY_KEYS.has(key)
        ? "team-array"
        : "nested";
    copy[key] = migrateTeamReferences(child, nextContext);
  });
  return copy;
}

export function migrateTournamentTeamNames(tournament) {
  return tournament ? migrateTeamReferences(renameTeams(tournament)) : tournament;
}

export function migrateTournamentHistoryTeamNames(tournamentHistory = []) {
  return (Array.isArray(tournamentHistory) ? tournamentHistory : []).map(migrateTournamentTeamNames);
}

export function migrateSeasonStoreTeamNames(seasonStore) {
  return seasonStore ? migrateTeamReferences(renameTeams(seasonStore)) : seasonStore;
}

export function isEraRosterCatalogCurrent(teamDatabase = []) {
  const teams = Array.isArray(teamDatabase) ? teamDatabase : [];
  const currentTeamNames = new Set(
    teams
      .filter((team) => Number(team?.catalogVersion || 0) >= ROSTER_CATALOG_VERSION)
      .map((team) => norm(team?.catalogKey || team?.name))
  );

  return ERA_ROSTER_CATALOG.every((entry) => currentTeamNames.has(norm(entry.name)));
}

export function applyEraRosterCatalog(teamDatabase = [], playerDatabase = [], { catalog = ERA_ROSTER_CATALOG, version = ROSTER_CATALOG_VERSION } = {}) {
  const teams = structuredClone(Array.isArray(teamDatabase) ? teamDatabase : []);
  const players = structuredClone(Array.isArray(playerDatabase) ? playerDatabase : []);
  const usedTeamIds = new Set();
  const usedNames = new Set(players.map((player) => norm(player.name)));

  catalog.forEach((entry) => {
    const label = versionLabelFor(entry.name, entry.era, entry.shortName);
    const acceptedNames = [entry.name, ...(entry.aliases || [])].map(norm);
    let team = teams.find((candidate) => !usedTeamIds.has(candidate.id) &&
      (acceptedNames.includes(norm(candidate.catalogKey)) || acceptedNames.includes(norm(candidate.name))));
    if (!team) {
      team = { id: `era-team-${slug(entry.name)}`, name: entry.name };
      teams.push(team);
    }
    usedTeamIds.add(team.id);
    team.name = entry.name;
    team.catalogKey = entry.name;
    team.era = entry.era;
    team.catalogVersion = version;

    const priorRoster = players.filter((player) => player.teamId === team.id);
    const activeIds = new Set();

    catalogPlayers(entry).map(playerSpec).forEach((spec) => {
      const displayName = String(spec.displayName || "").trim();
      const requestedInternalName = String(spec.internalName || "").trim();

      // Reuse an existing player on this exact team before generating a new
      // internal bot name. This matters for catalog-version migrations: the
      // global used-name set already contains the saved player's own name, so
      // generating first would manufacture a suffixed duplicate on every
      // roster refresh (for example FL1T_2026 -> FL1T_2026_parivision).
      let player = requestedInternalName
        ? players.find((candidate) => candidate.teamId === team.id && norm(candidate.name) === norm(requestedInternalName))
        : players.find((candidate) =>
            candidate.teamId === team.id &&
            norm(candidate.displayName || candidate.canonicalName || candidate.name) === norm(displayName)
          );

      if (!player) {
        player = players.find(candidate => candidate.teamId === team.id &&
          norm(candidate.canonicalName || candidate.displayName || candidate.name) === norm(displayName));
      }
      // Recover an archived stint only for this same team. A name on another
      // team is a different stint and must never be moved/relabelled in place.
      if (!player) {
        player = players.find((candidate) =>
          candidate.active === false &&
          norm(candidate.canonicalName || candidate.displayName || candidate.name) === norm(displayName) &&
          (candidate.statsTeamId === team.id ||
            acceptedNames.includes(norm(candidate.archivedTeamName)) ||
            [label, `${entry.era} · ${entry.shortName}`].map(norm).includes(norm(candidate.versionLabel)))
        );
      }

      let internalName = String(player?.name || "").trim() || requestedInternalName;
      if (!player && internalName && usedNames.has(norm(internalName))) {
        internalName = makeUniqueInternalPlayerName(displayName, entry.era, entry.shortName, usedNames);
      }
      if (!internalName) {
        internalName = entry.preserveNames
          ? displayName
          : makeUniqueInternalPlayerName(displayName, entry.era, entry.shortName, usedNames);
      }

      if (!player && usedNames.has(norm(internalName))) {
        internalName = makeUniqueInternalPlayerName(displayName, entry.era, entry.shortName, usedNames);
      }

      if (player && entry.preserveNames && !requestedInternalName && norm(player.name) !== norm(internalName)) {
        const ownName = norm(player.name);
        const nameTakenByAnotherPlayer = players.some((candidate) => candidate.id !== player.id && norm(candidate.name) === norm(internalName));
        if (!nameTakenByAnotherPlayer) {
          usedNames.delete(ownName);
          player.name = internalName;
        }
      }

      if (!player) {
        player = {
          id: `era-player-${slug(entry.name)}-${slug(internalName)}`,
          name: internalName,
          teamId: team.id,
        };
        players.push(player);
      }

      usedNames.add(norm(player.name));
      player.teamId = team.id;
      player.statsTeamId = team.id;
      player.displayName = displayName;
      player.canonicalName = displayName;
      player.versionLabel = label;
      player.era = entry.era;
      player.active = true;
      player.catalogVersion = version;
      activeIds.add(player.id);
    });

    priorRoster.forEach((player) => {
      if (activeIds.has(player.id)) return;
      player.teamId = "";
      player.active = false;
      player.archivedTeamName = entry.name;
    });
  });

  return { teams, players };
}
