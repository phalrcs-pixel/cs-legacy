import fs from 'node:fs';
import assert from 'node:assert/strict';

const bot = fs.readFileSync('src/pages/BotProfileCenterPage.jsx', 'utf8');
const tournament = fs.readFileSync('src/pages/TournamentPage.jsx', 'utf8');
const future = fs.readFileSync('src/components/FutureTournamentManager.jsx', 'utf8');
const newMatch = fs.readFileSync('src/pages/NewMatchPage.jsx', 'utf8');
const testLab = fs.readFileSync('src/pages/TestLabPage.jsx', 'utf8');
const css = fs.readFileSync('src/App.css', 'utf8');

assert.match(bot, /row\.rating != null && Number\.isFinite\(Number\(row\.rating\)\)/);
assert.match(tournament, /compact \? "TBD" : "To Be Determined"/);
assert.match(tournament, /compact \? `FT\$\{requiredWins\}`/);
for (const source of [future, newMatch, testLab]) {
  assert.match(source, /alphabeticalTeams/);
  assert.match(source, /localeCompare\(b\.name/);
}
assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
assert.match(css, /overflow-x:hidden!important/);
assert.match(css, /height:7px!important/);

console.log('✓ V26.6.1 mobile bracket, ranking fit, alphabetical selectors, and tier-average regression passed.');
