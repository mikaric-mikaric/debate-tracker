// The page of shared materials: a coach's shared debates, materials and files, or the files a speaker shares
import { $, el, getText, newTab, smooth, toast, tr } from '../core.js';
import { about, fileButtons, reader, webName } from '../references/files.js';
import { signIn } from '../account/return.js';
import { frame } from './frame.js';

let reading = null; // the text file shown on the page: { id, title, type, text }

export function libraryPage(key, page) {
  if (reading && !page.refs.some(r => r.id === reading.id)) reading = null;
  const base = `/api/public/library/${key}`;
  const read = async r => {
    if (reading?.id === r.id) reading = null;
    else
      try {
        reading = { id: r.id, title: r.title, type: r.type, text: await getText(`${base}/files/${r.id}`) };
      } catch (e) {
        return toast(e.message);
      }
    libraryPage(key, page); // draws it again
    $('lib-view')?.scrollIntoView({ behavior: smooth(), block: 'start' });
    $('lr-' + r.id)?.focus({ preventScroll: true });
  };
  frame(
    el('h1', { textContent: tr`Shared by ${page.coach}` }),
    el('p', {
      className: 'soft',
      textContent: page.speaker
        ? tr`Files that this speaker shares.`
        : tr`Debates, materials and files that this coach shares.`,
    }),
    page.hidden
      ? el(
          'p',
          { className: 'more' },
          tr`Signing in shows ${page.hidden} more.` + ' ',
          el('button', { className: 'mini', id: 'lib-sign', textContent: tr`Sign in`, onclick: signIn }),
        )
      : null,
    page.speaker ? null : debates(page.debates),
    page.speaker ? null : materials(page.materials, base),
    panel(
      'lib-files',
      tr`Files`,
      page.refs.map(r => fileRow(r, `${base}/files/${r.id}`, read)),
      tr`No files shared.`,
    ),
    reading ? reader('lib-view', reading) : null,
  );
}

// Each kind has its own panel, so the three are told apart at a glance
const panel = (kind, title, rows, empty) =>
  el(
    'section',
    { className: 'lib ' + kind },
    el('h2', { textContent: title }),
    rows.length ? el('ul', { className: 'refs' }, ...rows) : el('p', { className: 'soft', textContent: empty }),
  );
// The name and its link side by side with a gap, or on two lines when they do not fit
const linkRow = (title, link, note) =>
  el(
    'li',
    {},
    el('div', { className: 'lib-head' }, el('b', { textContent: title }), link),
    note ? el('p', { className: 'note', textContent: note }) : null,
  );
const debates = list =>
  panel(
    'lib-debates',
    tr`Debates to watch`,
    list.map(d => linkRow(d.motion, newTab(d.link, tr`Watch on YouTube`), d.comment)),
    tr`No debates shared.`,
  );
// A material is a link, or a reference file of the coach
const materials = (list, base) =>
  panel(
    'lib-materials',
    tr`Learning materials`,
    list.map(m =>
      linkRow(
        m.comment || m.link,
        m.file
          ? newTab(`${base}/items/${m.id}/file`, m.file === 'pdf' ? tr`Open file` : tr`Download`)
          : newTab(m.link, m.comment ? webName(m.link) : tr`Open link`),
      ),
    ),
    tr`No materials shared.`,
  );
const fileRow = (r, url, read) =>
  el(
    'li',
    {},
    el('b', { textContent: r.title }),
    el('p', { className: 'soft', textContent: about(r) }),
    r.note ? el('p', { className: 'note', textContent: r.note }) : null,
    el('div', { className: 'acts' }, ...fileButtons(r, url, 'lr-' + r.id, reading?.id === r.id, () => read(r))),
  );
