import fs from 'node:fs';

const playerProfile = fs.readFileSync(new URL('../src/pages/PlayerProfilePage.jsx', import.meta.url), 'utf8');
const seasons = fs.readFileSync(new URL('../src/pages/SeasonsPage.jsx', import.meta.url), 'utf8');

function check(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`);
  console.log(`✓ ${label}`);
}

check(playerProfile.includes('calculateTournamentSummary'), 'player profiles derive missing tournament awards from match history');
check(playerProfile.includes('Tournament All-Star Team') && playerProfile.includes('Tournament EVP'), 'player profiles show All-Star and EVP achievements');
check(playerProfile.includes('toFixed(2)} Rating'), 'tournament achievement rating is formatted to two decimals');
check(seasons.includes('label="Performance" weight="60%"') && seasons.includes('label="Playoff / high-stakes" weight="10%"') && seasons.includes('label="Opponent strength" weight="5%"'), 'Player of the Season shows expanded weighted breakdown');
check(seasons.includes('label="Performance" weight="60%"') && seasons.includes('label="Volume / consistency" weight="20%"') && seasons.includes('label="Tournament résumé" weight="20%"'), 'role awards show 60/20/20 breakdown');
check(seasons.includes('Rifle K/R') && seasons.includes('AWP K/R') && seasons.includes('OP K/R'), 'role award cards expose role-specific metrics');
console.log('v22.3 award transparency regression passed.');
