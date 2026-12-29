// The tabs of a team or group page. Each tab is an object:
//   name       as in public/rules.js, where TABS lists the tabs that the admin can put in order
//   title()    the text on its button
//   part       the id of the part of the page it is drawn in; ownMain: it puts its own <main> there
//   draw()     draws it from what is in state.cur; called again after every refresh, so it should only change what changed
//   load(team) gets its list from the server; what it returns is added to state.cur (optional)
//   start()    another team was opened: forget what was open, or make the parts that stay (optional)
//   open()     its button was pressed (optional)
//   opened()   its button was pressed, and it is drawn now (optional)
//   shown()    whether this team has it (optional; otherwise always)
//   badge()    a number to show on its button (optional)
//   at(rest)   shows the place that the address names after the tab; where() gives that text (optional, both)
//   busy()     something is under way on the server, so look again after a few seconds (optional)
// To add a tab: write it like the others, put it in this list, and add its name to TABS in public/rules.js.
import { state } from '../core.js';
import { calendar } from '../calendar/calendar.js';
import { motions } from '../motions/motions.js';
import { records } from '../records/records.js';
import { references } from '../references/references.js';
import { speeches } from '../speeches/speeches.js';
import { upload } from '../speeches/upload.js';
import { timer } from '../timer/timer.js';
import { training } from '../training/training.js';

export const TABS = [upload, timer, training, speeches, records, calendar, motions, references];
export const tabTitle = name => TABS.find(tab => tab.name === name)?.title() || name;

export const FIXED = [upload, timer]; // the two things people do most: first, and always in view

// The tabs of the open team. Upload speech and Timer come first, the others in the order the admin set for the whole site.
export function tabsHere() {
  const order = state.config.tabs || [],
    place = tab => (order.includes(tab.name) ? order.indexOf(tab.name) : order.length);
  const others = TABS.filter(tab => !FIXED.includes(tab) && (!tab.shown || tab.shown()));
  return [...FIXED, ...others.sort((a, b) => place(a) - place(b))];
}
// The tab the reader chose; Training when this team does not have it
export const openTab = () => tabsHere().find(tab => tab.name === state.tab) || training;
