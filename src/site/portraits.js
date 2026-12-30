// The game's portraits are from about 2015 to 2017. Each one was checked by eye and belongs to one club only:
// the club on the shirt, or for a plain shirt the club that player was at. Other clubs show their logo instead.
const BY_CLUB = {
  AST: "device dupreeh gla1ve xyp9x", C9: "skadoodle stewie2k", FAZE: "rain", FNC: "flusha jw krimz olofmeister",
  GMB: "adren dosia mou", LG: "boltz", NIP: "friberg getright xizt", NV: "apex happy kennys nbk",
  RNG: "azr jks", TL: "elige", VP: "byali neo pasha snax taz",
};
export const PORTRAITS = new Map(Object.entries(BY_CLUB).flatMap(([club, names]) => names.split(" ").map((name) => [name, club])));
