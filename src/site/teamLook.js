// Broadcast tag and flat colours for each club: [tag, background, text].
// The year in a team name is its line-up, so every NAVI line-up shares one look.
const CLUBS = {
  navi: ["NAVI", "#ffdf1b", "#14130c"], astralis: ["AST", "#d8232f", "#ffffff"], "virtus.pro": ["VP", "#f26a21", "#140b05"], outsiders: ["OUT", "#f26a21", "#140b05"],
  vitality: ["VIT", "#f7e01c", "#131107"], fnatic: ["FNC", "#ff5900", "#160a03"], luminosity: ["LG", "#1fa7e0", "#04131b"], falcons: ["FLC", "#17a267", "#03150d"],
  faze: ["FAZE", "#c8102e", "#ffffff"], spirit: ["SPR", "#e9e6df", "#15161a"], furia: ["FUR", "#f0efec", "#101010"], nip: ["NIP", "#d9c069", "#15120a"],
  g2: ["G2", "#e6e6e6", "#141414"], liquid: ["TL", "#12306b", "#ffffff"], nrg: ["NRG", "#ec5a24", "#160803"], heroic: ["HRC", "#b59a5b", "#14100a"],
  mouz: ["MOUZ", "#e2001a", "#ffffff"], ence: ["ENCE", "#3866d6", "#ffffff"], cloud9: ["C9", "#23a9e1", "#04141c"], gambit: ["GMB", "#3a3a40", "#ffffff"],
  envyus: ["NV", "#2f63d8", "#ffffff"], envy: ["NV", "#2f63d8", "#ffffff"], big: ["BIG", "#dcdcdc", "#141414"], complexity: ["COL", "#1d4fa1", "#ffffff"],
  gamerlegion: ["GL", "#5e7cf0", "#070b1c"], "the mongolz": ["MGLZ", "#d9a336", "#150e02"], north: ["NTH", "#1c8f9c", "#03181b"], "eternal fire": ["EF", "#c62d42", "#ffffff"],
  pain: ["PAIN", "#c81c1c", "#ffffff"], b8: ["B8", "#f3c40f", "#151003"], mibr: ["MIBR", "#e8e8e8", "#101010"], m80: ["M80", "#2ec4a0", "#04180f"], legacy: ["LGC", "#76b82a", "#0a1403"],
  "9z": ["9Z", "#6a3fc0", "#ffffff"], fut: ["FUT", "#d3202a", "#ffffff"], betboom: ["BB", "#e01c2c", "#ffffff"], parivision: ["PARI", "#34d0c3", "#04181a"], "bc.game": ["BCG", "#36c45a", "#04160a"],
  "100 thieves": ["100T", "#e0212b", "#ffffff"], tyloo: ["TYL", "#c31f26", "#ffffff"], "lynn vision": ["LVG", "#3558c4", "#ffffff"], renegades: ["RNG", "#d2452b", "#ffffff"], immortals: ["IMT", "#23b5b0", "#031716"],
  avangar: ["AVG", "#2e6fc9", "#ffffff"], cr4zy: ["CR4", "#e4bd24", "#151002"], "bad news eagles": ["BNE", "#c4242b", "#ffffff"], "copenhagen flames": ["CPHF", "#ec6a2c", "#160903"],
  "into the breach": ["ITB", "#8fd14f", "#0b1503"], apeks: ["APK", "#e5e1d8", "#141310"], saw: ["SAW", "#d8d8d8", "#131313"], nemiga: ["NEM", "#e0492f", "#ffffff"], magic: ["MGC", "#8a55d8", "#ffffff"],
  "inner circle": ["IC", "#c9a24a", "#150f03"], hotu: ["HOTU", "#4a86d8", "#06101f"], jijiehao: ["JJH", "#e08a2c", "#160c02"],
};
const SPARE = [["#1f4fd1", "#ffffff"], ["#b3261a", "#ffffff"], ["#0f7a58", "#ffffff"], ["#e0a21a", "#150e02"], ["#e4dfd2", "#15171c"]];

export function teamLook(name) {
  const club = String(name || "").replace(/\s+\d{4}$/, "").trim();
  const known = CLUBS[club.toLowerCase()];
  if (known) return { tag: known[0], background: known[1], color: known[2] };
  const sum = [...club].reduce((total, char) => total + char.codePointAt(0), 0);
  const [background, color] = SPARE[sum % SPARE.length];
  const words = club.split(/\s+/).filter(Boolean);
  return { tag: (words.length > 1 ? words.map((word) => word[0]).join("") : club).slice(0, 4).toUpperCase() || "?", background, color };
}
