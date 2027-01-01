// Pictures in public/art: team logos, player portraits and map photos from the game's own files.
import { renameCatalogTeamName } from "../data/eraRosterCatalog.js";
import { PHOTO_CREDITS } from "./photoCredits.js";
import { OTHER_YEARS, PORTRAITS } from "./portraits.js";
import { teamTag } from "./teamTag.js";

const LOGOS = {
  NAVI: "navi", AST: "astr", VP: "vp", OUT: "out", VIT: "vita", FNC: "fntc", LG: "lumik", FLC: "fal", FAZE: "faze", SPR: "spir", FUR: "furi",
  NIP: "nip", G2: "g2", TL: "liq", NRG: "nrg", HRC: "hero", MOUZ: "mouz", ENCE: "ence", C9: "c9", GMB: "gamb", NV: "nv", BIG: "big", COL: "col",
  GL: "gl", MGLZ: "mngz", NTH: "nor", EF: "eter", PAIN: "pain", B8: "b8", MIBR: "mibr", M80: "m80", LGC: "lgcy", "9Z": "nine", FUT: "fut", BB: "bbt",
  PARI: "pari", "100T": "thv", TYL: "tyl", LVG: "lynn", RNG: "ren", IMT: "imt", AVG: "avg", CR4: "cr4z", BNE: "bne", CPHF: "cope", ITB: "itb",
  APK: "apex", SAW: "saw", NEM: "nemi", VG: "vg", IBP: "ibp", AUR: "aurora", "1WIN": "1win",
  MGC: "magic.webp", IC: "ice.webp", HOTU: "hotu.webp", JJH: "jjh.webp", BCG: "bcg.webp",
};
// Line-ups from before a club changed its logo keep the one they played under, taken from the stickers of that time.
const ERA_LOGOS = {
  "virtus.pro 2014": "vp-2014.webp", "nip 2014": "nip-2014.webp", "fnatic 2015": "fntc-2015.webp", "liquid 2016": "liq-2016.webp", "gambit 2017": "gamb-2017.webp",
  "faze 2018": "faze-old.svg", "faze 2022": "faze-old.svg", "ence 2019": "ence-2019.webp", "nrg 2019": "nrg-2019.webp", "mousesports 2019": "mss.svg",
  "heroic 2021": "hero-2021.webp", "gamerlegion 2023": "gl-2023.webp",
};
const MAPS = { mirage: "mirage", inferno: "inferno", cache: "cache", anubis: "anubis", ancient: "ancient", dustii: "dust2", dust2: "dust2", nuke: "nuke", overpass: "overpass" };
const plain = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function teamLogo(name) {
  const era = ERA_LOGOS[String(name || "").trim().toLowerCase()];
  if (era) return `/art/logos/${era}`;
  const file = LOGOS[teamTag(name)];
  return file ? `/art/logos/${file.includes(".") ? file : `${file}.svg`}` : null;
}

// Every picture there is of a player, whichever team or year it is from. A wide one shows the shirt, so it is shown closer up.
const yearOf = (team) => Number(String(team || "").match(/20\d\d$/)?.[0]) || 2026;
const PICTURES = new Map();
const addPicture = (key, file, year, from, wide = false) => { if (!PICTURES.has(key)) PICTURES.set(key, []); PICTURES.get(key).push({ file, year, from, wide }); };
for (const [team, players] of Object.entries(PORTRAITS)) for (const [key, file] of Object.entries(players)) {
  const taken = PHOTO_CREDITS[file]?.year;
  // The game's studio portraits carry no date, so those are described by the team instead.
  addPicture(key, file, taken || yearOf(team), taken ? String(taken) : team.replace(/ 20\d\d$/, ""), true);
}
for (const [key, files] of Object.entries(OTHER_YEARS)) for (const file of files) addPicture(key, file, PHOTO_CREDITS[file].year, String(PHOTO_CREDITS[file].year));

// The picture of this player with this team and year. Without one, the closest in time, and `from` says where it is from.
export function playerPicture(player, team) {
  const names = (typeof player === "string" ? [player] : [player?.displayName, player?.name]).map((name) => plain(String(name || "").replace(/[_ ]20\d\d$/, "")));
  const exact = names.map((name) => PORTRAITS[String(renameCatalogTeamName(team) || "").trim()]?.[name]).find(Boolean);
  if (exact) return { file: exact, src: `/art/players/${exact}.webp`, from: null };
  const others = names.map((name) => PICTURES.get(name)).find(Boolean);
  if (!others) return null;
  const year = yearOf(team);
  const { file, from, wide } = [...others].sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))[0];
  return { file, src: `/art/players/${file}.webp`, from, wide };
}
export const playerPortrait = (player, team) => playerPicture(player, team)?.src || null;

export function mapPhoto(name, small = false) {
  const file = MAPS[plain(name).replace(/^de/, "")];
  return file ? `/art/maps/${file}${small ? "-small" : ""}.webp` : null;
}
