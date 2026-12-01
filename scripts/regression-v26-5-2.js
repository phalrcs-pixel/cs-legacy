import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = fs.readFileSync(path.join(here, "..", "src", "App.jsx"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(app.includes("const embeddedTournamentMatch = match?.tournamentContext || null;"), "finishMatch must fall back to embedded tournament context");
assert(app.includes("activeTournamentMatch || embeddedTournamentMatch"), "embedded tournament context must be used when active link is missing");
assert(app.includes("tournamentContext: {"), "tournament-started matches must embed tournament context");
assert(app.includes("let tournamentAfterCompletion = tournament;"), "finishMatch must build the post-map tournament before syncing");
assert(app.includes("tournament: tournamentAfterCompletion,"), "durable backup must contain the post-map bracket state");
assert(app.includes('safeLocalStorageSet(\n      "counterStrikeTournament",\n      JSON.stringify(tournamentAfterCompletion)'), "post-map bracket must be persisted immediately");
assert(app.includes(".match(/\\bMap\\s+(\\d+)\\b/i)"), "reconnect must recover missing game number from match name");

const syncPos = app.indexOf("tournament: tournamentAfterCompletion,");
const applyPos = app.indexOf("tournamentAfterCompletion = applyCompletedMapToTournament(");
assert(applyPos >= 0 && syncPos > applyPos, "tournament update must be calculated before backup sync");

console.log("v26.5.2 tournament persistence regression passed");
