// The team page: its header with the coach, the speakers and the row of tabs, and the tab that is open.
// A team has 1 to 5 speakers (Lincoln-Douglas to World Schools) and skills; a group has 5 to 30 students and no skills.
import { state, $, and, api, confirmDelete, dialog, el, isGroup, tr, you } from './core.js';
import { act, route } from './main.js';
import { drawRecords } from './records.js';
import { drawCalendar } from './calendar.js';
import { drawTalks, talkOpen } from './speeches.js';
import { drawUpload, upShell } from './upload.js';
import { drawRefs } from './refs.js';
import { drawTimer } from './timer.js';
import { drawMotions } from './motions.js';
import { bench, drawTraining, lists, resetTraining } from './training.js';

// The tabs: [name, the part of the page it shows, how it is drawn, whether it loads a list from the server when opened]
// The tabs after Upload speech come in the order the admin set for the whole site
const ordered = list => {
  const order = state.config?.tabs || [],
    at = t => (order.includes(t[0]) ? order.indexOf(t[0]) : order.length);
  return [...list].sort((a, b) => at(a) - at(b));
};
const TABS = () => [
  ['upload', tr`Upload speech`, 'upload', drawUpload, true],
  ...ordered([
    ['training', tr`Training`, 'lists', drawTraining],
    ['speeches', tr`Speeches`, 'speeches', drawTalks, true],
    ...(state.cur.records ? [['record', tr`Competition record`, 'record', drawRecords]] : []),
    ['calendar', tr`Calendar`, 'calendar', drawCalendar],
    ['motions', tr`Motions`, 'motions', drawMotions, true],
    ['timer', tr`Timer`, 'timer', drawTimer],
    ['references', tr`References`, 'refs', drawRefs, true],
  ]),
];
const PARTS = ['lists', 'record', 'speeches', 'upload', 'calendar', 'motions', 'timer', 'refs'];
let shown = null; // the tab last brought into view

// For coaches. Admins use the control panel instead. Which kind it is, is chosen when it is created.
export const KINDS = () => [
  ['team', tr`Team: 1 to 5 speakers, with skills`],
  ['group', tr`Group: 5 to 30 students, without skills`],
];
const emailList = v => v.split(/[\s,;]+/).filter(Boolean);
export const editTeam = t =>
  dialog(
    !t ? tr`Create team or group` : t.kind === 'group' ? tr`Edit group` : tr`Edit team`,
    [
      ...(t ? [] : [['kind', tr`Kind`, KINDS(), 'team']]),
      ['name', t?.kind === 'group' ? tr`Group name` : tr`Team name`, 'text', t?.name],
      ['emails', tr`Pupils' emails, one per line`, 'area', t?.speakers.map(s => s.email).join('\n')],
    ],
    async v => {
      v = { ...v, emails: emailList(v.emails) };
      const r = await (t ? api('PATCH', '/teams/' + t.id, v) : api('POST', '/teams', v));
      state.teams = (await api('GET', '/me')).teams;
      state.cur = null;
      history.replaceState(null, '', '#team-' + r.id);
      await route();
    },
    {
      text: t
        ? tr`If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.`
        : tr`Each pupil needs a speaker account first. A team has 1 to 5 speakers, for formats from Lincoln-Douglas to World Schools. A group has 5 to 30 students who all get the same debates, materials and reference files.`,
    },
  );
// Everything that goes with a team or group, so the coach knows what is lost. Speeches belong to their speakers and stay.
export const goneWithTeam = t =>
  t.kind === 'group'
    ? tr`"${t.name}" and all its debates, materials, motions, reference files and progress will be deleted. The students keep their accounts and speeches. This cannot be undone.`
    : tr`"${t.name}" and all its skills, debates, materials, motions, reference files and progress will be deleted. The speakers keep their accounts and speeches. This cannot be undone.`;
const deleteTeam = () => {
  const t = state.cur;
  confirmDelete(t.kind === 'group' ? tr`Delete group?` : tr`Delete team?`, goneWithTeam(t), async () => {
    await api('DELETE', '/teams/' + t.id);
    state.teams = state.teams.filter(x => x.id !== t.id);
    state.cur = null;
    await route();
  });
};

// Who is in it. A group's coach sees how many students, with their names folded away.
function who() {
  const n = state.cur.speakers.length;
  return el(
    'div',
    { className: 'who' },
    el('span', {}, tr`Coach` + ': ', el('b', { textContent: you(state.cur.coach) })),
    !isGroup()
      ? el(
          'span',
          {},
          (n === 1 ? tr`Speaker` : tr`Speakers`) + ': ',
          el('b', { textContent: state.cur.speakers.map(you).join(n > 2 ? ', ' : and()) }),
        )
      : state.cur.manage
        ? el(
            'details',
            { className: 'roster' },
            el('summary', {}, tr`Students` + ': ', el('b', { textContent: String(state.cur.size) })),
            el('p', { textContent: state.cur.speakers.map(you).join(', ') }),
          )
        : el('span', {}, tr`Students` + ': ', el('b', { textContent: String(state.cur.size) })),
  );
}
// Built once for each team; draw() then fills in the open tab
export function shell() {
  resetTraining();
  shown = null;
  const group = isGroup();
  const buttons = TABS().map(([v, textContent, , , loads]) => {
      const b = el('button', {
        id: 'view-' + v,
        textContent,
        onclick: () => {
          state.tab = v;
          if (v === 'speeches') state.talkAt = null;
          draw();
          if (loads) act(async () => {}); // these load their lists
        },
      });
      b.dataset.v = v;
      return b;
    }),
    // Upload speech stays in view; the other tabs scroll sideways when they do not fit, with arrows at the ends
    strip = el('div', { className: 'tab-strip', id: 'tab-strip' }, ...buttons.slice(1)),
    arrow = (dir, label) =>
      el('button', {
        className: `strip-arrow arrow ${dir}`,
        id: 'tabs-' + dir,
        ariaLabel: label,
        title: label,
        hidden: true,
        onclick: () => {
          const by = strip.clientWidth * 0.7 * (dir === 'prev' ? -1 : 1);
          strip.scrollBy({
            left: by,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          });
        },
      }),
    back = arrow('prev', tr`Earlier tabs`),
    more = arrow('next', tr`More tabs`),
    tabs = el(
      'div',
      { className: 'views', id: 'views', role: 'group', ariaLabel: tr`View` },
      buttons[0],
      back,
      strip,
      more,
    );
  // An arrow shows only while there are tabs hidden on its side
  const ends = () => {
    const room = strip.scrollWidth - strip.clientWidth;
    back.hidden = strip.scrollLeft <= 1;
    more.hidden = strip.scrollLeft >= room - 1;
  };
  strip.onscroll = ends;
  new ResizeObserver(ends).observe(strip);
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
          el('h1', { textContent: state.cur.name }),
          state.me.role !== 'coach'
            ? null
            : el(
                'div',
                {},
                el('button', {
                  className: 'mini ed',
                  id: 'edit-team',
                  textContent: group ? tr`Edit group` : tr`Edit team`,
                  onclick: () => editTeam(state.cur),
                }),
                el('button', {
                  className: 'mini',
                  id: 'delete-team',
                  textContent: group ? tr`Delete group` : tr`Delete team`,
                  onclick: deleteTeam,
                }),
              ),
        ),
        who(),
        tabs,
      ),
    ),
    lists(),
    // Skills come after the debates and materials, on a black panel of their own
    el('div', { className: 'in bench-in' }, bench()),
    ...PARTS.slice(1).map(id => el('main', { className: 'in', id })),
  );
  talkOpen.clear();
  state.talkAt = null;
  upShell();
}
// On a phone the row of tabs scrolls sideways. The open tab is brought into it, without moving the page up or down.
function bringIntoView(b) {
  const row = $('tab-strip');
  if (!row.contains(b)) return;
  const r = b.getBoundingClientRect(),
    box = row.getBoundingClientRect();
  if (r.left < box.left || r.right > box.right) row.scrollLeft += r.left - box.left - (box.width - r.width) / 2;
}
export function draw() {
  const tabs = TABS(),
    [open, , part, paint] = tabs.find(t => t[0] === state.tab) || tabs[1]; // Training, also when a team has no record
  for (const id of PARTS) $(id).hidden = id !== part;
  $('bench').hidden = open !== 'training' || isGroup();
  for (const b of $('views').querySelectorAll('[data-v]')) b.setAttribute('aria-pressed', b.dataset.v === open);
  if (shown !== open) {
    shown = open;
    bringIntoView($('view-' + open));
  }
  paint();
}
