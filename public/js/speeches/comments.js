// The transcript of a speech, with the team's comments. On wide screens they sit beside their paragraph, so the
// transcript reads straight through. On phones they open under it.
import { api, confirmDelete, dayOf, deleteButton, dialog, editButton, el, state, tr } from '../core.js';
import { visitorComment } from '../sharing/visitor-comment.js';
import { reopen } from './place.js';

const start = (text, length) => (text.length > length ? text.slice(0, length) + '…' : text);

export function transcriptPart(s) {
  const paragraphs = s.transcript.split(/\n{2,}/),
    { beside, general } = sort(s.notes, paragraphs);
  const save = async change => {
    await change();
    await reopen(s.id);
  };
  // A comment on paragraph n, or on the whole speech when n is null
  const write = n =>
    dialog(
      n === null ? tr`Comment on the speech` : tr`Comment on this paragraph`,
      [['text', tr`Comment`, 'area']],
      v => save(() => api('POST', `/speeches/${s.id}/comments`, { text: v.text, paragraph: n })),
      { button: tr`Add comment`, text: n === null ? '' : '“' + start(paragraphs[n], 160) + '”' },
    );
  const comment = c => commentRow(c, general.includes(c), save);
  return [
    ...(s.transcript // none for a speech that was logged without a recording
      ? [
          el('h3', { className: 'read-h', textContent: tr`Transcript` }),
          el(
            'div',
            { className: 'read' },
            ...paragraphs.map((text, n) => paragraph(s, n, text, beside[n].map(comment), () => write(n))),
          ),
        ]
      : []),
    el(
      'div',
      { className: 'whole' },
      el('h3', { textContent: tr`Feedback on the whole speech` }),
      general.length
        ? el('ul', { className: 'notes' }, ...general.map(comment))
        : el('p', { className: 'soft', textContent: tr`No feedback yet.` }),
      el('button', {
        className: 'main',
        id: 'c-add-' + s.id,
        textContent: tr`Add feedback`,
        onclick: () => write(null),
      }),
    ),
    s.share || s.visitors.length
      ? el(
          'section',
          { className: 'whole visitors' },
          el('h3', { textContent: tr`Comments from visitors` }),
          s.visitors.length
            ? el('ul', { className: 'notes' }, ...s.visitors.map(c => visitorComment(c, () => reopen(s.id))))
            : el('p', { className: 'soft', textContent: tr`No comments from visitors yet.` }),
        )
      : null,
  ];
}
// Which comments go beside which paragraph. A comment keeps the start of its paragraph (quote): when the transcript was
// corrected, that finds the paragraph again. If it is gone, the comment goes with those on the whole speech.
function sort(comments, paragraphs) {
  const beside = paragraphs.map(() => []),
    general = [];
  for (const c of comments) {
    const fits = n => paragraphs[n]?.startsWith(c.quote),
      n = c.paragraph === null ? -1 : fits(c.paragraph) ? c.paragraph : paragraphs.findIndex((_, i) => fits(i));
    (n < 0 ? general : beside[n]).push(c);
  }
  return { beside, general };
}

const shown = new Set(); // paragraphs whose comments are open on a phone, so that drawing again keeps them open
function paragraph(s, n, text, comments, write) {
  const count = comments.length;
  // On phones: "2 comments" opens them under the paragraph; with none yet, "Comment" writes the first
  const open = el('button', {
    className: 'mini toggle',
    id: `c-open-${s.id}-${n}`,
    textContent: !count ? tr`Comment` : count === 1 ? tr`1 comment` : tr('{0} comments', count),
  });
  const aside = el(
    'aside',
    {},
    count ? el('ul', { className: 'notes' }, ...comments) : null,
    el('button', {
      className: 'mini',
      id: `c-add-${s.id}-${n}`,
      textContent: tr`Comment`,
      ariaLabel: tr`Comment on paragraph ${n + 1}`,
      onclick: write,
    }),
  );
  const key = `${s.id}-${n}`;
  if (count) open.ariaExpanded = String(aside.classList.toggle('open', shown.has(key)));
  open.onclick = () => {
    if (!count) return write();
    const now = aside.classList.toggle('open');
    shown[now ? 'add' : 'delete'](key);
    open.ariaExpanded = String(now);
  };
  return el(
    'div',
    { className: 'para' + (count ? ' has' : '') },
    el('div', { className: 'txt' }, el('p', { textContent: text }), open),
    aside,
  );
}
// save(change) makes a change and draws the speech again. moved: its paragraph may be gone.
function commentRow(c, moved, save) {
  const mine = c.user === state.me.id;
  const edit = () =>
    dialog(tr`Edit comment`, [['text', tr`Comment`, 'area', c.text]], v =>
      save(() => api('PATCH', '/comments/' + c.id, v)),
    );
  const remove = () =>
    confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, () =>
      save(() => api('DELETE', '/comments/' + c.id)),
    );
  return el(
    'li',
    {},
    el(
      'p',
      { className: 'by' },
      el('strong', { textContent: c.name + (mine ? ' ' + tr`(you)` : '') }),
      ' ' + dayOf(c.created),
    ),
    moved && c.paragraph !== null
      ? el('p', {
          className: 'soft',
          textContent: tr`About a part that was changed: “${c.quote.slice(0, 120)}…”`,
        })
      : null,
    el('p', { textContent: c.text }),
    mine || state.me.role === 'admin'
      ? el(
          'div',
          { className: 'acts' },
          editButton('c-edit-' + c.id, '', edit, tr`Edit comment`),
          deleteButton('c-del-' + c.id, '', remove, tr`Delete comment`),
        )
      : null,
  );
}
