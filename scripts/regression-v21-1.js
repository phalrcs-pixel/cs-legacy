import assert from "node:assert/strict";
import {
  bindCompanionLiveMatchToActiveSession,
  canonicalizeLivePayload,
} from "../shared/statEngine/liveSessionBinding.js";

function match(token, map = "Mirage", players = ["Jame","buster","qikert","SANJI","AdreN","SunPayus","maden","Magisk","Snappi","BOROS"]) {
  return {
    liveSessionToken: token,
    matchName: "MLT - Losers Round 2 - Virtus.pro 2014 vs Falcons - Map 1",
    map,
    teams: [
      { id: "team-1", name: "Virtus.pro 2014" },
      { id: "team-2", name: "Falcons" },
    ],
    players: players.map((name, i) => ({ id: `p${i}`, name, teamId: i < 5 ? "team-1" : "team-2" })),
    rounds: [{ number: 1, winnerTeamId: "" }],
  };
}

const active = { sessionId: "session-current", match: match("session-current") };
const staleTokenCurrentRoster = { sessionId: "session-stale", match: match("session-stale"), status: "live" };
const rebound = bindCompanionLiveMatchToActiveSession(active, staleTokenCurrentRoster);
assert.equal(rebound.accepted, true);
assert.equal(rebound.rebound, true);
assert.equal(rebound.liveMatch.sessionId, "session-current");
assert.equal(rebound.liveMatch.match.liveSessionToken, "session-current");
console.log("✓ stale token + current roster/map safely rebinds to canonical session");

const previousRoster = match("session-stale", "Mirage", ["pronax","olofmeister","flusha","JW","KRIMZ","bLitz","Techno","Senzu","mzinho","910"]);
const rejected = bindCompanionLiveMatchToActiveSession(active, { sessionId: "session-stale", match: previousRoster });
assert.equal(rejected.accepted, false);
console.log("✓ stale previous-match roster is still rejected");

const wrongMap = bindCompanionLiveMatchToActiveSession(active, { sessionId: "session-stale", match: match("session-stale", "Cache") });
assert.equal(wrongMap.accepted, false);
console.log("✓ matching roster on wrong map is rejected");

const canonical = canonicalizeLivePayload({ sessionId: "abc", match: match("wrong") });
assert.equal(canonical.match.liveSessionToken, "abc");
console.log("✓ browser live payload always stores sessionId in match.liveSessionToken");
