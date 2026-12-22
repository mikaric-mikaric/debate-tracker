// One debate or material on the Training tab: its row, and the dialog that adds or changes it
import {
  api,
  confirmDelete,
  dialog,
  el,
  getText,
  newTab,
  nice,
  refresh,
  state,
  teamField,
  toast,
  tr,
  withTeams,
} from '../core.js';
import { readButton, reader, readName, webName } from '../references/files.js';
import { shareChoices, sharedNote } from '../sharing/share.js';
import { editIcons } from './icons.js';
import { allDone, dueText, isLate, LISTS, size, titleOf, view } from './lists.js';
import { ticks } from './ticks.js';

// list: 'debates' or 'materials'
export function itemRow(list, item) {
  const title = titleOf(list, item),
    texts = LISTS[list],
    filter = view.filter[list],
    name = el('b', { textContent: title });
  // A speaker looking at what someone else has left, or at what everyone has done, needs only the names
  if (!state.cur.manage && filter !== 'all' && String(filter) !== String(state.me.id))
    return el('li', { className: 'brief' + (allDone(item) ? ' done' : '') }, name);
  return el(
    'li',
    { className: allDone(item) ? 'done' : '' },
    name,
    // Shared outside the team: an icon after the title, with the words on hover and for screen readers
    state.cur.manage && item.share
      ? el('span', {
          className: 'shared-ic',
          role: 'img',
          title: sharedNote(item.share),
          ariaLabel: sharedNote(item.share),
        })
      : null,
    editIcons(
      'i' + item.id,
      title,
      () => editItem(list, item),
      () => remove(list, item, title),
    ),
    link(list, item, title),
    list === 'debates' && item.comment ? el('p', { className: 'note', textContent: item.comment }) : null,
    item.due ? el('p', { className: isLate(item) ? 'due late' : 'due', textContent: dueText(item) }) : null,
    ...ticks({
      id: 'c' + item.id,
      done: item.done,
      put: (s, date) => api('PUT', `/items/${item.id}/done/${s.id}`, { date }),
      said: (s, mine) => (mine ? tr(texts.self) : tr(texts.by, s.name)),
      on: date => tr(item.due && date > item.due ? texts.late : texts.done, nice(date)),
      off: tr(texts.not),
      count: (done, of) => tr`Done by ${done} of ${of}`,
      opened: view.ticks,
      own: true, // only one's own box, or the coach's summary: one box for every speaker cluttered the list
    }),
  );
}
// A debate opens on YouTube. A material is a web link, or a reference file: a PDF opens in a new tab, a Markdown or text
// file is read under the material.
function link(list, item, title) {
  if (item.file === 'pdf') return newTab(fileUrl(item), tr`Open file`);
  if (item.file) return readHere(item, title);
  if (!/^https?:\/\//.test(item.link)) return null;
  return newTab(
    item.link,
    list === 'debates' ? tr`Watch on YouTube` : item.comment ? webName(item.link) : tr`Open link`,
  );
}
const fileUrl = item => `/api/items/${item.id}/file`;
function readHere(item, title) {
  const toggle = async () => {
    const open = button.closest('li').querySelector('.reader');
    try {
      if (open) open.remove();
      else {
        const text = await getText(fileUrl(item));
        button.after(reader('iv-' + item.id, { title, type: item.file, text }));
      }
      Object.assign(button, readName(title, !open));
    } catch (e) {
      toast(e.message);
    }
  };
  const button = readButton(title, 'ir-' + item.id, false, toggle, 'mini read-item');
  return button;
}
const remove = (list, item, title) =>
  confirmDelete(
    tr(LISTS[list].remove),
    size() === 2
      ? tr`"${title}" and its completion dates will be deleted for both speakers. This cannot be undone.`
      : tr`"${title}" and its completion dates will be deleted for everyone. This cannot be undone.`,
    async () => {
      await api('DELETE', '/items/' + item.id);
      await refresh();
    },
  );

/* ---------- adding and changing ---------- */
export async function editItem(list, item) {
  const debate = list === 'debates',
    texts = LISTS[list];
  let files = null;
  if (!debate)
    try {
      files = await localFiles(item);
    } catch (e) {
      return toast(e.message);
    }
  dialog(
    tr(item ? texts.edit : texts.add),
    [
      debate
        ? ['link', tr`YouTube link`, 'url', item?.link]
        : ['link', tr`Link or local material name`, { suggest: files.names }, item?.link],
      ...(debate ? [['motion', tr`Motion`, 'area', item?.motion]] : []),
      ['comment', debate ? tr`Comments (optional)` : tr`Comment`, 'area', item?.comment],
      ['due', tr`Due date (optional)`, 'date', item?.due],
      ['share', tr`Also share it outside the team`, shareChoices(), item?.share || ''],
      ...(item ? [] : teamField()),
    ],
    async v => {
      const values = files ? files.withFile(v) : v;
      if (item) await api('PATCH', '/items/' + item.id, values);
      else await api('POST', '/items', withTeams({ ...values, kind: texts.kind }));
      if (view.filter[list] === 'done') view.filter[list] = 'all'; // so that a new one is in sight
      await refresh();
    },
  );
}
// A material can be one of the coach's reference files instead of a link: typing suggests their names. withFile then
// sends the file's number along.
async function localFiles(item) {
  const { files } = await api('GET', `/teams/${state.cur.id}/material-files`);
  // Two files with the same title are told apart by their file names
  const nameOf = f => (files.filter(x => x.title === f.title).length > 1 ? `${f.title} (${f.name})` : f.title);
  return {
    names: files.map(nameOf),
    withFile: values => {
      const typed = values.link.trim(),
        chosen = files.find(f => nameOf(f) === typed);
      if (chosen) return { ...values, file: chosen.id };
      // An unchanged name keeps the material's file, even if the file was renamed meanwhile
      if (item?.ref_id && item.file && typed === item.link) return { ...values, file: item.ref_id };
      return values;
    },
  };
}
