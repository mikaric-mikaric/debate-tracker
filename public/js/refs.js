// The References tab: PDF, Markdown and text files from the coach. The coach chooses when pupils see each file: at once,
// from a date and time, once each pupil ticks off a chosen debate or material, or both. Pupils see only what has appeared for them.
import {
  state,
  $,
  api,
  confirmDelete,
  dateTime,
  deleteButton,
  dialog,
  editButton,
  el,
  isGroup,
  pad,
  teamBoxes,
  ticked,
  toast,
  tr,
} from './core.js';
import { route } from './main.js';
import { about, readText, reader } from './files.js';
import { shareChoices, sharedNote } from './shared.js';

// The value of a date and time box, in the reader's own time zone
const local = ms => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fileUrl = (r, save) => `/api/references/${r.id}/file` + (save ? '?download=1' : '');
let reading = null; // the text file shown on the page: { id, title, type, text }

/* ---------- the tab ---------- */
// When pupils see a file, as the coach reads it
function status(r) {
  const now = Date.now(),
    item = `"${r.itemTitle}"`;
  if (r.after && !r.item)
    return tr`Hidden: the debate or material it waited for was deleted. Edit it to choose when it appears.`;
  if (!r.after) return !r.at || r.at <= now ? '' : tr`Appears on ${dateTime(r.at)}. Nobody sees it yet.`; // a file everyone sees needs no line
  const seen = tr`${r.seen} of ${r.of} see it now.`;
  return (
    (r.at && r.at > now
      ? tr`From ${dateTime(r.at)}, each pupil sees it once they finish ${item}.`
      : tr`Each pupil sees it once they finish ${item}.`) +
    ' ' +
    seen
  );
}
function row(r) {
  const manage = state.cur.manage,
    hidden = manage && (r.after ? r.seen < r.of : r.at > Date.now());
  return el(
    'li',
    { className: hidden ? 'wait' : '' },
    el('b', { textContent: r.title }),
    el('p', { className: 'soft', textContent: about(r) }),
    r.note ? el('p', { className: 'note', textContent: r.note }) : null,
    manage && status(r) ? el('p', { className: 'when', textContent: status(r) }) : null,
    manage && r.share ? el('p', { className: 'shared-mark', textContent: sharedNote(r.share) }) : null,
    el(
      'div',
      { className: 'acts' },
      r.type === 'pdf'
        ? el('a', {
            className: 'mini',
            id: 'ro-' + r.id,
            href: fileUrl(r),
            target: '_blank',
            rel: 'noopener',
            textContent: tr`Open`,
            ariaLabel: tr`Open ${r.title}`,
          })
        : el('button', {
            className: 'mini',
            id: 'ro-' + r.id,
            textContent: reading?.id === r.id ? tr`Close` : tr`Read`,
            ariaLabel: reading?.id === r.id ? tr`Close ${r.title}` : tr`Read ${r.title}`,
            onclick: () => (reading?.id === r.id ? close() : read(r)),
          }),
      el('a', {
        className: 'mini',
        id: 'rd-' + r.id,
        href: fileUrl(r, true),
        download: r.name,
        textContent: tr`Download`,
        ariaLabel: tr`Download ${r.title}`,
      }),
      manage ? editButton('re-' + r.id, r.title, () => editRef(r)) : null,
      manage
        ? deleteButton('rx-' + r.id, r.title, () =>
            confirmDelete(
              tr`Delete file?`,
              isGroup()
                ? tr`"${r.title}" will be deleted from this group's references. This cannot be undone.`
                : tr`"${r.title}" will be deleted from this team's references. This cannot be undone.`,
              async () => {
                await api('DELETE', '/references/' + r.id);
                if (reading?.id === r.id) reading = null;
                await route();
              },
            ),
          )
        : null,
    ),
  );
}
async function read(r) {
  try {
    reading = { id: r.id, title: r.title, type: r.type, text: await readText(fileUrl(r)) };
    $('refs').sig = null;
    drawRefs();
    $('ref-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('ref-close')?.focus({ preventScroll: true });
  } catch (e) {
    toast(e.message);
  }
}
function close() {
  const id = reading?.id;
  reading = null;
  $('refs').sig = null;
  drawRefs();
  $('ro-' + id)?.focus();
}
export function drawRefs() {
  const list = state.cur.refs;
  if (!list) return;
  if (reading && !list.some(r => r.id === reading.id)) reading = null; // deleted, or hidden again
  const manage = state.cur.manage,
    sig = JSON.stringify([state.cur.id, list, reading?.id, Lang.now(), manage, Math.floor(Date.now() / 60000)]);
  if ($('refs').sig === sig) return;
  $('refs').sig = sig;
  const focus = document.activeElement?.id;
  $('refs').replaceChildren(
    ...[
      el(
        'div',
        { className: 'row' },
        el('h2', { textContent: tr`References` }),
        manage
          ? el('button', { className: 'main', id: 'add-ref', textContent: tr`Add file`, onclick: () => editRef() })
          : null,
      ),
      el('p', {
        className: 'soft',
        textContent: manage
          ? tr`PDF, Markdown and text files for your pupils. You choose when each one appears: at once, from a date and time, once each pupil finishes a debate or material, or both.`
          : tr`Files from your coach. New ones appear here when your coach has planned them.`,
      }),
      list.length
        ? el('ul', { className: 'refs', id: 'ref-list' }, ...list.map(row))
        : el('p', {
            className: 'empty',
            textContent: manage
              ? tr`No files yet. Pupils see each file only from the moment you choose.`
              : tr`No files yet.`,
          }),
      reading
        ? reader(
            'ref-view',
            reading,
            el('button', {
              className: 'mini',
              id: 'ref-close',
              textContent: tr`Close`,
              ariaLabel: tr`Close ${reading.title}`,
              onclick: close,
            }),
          )
        : null,
    ].filter(Boolean),
  );
  if (focus) $(focus)?.focus({ preventScroll: true });
}

/* ---------- adding and changing a file ---------- */
const field = (label, input, hint) =>
  el('label', {}, label, input, hint ? el('small', { className: 'soft', textContent: hint }) : null);
function editRef(r) {
  const items = [
    ...state.cur.debates.map(d => [d.id, tr`Debate: ${d.motion}`]),
    ...state.cur.materials.map(d => [d.id, tr`Material: ${d.comment || d.link}`]),
  ];
  const file = r
    ? null
    : el('input', { type: 'file', id: 'r-file', accept: '.pdf,.md,.txt,application/pdf,text/markdown,text/plain' });
  const title = el('input', { type: 'text', id: 'r-title', autocomplete: 'off', value: r?.title || '' }),
    note = el('textarea', { id: 'r-note', rows: 3, value: r?.note || '' }),
    at = el('input', { type: 'datetime-local', id: 'r-at', value: r?.at ? local(r.at) : '' }),
    share = el(
      'select',
      { id: 'r-share' },
      ...shareChoices().map(([value, textContent]) => el('option', { value, textContent })),
    ),
    item = el(
      'select',
      { id: 'r-item' },
      el('option', { value: '', textContent: tr`No, only the time counts` }),
      ...items.map(([value, textContent]) => el('option', { value, textContent: textContent.slice(0, 120) })),
    );
  item.value = r?.item ? String(r.item) : '';
  share.value = r?.share || '';
  // Several teams at once, as for debates and materials. A file that waits for a debate goes into this team only.
  const teams = r ? null : teamBoxes(false, 'r-teams');
  const onlyHere = () => {
    if (teams) teams.hidden = !!item.value;
  };
  item.onchange = onlyHere;
  dialog(r ? tr`Edit file` : tr`Add file`, [], async () => {
    const v = {
      title: title.value,
      note: note.value,
      at: at.value ? new Date(at.value).getTime() : null,
      item: item.value ? +item.value : null,
      share: share.value,
    };
    if (at.value && isNaN(v.at)) throw new Error(tr`The date is not valid.`);
    if (r) await api('PATCH', '/references/' + r.id, v);
    else {
      const f = file.files[0];
      if (!f) throw new Error(tr`Choose a file to add.`);
      if (f.size > Rules.MAX_REF_MB * 1024 * 1024) throw new Error(tr`This file is larger than 20 MB.`);
      const { id } = await api('POST', '/ref-files?name=' + encodeURIComponent(f.name), f);
      await api('POST', '/references', {
        ...v,
        file: id,
        teams: teams && !item.value ? ticked(teams) : [state.cur.id],
      });
    }
    await route();
  });
  $('fields').replaceChildren(
    ...[
      file ? field(tr`File (PDF, Markdown or text, up to 20 MB)`, file) : null,
      field(tr`Title (optional)`, title, r ? null : tr`Without one, the file name is used.`),
      field(tr`Description (optional)`, note),
      el('h3', { textContent: tr`When pupils see it` }),
      field(tr`From this date and time (optional)`, at, tr`Empty: from now.`),
      items.length
        ? field(
            tr`Only after they finish (optional)`,
            item,
            tr`Each pupil sees the file once they tick off this debate or material.`,
          )
        : null,
      teams,
      field(
        tr`Also share it outside the team`,
        share,
        tr`Shared files show on your page of shared materials from their date and time. Waiting for a debate or material is only for pupils.`,
      ),
    ].filter(Boolean),
  );
  onlyHere();
  (file || title).focus();
}
