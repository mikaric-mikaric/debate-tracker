// The motion to prepare: picked at random or chosen with Prepare. It shows above the list, with its info slide and a
// countdown of the preparation time.
import { $, el, pad, smooth, tr, update } from '../core.js';

const TIMES = [15, 30]; // minutes to choose from
let shown = null, // { from: its origin, motion }
  minutes = TIMES[0],
  used = 0, // milliseconds of the countdown used before the last start
  since = null, // when it was last started; null while it is stopped
  timer = null;
export const shownMotion = () => shown && (shown.from.find ? shown.from.find(shown.motion.id) : shown.motion);

export function prepare(from, motion) {
  shown = { from, motion };
  reset();
  drawPrepare();
  $('m-shown')?.scrollIntoView({ behavior: smooth(), block: 'start' });
  $('m-shown-close')?.focus({ preventScroll: true });
}
export function stopPreparing() {
  shown = null;
  reset();
}

/* ---------- the countdown ---------- */
// The time left is worked out from the clock each time, so a busy or sleeping tab does not slow the countdown
const left = () => Math.max(0, minutes * 60000 - used - (since == null ? 0 : Date.now() - since));
function start() {
  if (!left()) return;
  since = Date.now();
  clearInterval(timer);
  timer = setInterval(drawClock, 250);
  drawClock();
}
function pause() {
  used = Math.min(minutes * 60000, used + Date.now() - since);
  halt();
}
function reset() {
  used = 0;
  halt();
}
function halt() {
  since = null;
  clearInterval(timer);
  drawClock();
}
function drawClock() {
  const time = left(),
    seconds = Math.ceil(time / 1000),
    running = since != null;
  if (!time && running) return pause(); // time is up
  const face = $('m-clock');
  if (!face) return;
  face.textContent = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
  face.classList.toggle('up', !time);
  $('m-run').textContent = running ? tr`Pause` : used ? tr`Resume` : tr`Start`;
  $('m-run').disabled = !time;
  $('m-reset').disabled = !used && !running;
  const status = time ? '' : tr`Time is up.`;
  if ($('m-status').textContent !== status) $('m-status').textContent = status; // read out once, when time is up
}

/* ---------- drawing ---------- */
export function drawPrepare() {
  const box = $('m-shown'),
    motion = shownMotion();
  if (shown && !motion) stopPreparing(); // it was deleted
  box.hidden = !motion;
  // A new tick on the motion does not draw it again
  update(box, [motion && { ...motion, practised: null }, minutes], () => (motion ? contents(motion) : []));
  drawClock();
}
function contents(motion) {
  const close = () => {
    stopPreparing();
    drawPrepare();
    $('m-pick')?.focus();
  };
  const choose = n => {
    minutes = n;
    reset();
    drawPrepare();
  };
  return [
    el(
      'div',
      { className: 'row' },
      el('p', { className: 'soft', textContent: shown.from.about(motion) }),
      el('button', { className: 'mini', id: 'm-shown-close', textContent: tr`Close`, onclick: close }),
    ),
    el('h3', { id: 'm-shown-text', textContent: motion.text }),
    motion.info ? el('p', { className: 'm-info', textContent: motion.info }) : null,
    el(
      'div',
      { className: 'm-prep' },
      el(
        'div',
        { className: 'tabs', role: 'group', ariaLabel: tr`Preparation time` },
        ...TIMES.map(n =>
          el('button', {
            id: 'm-mins-' + n,
            textContent: tr`${n} minutes`,
            ariaPressed: String(n === minutes),
            onclick: () => choose(n),
          }),
        ),
      ),
      el('p', { className: 'm-clock', id: 'm-clock', role: 'timer' }),
      el(
        'div',
        {},
        el('button', { className: 'main', id: 'm-run', onclick: () => (since == null ? start() : pause()) }),
        el('button', { className: 'mini', id: 'm-reset', textContent: tr`Reset`, onclick: reset }),
      ),
      el('p', { id: 'm-status', role: 'status' }),
    ),
  ];
}
