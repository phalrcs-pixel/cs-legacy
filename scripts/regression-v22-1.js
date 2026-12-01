import fs from "node:fs";
const r=(p)=>fs.readFileSync(p,"utf8"); const c=(n,x)=>{if(!x)throw new Error(n);console.log("✓ "+n)};
const h=r("src/pages/HomePage.jsx"),p=r("src/pages/PublicPortal.jsx"),t=r("src/pages/TournamentHistoryPage.jsx");
c("admin Seasons navigation",h.includes('setPage("seasons")'));
c("public Seasons navigation",p.includes('["seasons", "Seasons"]')&&p.includes('<SeasonsPage'));
c("public history receives matchHistory",p.includes('matchHistory={matchHistory}')&&p.includes('viewTournamentStats={viewTournamentStats}'));
c("history stats action",t.includes("Tournament Statistics"));
c("historical stats route",p.includes("historical-tournament-stats"));
console.log("v22.1 regression passed");
