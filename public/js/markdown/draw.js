// Draws Markdown on the page. What was typed only ever goes into the page as text, never as HTML.
import { el } from '../core.js';
import { parse } from './parse.js';

const piece = x =>
  typeof x === 'string'
    ? x
    : x.t === 'a'
      ? el('a', { href: x.href, target: '_blank', rel: 'noopener', textContent: x.text })
      : el(x.t, { textContent: x.text });
const line = text => text.map(piece);
function block(b) {
  if (b.t === 'h') return el('h' + Math.min(6, b.level + 2), {}, ...line(b.text)); // below the tab's own headings
  if (b.t === 'p') return el('p', {}, ...line(b.text));
  if (b.t === 'ul' || b.t === 'ol') return el(b.t, {}, ...b.items.map(i => el('li', {}, ...line(i))));
  if (b.t === 'quote') return el('blockquote', {}, ...b.paras.map(p => el('p', {}, ...line(p))));
  if (b.t === 'pre') return el('pre', {}, el('code', { textContent: b.text }));
  return el('hr');
}
// breaks: keep single line breaks, as notes do
export const markdown = (text, breaks) => parse(text, breaks).map(block);
// A note written in Markdown
export const markdownNote = (text, className = 'note') =>
  el('div', { className: className + ' md breaks' }, ...markdown(text, true));
