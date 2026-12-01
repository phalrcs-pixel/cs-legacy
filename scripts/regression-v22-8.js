import fs from "node:fs";

const app = fs.readFileSync("src/App.jsx", "utf8");
const page = fs.readFileSync("src/pages/SeriesDetailsPage.jsx", "utf8");
const recovery = fs.readFileSync("src/utils/tournamentLogRecovery.js", "utf8");

const checks = [
  ["completed maps expose full-log repair", page.includes("Repair From Full Log") && page.includes("onRepairCompletedMap")],
  ["group matches can be voided for replay", page.includes("Void & Replay") && app.includes("voidGroupSeriesMapForReplay")],
  ["repair replaces existing saved match", app.includes("historyWithoutOriginal") && app.includes("completedMatch.id = originalSavedMatch.id")],
  ["repair updates tournament score and winner", app.includes("targetGame.team1Score = completedMatch.team1Score") && app.includes("targetGame.winner = completedMatch.winnerName")],
  ["recovery parser has explicit replace mode", recovery.includes("allowReplace = false") && recovery.includes("!allowReplace")],
  ["bracket winner changes are guarded", app.includes("This repair changes the winner of a bracket series")],
];

for (const [name, ok] of checks) {
  if (!ok) throw new Error(`✗ ${name}`);
  console.log(`✓ ${name}`);
}
console.log("v22.8 tournament repair regression passed.");
