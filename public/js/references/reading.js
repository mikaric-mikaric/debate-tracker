// The file read on the References tab, under the list. A file that the reader may change has Edit, which puts the
// editor in place of the text. Edit text in the list goes there directly.
import { $, el, redraw, smooth, state, toast, tr } from '../core.js';
import { closeFile, editFileText, focusOn, isMine, mayClose, openFile, openPart, textChanges } from './text-file.js';

export const fileUrl = r => `/api/references/${r.id}/file`;

const files = new Map(); // the team's id → its open file, see text-file.js
const here = () => {
  const file = files.get(state.cur?.id);
  return file && isMine(file) ? file : null;
};
export const isReading = r => here()?.ref === r.id;
export const readingNow = () => [here()?.ref, textChanges()];
// The file was deleted, or is hidden again
export function stopReading() {
  closeFile(files.get(state.cur.id));
  files.delete(state.cur.id);
}
export const keepReading = list => files.has(state.cur.id) && !list.some(isReading) && stopReading();
const show = focus => {
  redraw();
  focusOn(focus);
};
const moveToFile = () => $('ref-view')?.scrollIntoView({ behavior: smooth(), block: 'start' });

// Opens a file in place of the one that is open. Gives nothing when that one has unsaved changes.
async function read(r) {
  if (!mayClose(here())) return null;
  const file = await openFile({ ref: r.id, title: r.title, type: r.type, url: fileUrl(r), can: r.can }),
    before = files.get(file.team);
  // Asked again, because the reader may have typed something while the file was on its way
  if (before && isMine(before) && !mayClose(before)) {
    closeFile(file);
    return null;
  }
  closeFile(before);
  files.set(file.team, file);
  return file;
}
export async function toggleReading(r) {
  if (isReading(r)) return mayClose(here()) && close();
  try {
    if (!(await read(r))) return;
    show('ref-close');
    moveToFile();
  } catch (e) {
    toast(e.message);
  }
}
export async function editText(r) {
  try {
    const file = isReading(r) ? here() : await read(r);
    if (!file) return;
    await editFileText(file, 'ref-text');
    show('ref-text');
    moveToFile();
  } catch (e) {
    toast(e.message);
  }
}
function close() {
  const { ref } = here();
  stopReading();
  show('ro-' + ref);
}

export function readingPart() {
  const file = here();
  if (!file) return null;
  const closing = el('button', {
    className: 'mini',
    id: 'ref-close',
    textContent: tr`Close`,
    ariaLabel: tr`Close ${file.title}`,
    onclick: close,
  });
  return openPart(file, 'ref', show, closing);
}
