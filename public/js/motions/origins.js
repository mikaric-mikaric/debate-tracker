// Where motions come from. The Motions tab shows one origin at a time. Each has:
//   title(), intro()  its name in the Origin box, and the line under the tab's heading
//   filters()         the boxes to choose from: { id, key (in view), name, all, choices }
//   load(more)        gets its motions from the server, or the next part of them; then redraws the tab
//   forget()          another team was opened (optional)
//   asks              the server filters, so a new choice asks it again (optional)
//   list()            what is shown now: { motions, total, of (how many there are without filters, or null), more }
//   isReady()         whether there is anything to filter (optional: otherwise, whether "of" is more than 0)
//   empty()           what to say when there is nothing
//   about(m)          the line under a motion
//   mark(m, speaker, date)  marks it as practised, or not, with null
//   pick(weak, shown) one at random. weak: { types, categories } for a tough motion. shown: not this one again.
//   find(id)          the motion as it is now, when it can change or be deleted (optional)
//   tools(), buttons(m)     buttons for the tab and for a motion (optional)
// To add an origin, write a file like the others and put it here.
import { bank } from './bank.js';
import { directory } from './directory.js';
import { speeches } from './speeches.js';

export const ORIGINS = { dd: directory, bank, speeches };
