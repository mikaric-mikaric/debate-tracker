// The Calendar tab: two months side by side, and a third column with the way to other months, the legend and the chosen day.
import {
  state,
  $,
  api,
  confirmDelete,
  deleteButton,
  dialog,
  editButton,
  el,
  isGroup,
  kept,
  pad,
  nice,
  pair,
  short,
  toast,
  today,
  tr,
  word,
} from './core.js';
import { KINDS, firstKind, lastDay, marks, monthCells, monthOf, shift } from './calgrid.js';

let first = null,
  picked = null,
  who = 'both',
  data = null,
  asked = '',
  loading = 0;
// Whether the legend is folded away. Kept in this browser, like the theme and the language.
const FOLD = 'legend';
const folded = () => kept.get(FOLD) === 'hidden';
const fold = off => kept.set(FOLD, off ? 'hidden' : null);
const hide = new Set();
// Dictionary keys for the legend, translated where they are used
const NAMES = {
  both: 'Tournament: recorded speeches and Debate Directory',
  recorded: 'Tournament: recorded speeches only',
  directory: 'Tournament: Debate Directory only',
  planned: 'Planned tournament',
  practice: 'Practice speech',
  due: 'Assignment due',
  done: 'Assignment completed',
  up: 'Skill level went up',
  down: 'Skill level went down',
};
const mark = kind => el('i', { className: 'ev ' + kind, ariaHidden: 'true' });
const monthName = ym =>
  new Date(ym + '-15T12:00:00Z').toLocaleDateString(Lang.locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = d =>
  new Date(d + 'T12:00:00Z').toLocaleDateString(Lang.locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
const nameOf = id => {
  const s = state.cur.speakers.find(x => x.id === id);
  return s ? short(s) : '';
};
const wordOf = id => {
  const s = state.cur.speakers.find(x => x.id === id);
  return s ? word(s) : '';
};
// A speaker sees "You" before "Partner"
const yourselfFirst = () => [...state.cur.speakers].sort((a, b) => (b.id === state.me.id) - (a.id === state.me.id));
const names = ids => ids.map(nameOf).filter(Boolean).join(', ');
// Where a deleted plan disappears from, said from the reader's side
function goneFrom(t) {
  const me = state.me.id,
    self = state.cur.speakers.some(s => s.id === me);
  if (t.speakers.length === 1 && t.speakers[0] === me) return tr`"${t.name}" will be deleted from your calendar.`;
  if (!self || !pair()) return tr`"${t.name}" will be deleted from the calendar of ${names(t.speakers)}.`;
  if (t.speakers.length > 1) return tr`"${t.name}" will be deleted from both your calendars.`;
  return tr`"${t.name}" will be deleted from your partner's calendar.`;
}
const canPlan = () => state.cur.manage || state.cur.speakers.some(s => s.id === state.me.id);

// Fetches the two months when they, or the team, change. Polling and other redraws reuse what was fetched, then fetch again.
export async function drawCalendar(fresh) {
  if (!first) first = monthOf(today());
  const key = JSON.stringify([state.cur.id, first]);
  if (!fresh && asked === key && data) paint();
  const mine = ++loading,
    tz = new Date().getTimezoneOffset();
  try {
    const d = await api(
      'GET',
      `/teams/${state.cur.id}/calendar?from=${first}-01&to=${lastDay(shift(first, 1))}&tz=${tz}`,
    );
    if (mine !== loading || JSON.stringify([state.cur?.id, first]) !== key) return;
    data = d;
    asked = key;
    paint();
  } catch (e) {
    if (mine === loading) toast(e.message);
  }
}
const go = ym => {
  first = ym;
  picked = null;
  drawCalendar();
};

function paint() {
  if (state.tab !== 'calendar' || !$('calendar')) return;
  const sig = JSON.stringify([data, first, picked, who, [...hide], folded(), Lang.now(), today(), state.cur.speakers]);
  if ($('calendar').sig === sig) return;
  $('calendar').sig = sig;
  if (who !== 'both' && !state.cur.speakers.some(s => s.id === who)) who = 'both';
  const focus = document.activeElement?.id,
    days = marks(data, who, hide);
  $('calendar').replaceChildren(
    el('h2', { className: 'sr', textContent: tr`Calendar` }),
    el('div', { className: 'cal' }, month(first, days), month(shift(first, 1), days), side(days)),
  );
  if (focus && $(focus)) $(focus).focus();
}

function month(ym, days) {
  const heads = Array.from({ length: 7 }, (_, i) =>
    el('span', {
      ariaHidden: 'true',
      textContent: new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(Lang.locale(), {
        weekday: 'short',
        timeZone: 'UTC',
      }),
    }),
  );
  return el(
    'section',
    { className: 'month' },
    el('h3', { textContent: monthName(ym) }),
    el(
      'div',
      { className: 'grid' },
      ...heads,
      ...monthCells(ym).map(d => {
        if (!d) return el('span', { className: 'blank' });
        const list = days.get(d) || [],
          kinds = [...new Set(list.map(x => x.kind))],
          top = firstKind(list),
          more = kinds.length - 1; // one icon fits in the box; the day's list shows every event
        const b = el(
          'button',
          {
            id: 'day-' + d,
            className: [d === today() ? 'now' : '', d === picked ? 'on' : '', list.length ? 'has' : '']
              .join(' ')
              .trim(),
            ariaPressed: String(d === picked),
            ariaLabel: list.length ? `${dayName(d)}: ${kinds.map(k => tr(NAMES[k])).join(', ')}` : dayName(d),
            onclick: () => {
              picked = d === picked ? null : d;
              paint();
            },
          },
          el('b', { textContent: String(Number(d.slice(8))) }),
          el(
            'span',
            { className: 'marks' },
            top ? mark(top) : null,
            more > 0 ? el('small', { textContent: '+' + more }) : null,
          ),
        );
        return b;
      }),
    ),
  );
}

function side(days) {
  const year = Number(first.slice(0, 4)),
    thisYear = Number(today().slice(0, 4)),
    years = [];
  for (let y = Math.min(year, thisYear - 10); y <= Math.max(year, thisYear + 2); y++) years.push(y);
  const pickM = el(
    'select',
    { id: 'cal-month', ariaLabel: tr`Month`, onchange: e => go(`${first.slice(0, 4)}-${e.target.value}`) },
    ...Array.from({ length: 12 }, (_, i) => {
      const m = pad(i + 1);
      return el('option', {
        value: m,
        textContent: new Date(Date.UTC(2024, i, 15)).toLocaleDateString(Lang.locale(), {
          month: 'long',
          timeZone: 'UTC',
        }),
      });
    }),
  );
  const pickY = el(
    'select',
    { id: 'cal-year', ariaLabel: tr`Year`, onchange: e => go(`${e.target.value}-${first.slice(5)}`) },
    ...years.map(y => el('option', { value: y, textContent: String(y) })),
  );
  pickM.value = first.slice(5);
  pickY.value = String(year);
  // Whose events: everyone, or one speaker. A team of up to five gets a tab each; a group's coach chooses from a list.
  // A speaker on their own needs neither.
  const whose = [
    ['both', state.cur.speakers.length === 2 ? tr`Both speakers` : tr`Everyone`],
    ...yourselfFirst().map(s => [s.id, short(s)]),
  ];
  const speakers =
    state.cur.speakers.length < 2
      ? null
      : state.cur.speakers.length > 5
        ? el(
            'label',
            { className: 'whose' },
            tr`Whose events`,
            el(
              'select',
              {
                id: 'cal-who',
                onchange: e => {
                  who = e.target.value === 'both' ? 'both' : +e.target.value;
                  paint();
                },
              },
              ...whose.map(([v, textContent]) => el('option', { value: v, textContent, selected: who === v })),
            ),
          )
        : el(
            'div',
            { className: 'tabs', role: 'group', ariaLabel: tr`Whose events` },
            ...whose.map(([v, textContent]) =>
              el('button', {
                id: 'cal-who-' + v,
                textContent,
                ariaPressed: String(who === v),
                onclick: () => {
                  who = v;
                  paint();
                },
              }),
            ),
          );
  const kinds = KINDS.filter(k => data.directory || !['both', 'directory'].includes(k)),
    off = kinds.filter(k => hide.has(k)).length,
    small = folded();
  const legend = small
    ? null
    : el(
        'ul',
        { className: 'legend', id: 'cal-legend' },
        ...kinds.map(k => {
          const c = el('input', {
            type: 'checkbox',
            id: 'cal-show-' + k,
            checked: !hide.has(k),
            onchange: () => {
              if (c.checked) hide.delete(k);
              else hide.add(k);
              paint();
            },
          });
          return el('li', {}, el('label', {}, c, mark(k), el('span', { textContent: tr(NAMES[k]) })));
        }),
      );
  return el(
    'aside',
    { className: 'cal-side' },
    el('button', {
      className: 'mini cal-today',
      id: 'cal-today',
      textContent: tr`Move to today`,
      onclick: () => {
        first = monthOf(today());
        picked = today();
        drawCalendar();
      },
    }),
    el(
      'div',
      { className: 'cal-nav' },
      el('button', {
        className: 'arrow prev',
        id: 'cal-prev',
        ariaLabel: tr`Previous month`,
        title: tr`Previous month`,
        onclick: () => go(shift(first, -1)),
      }),
      pickM,
      pickY,
      el('button', {
        className: 'arrow next',
        id: 'cal-next',
        ariaLabel: tr`Next month`,
        title: tr`Next month`,
        onclick: () => go(shift(first, 1)),
      }),
    ),
    canPlan()
      ? el('button', {
          className: 'main',
          id: 'add-plan',
          textContent: tr`Add planned tournament`,
          onclick: () => editPlan(),
        })
      : null,
    speakers,
    el(
      'div',
      { className: 'legend-h' },
      el('h3', { textContent: tr`Legend` }),
      el('button', {
        className: 'mini',
        id: 'cal-fold',
        textContent: small ? tr`Show legend` : tr`Hide legend`,
        ariaExpanded: String(!small),
        onclick: () => {
          fold(!small);
          paint();
        },
      }),
    ),
    small && off
      ? el('p', {
          className: 'soft',
          id: 'cal-off',
          textContent: off === 1 ? tr`1 kind of event is hidden.` : tr('{0} kinds of events are hidden.', off),
        })
      : null,
    legend,
    el('div', { className: 'day', id: 'cal-day', ariaLive: 'polite' }, ...dayDetails(days)),
  );
}

function dayDetails(days) {
  if (!picked) return [el('p', { className: 'soft', textContent: tr`Choose a day to see what is on it.` })];
  const list = days.get(picked) || [];
  return [
    el('h3', { textContent: dayName(picked) }),
    !list.length
      ? el('p', { className: 'soft', textContent: tr`Nothing on this day.` })
      : el('ul', {}, ...list.map(x => el('li', {}, mark(x.kind), el('div', {}, ...detail(x))))),
  ];
}
function detail(x) {
  if (x.tour) {
    const t = x.tour,
      plan = t.kind === 'planned';
    return [
      el('b', { textContent: t.name }),
      t.also.length ? el('p', { className: 'soft', textContent: tr`Also saved as ${t.also.join(', ')}` }) : null,
      el('p', { textContent: tr(NAMES[t.kind]) }),
      el('p', {
        className: 'soft',
        textContent: [
          names(t.speakers),
          t.end ? `${nice(t.date)} – ${nice(t.end)}` : '',
          t.speeches === 1 ? tr`1 recorded speech` : t.speeches ? tr('{0} recorded speeches', t.speeches) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      }),
      plan && t.can
        ? el(
            'div',
            { className: 'acts' },
            editButton('plan-e-' + t.plan, t.name, () => editPlan(t)),
            deleteButton('plan-d-' + t.plan, t.name, () =>
              confirmDelete(
                tr`Delete planned tournament?`,
                goneFrom(t) + ' ' + tr`This cannot be undone.`,
                async () => {
                  await api('DELETE', '/plans/' + t.plan);
                  await drawCalendar(true);
                },
              ),
            ),
          )
        : null,
    ];
  }
  if (x.talk)
    return [
      el('b', { textContent: tr`Practice speech` }),
      el('p', { className: 'soft', textContent: nameOf(x.talk.user) }),
    ];
  if (x.kind === 'due')
    return [
      el('b', { textContent: x.item.title }),
      el('p', {
        className: 'soft',
        textContent: x.item.kind === 'debate' ? tr`Debate to watch, due` : tr`Learning material, due`,
      }),
    ];
  if (x.kind === 'done')
    return [
      el('b', { textContent: x.item.title }),
      el('p', {
        className: 'soft',
        textContent:
          x.item.kind === 'debate' ? tr`Watched by ${wordOf(x.item.user)}` : tr`Completed by ${wordOf(x.item.user)}`,
      }),
    ];
  const l = x.level,
    lv = v => (v == null ? tr`Not rated` : tr('{0} of 10', v));
  return [
    el('b', { textContent: l.skill }),
    el('p', { className: 'soft', textContent: `${nameOf(l.user)}: ${lv(l.before)} → ${lv(l.after)}` }),
  ];
}

// A speaker adds a tournament for themselves; a coach or admin chooses the speaker. "Partner" adds it to the other speaker's calendar too.
function editPlan(t) {
  const field = (label, input) => el('label', {}, label, input);
  const name = el('input', { type: 'text', id: 'p-name', autocomplete: 'off', value: t?.name || '' });
  const start = el('input', {
    type: 'date',
    id: 'p-start',
    value: t?.date || (picked && picked >= today() ? picked : ''),
  });
  const end = el('input', { type: 'date', id: 'p-end', value: t?.end || '' });
  const self = state.cur.speakers.some(s => s.id === state.me.id),
    pick =
      !t && state.cur.manage && !self
        ? el(
            'select',
            { id: 'p-user' },
            ...state.cur.speakers.map(s => el('option', { value: s.id, textContent: s.name })),
          )
        : null;
  // The same tournament for the rest of the team: not when editing, not in a group, and not for a speaker on their own
  const partner =
    t || isGroup() || state.cur.speakers.length < 2
      ? null
      : el('input', { type: 'checkbox', id: 'p-partner', checked: true });
  dialog(t ? tr`Edit planned tournament` : tr`Add planned tournament`, [], async () => {
    const v = { name: name.value, start: start.value, end: end.value };
    if (t) await api('PATCH', '/plans/' + t.plan, v);
    else
      await api('POST', `/teams/${state.cur.id}/plans`, {
        ...v,
        user: pick ? Number(pick.value) : state.me.id,
        partner: !!partner?.checked,
      });
    if (v.start && /^\d{4}-\d\d-\d\d$/.test(v.start)) {
      first = monthOf(v.start);
      picked = v.start;
    }
    await drawCalendar(true);
  });
  // A speaker has no speaker to choose, and an edit has no partner box: those places are left out, not shown as empty
  $('fields').replaceChildren(
    ...[
      field(tr`Tournament`, name),
      el('div', { className: 'pair' }, field(tr`First day`, start), field(tr`Last day (optional)`, end)),
      pick ? field(tr`Speaker`, pick) : null,
      partner
        ? el(
            'label',
            { className: 'tick' },
            partner,
            el('span', {
              textContent:
                state.cur.speakers.length > 2
                  ? pick
                    ? tr`Also add it for the other speakers`
                    : tr`Also add it to my teammates' calendars`
                  : pick
                    ? tr`Also add it for the other speaker`
                    : tr`Also add it to my partner's calendar`,
            }),
          )
        : null,
    ].filter(Boolean),
  );
  name.focus();
}
