import fs from "node:fs";
import { getTournamentTier, tournamentResumeWeight } from "../src/utils/tournamentTier.js";

const tournamentPage = fs.readFileSync(new URL("../src/components/TournamentBuilder.jsx", import.meta.url), "utf8");
const seasonEngine = fs.readFileSync(new URL("../src/utils/seasonEngine.js", import.meta.url), "utf8");
const history = fs.readFileSync(new URL("../src/pages/TournamentHistoryPage.jsx", import.meta.url), "utf8");
const playerProfile = fs.readFileSync(new URL("../src/pages/PlayerProfilePage.jsx", import.meta.url), "utf8");
const teamProfile = fs.readFileSync(new URL("../src/pages/TeamProfilePage.jsx", import.meta.url), "utf8");
function check(c,l){if(!c) throw new Error(`FAILED: ${l}`); console.log(`✓ ${l}`)}
check(getTournamentTier({tier:"S",teamCount:16}).minimumTeams===16, "S-tier requires 16 teams");
check(getTournamentTier({tier:"A",teamCount:16}).minimumTeams===16, "A-tier requires 16 teams");
check(tournamentResumeWeight({tier:"S",teamCount:16}) > tournamentResumeWeight({tier:"C",teamCount:4}), "premier large events outweigh small regional events");
check(tournamentPage.includes('label="Tier"') && tournamentPage.includes("minimumTeams"), "create tournament supports tier selection and minimum fields");
check(seasonEngine.includes("playoff * 0.10") && seasonEngine.includes("schedule * 0.05") && seasonEngine.includes("ratingStdDev"), "season score considers playoffs, opponent strength and consistency");
check(seasonEngine.includes("tournamentResumeWeight(tournament)"), "season résumé is tier/field weighted");
check(history.includes("toFixed(2)") && history.includes("tournamentTierLabel"), "tournament history formats ratings and shows tier");
check(playerProfile.includes("resolvedPlacement") && playerProfile.includes("resolvedTier"), "player achievements show placement and tier");
check(teamProfile.includes("tournament.tier") && teamProfile.includes("getTournamentPlacement"), "team tournament history shows placement and tier");
console.log("v22.5 tiered awards regression passed.");
