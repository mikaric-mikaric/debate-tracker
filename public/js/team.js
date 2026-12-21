import { S, $, and, api, confirmDelete, dialog, el, ms, nice, toast, today, tr, you } from './core.js';
import { act, editTeam, route } from './main.js';
import { drawRecords } from './records.js';
import { drawCalendar } from './calendar.js';
import { drawTalks, drawUpload, talkOpen, upShell } from './speeches.js';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const many = () => S.teams.filter(t => t.manage).length > 1;
// Dictionary keys, translated where they are used
const K = {
  debates: {
    kind: 'debate',
    title: 'Debates to watch',
    filter: 'Filter debates',
    add: 'Add debate',
    edit: 'Edit debate',
    del: 'Delete debate?',
    count: '{0} of {1} watched',
    done: 'Watched {0}',
    late: 'Watched {0}, late',
    not: 'Not watched',
    by: 'Watched by {0}.',
    none: 'No debates yet. Your coach adds them.',
    first: 'No debates yet. Both speakers will see what you add.',
  },
  materials: {
    kind: 'material',
    title: 'Learning materials',
    filter: 'Filter materials',
    add: 'Add material',
    edit: 'Edit material',
    del: 'Delete material?',
    count: '{0} of {1} completed',
    done: 'Completed {0}',
    late: 'Completed {0}, late',
    not: 'Not completed',
    by: 'Completed by {0}.',
    none: 'No materials yet. Your coach adds them.',
    first: 'No materials yet. Both speakers will see what you add.',
  },
};

export function shell() {
  S.filt = { debates: 'all', materials: 'all' };
  const add = (text, id, fn) =>
    S.cur.manage ? el('button', { className: 'main', id, textContent: text, onclick: fn }) : null;
  const list = k =>
    el(
      'section',
      {},
      el(
        'div',
        { className: 'row' },
        el('h2', { textContent: tr(K[k].title) }),
        add(tr(K[k].add), 'add-' + k, () => editItem(k)),
      ),
      el('div', { className: 'prog', id: 'prog-' + k }),
      el(
        'div',
        { className: 'tabs', id: 'tabs-' + k, role: 'group', ariaLabel: tr(K[k].filter) },
        ...[['all', tr`All`], ...S.cur.speakers.map(s => [s.id, tr`Left for ${s.name}`]), ['done', tr`Both done`]].map(
          ([f, textContent]) => {
            const b = el('button', {
              textContent,
              onclick: () => {
                S.filt[k] = f;
                draw();
              },
            });
            b.dataset.f = f;
            return b;
          },
        ),
      ),
      el('ul', { id: 'list-' + k }),
    );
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
          el('h1', { textContent: S.cur.name }),
          S.me.role !== 'coach'
            ? null
            : el(
                'div',
                {},
                el('button', {
                  className: 'mini ed',
                  id: 'edit-team',
                  textContent: tr`Edit team`,
                  onclick: () => editTeam(S.cur),
                }),
                el('button', {
                  className: 'mini',
                  id: 'delete-team',
                  textContent: tr`Delete team`,
                  onclick: () => {
                    const t = S.cur;
                    confirmDelete(
                      tr`Delete team?`,
                      tr`"${t.name}" and all its skills, debates, materials, speeches and progress will be deleted. This cannot be undone.`,
                      async () => {
                        await api('DELETE', '/teams/' + t.id);
                        S.teams = S.teams.filter(x => x.id !== t.id);
                        S.cur = null;
                        await route();
                      },
                    );
                  },
                }),
              ),
        ),
        el(
          'div',
          { className: 'who' },
          el('span', {}, tr`Coach` + ': ', el('b', { textContent: you(S.cur.coach) })),
          el('span', {}, tr`Speakers` + ': ', el('b', { textContent: S.cur.speakers.map(you).join(and()) })),
        ),
        el(
          'div',
          { className: 'views', role: 'group', ariaLabel: tr`View` },
          ...[
            ['training', tr`Training`],
            ['speeches', tr`Speeches`],
            ['upload', tr`Upload speech`],
            ...(S.cur.records ? [['record', tr`Competition record`]] : []),
            ['calendar', tr`Calendar`],
          ].map(([v, textContent]) => {
            const b = el('button', {
              id: 'view-' + v,
              textContent,
              onclick: () => {
                S.tab = v;
                if (v === 'speeches') S.talkAt = null;
                draw();
                if (v === 'speeches' || v === 'upload') act(async () => {});
              },
            });
            b.dataset.v = v;
            return b;
          }),
        ),
        el(
          'div',
          { id: 'bench' },
          el(
            'div',
            { id: 'heads' },
            el('h3', { textContent: tr`Skills` }),
            ...S.cur.speakers.map(s => el('h3', { className: 'sp', textContent: you(s) })),
          ),
          el('ul', { id: 'skills' }),
          add(tr`Add skill`, 'add-skill', () => editSkill()),
        ),
      ),
    ),
    el(
      'main',
      { className: 'in', id: 'lists' },
      el('section', { id: 'due', hidden: true }),
      list('debates'),
      list('materials'),
    ),
    el('main', { className: 'in', id: 'record' }),
    el('main', { className: 'in', id: 'speeches' }),
    el('main', { className: 'in', id: 'upload' }),
    el('main', { className: 'in', id: 'calendar' }),
  );
  talkOpen.clear();
  S.talkAt = null;
  upShell();
}
// Due dates. A speaker sees what they still have to do; coaches and admins see it for both speakers.
const waiting = d => S.cur.speakers.filter(s => !d.done[s.id] && (S.cur.manage || s.id === S.me.id));
const isLate = d => !!d.due && d.due < today() && waiting(d).length > 0;
function dueText(d) {
  const left = Math.round((ms(d.due) - ms(today())) / 864e5);
  return !waiting(d).length
    ? tr`Due date was ${nice(d.due)}`
    : left < 0
      ? tr`Late, was due ${nice(d.due)}`
      : left === 0
        ? tr`Due today`
        : left === 1
          ? tr`Due tomorrow`
          : tr`Due ${nice(d.due)}`;
}
// Open items with a due date come first, soonest at the top; the rest stay newest first
const byDue = list => {
  const key = d => (d.due && waiting(d).length ? d.due : '9');
  return [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
};
const titleOf = (k, d) => (k === 'debates' ? d.motion : d.comment || d.link);
function drawDue() {
  const open = byDue(Object.keys(K).flatMap(k => S.cur[k].map(d => ({ ...d, k })))).filter(
      d => d.due && waiting(d).length,
    ),
    late = open.filter(isLate).length;
  const sig = JSON.stringify([today(), open, S.cur.speakers]);
  if ($('due').sig === sig) return;
  $('due').sig = sig;
  $('due').hidden = !open.length;
  $('due').replaceChildren(
    el('h2', { textContent: late ? tr`Due next, ${late} late` : tr`Due next` }),
    el(
      'ol',
      {},
      ...open.slice(0, 5).map(d =>
        el(
          'li',
          { className: isLate(d) ? 'late' : '' },
          el('strong', { textContent: dueText(d) }),
          el('span', { textContent: titleOf(d.k, d) }),
          S.cur.manage
            ? el('small', {
                textContent: waiting(d)
                  .map(s => s.name)
                  .join(and()),
              })
            : null,
        ),
      ),
    ),
    open.length > 5 ? el('p', { textContent: tr`And ${open.length - 5} more below.` }) : '',
  );
}
// Rows that did not change stay in place, so keyboard focus is kept
function fill(ul, rows, make, empty) {
  const a = document.activeElement,
    fid = ul.contains(a) ? a.id : '',
    old = new Map([...ul.children].map(n => [n.dataset.k, n]));
  const nodes = rows.length
    ? rows.map(d => {
        const sig = JSON.stringify(d),
          o = old.get(String(d.id));
        if (o && o.sig === sig) return o;
        const n = make(d);
        n.dataset.k = d.id;
        n.sig = sig;
        return n;
      })
    : [el('li', { className: 'none', textContent: empty })];
  if (nodes.length !== ul.children.length || nodes.some((n, i) => n !== ul.children[i])) {
    ul.replaceChildren(...nodes);
    if (fid) $(fid)?.focus();
  }
}
const acts = (id, what, edit, del) =>
  S.cur.manage
    ? el(
        'div',
        { className: 'acts' },
        el('button', {
          className: 'mini ed',
          id: 'e-' + id,
          textContent: tr`Edit`,
          ariaLabel: tr`Edit ${what}`,
          onclick: edit,
        }),
        el('button', {
          className: 'mini',
          id: 'd-' + id,
          textContent: tr`Delete`,
          ariaLabel: tr`Delete ${what}`,
          onclick: del,
        }),
      )
    : null;

export function draw() {
  const rec = S.tab === 'record' && !!S.cur.records;
  const talk = S.tab === 'speeches',
    up = S.tab === 'upload',
    cal = S.tab === 'calendar';
  $('bench').hidden = $('lists').hidden = rec || talk || up || cal;
  $('record').hidden = !rec;
  $('speeches').hidden = !talk;
  $('upload').hidden = !up;
  $('calendar').hidden = !cal;
  for (const b of document.querySelectorAll('.views button'))
    b.setAttribute(
      'aria-pressed',
      b.dataset.v === (rec ? 'record' : talk ? 'speeches' : up ? 'upload' : cal ? 'calendar' : 'training'),
    );
  if (rec) return drawRecords();
  if (cal) return drawCalendar();
  if (talk) return drawTalks();
  if (up) return drawUpload();
  fill(
    $('skills'),
    S.cur.skills,
    skillRow,
    S.cur.manage
      ? tr`No skills yet. Add one so the speakers can set their levels.`
      : tr`No skills yet. Your coach adds them.`,
  );
  drawDue();
  for (const k in K) {
    const all = byDue(S.cur[k]).map(d => ({ ...d, today: today() })),
      f = S.filt[k];
    $('prog-' + k).replaceChildren(
      ...S.cur.speakers.map(s => {
        const n = all.filter(d => d.done[s.id]).length,
          i = el('i');
        i.style.width = (all.length ? (n / all.length) * 100 : 0) + '%';
        return el(
          'div',
          {},
          el('p', {}, el('span', { textContent: you(s) }), el('span', { textContent: tr(K[k].count, n, all.length) })),
          el('div', { className: 'bar' }, i),
        );
      }),
    );
    for (const b of $('tabs-' + k).children) b.setAttribute('aria-pressed', b.dataset.f === String(f));
    fill(
      $('list-' + k),
      all.filter(d => f === 'all' || (f === 'done' ? S.cur.speakers.every(s => d.done[s.id]) : !d.done[f])),
      d => itemRow(k, d),
      !all.length
        ? tr(S.cur.manage ? K[k].first : K[k].none)
        : f === 'done'
          ? tr`Nothing finished by both yet.`
          : tr`Nothing left.`,
    );
  }
}
function skillRow(d) {
  return el(
    'li',
    {},
    el(
      'div',
      {},
      el('b', { textContent: d.name }),
      acts(
        's' + d.id,
        d.name,
        () => editSkill(d),
        () =>
          confirmDelete(
            tr`Delete skill?`,
            tr`"${d.name}" and both speakers' levels and notes for it will be deleted. This cannot be undone.`,
            async () => {
              await api('DELETE', '/skills/' + d.id);
              await route();
            },
          ),
      ),
    ),
    ...S.cur.speakers.map(s => {
      const x = d.levels[s.id] || { level: null, note: '' },
        can = s.id === S.me.id || S.me.role === 'admin',
        put = v => api('PUT', `/skills/${d.id}/levels/${s.id}`, { ...x, ...v });
      return el(
        'div',
        { className: 'lv' },
        el('p', { className: 'name', textContent: you(s) }),
        el(
          'div',
          { className: 'seg', role: 'group', ariaLabel: tr`${s.name}, level` },
          ...LEVELS.map(i => {
            const className = i <= x.level ? 'on' : '';
            return can
              ? el('button', {
                  id: `l${d.id}-${s.id}-${i}`,
                  className,
                  ariaLabel: tr('{0}: {1} of 10', s.name, i),
                  ariaPressed: String(i === x.level),
                  onclick: () => act(() => put({ level: i === x.level ? null : i })),
                })
              : el('i', { className });
          }),
          el('span', { textContent: x.level ? tr('{0} of 10', x.level) : tr`Not rated` }),
        ),
        x.note ? el('p', { textContent: x.note }) : null,
        can
          ? el('button', {
              className: x.note ? 'mini ed' : 'mini',
              id: `n${d.id}-${s.id}`,
              textContent: x.note ? tr`Edit note` : tr`Add note`,
              ariaLabel: x.note ? tr`Edit note on ${d.name} for ${s.name}` : tr`Add note on ${d.name} for ${s.name}`,
              onclick: () =>
                dialog(tr`${d.name}: note for ${s.name}`, [['note', tr`Note`, 'area', x.note]], async v => {
                  await put(v);
                  await route();
                }),
            })
          : null,
      );
    }),
  );
}
function itemRow(k, d) {
  const title = titleOf(k, d),
    note = k === 'debates' ? d.comment : '';
  return el(
    'li',
    { className: S.cur.speakers.every(s => d.done[s.id]) ? 'done' : '' },
    el('b', { textContent: title }),
    /^https?:\/\//.test(d.link)
      ? el('a', {
          href: d.link,
          target: '_blank',
          rel: 'noopener',
          textContent:
            k === 'debates'
              ? tr`Watch on YouTube`
              : d.comment
                ? d.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70)
                : tr`Open link`,
        })
      : null,
    note ? el('p', { className: 'note', textContent: note }) : null,
    d.due ? el('p', { className: isLate(d) ? 'due late' : 'due', textContent: dueText(d) }) : null,
    ...S.cur.speakers.map(s => {
      const on = d.done[s.id],
        put = date => api('PUT', `/items/${d.id}/done/${s.id}`, { date });
      const c = el('input', {
        type: 'checkbox',
        id: `c${d.id}-${s.id}`,
        checked: !!on,
        disabled: !(S.cur.manage || s.id === S.me.id),
      });
      c.onchange = async () => {
        const want = c.checked;
        try {
          await put(want ? today() : null);
          await route();
          toast(want ? tr(K[k].by, s.name) : tr`Cleared for ${s.name}.`, () => act(() => put(on || null)));
        } catch (e) {
          c.checked = !!on;
          toast(e.message);
        }
      };
      return el(
        'label',
        { className: 'tick' },
        c,
        el('span', { textContent: you(s) }),
        on
          ? el('time', { dateTime: on, textContent: tr(d.due && on > d.due ? K[k].late : K[k].done, nice(on)) })
          : el('small', { textContent: tr(K[k].not) }),
      );
    }),
    acts(
      'i' + d.id,
      title,
      () => editItem(k, d),
      () =>
        confirmDelete(
          tr(K[k].del),
          tr`"${title}" and its completion dates will be deleted for both speakers. This cannot be undone.`,
          async () => {
            await api('DELETE', '/items/' + d.id);
            await route();
          },
        ),
    ),
  );
}
const teamField = () => (many() ? [['teams', tr`Add to these teams`, 'teams', S.cur.id]] : []);
const withTeams = v => ({ ...v, teams: v.teams || [S.cur.id] });
const editSkill = d =>
  dialog(
    d ? tr`Edit skill` : tr`Add skill`,
    [['name', tr`Skill`, 'text', d?.name], ...(d ? [] : teamField())],
    async v => {
      await (d ? api('PATCH', '/skills/' + d.id, v) : api('POST', '/skills', withTeams(v)));
      await route();
    },
  );
const editItem = (k, d) =>
  dialog(
    tr(d ? K[k].edit : K[k].add),
    [
      ['link', k === 'debates' ? tr`YouTube link` : tr`Link`, 'url', d?.link],
      ...(k === 'debates' ? [['motion', tr`Motion`, 'area', d?.motion]] : []),
      ['comment', k === 'debates' ? tr`Comments (optional)` : tr`Comment`, 'area', d?.comment],
      ['due', tr`Due date (optional)`, 'date', d?.due],
      ...(d ? [] : teamField()),
    ],
    async v => {
      await (d ? api('PATCH', '/items/' + d.id, v) : api('POST', '/items', withTeams({ ...v, kind: K[k].kind })));
      if (S.filt[k] === 'done') S.filt[k] = 'all';
      await route();
    },
  );
