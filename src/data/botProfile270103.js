// Release 270103: karrigan and kyousuke are back at Falcons for the Season 2 Finals, with the bots they always had.
import {BOT_PROFILE_270102, ROSTER_CHANGES_270102} from './botProfile270102.js';

// Moves a bot out of the archived part, unchanged, next to a team mate.
function bringBack(botProfile, name, mate, side) {
  const parked = new RegExp(`// ${name} \\| [^\\n]*\\n(\\w+\\+\\w+ ${name}\\n(?:\\t[^\\n]*\\n)+End\\n)\\n?`);
  const text = botProfile.replace(/\r/g, ''), block = text.match(parked)?.[1];
  const place = new RegExp(`\\n(\\w+\\+\\w+ ${mate}\\n(?:\\t[^\\n]*\\n)+End\\n)`), rest = text.replace(parked, '');
  if (!block || rest.match(new RegExp(place, 'g'))?.length !== 1) throw new Error(`Cannot bring back ${name}`);
  return rest.replace(place, (_, own) => `\n${side === 'before' ? `${block}\n${own}` : `${own}\n${block}`}`);
}

export const BOT_PROFILE_270103 = bringBack(bringBack(BOT_PROFILE_270102, 'kyousuke', 'm0NESY', 'before'), 'karrigan', 'NiKo', 'after');

const back = (displayName, tier) => ({team:'Falcons', outgoingInternalName:null, incomingInternalName:displayName, displayName, tier, role:'Rifler',
  status:'Back for the Season 2 Finals', source:null, asOf:'2027-01-01'});
export const ROSTER_CHANGES_270103 = [
  ...ROSTER_CHANGES_270102.filter((change) => !['karrigan', 'kyousuke'].includes(change.outgoingInternalName)),
  back('karrigan', 'Tough'), back('kyousuke', 'Expert'),
];
