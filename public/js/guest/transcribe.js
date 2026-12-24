// The page where people who are not signed in upload a speech (#transcribe), with the speeches uploaded in this browser
import { $, el } from '../core.js';

export async function transcribe() {
  $('view').replaceChildren(el('main', { id: 'guest', className: 'in' }));
}
