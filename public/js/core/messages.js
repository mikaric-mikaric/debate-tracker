// Short messages at the bottom of the page
import { $ } from './dom.js';
import { tr } from './text.js';

let timer;
// undo: what the Undo button does; without it there is no button
export function toast(message, undo) {
  clearTimeout(timer);
  $('tmsg').textContent = message;
  $('undo').hidden = !undo;
  $('undo').onclick = () => {
    $('toast').hidden = true;
    undo();
  };
  $('toast').hidden = false;
  timer = setTimeout(() => ($('toast').hidden = true), 8000);
}

export async function copyText(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast(tr`Copying is blocked here. Select the text and copy it yourself.`);
  }
}
