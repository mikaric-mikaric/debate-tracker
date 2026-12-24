// Learning materials that are Markdown or text files: they are read under the material, and whoever may change the file
// edits it there. Which ones are open is kept here, so typing is never lost when the list is drawn again.
import { redraw, state, toast } from '../core.js';
import { readButton } from '../references/files.js';
import { closeFile, focusOn, isMine, mayClose, openFile, openPart, textChanges } from '../references/text-file.js';

const open = new Map(); // the material's id → its open file, see references/text-file.js

export const fileUrl = item => `/api/items/${item.id}/file`;
// What a row looks like also depends on its open file
export const textNow = item => (open.has(item.id) ? textChanges() : null);
function close(id) {
  closeFile(open.get(id));
  open.delete(id);
}
// Closes what is not in this team's list any more: the material was deleted, or has another file now
export function keepTexts() {
  const listed = (id, file) =>
    state.cur.materials.some(item => item.id === id && item.file && item.ref_id === file.ref);
  for (const [id, file] of open) if (!isMine(file) || (file.team === state.cur.id && !listed(id, file))) close(id);
}
const show = focus => {
  redraw();
  focusOn(focus);
};

// The button Read or Close, and the file under it while it is open
export function readHere(item, title) {
  const id = 'ir-' + item.id,
    file = open.get(item.id);
  const toggle = async () => {
    try {
      if (open.has(item.id)) {
        if (!mayClose(open.get(item.id))) return;
        close(item.id);
      } else {
        const opened = await openFile({
          ref: item.ref_id,
          title,
          type: item.file,
          url: fileUrl(item),
          can: item.canEdit,
        });
        if (open.has(item.id)) return closeFile(opened); // Read was pressed twice
        open.set(item.id, opened);
      }
      show(id);
    } catch (e) {
      toast(e.message);
    }
  };
  return [readButton(title, id, !!file, toggle, 'mini read-item'), file ? openPart(file, 'iv-' + item.id, show) : null];
}
