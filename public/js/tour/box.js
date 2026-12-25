// Explains the page in small boxes, one after another: the screen goes dark, except for the part that the box is about.
// The question mark in the header (help.js) and the tutorial (tutorial.js) use it. A step is an object:
//   at        a CSS selector of the part to light up, or a list of them: the first one that is in view on the page counts
//   title     a phrase
//   text      a phrase; {0}, {1}… in it are the names of buttons and tabs, in bold
//   names     those names, as the page writes them: called('Save', 'Edit')
//   when()    whether it is of use to this reader (optional)
//   optional  the reader can do without it, and the box says so (optional)
//   before()  brings the part onto the page, such as opening its tab (optional)
// The privacy policy and the terms use this file too, without the rest of the page, so it imports only what they have.
import { el, fill } from '../core/dom.js';
import { phrase, tr } from '../core/text.js';

export const called = (...names) => names;

const GAP = 12, // around the box, and between it and the lit part
  EDGE = 8, // how much more than the part itself is lit
  LEAST = 48, // the lit part is never less high than this
  PATIENCE = 2500; // milliseconds that a part may take to come onto the page. After that the box shows without it.

let now = null; // what is being shown: { steps, at, … }, see explain

/* ---------- finding the part ---------- */
const inSight = part => {
  const { width, height } = part.getBoundingClientRect();
  return width > 0 && height > 0;
};
function partOf(step) {
  for (const selector of [step.at].flat()) {
    const part = [...document.querySelectorAll(selector)].find(inSight);
    if (part) return part;
  }
  return null;
}
export const isOnPage = step => (!step.when || step.when()) && !!partOf(step);

/* ---------- opening and closing ---------- */
const button = (id, className, onclick) => el('button', { type: 'button', id, className, onclick });
const hole = el('div', { id: 'tour-hole' }),
  count = el('p', { id: 'tour-count' }),
  title = el('h2', { id: 'tour-title' }),
  text = el('p', { id: 'tour-text' }),
  more = button('tour-more', 'mini', () => close(now.more.run)),
  leave = button('tour-leave', 'mini', () => close(now.onLeave)),
  back = button('tour-back', 'mini', () => go(-1)),
  next = button('tour-next', 'main', () => go(1)),
  box = el(
    'div',
    { id: 'tour-box' },
    el('div', { ariaLive: 'polite' }, count, title, text),
    more,
    el('div', { className: 'row' }, leave, el('div', {}, back, next)),
  ),
  sheet = el('dialog', { id: 'tour' }, hole, box);
sheet.setAttribute('aria-labelledby', 'tour-title');
sheet.setAttribute('aria-describedby', 'tour-text');

// leaveName: what the button that ends it early says. onLeave, onEnd: called when the reader ends it early, or was shown
// everything. more: { name, run } for one more button on the last box. All but steps and leaveName are optional.
export function explain(steps, { leaveName, onLeave, onEnd, more }) {
  if (now || !steps.length) return;
  now = { steps, at: 0, leaveName, onLeave, onEnd, more };
  document.body.append(sheet);
  sheet.showModal();
  show();
  requestAnimationFrame(follow);
}
export const isExplaining = () => !!now;
function close(then) {
  now = null;
  sheet.close(); // the focus goes back to where it was
  sheet.remove();
  then?.();
}
// The page underneath has become another one, so what is left does not fit it
export const stopExplaining = () => now && close();

function go(by) {
  if (by > 0 && now.at === now.steps.length - 1) return close(now.onEnd);
  if (now.at + by < 0) return;
  now.at += by;
  show();
}
sheet.addEventListener('cancel', e => {
  e.preventDefault();
  close(now.onLeave);
});
sheet.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
});
addEventListener('hashchange', stopExplaining);
document.addEventListener('signed-out', stopExplaining);
document.addEventListener('lang', () => now && write());

/* ---------- a step ---------- */
function show() {
  Object.assign(now, { part: null, since: performance.now(), settled: false });
  now.steps[now.at].before?.();
  write();
  next.focus({ preventScroll: true });
}
function write() {
  const { steps, at } = now,
    step = steps[at],
    last = at === steps.length - 1;
  count.textContent = tr`${at + 1} of ${steps.length}` + (step.optional ? ' · ' + tr(phrase('Optional')) : '');
  title.textContent = tr(step.title);
  // A name in place of each {0}. What is between them is text, and so are the names.
  fill(
    text,
    ...tr(step.text)
      .split(/\{(\d)\}/)
      .map((part, i) => (i % 2 ? el('b', { textContent: tr(step.names[part]) }) : part)),
  );
  leave.textContent = now.leaveName();
  leave.hidden = last;
  back.textContent = tr`Back`;
  back.hidden = at === 0;
  next.textContent = last ? tr`Done` : tr`Next`;
  more.hidden = !last || !now.more;
  more.textContent = now.more ? now.more.name() : '';
}

/* ---------- placing it ---------- */
// Looked at again for each frame, because the page may be drawn again, or scrolled, while the box is open
function follow() {
  if (!now) return;
  place(partOf(now.steps[now.at]));
  requestAnimationFrame(follow);
}
const set = (part, style) => {
  for (const [name, value] of Object.entries(style)) {
    const text = Math.round(value) + 'px';
    if (part.style[name] !== text) part.style[name] = text;
  }
};
function place(part) {
  if (part) now.settled = true;
  else if (performance.now() - now.since > PATIENCE) now.settled = true;
  // Until its part is there, the box stays out of sight instead of jumping
  sheet.classList.toggle('waiting', !now.settled);
  sheet.classList.toggle('plain', !part);
  const wide = document.documentElement.clientWidth,
    high = innerHeight,
    size = box.getBoundingClientRect(),
    need = size.height + 2 * GAP; // the room that the box takes above or below the part
  if (!part) return set(box, { left: (wide - size.width) / 2, top: Math.max(GAP, (high - size.height) / 2) });
  if (part !== now.part) {
    now.part = part;
    bringIntoSight(part, high, need);
  }
  const r = part.getBoundingClientRect(),
    top = Math.min(Math.max(r.top - EDGE, 0), high - LEAST),
    left = Math.max(r.left - EDGE, 0);
  let bottom = Math.max(Math.min(r.bottom + EDGE, high), top + LEAST),
    boxTop = bottom + GAP;
  if (high - bottom < need) {
    if (top >= need) boxTop = top - GAP - size.height;
    else {
      // The part is higher than the room there is: only its upper part is lit
      boxTop = Math.max(GAP, high - GAP - size.height);
      bottom = Math.max(boxTop - GAP, top + LEAST);
    }
  }
  set(hole, { top, left, width: Math.min(r.right + EDGE, wide) - left, height: bottom - top });
  set(box, { left: Math.max(GAP, Math.min(left, wide - size.width - GAP)), top: boxTop });
}
// In the middle of the screen when the box fits under it there, else at the top
function bringIntoSight(part, high, need) {
  const tall = part.getBoundingClientRect().height + 2 * EDGE > high - 2 * need;
  part.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest', behavior: 'instant' });
  if (tall) scrollBy({ top: part.getBoundingClientRect().top - GAP - EDGE, behavior: 'instant' });
}
