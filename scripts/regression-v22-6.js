import fs from 'node:fs';
const css = fs.readFileSync('src/App.css', 'utf8');
const page = fs.readFileSync('src/pages/TournamentPage.jsx', 'utf8');
const checks = [
  ['group stage still rendered', page.includes('tournament-group-layout-v18')],
  ['group layout stacked', /v22\.6[\s\S]*\.tournament-group-layout-v18\s*\{[\s\S]*?flex-direction:\s*column/.test(css)],
  ['desktop fixtures 3 columns', /v22\.6[\s\S]*\.tournament-group-matches-v18\s*\{[\s\S]*?repeat\(3/.test(css)],
  ['tablet fixtures 2 columns', /max-width:\s*1050px[\s\S]*?repeat\(2/.test(css)],
  ['mobile fixtures 1 column', /max-width:\s*700px[\s\S]*?grid-template-columns:\s*1fr/.test(css)],
  ['standings no forced 500px width', /v22\.6[\s\S]*?\.tournament-group-standings-v18 table\s*\{[\s\S]*?min-width:\s*0/.test(css)],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed++;
}
if (failed) process.exit(1);
