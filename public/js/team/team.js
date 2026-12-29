// The page of a team or group: its header with the coach, the speakers and the row of tabs, and the tab that is open.
// A team has 1 to 5 speakers (Lincoln-Douglas to World Schools) and skills; a group has 5 to 30 students and no skills.
import { $, api, el, isGroup, listed, refresh, state, tr, you } from '../core.js';
import { readAddress, setAddress, teamAddress } from '../address.js';
import { deleteTeam, editTeam } from './edit.js';
import { markTab, tabRow } from './tab-row.js';
import { FIXED, openTab, TABS, tabsHere } from './tabs.js';

let loaded = {}; // what the tabs of the open team got from the server, such as its speeches and motions
let framed = ''; // what the frame of the page was made from

// Loads the team, together with the list of the chosen tab, and shows them. isWanted(): whether the reader is still
// waiting for this page when the answer comes.
export async function teamPage(id, isWanted) {
  const tab = TABS.find(t => t.name === state.tab),
    noTeam = e => {
      throw Object.assign(e, { noTeam: e.status === 404 }); // deleted, or the reader is no longer in it
    };
  const [team, list] = await Promise.all([api('GET', '/teams/' + id).catch(noTeam), tab?.load?.(id)]);
  if (!isWanted()) return;
  loaded = { ...(state.cur?.id === id ? loaded : null), ...list };
  state.cur = { ...team, ...loaded };
  makeFrame();
  drawTeam();
}
// The open tab, from what is already loaded
export function drawTeam() {
  const open = openTab();
  for (const tab of tabsHere()) $(tab.part).hidden = tab !== open;
  markTab(open.name);
  for (const tab of tabsHere()) if (tab.badge) $('view-' + tab.name).dataset.badge = tab.badge() || '';
  open.draw();
  // Drawing can change the place, such as when an open speech was deleted. Not while another team is being loaded.
  if (readAddress()?.team === state.cur.id) writeAddress();
}
export function writeAddress(push) {
  const tab = openTab();
  setAddress(teamAddress(state.cur.id, tab.name, tab.where?.()), push);
}
function press(tab) {
  state.tab = tab.name;
  tab.open?.();
  writeAddress(true);
  drawTeam();
  tab.opened?.();
  if (tab.load) refresh();
}

/* ---------- what stays on the page: the header, and a part for each tab ---------- */
// Made for each team, and again when its people or its name change
function makeFrame() {
  const { cur, me, config } = state,
    madeFrom = [
      cur.id,
      cur.name,
      cur.coach,
      cur.speakers,
      cur.size,
      cur.manage,
      !cur.records,
      me.id,
      me.role,
      config.tabs,
    ],
    signature = JSON.stringify([madeFrom, Lang.now()]);
  if (framed === signature && $('views')) return;
  framed = signature;
  const tabs = tabsHere();
  $('view').replaceChildren(
    el(
      'header',
      {},
      el(
        'div',
        { className: 'in' },
        el(
          'div',
          { className: 'row' },
          el('h1', { textContent: cur.name }),
          me.role === 'coach' ? coachButtons() : null,
        ),
        whoIsIn(),
        tabRow(tabs, FIXED.length, press),
      ),
    ),
    ...tabs.map(({ part, ownMain }) => el(ownMain ? 'div' : 'main', { id: part, className: ownMain ? '' : 'in' })),
  );
  for (const tab of tabs) tab.start?.();
}
function coachButtons() {
  const t = state.cur,
    button = (className, id, textContent, onclick) => el('button', { className, id, textContent, onclick });
  return el(
    'div',
    {},
    button('mini ed', 'edit-team', isGroup() ? tr`Edit group` : tr`Edit team`, () => editTeam(t)),
    button('mini', 'delete-team', isGroup() ? tr`Delete group` : tr`Delete team`, () => deleteTeam(t)),
  );
}
// The coach and the speakers. A group's coach sees how many students, with their names folded away; students see how many.
function whoIsIn() {
  const { coach, speakers, size, manage } = state.cur,
    named = (name, value) => [name + ': ', el('b', { textContent: value })],
    students = () => named(tr`Students`, String(size));
  const people = !isGroup()
    ? el('span', {}, ...named(speakers.length === 1 ? tr`Speaker` : tr`Speakers`, listed(speakers.map(you))))
    : manage
      ? el(
          'details',
          { className: 'roster' },
          el('summary', {}, ...students()),
          el('p', { textContent: speakers.map(you).join(', ') }),
        )
      : el('span', {}, ...students());
  return el('div', { className: 'who' }, el('span', {}, ...named(tr`Coach`, you(coach))), people);
}
