// One picture per player, team and year, so every version of a player has their own.
// Each was checked by eye: the right club's shirt, and taken within about two years of that line-up.
// Files listed in photoCredits.js are photos from events; the rest are the game's own studio portraits.
// A player missing here shows their closest picture from another year, marked as such, or else their team's logo.
export const PORTRAITS = {
  "Astralis 2018": { device: "device", dupreeh: "dupreeh", gla1ve: "gla1ve", magisk: "magisk-2018", xyp9x: "xyp9x" },
  "BIG 2020": { k1to: "k1to", tabsen: "tabsen-2020", tizian: "tizian", xantares: "xantares" },
  "BIG 2026": { jdc: "jdc" },
  "Cloud9 2018": { skadoodle: "skadoodle", stewie2k: "stewie2k" },
  "ENCE 2019": { aleksib: "aleksib" },
  "EnVyUs 2015": { apex: "apex", happy: "happy", kennys: "kennys", nbk: "nbk" },
  "FaZe 2022": { broky: "broky", karrigan: "karrigan-2022", rain: "rain", ropz: "ropz-2022" },
  "Fnatic 2015": { flusha: "flusha", jw: "jw", krimz: "krimz", olofmeister: "olofmeister" },
  "G2 2023": { m0nesy: "m0nesy-2023", niko: "niko-2023" },
  "Gambit 2017": { adren: "adren", dosia: "dosia", mou: "mou" },
  "Liquid 2019": { elige: "elige-2019", nitr0: "nitr0", stewie2k: "stewie2k-2019", twistzz: "twistzz-2019" },
  "Luminosity 2016": { boltz: "boltz", fallen: "fallen-2016" },
  "NAVI 2021": { s1mple: "s1mple-2021" },
  "NiP 2014": { friberg: "friberg", getright: "getright", xizt: "xizt" },
  "Spirit 2026": { donk: "donk", tn1r: "tn1r-2025" },
  "Virtus.pro 2014": { byali: "byali", neo: "neo", pashabiceps: "pasha", snax: "snax", taz: "taz" },
  // From 2023 and 2024, during the same unbroken time at the club. Nothing newer has a licence that can be trusted.
  "Vitality 2026": { apex: "apex-2023", flamez: "flamez-2024", zywoo: "zywoo" },
};

// Photos that do not match any line-up on the site, by player. Used only when there is no exact one above.
export const OTHER_YEARS = {
  adren: ["adren-2019"],
  aizy: ["aizy-2015"],
  allu: ["allu-2015"],
  coldzera: ["coldzera-2020"],
  device: ["device-2020"],
  f0rest: ["f0rest-2019"],
  fnx: ["fnx-2010"],
  kioshima: ["kioshima-2017"],
  kyousuke: ["kyousuke-2024"],
  shox: ["shox-2018"],
  tabsen: ["tabsen-2022"],
  zeus: ["zeus-2020"],
};
