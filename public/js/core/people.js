// People on a team page, as the reader calls them. A speaker reads "You" in place of their own name. In a team of two,
// the other one is "Partner"; in a larger team, the others keep their names. A coach or an admin reads names.
// Speakers who have left the team keep their names too.
import { state } from './state.js';
import { tr } from './text.js';

const speakers = () => state.cur?.speakers || [];
const isMe = person => person.id === state.me.id;
// The reader is one of the speakers
export const inTeam = () => speakers().some(isMe);
// The reader is one of a team's two speakers
export const pair = () => speakers().length === 2 && inTeam();
// A group has students and no skills; everything else is a team
export const isGroup = () => state.cur?.kind === 'group';
export const speakerOf = id => speakers().find(s => s.id === id);

const hasWord = person => inTeam() && speakerOf(person.id) && (isMe(person) || pair());
// "Ana Petrovic (you)"
export const you = person => person.name + (isMe(person) ? ' ' + tr`(you)` : '');
// "You", "Partner" or the whole name
export const label = person => (hasWord(person) ? (isMe(person) ? tr`You` : tr`Partner`) : you(person));
// A first name, or the whole name when two speakers share the first name
export function firstName(person) {
  const first = p => p.name.trim().split(/\s+/)[0];
  return speakers().filter(s => first(s) === first(person)).length > 1 ? person.name : first(person);
}
// "You", "Partner" or the first name
export const short = person => (hasWord(person) ? label(person) : firstName(person));
// The same inside a sentence: "you", "your partner" or the first name
export const word = person => (hasWord(person) ? (isMe(person) ? tr`you` : tr`your partner`) : firstName(person));
