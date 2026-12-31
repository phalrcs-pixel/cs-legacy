// Release 270102: 30 difficulty changes for older teams, based on real Major and full-year ratings.
import {BOT_PROFILE_270101, ROSTER_CHANGES_270101} from './botProfile270101.js';

export const TIER_CHANGES_270102 = [
  ['VeryHard', 'Expert', ['Stewie2K', 'Skadoodle', 'mou', 'fame', 'NEO', 'EliGE_2016', 'huNter-_2019', 'nexa_2019', 'valde', 'frozen_2019', 'jkaem', 'roeJ_2021', 'nicoodoz_2021']],
  ['Hard', 'VeryHard', ['Boombl4', 'TACO', 'ottoNd_2019', 'mertz', 'AZK_2014', 'LUCAS1_2017', 'steel_2017', 'nafany_2021', 'rallen_2023', 'CRUC1AL_2023', 'rigoN_2022']],
  ['VeryHard', 'Hard', ['TaZ', 'fREAKAZOiD_2015', 'steel_2014', 'Keoz', 'AdreN_2019', 'Plopski_2021']],
];

function changeTiers(botProfile, changes) {
  const lines = botProfile.split('\n');
  for (const [from, to, names] of changes) for (const name of names) {
    const found = lines.flatMap((line, i) => line.trim().split(/\s+/)[1] === name && /^(Elite|Expert|VeryHard|Hard)(Rifle|Awp)\+/.test(line) ? [i] : []);
    if (found.length !== 1 || !lines[found[0]].match(new RegExp(`^${from}(Rifle|Awp)\\+`))) throw new Error(`Cannot move ${name} from ${from} to ${to}`);
    lines[found[0]] = to + lines[found[0]].slice(from.length);
  }
  return lines.join('\n');
}

export const BOT_PROFILE_270102 = changeTiers(BOT_PROFILE_270101, TIER_CHANGES_270102);
export const ROSTER_CHANGES_270102 = ROSTER_CHANGES_270101;
