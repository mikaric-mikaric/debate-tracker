// The References tab: PDF, Markdown and text files. The coach chooses when pupils see each of their files: at once, from a
// date and time, once each pupil ticks off a chosen debate or material, or both. Pupils see only what has appeared for them.
// Speakers add files too, which everyone in the team or group and the coach see at once, with the speaker's name.
import {
  $,
  api,
  confirmDelete,
  dateTime,
  deleteButton,
  editButton,
  el,
  inTeam,
  isGroup,
  label,
  refresh,
  state,
  tr,
  update,
} from '../core.js';
import { sharedNote } from '../sharing/share.js';
import { editFile } from './edit.js';
import { about, fileButtons } from './files.js';
import {
  editText,
  fileUrl,
  isReading,
  keepReading,
  readingNow,
  readingPart,
  stopReading,
  toggleReading,
} from './reading.js';

export const references = {
  name: 'references',
  title: () => tr`References`,
  part: 'refs',
  load: async team => ({ refs: (await api('GET', `/teams/${team}/references`)).refs }),
  draw,
};

function draw() {
  const { refs, manage } = state.cur;
  if (!refs) return; // still loading
  keepReading(refs);
  const minute = Math.floor(Date.now() / 60000); // files appear at a time, so the lines about that change by themselves
  update($('refs'), [state.cur.id, manage, refs, readingNow(), minute], () => [
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr`References` }),
      manage || inTeam()
        ? el('button', { className: 'main', id: 'add-ref', textContent: tr`Add file`, onclick: () => editFile() })
        : null,
    ),
    el('p', {
      className: 'soft',
      textContent: manage
        ? tr`PDF, Markdown and text files for your pupils. You choose when each one appears: at once, from a date and time, once each pupil finishes a debate or material, or both.`
        : isGroup()
          ? tr`Files from your coach and your group. Files you add are seen at once, with your name, by everyone in the group and your coach.`
          : tr`Files from your coach and your team. Files you add are seen at once by your team and your coach.`,
    }),
    refs.length
      ? el('ul', { className: 'refs', id: 'ref-list' }, ...refs.map(row))
      : el('p', {
          className: 'empty',
          textContent: manage
            ? tr`No files yet. Pupils see each file only from the moment you choose.`
            : tr`No files yet.`,
        }),
    readingPart(),
  ]);
}

function row(r) {
  const coachReads = state.cur.manage && r.by == null, // when pupils see it, which only a coach's own file has
    hidden = state.cur.manage && (r.after ? r.seen < r.of : r.at > Date.now());
  return el(
    'li',
    { className: hidden ? 'wait' : '' },
    el('b', { textContent: r.title }),
    el('p', { className: 'soft', textContent: about(r) }),
    r.note ? el('p', { className: 'note', textContent: r.note }) : null,
    r.by ? el('p', { className: 'soft by', textContent: tr`Added by ${label(r.by)}` }) : null,
    coachReads && whenSeen(r) ? el('p', { className: 'when', textContent: whenSeen(r) }) : null,
    r.can && r.share ? el('p', { className: 'shared-mark', textContent: sharedNote(r.share) }) : null,
    el(
      'div',
      { className: 'acts' },
      ...fileButtons(r, fileUrl(r), 'ro-' + r.id, isReading(r), () => toggleReading(r)),
      r.can && r.type !== 'pdf'
        ? el('button', {
            className: 'mini ed',
            id: 'rt-' + r.id,
            textContent: tr`Edit text`,
            ariaLabel: tr`Edit the text of ${r.title}`,
            onclick: () => editText(r),
          })
        : null,
      r.can ? editButton('re-' + r.id, r.title, () => editFile(r)) : null,
      r.can ? deleteButton('rx-' + r.id, r.title, () => remove(r)) : null,
    ),
  );
}
// When pupils see a file, as the coach reads it. A file that everyone sees needs no line.
function whenSeen(r) {
  const later = r.at > Date.now();
  if (!r.after) return later ? tr`Appears on ${dateTime(r.at)}. Nobody sees it yet.` : '';
  if (!r.item) return tr`Hidden: the debate or material it waited for was deleted. Edit it to choose when it appears.`;
  const item = `"${r.itemTitle}"`;
  return (
    (later
      ? tr`From ${dateTime(r.at)}, each pupil sees it once they finish ${item}.`
      : tr`Each pupil sees it once they finish ${item}.`) +
    ' ' +
    tr`${r.seen} of ${r.of} see it now.`
  );
}
const remove = r =>
  confirmDelete(
    tr`Delete file?`,
    isGroup()
      ? tr`"${r.title}" will be deleted from this group's references. This cannot be undone.`
      : tr`"${r.title}" will be deleted from this team's references. This cannot be undone.`,
    async () => {
      await api('DELETE', '/references/' + r.id);
      if (isReading(r)) stopReading();
      await refresh();
    },
  );
