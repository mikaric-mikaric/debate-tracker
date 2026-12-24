// The file read on the References tab, under the list. A file that the reader may change has Edit, which puts the
// editor in place of the text. Edit text in the list goes there directly.
import { $, el, redraw, smooth, toast, tr } from '../core.js';
import { closeFile, editFileText, focusOn, mayClose, openFile, openPart, textChanges } from './text-file.js';

export const fileUrl = r => `/api/references/${r.id}/file`;

let file = null, // the open file, see text-file.js
  can = false; // whether the reader may change it
export const isReading = r => file?.ref === r.id;
export const readingNow = () => [file?.ref, textChanges()];
// The file was deleted, or is hidden again
export function stopReading() {
  closeFile(file);
  file = null;
}
export const keepReading = list => file && !list.some(isReading) && stopReading();
const show = focus => {
  redraw();
  focusOn(focus);
};
const moveToFile = () => $('ref-view')?.scrollIntoView({ behavior: smooth(), block: 'start' });

async function read(r) {
  const opened = await openFile({ ref: r.id, title: r.title, type: r.type, url: fileUrl(r) });
  closeFile(file);
  file = opened;
  can = r.can;
}
export async function toggleReading(r) {
  if (!mayClose(file)) return;
  if (isReading(r)) return close();
  try {
    await read(r);
    show('ref-close');
    moveToFile();
  } catch (e) {
    toast(e.message);
  }
}
export async function editText(r) {
  if (!isReading(r) && !mayClose(file)) return;
  try {
    if (!isReading(r)) await read(r);
    await editFileText(file, 'ref-text');
    show('ref-text');
    moveToFile();
  } catch (e) {
    toast(e.message);
  }
}
function close() {
  const { ref } = file;
  stopReading();
  show('ro-' + ref);
}

export const readingPart = () =>
  file &&
  openPart(
    file,
    'ref',
    can,
    show,
    el('button', {
      className: 'mini',
      id: 'ref-close',
      textContent: tr`Close`,
      ariaLabel: tr`Close ${file.title}`,
      onclick: close,
    }),
  );
