// The main colour of each picture, measured from the picture and made a little stronger for maps. Pages tint their background with it.
// White, black and grey logos have no colour of their own, so they are left out and the page stays neutral.
import { useLayoutEffect } from "react";
import { playerPicture } from "./art.js";
import { PHOTO_CREDITS } from "./photoCredits.js";
import { teamTag } from "./teamTag.js";

const MAPS = { ancient: "#4f7030", anubis: "#946b40", cache: "#4f86a3", dust2: "#a87f4c", dustii: "#a87f4c", inferno: "#94512a", mirage: "#966c33", nuke: "#3f78b8", overpass: "#8a6c3e" };
// Bright yellows turn olive on a dark page, so those teams use a warmer gold or a deeper green.
const TEAMS = {
  APK: "#f26522", AST: "#ee3a44", AVG: "#a41b1f", BB: "#fe4655", BNE: "#e7102e", C9: "#0092e0", CPHF: "#ef7d13", CR4: "#ed2328", ENCE: "#c7843a", EF: "#998a65",
  FLC: "#01be6e", FAZE: "#e4002b", FNC: "#ff5900", FUT: "#eb1a39", G2: "#d21f27", GMB: "#d22228", IMT: "#01b2aa", ITB: "#ef3743", LGC: "#eebf16", TL: "#3d6299", LG: "#1b6f9b",
  LVG: "#b78e38", M80: "#a8b020", MIBR: "#e0ba06", MGLZ: "#c5a354", MOUZ: "#ff0000", NAVI: "#e6b000", NEM: "#ff1a22", "9Z": "#7a3fff", NIP: "#93b800", NRG: "#f63d0a", OUT: "#9227dc",
  VG: "#b01217", IBP: "#a3181b", AUR: "#11b5ac",
  PAIN: "#ee2524", PARI: "#00c7b1", RNG: "#a3122a", TYL: "#b7312e", VIT: "#f0b400", VP: "#fc5000",
};
// Line-ups shown with an older logo in another colour.
const ERA_TEAMS = { "nip 2014": "#a07c50", "fnatic 2015": "#f29a1f", "liquid 2016": "#5b9fd3", "heroic 2021": "#d02232", "mousesports 2019": "#ba1339", "nrg 2019": null };
const PORTRAIT = "#5b7590"; // The blue studio wall behind every game portrait. Other photos carry their own colour.

export const mapTone = (map) => MAPS[String(map || "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^de/, "")] || null;
export const teamTone = (team) => {
  const era = ERA_TEAMS[String(team || "").trim().toLowerCase()];
  return (era === undefined ? TEAMS[teamTag(team)] : era) || null;
};
// A player's picture sets the colour; without one their team's logo does.
export const playerTone = (player, team) => {
  const file = playerPicture(player, team)?.file;
  return file ? PHOTO_CREDITS[file]?.tone || PORTRAIT : teamTone(team);
};

// Tints the page while the calling component is on screen. The latest caller wins.
const callers = [];
const paint = () => {
  const tone = callers.at(-1)?.tone;
  if (tone) document.documentElement.style.setProperty("--tone", tone); else document.documentElement.style.removeProperty("--tone");
};
export function usePageTone(tone) {
  useLayoutEffect(() => {
    if (!tone) return undefined;
    const caller = { tone };
    callers.push(caller); paint();
    return () => { callers.splice(callers.indexOf(caller), 1); paint(); };
  }, [tone]);
}
