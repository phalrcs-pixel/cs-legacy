import { EQUIP_TIER } from "./rating3.js";

const PRICES = {
  ak47: 2700, m4a1: 3100, m4a1_silencer: 2900, aug: 3300, sg556: 3000, awp: 4750, scar20: 5000, g3sg1: 5000,
  famas: 2050, galilar: 1800, ssg08: 1700, ump45: 1200, p90: 2350, bizon: 1400, mp7: 1500, mp9: 1250, mac10: 1050,
  mp5sd: 1500, xm1014: 2000, nova: 1050, mag7: 1300, sawedoff: 1100, negev: 1700, m249: 5200,
};
const PISTOLS = { deagle: 700, p250: 300, tec9: 500, fiveseven: 500, cz75a: 500, elite: 300, revolver: 600 };
const FULL = new Set(["ak47", "m4a1", "m4a1_silencer", "aug", "sg556", "awp", "scar20", "g3sg1"]);

const PLAYER = /"([^"<]+)<\d+><[^>]*><(CT|TERRORIST)>"/g;
const nameKey = (name) => String(name || "").trim().toLowerCase();
const seconds = (line) => {
  const match = line.match(/ - (\d\d):(\d\d):(\d\d):/);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0;
};

function describe(kit) {
  const value = 200 + (PRICES[kit.primary] || 0) + (PISTOLS[kit.pistol] || 0) + kit.armor;
  const tier = FULL.has(kit.primary) ? EQUIP_TIER.full
    : kit.primary || value >= 1500 ? EQUIP_TIER.light : EQUIP_TIER.pistol;
  return { value, tier };
}

// Turns one match's section of a CS:GO log into rounds for calculateRating3.
// Logs list purchases but not pickups, so a weapon a player is seen using also
// counts as theirs. Survivors keep their equipment until the sides change.
export function readRating3Rounds(logText, players, hostTimescale = 1) {
  const byName = new Map(players.map((player) => [nameKey(player.name), player]));
  const tradeWindow = 5 / Math.max(0.1, Number(hostTimescale) || 1);
  const newKit = () => ({ primary: "", pistol: "", armor: 0 });
  const kits = new Map(players.map((player) => [player.id, newKit()]));
  const rounds = [];
  const teamSide = {};
  let previousSide = "";
  let round = null;

  const open = () => ({ side: {}, equip: {}, winner: "", events: [], damage: [], health: {}, hits: {}, dead: new Set(), ended: false });
  const hold = (id, weapon) => {
    const kit = kits.get(id);
    if (PRICES[weapon] && PRICES[weapon] > (PRICES[kit.primary] || 0)) kit.primary = weapon;
    else if (PISTOLS[weapon] && !kit.pistol) kit.pistol = weapon;
  };
  const close = () => {
    if (!round) return;
    players.forEach((player) => {
      round.side[player.id] = teamSide[player.teamId];
      round.equip[player.id] = describe(kits.get(player.id));
    });
    if (round.winner && round.side[players[0].id]) rounds.push(round);
    round.dead.forEach((id) => kits.set(id, newKit()));
    round = null;
  };

  const lines = String(logText || "").split(/\r?\n/);
  // Logging can begin after the pistol round has started.
  const firstStart = lines.findIndex((line) => line.includes('World triggered "Round_Start"'));
  const firstEnd = lines.findIndex((line) => line.includes('World triggered "Round_End"'));
  if (firstEnd !== -1 && (firstStart === -1 || firstEnd < firstStart)) round = open();

  for (const line of lines) {
    if (line.includes(": Game Over: ")) break;
    if (line.includes("Starting Freeze period")) { close(); continue; }
    if (line.includes('World triggered "Round_Start"')) { close(); round = open(); continue; }
    if (line.includes('World triggered "Round_End"')) { if (round) round.ended = true; continue; }
    if (line.includes("switched from team")) continue;

    const result = line.match(/Team "(CT|TERRORIST)" triggered "SFUI_Notice/);
    if (result) { if (round) round.winner = result[1] === "CT" ? "CT" : "T"; continue; }

    const [first, second] = [...line.matchAll(PLAYER)].map((match) => ({
      player: byName.get(nameKey(match[1])), side: match[2] === "CT" ? "CT" : "T",
    }));
    if (!first?.player) continue;
    if (!round?.ended) {
      teamSide[first.player.teamId] = first.side;
      const opponent = players.find((player) => player.teamId !== first.player.teamId);
      if (opponent) teamSide[opponent.teamId] = first.side === "CT" ? "T" : "CT";
      const side = teamSide[players[0].teamId];
      // Halftime and overtime swaps take everyone's equipment away.
      if (previousSide && previousSide !== side) players.forEach((player) => kits.set(player.id, newKit()));
      previousSide = side;
    }

    const bought = line.match(/ purchased "([^"]+)"/);
    if (bought) {
      const kit = kits.get(first.player.id);
      if (bought[1] === "item_kevlar") kit.armor = Math.max(kit.armor, 650);
      else if (bought[1] === "item_assaultsuit") kit.armor = 1000;
      else if (PRICES[bought[1]]) kit.primary = bought[1];
      else if (PISTOLS[bought[1]]) kit.pistol = bought[1];
      continue;
    }
    if (!round) continue;

    const time = seconds(line);
    const weapon = line.match(/ with "([^"]+)"/)?.[1];
    if (line.includes(" attacked ") && second?.player) {
      const before = round.health[second.player.id] ?? 100;
      const after = Math.max(0, Number(line.match(/\(health "(-?\d+)"\)/)?.[1]) || 0);
      const logged = Number(line.match(/\(damage "(\d+)"\)/)?.[1]) || 0;
      const hp = Math.min(logged, Math.max(0, before));
      round.health[second.player.id] = after;
      if (first.player.teamId === second.player.teamId) continue;
      hold(first.player.id, weapon);
      round.damage.push({ by: first.player.id, to: second.player.id, hp });
      const hits = (round.hits[second.player.id] ??= {});
      hits[first.player.id] = (hits[first.player.id] || 0) + hp;
    } else if (line.includes(" assisted killing ") && second?.player) {
      const kill = round.events.findLast((event) => event.victimId === second.player.id);
      if (kill && first.player.teamId !== second.player.teamId) kill.assistId = first.player.id;
    } else if (line.includes(" killed ") && second?.player) {
      const enemy = first.player.teamId !== second.player.teamId;
      if (enemy) hold(first.player.id, weapon);
      const avenged = enemy && round.events.findLast((event) => event.type === "kill"
        && event.killerId === second.player.id && time - event.time <= tradeWindow);
      round.events.push({
        time, type: "kill", killerId: enemy ? first.player.id : "", victimId: second.player.id,
        damage: { ...round.hits[second.player.id] }, tradedId: avenged ? avenged.victimId : "", afterEnd: round.ended,
      });
      round.dead.add(second.player.id);
    } else if (/ committed suicide | was killed by the bomb/.test(line)) {
      round.events.push({ time, type: "kill", killerId: "", victimId: first.player.id, afterEnd: round.ended });
      round.dead.add(first.player.id);
    } else if (line.includes('triggered "Planted_The_Bomb"')) {
      round.events.push({ time, type: "plant", afterEnd: round.ended });
    }
  }
  close();
  return rounds;
}
