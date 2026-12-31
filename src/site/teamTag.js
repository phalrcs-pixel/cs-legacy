// Short broadcast names. The year in a team name is its line-up, so every NAVI line-up is NAVI.
const TAGS = {
  navi: "NAVI", astralis: "AST", "virtus.pro": "VP", outsiders: "OUT", vitality: "VIT", fnatic: "FNC", luminosity: "LG", falcons: "FLC",
  faze: "FAZE", spirit: "SPR", furia: "FUR", nip: "NIP", g2: "G2", liquid: "TL", nrg: "NRG", heroic: "HRC",
  mouz: "MOUZ", ence: "ENCE", cloud9: "C9", gambit: "GMB", envyus: "NV", envy: "NV", big: "BIG", complexity: "COL",
  gamerlegion: "GL", "the mongolz": "MGLZ", north: "NTH", "eternal fire": "EF", pain: "PAIN", b8: "B8", mibr: "MIBR", m80: "M80",
  legacy: "LGC", "9z": "9Z", fut: "FUT", betboom: "BB", parivision: "PARI", "bc.game": "BCG", "100 thieves": "100T", tyloo: "TYL",
  "lynn vision": "LVG", renegades: "RNG", immortals: "IMT", avangar: "AVG", cr4zy: "CR4", "bad news eagles": "BNE", "copenhagen flames": "CPHF", "into the breach": "ITB",
  mousesports: "MOUZ", verygames: "VG", ibuypower: "IBP", aurora: "AUR", "1win": "1WIN",
  apeks: "APK", saw: "SAW", nemiga: "NEM", magic: "MGC", "inner circle": "IC", hotu: "HOTU", jijiehao: "JJH",
};

export function teamTag(name) {
  const club = String(name || "").replace(/\s+\d{4}$/, "").trim();
  const words = club.split(/\s+/).filter(Boolean);
  return TAGS[club.toLowerCase()] || (words.length > 1 ? words.map((word) => word[0]).join("") : club).slice(0, 4).toUpperCase() || "?";
}
