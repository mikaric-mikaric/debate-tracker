// The Training tab: the skills with each speaker's level, the debates to watch and the learning materials, and what is due next.
// A group has no skills.
import {
  state,
  $,
  and,
  api,
  confirmDelete,
  dialog,
  el,
  firstName,
  isGroup,
  label,
  ms,
  nice,
  pair,
  teamField,
  toast,
  today,
  tr,
  withTeams,
} from './core.js';
import { act, route } from './main.js';
import { shareChoices, sharedNote } from './shared.js';
import { folded, ticks } from './ticks.js';
import { mdNote, readText, reader } from './files.js';
import { mdField } from './mdedit.js';

const LEVELS = Array.from({ length: Rules.LEVEL.max - Rules.LEVEL.min + 1 }, (_, i) => Rules.LEVEL.min + i);
const opened = { rows: new Set(), by: new Set() }; // what the reader unfolded, kept when the page is drawn again
const n = () => state.cur.speakers.length;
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
    self: 'Watched by you.',
    none: 'No debates yet. Your coach adds them.',
    first: 'No debates yet. Everyone here will see what you add.',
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
    self: 'Completed by you.',
    none: 'No materials yet. Your coach adds them.',
    first: 'No materials yet. Everyone here will see what you add.',
  },
};

// "Both done" in a team of two; "Done" for one; "Done by everyone" for more
const doneLabel = () => (n() === 1 ? tr`Done` : n() === 2 ? tr`Both done` : tr`Done by everyone`);
// "Left for you" for a speaker, "Left for partner" in a team of two, "Left for Ana" otherwise
function leftFor(s) {
  if (s.id === state.me.id) return tr`Left for you`;
  return pair() ? tr`Left for partner` : tr`Left for ${firstName(s)}`;
}
const filters = () =>
  folded()
    ? [
        ['all', tr`All`],
        ['open', tr`Not done by everyone`],
        ['done', tr`Done by everyone`],
      ]
    : [['all', tr`All`], ...state.cur.speakers.map(s => [s.id, leftFor(s)]), ['done', doneLabel()]];
const addButton = (text, id, fn) =>
  state.cur.manage ? el('button', { className: 'main', id, textContent: text, onclick: fn }) : null;

/* ---------- the parts of the page, built once for each team ---------- */
export function resetTraining() {
  state.filt = { debates: 'all', materials: 'all' };
  opened.rows.clear();
  opened.by.clear();
}
// The skills, in the page's header. A team of three or more shows each skill's speakers one under another.
export const bench = () =>
  isGroup()
    ? el('div', { id: 'bench', hidden: true })
    : el(
        'div',
        { id: 'bench', className: n() > 2 ? 'many' : n() === 1 ? 'one' : '' },
        el(
          'div',
          { id: 'heads' },
          el('h3', { textContent: tr`Skills` }),
          ...state.cur.speakers.map(s => el('h3', { className: 'sp', textContent: label(s) })),
        ),
        el('ul', { id: 'skills' }),
        addButton(tr`Add skill`, 'add-skill', () => editSkill()),
      );
const list = k =>
  el(
    'section',
    {},
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr(K[k].title) }),
      addButton(tr(K[k].add), 'add-' + k, () => editItem(k)),
    ),
    el('div', { className: 'prog', id: 'prog-' + k }),
    el(
      'div',
      { className: 'tabs', id: 'tabs-' + k, role: 'group', ariaLabel: tr(K[k].filter) },
      ...filters().map(([f, textContent]) => {
        const b = el('button', {
          textContent,
          onclick: () => {
            state.filt[k] = f;
            drawTraining();
          },
        });
        b.dataset.f = f;
        return b;
      }),
    ),
    el('ul', { id: 'list-' + k }),
  );
export const lists = () =>
  el(
    'main',
    { className: 'in', id: 'lists' },
    el('section', { id: 'due', hidden: true }),
    list('debates'),
    list('materials'),
  );

/* ---------- due dates ---------- */
// A speaker sees what they still have to do; coaches and admins see it for every speaker.
const waiting = d => state.cur.speakers.filter(s => !d.done[s.id] && (state.cur.manage || s.id === state.me.id));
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
  const open = byDue(Object.keys(K).flatMap(k => state.cur[k].map(d => ({ ...d, k })))).filter(
      d => d.due && waiting(d).length,
    ),
    late = open.filter(isLate).length;
  const sig = JSON.stringify([today(), open, state.cur.speakers, Lang.now()]);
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
          state.cur.manage
            ? el('small', {
                textContent:
                  waiting(d).length > 3
                    ? tr`${waiting(d).length} of ${n()} still to do`
                    : waiting(d)
                        .map(s => s.name)
                        .join(waiting(d).length > 2 ? ', ' : and()),
              })
            : null,
        ),
      ),
    ),
    open.length > 5 ? el('p', { textContent: tr`And ${open.length - 5} more below.` }) : '',
  );
}

/* ---------- drawing ---------- */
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
    : [
        ul.firstChild?.className === 'none' && ul.firstChild.textContent === empty
          ? ul.firstChild
          : el('li', { className: 'none', textContent: empty }),
      ];
  if (nodes.length !== ul.children.length || nodes.some((n, i) => n !== ul.children[i])) {
    ul.replaceChildren(...nodes);
    if (fid) $(fid)?.focus();
  }
}
// Edit and delete as two small icons after a name, for the coach and admins. Their names are read out and shown on hover.
const icon = (kind, id, label, onclick) =>
  el('button', { className: 'ic ' + kind, id, ariaLabel: label, title: label, onclick });
const acts = (id, what, edit, del) =>
  state.cur.manage
    ? el(
        'span',
        { className: 'ic-acts' },
        icon('ic-edit', 'e-' + id, tr`Edit ${what}`, edit),
        icon('ic-del', 'd-' + id, tr`Delete ${what}`, del),
      )
    : null;
const allDone = d => state.cur.speakers.every(s => d.done[s.id]);

export function drawTraining() {
  if (!isGroup())
    fill(
      $('skills'),
      state.cur.skills,
      skillRow,
      state.cur.manage
        ? tr`No skills yet. Add one so the speakers can set their levels.`
        : tr`No skills yet. Your coach adds them.`,
    );
  drawDue();
  for (const k in K) {
    const all = byDue(state.cur[k]).map(d => ({ ...d, today: today() })),
      f = state.filt[k];
    // Nothing to count or filter in an empty list
    $('prog-' + k).hidden = $('tabs-' + k).hidden = !all.length;
    drawProgress(k, all);
    for (const b of $('tabs-' + k).children) b.setAttribute('aria-pressed', b.dataset.f === String(f));
    fill(
      $('list-' + k),
      all
        .filter(d => f === 'all' || (f === 'done' ? allDone(d) : f === 'open' ? !allDone(d) : !d.done[f]))
        .map(d => ({ ...d, f })), // a row looks different in each filter, so the filter is part of its signature
      d => itemRow(k, d),
      !all.length
        ? tr(state.cur.manage ? K[k].first : K[k].none)
        : f === 'done'
          ? n() === 2
            ? tr`Nothing finished by both yet.`
            : n() === 1
              ? tr`Nothing finished yet.`
              : tr`Nothing finished by everyone yet.`
          : tr`Nothing left.`,
    );
  }
}
// A bar for each speaker. A group's coach sees one bar for the whole group, and each student's bar when they unfold the list.
function drawProgress(k, all) {
  const box = $('prog-' + k),
    sig = JSON.stringify([all.map(d => d.done), state.cur.speakers, folded(), Lang.now()]);
  if (box.sig === sig) return; // drawn again only when something changed, so the bars do not move on every refresh
  box.sig = sig;
  const bar = (name, got) => {
    const i = el('i');
    i.style.width = (all.length ? (got / all.length) * 100 : 0) + '%';
    return el(
      'div',
      {},
      el('p', {}, el('span', { textContent: name }), el('span', { textContent: tr(K[k].count, got, all.length) })),
      el('div', { className: 'bar' }, i),
    );
  };
  const each = s => bar(label(s), all.filter(d => d.done[s.id]).length);
  if (!folded()) return box.replaceChildren(...state.cur.speakers.map(each));
  const by = el(
    'details',
    { className: 'by', open: opened.by.has(k) },
    el('summary', { textContent: tr`By student` }),
    ...state.cur.speakers.map(each),
  );
  by.ontoggle = () => (by.open ? opened.by.add(k) : opened.by.delete(k));
  box.replaceChildren(bar(tr`Done by everyone`, all.filter(allDone).length), by);
}
function skillRow(d) {
  return el(
    'li',
    {},
    el(
      'div',
      { className: 'title-row' },
      el('b', { textContent: d.name }),
      acts(
        's' + d.id,
        d.name,
        () => editSkill(d),
        () =>
          confirmDelete(
            tr`Delete skill?`,
            n() === 2
              ? tr`"${d.name}" and both speakers' levels and notes for it will be deleted. This cannot be undone.`
              : tr`"${d.name}" and the levels and notes for it will be deleted. This cannot be undone.`,
            async () => {
              await api('DELETE', '/skills/' + d.id);
              await route();
            },
          ),
      ),
    ),
    ...state.cur.speakers.map(s => {
      const x = d.levels[s.id] || { level: null, note: '' },
        can = s.id === state.me.id || state.me.role === 'admin',
        put = v => api('PUT', `/skills/${d.id}/levels/${s.id}`, { ...x, ...v });
      const noteLabel = x.note ? tr`Edit note on ${d.name} for ${s.name}` : tr`Add note on ${d.name} for ${s.name}`;
      return el(
        'div',
        { className: 'lv' },
        // The speaker's name, with a small note icon after it for whoever may write the note
        el(
          'p',
          { className: 'lv-top' },
          el('span', { className: 'name', textContent: label(s) }),
          can
            ? el('button', {
                className: 'ic ic-note' + (x.note ? ' has' : ''),
                id: `n${d.id}-${s.id}`,
                ariaLabel: noteLabel,
                title: noteLabel,
                onclick: () =>
                  dialog(
                    s.id === state.me.id ? tr`${d.name}: your note` : tr`${d.name}: note for ${s.name}`,
                    [['note', tr`Note`, mdField(tr`Note`, { breaks: true, rows: 8 }), x.note]],
                    async v => {
                      await put(v);
                      await route();
                    },
                  ),
              })
            : null,
        ),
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
        x.note ? mdNote(x.note, 'lv-note') : null,
      );
    }),
  );
}
function itemRow(k, d) {
  const title = titleOf(k, d),
    note = k === 'debates' ? d.comment : '';
  // A speaker looking at what someone else has left, or at what everyone has done, needs only the names
  const f = state.filt[k];
  if (!state.cur.manage && (f === 'done' || (f !== 'all' && String(f) !== String(state.me.id))))
    return el('li', { className: 'brief' + (allDone(d) ? ' done' : '') }, el('b', { textContent: title }));
  return el(
    'li',
    { className: allDone(d) ? 'done' : '' },
    el('b', { textContent: title }),
    // Shared outside the team: an icon after the title, with the words on hover and for screen readers
    state.cur.manage && d.share
      ? el('span', { className: 'shared-ic', role: 'img', title: sharedNote(d.share), ariaLabel: sharedNote(d.share) })
      : null,
    acts(
      'i' + d.id,
      title,
      () => editItem(k, d),
      () =>
        confirmDelete(
          tr(K[k].del),
          n() === 2
            ? tr`"${title}" and its completion dates will be deleted for both speakers. This cannot be undone.`
            : tr`"${title}" and its completion dates will be deleted for everyone. This cannot be undone.`,
          async () => {
            await api('DELETE', '/items/' + d.id);
            await route();
          },
        ),
    ),
    d.file ? fileLink(d, title) : null,
    !d.file && /^https?:\/\//.test(d.link)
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
    ...ticks({
      id: 'c' + d.id,
      done: d.done,
      put: (s, date) => api('PUT', `/items/${d.id}/done/${s.id}`, { date }),
      said: (s, mine) => (mine ? tr(K[k].self) : tr(K[k].by, s.name)),
      on: on => tr(d.due && on > d.due ? K[k].late : K[k].done, nice(on)),
      off: tr(K[k].not),
      count: (got, of) => tr`Done by ${got} of ${of}`,
      opened: opened.rows,
      own: true, // only one's own box, or the coach's summary: one box for every speaker cluttered the list
    }),
  );
}

// A material that is a reference file: a PDF opens in a new tab, a Markdown or text file is read below the material
const fileUrl = d => `/api/items/${d.id}/file`;
function fileLink(d, title) {
  if (d.file === 'pdf')
    return el('a', { href: fileUrl(d), target: '_blank', rel: 'noopener', textContent: tr`Open file` });
  const b = el('button', {
    className: 'mini read-item',
    id: 'ir-' + d.id,
    textContent: tr`Read`,
    ariaLabel: tr`Read ${title}`,
    onclick: async () => {
      const li = b.closest('li'),
        open = li.querySelector('.reader');
      if (open) {
        open.remove();
        b.textContent = tr`Read`;
        b.ariaLabel = tr`Read ${title}`;
        return;
      }
      try {
        const text = await readText(fileUrl(d));
        b.after(reader('iv-' + d.id, { title, type: d.file, text }));
        b.textContent = tr`Close`;
        b.ariaLabel = tr`Close ${title}`;
      } catch (e) {
        toast(e.message);
      }
    },
  });
  return b;
}

/* ---------- adding and changing ---------- */
const editSkill = d =>
  dialog(
    d ? tr`Edit skill` : tr`Add skill`,
    [['name', tr`Skill`, 'text', d?.name], ...(d ? [] : teamField(true))],
    async v => {
      await (d ? api('PATCH', '/skills/' + d.id, v) : api('POST', '/skills', withTeams(v)));
      await route();
    },
  );
// A material can be a web link or one of the coach's reference files. Typing in the box suggests the files' names.
async function editItem(k, d) {
  let files = [];
  if (k === 'materials')
    try {
      files = (await api('GET', `/teams/${state.cur.id}/material-files`)).files;
    } catch (e) {
      return toast(e.message);
    }
  // Two files with the same title are told apart by their file names
  const nameOf = f => (files.filter(x => x.title === f.title).length > 1 ? `${f.title} (${f.name})` : f.title);
  const withFile = v => {
    if (k !== 'materials') return v;
    const typed = String(v.link || '').trim(),
      f = files.find(x => nameOf(x) === typed);
    if (f) return { ...v, file: f.id };
    // An unchanged name keeps the material's file, even if the file was renamed meanwhile
    if (d?.ref_id && d.file && typed === d.link) return { ...v, file: d.ref_id };
    return v;
  };
  dialog(
    tr(d ? K[k].edit : K[k].add),
    [
      k === 'debates'
        ? ['link', tr`YouTube link`, 'url', d?.link]
        : ['link', tr`Link or local material name`, { suggest: files.map(nameOf) }, d?.link],
      ...(k === 'debates' ? [['motion', tr`Motion`, 'area', d?.motion]] : []),
      ['comment', k === 'debates' ? tr`Comments (optional)` : tr`Comment`, 'area', d?.comment],
      ['due', tr`Due date (optional)`, 'date', d?.due],
      ['share', tr`Also share it outside the team`, shareChoices(), d?.share || ''],
      ...(d ? [] : teamField()),
    ],
    async v => {
      v = withFile(v);
      await (d ? api('PATCH', '/items/' + d.id, v) : api('POST', '/items', withTeams({ ...v, kind: K[k].kind })));
      if (state.filt[k] === 'done') state.filt[k] = 'all';
      await route();
    },
  );
}
