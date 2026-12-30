// Pictures in public/art: team logos, player portraits and map photos from the game's own files.
import { PORTRAITS } from "./portraits.js";
import { teamTag } from "./teamTag.js";

const LOGOS = {
  NAVI: "navi", AST: "astr", VP: "vp", OUT: "out", VIT: "vita", FNC: "fntc", LG: "lumik", FLC: "fal", FAZE: "faze", SPR: "spir", FUR: "furi",
  NIP: "nip", G2: "g2", TL: "liq", NRG: "nrg", HRC: "hero", MOUZ: "mouz", ENCE: "ence", C9: "c9", GMB: "gamb", NV: "nv", BIG: "big", COL: "col",
  GL: "gl", MGLZ: "mngz", NTH: "nor", EF: "eter", PAIN: "pain", B8: "b8", MIBR: "mibr", M80: "m80", LGC: "lgcy", "9Z": "nine", FUT: "fut", BB: "bbt",
  PARI: "pari", "100T": "thv", TYL: "tyl", LVG: "lynn", RNG: "ren", IMT: "imt", AVG: "avg", CR4: "cr4z", BNE: "bne", CPHF: "cope", ITB: "itb",
  APK: "apex", SAW: "saw", NEM: "nemi",
};
const MAPS = { mirage: "mirage", inferno: "inferno", cache: "cache", anubis: "anubis", ancient: "ancient", dustii: "dust2", dust2: "dust2", nuke: "nuke", overpass: "overpass" };
const plain = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function teamLogo(name) {
  const file = LOGOS[teamTag(name)];
  return file ? `/art/logos/${file}.svg` : null;
}

// A portrait only when there is one of this player with this exact team and year.
export function playerPortrait(player, team) {
  const names = typeof player === "string" ? [player] : [player?.displayName, player?.name];
  const pictures = PORTRAITS[String(team || "").trim()];
  const file = pictures && names.map((name) => pictures[plain(String(name || "").replace(/[_ ]20\d\d$/, ""))]).find(Boolean);
  return file ? `/art/players/${file}.webp` : null;
}

export function mapPhoto(name, small = false) {
  const file = MAPS[plain(name).replace(/^de/, "")];
  return file ? `/art/maps/${file}${small ? "-small" : ""}.webp` : null;
}
