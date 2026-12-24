// One speech that was uploaded in this browser without signing in (#transcribe-12): its text, download, sharing, comments
import { $, el } from '../core.js';

export async function ownSpeech() {
  $('view').replaceChildren(el('main', { id: 'guest', className: 'in' }));
}
