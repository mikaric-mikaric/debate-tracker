// The Timer tab, which is also the first page for people who are not signed in: a speech timer for practice rounds, with the bells, points of information and prep time of each format.
// The formats and their rules are in timing.js, the clocks in clock.js and the sound in bells.js.
import { $, dialogOpen, el, field, fill, iconButton, select, smooth, state, tr } from '../core.js';
import { canRing, isMuted, mute } from './bells.js';
import {
  POI,
  chooseFormat,
  connectTimer,
  countDown,
  elapsed,
  format,
  goToSpeech,
  isPreparing,
  isRunning,
  poiLeft,
  prepLeft,
  reset,
  resetPrep,
  settings,
  speech,
  speechIndex,
  startOrPause,
  startOrPausePrep,
  startOrStopPoi,
  wakeBells,
} from './clock.js';
import { CUSTOM, FORMATS, clock, phase, remaining } from './timing.js';

export const timer = {
  name: 'timer',
  title: () => tr`Timer`,
  part: 'timer',
  draw: () => ($('tm-box') ? show() : build()),
  opened: toClock,
};
connectTimer({ tick: show, change: build });

// On a phone the header of the team fills most of the screen, so the page moves down past it, to the clock and Start.
// It goes by the end of that header, because the tab itself still slides into place at this moment.
function toClock() {
  if (!matchMedia('(max-width: 760px)').matches || dialogOpen()) return; // an explanation scrolls the page itself
  scrollBy({ top: $('views').closest('header').getBoundingClientRect().bottom, behavior: smooth() });
}

const button = (id, textContent, onclick, more) => el('button', { id, textContent, onclick, ...more });

/* ---------- the tab: drawn for each speech; the clocks in it are then only updated ---------- */
function build() {
  if (!$('timer')) return;
  const focus = document.activeElement?.id;
  fill(
    $('timer'),
    el('h2', { className: 'sr', textContent: tr`Speech timer` }),
    // The clock comes first, so Start is there without scrolling, also on a phone
    clockPart(),
    format().speeches.length > 1 ? speechList() : null,
    format().prep ? prepPart() : null,
    settingsPart(),
    el('p', {
      className: 'soft tm-help',
      textContent: format().pois
        ? tr`One bell when protected time ends and when it starts again, two bells at the end of the speech, three bells when the 15 seconds of grace are over.`
        : tr`Two bells at the end of the speech, three bells when the 15 seconds of grace are over.`,
    }),
    el('p', {
      className: 'soft tm-help',
      textContent: tr`Keys: Space starts and pauses, N goes to the next speech, P to the previous one.`,
    }),
  );
  show();
  if (focus) $(focus)?.focus();
}
function settingsPart() {
  const names = [...FORMATS.map(f => [f.id, tr(f.name)]), ['custom', tr`Custom`]],
    formats = select({ id: 'tm-format' }, names, format().id),
    box = el('div', { className: 'tm-set' }, field(tr`Format`, formats));
  formats.onchange = () => chooseFormat({ format: formats.value });
  if (format().id === 'custom') {
    const minutes = el('input', {
      id: 'tm-minutes',
      type: 'number',
      min: CUSTOM.min,
      max: CUSTOM.max,
      step: 1,
      value: settings.minutes,
      onchange: () => chooseFormat({ minutes: minutes.value }),
    });
    const protect = el('input', {
      id: 'tm-protect',
      type: 'checkbox',
      checked: !!settings.protect,
      onchange: () => chooseFormat({ protect: protect.checked }),
    });
    box.append(
      field(tr`Minutes`, minutes),
      el(
        'label',
        { className: 'tick' },
        protect,
        el('span', { textContent: tr`Protected time in the first and last minute` }),
      ),
    );
  }
  box.append(
    // Changing the way the clock counts keeps the time, and only changes what the big clock shows
    el(
      'div',
      { className: 'tabs tm-way', role: 'group', ariaLabel: tr`Clock` },
      button('tm-up', tr`Count up`, () => countDown(false)),
      button('tm-down', tr`Count down`, () => countDown(true)),
    ),
    canRing
      ? button('tm-mute', tr`Mute bells`, toggleMute, { className: 'mini', ariaPressed: String(isMuted()) })
      : el('p', { className: 'soft', id: 'tm-silent', textContent: tr`This browser cannot play the bells.` }),
  );
  return box;
}
function toggleMute() {
  mute(!isMuted());
  $('tm-mute').ariaPressed = String(isMuted());
  wakeBells();
}
const speechList = () =>
  el(
    'ol',
    { className: 'tm-list', ariaLabel: tr`Speeches in this format` },
    ...format().speeches.map((s, i) =>
      el(
        'li',
        {},
        button('tm-s' + i, s.role, () => goToSpeech(i), {
          ariaLabel: `${s.role}, ${tr(s.name)}`,
          ariaCurrent: i === speechIndex() ? 'step' : null,
          className: i === speechIndex() ? 'on' : '',
        }),
      ),
    ),
  );
function clockPart() {
  const s = speech(),
    at = speechIndex(),
    last = format().speeches.length - 1;
  const icon = (id, kind, label, onclick, disabled = false) =>
    iconButton('ic tm-ic ic-' + kind, 'tm-' + id, label, onclick, { disabled });
  return el(
    'section',
    { className: 'tm', id: 'tm-box', ariaLabel: tr`Speech timer` },
    // Only the short name (PM); the long one is for screen readers and the tooltip
    el(
      'p',
      { className: 'tm-role', title: s.role ? tr(s.name) : '' },
      s.role
        ? el('b', { textContent: s.role, ariaLabel: `${s.role}, ${tr(s.name)}` })
        : el('span', { textContent: tr(s.name) }),
    ),
    el('p', { className: 'tm-clock', id: 'tm-clock', role: 'timer' }),
    el('p', { className: 'tm-left', id: 'tm-left' }),
    el('p', { className: 'tm-state', id: 'tm-state', ariaLive: 'polite' }),
    format().pois ? poiButton() : null,
    el(
      'div',
      { className: 'tm-acts' },
      button('tm-go', '', startOrPause, { className: 'main' }),
      el(
        'div',
        { className: 'tm-icons' },
        last ? icon('prev', 'prev', tr`Previous speech`, () => goToSpeech(at - 1), at === 0) : null,
        icon('reset', 'reset', tr`Reset`, reset),
        last ? icon('next', 'next', tr`Next speech`, () => goToSpeech(at + 1), at === last) : null,
      ),
    ),
  );
}
// Both of its texts are there, in the same place and hidden, so the button keeps the width of the longer one
const poiButton = () =>
  el(
    'button',
    { id: 'tm-poi', className: 'tm-poi', hidden: true, onclick: startOrStopPoi },
    el('span', { id: 'tm-poi-text' }),
    el('span', { className: 'ghost', ariaHidden: 'true', textContent: tr`POIs allowed` }),
    el('span', { className: 'ghost', ariaHidden: 'true', textContent: tr`POI: ${POI}` }),
  );
const prepPart = () =>
  el(
    'section',
    { className: 'tm-prep' },
    el('h3', { textContent: tr`Prep time` }),
    el(
      'div',
      { className: 'tm-sides' },
      ...format().prep.sides.map((name, side) =>
        el(
          'div',
          { className: 'tm-side', id: 'tm-pside-' + side },
          el('b', { textContent: tr(name) }),
          el('p', { className: 'tm-pclock', id: 'tm-prep-' + side, role: 'timer' }),
          button('tm-pgo-' + side, '', () => startOrPausePrep(side), { className: 'mini' }),
        ),
      ),
    ),
    button('tm-preset', tr`Reset prep time`, resetPrep, { className: 'mini' }),
  );

/* ---------- the clocks, several times a second while one runs ---------- */
function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}
function show() {
  const box = $('tm-box');
  if (!box) return;
  const spoken = elapsed(),
    { phase: now, left, last } = phase(speech(), spoken);
  // Counting up shows the time spoken and, under it, the time left. Counting down swaps them; time over shows with a minus.
  if (settings.down) {
    setText('tm-clock', left > 0 ? remaining(left) : '−' + clock(-left));
    setText('tm-left', tr`${clock(spoken)} spoken`);
  } else {
    setText('tm-clock', clock(spoken));
    setText('tm-left', left > 0 ? tr`${remaining(left)} left` : tr`${clock(-left)} over`);
  }
  $('tm-up').ariaPressed = String(!settings.down);
  $('tm-down').ariaPressed = String(!!settings.down);
  box.classList.toggle('last', last);
  box.classList.toggle('grace', now === 'grace');
  box.classList.toggle('over', now === 'over');
  setText('tm-go', isRunning() ? tr`Pause` : tr`Start`);
  $('tm-go').ariaPressed = String(isRunning());
  showState(now);
  format().prep?.sides.forEach(showPrep);
}
// What a speech's state says: nothing in a format without points of information, until the time is up
function stateText(now) {
  if (now === 'open') return tr`POIs allowed`;
  if (now === 'protected') return tr`Protected time`;
  if (now === 'grace') return tr`Grace period`;
  if (now === 'over') return tr`Time is up`;
  return format().pois ? tr`No POIs in this speech` : '';
}
// While POIs are allowed, or one is being timed, the state is a button that counts a POI's 15 seconds and then flashes
function showState(now) {
  setText('tm-state', stateText(now));
  $('tm-state').dataset.p = now;
  const poi = $('tm-poi');
  if (!poi) return;
  const left = poiLeft(),
    asButton = now === 'open' || left != null;
  $('tm-state').hidden = asButton;
  poi.hidden = !asButton;
  setText('tm-poi-text', left == null ? tr`POIs allowed` : tr`POI: ${left}`);
  poi.ariaPressed = String(left != null);
  poi.classList.toggle('flash', left === 0);
}
function showPrep(name, side) {
  const left = prepLeft(side),
    on = isPreparing(side),
    go = $('tm-pgo-' + side);
  setText('tm-prep-' + side, remaining(left));
  setText('tm-pgo-' + side, on ? tr`Pause` : tr`Start`);
  // Its name starts with what it shows, and says whose prep time it is
  go.ariaLabel = on ? tr`Pause prep time: ${tr(name)}` : tr`Start prep time: ${tr(name)}`;
  go.disabled = left <= 0;
  $('tm-pside-' + side).classList.toggle('on', on);
  $('tm-pside-' + side).classList.toggle('out', left <= 0);
}

/* ---------- keys: Space starts and pauses, N and P move between speeches, while the tab is shown ---------- */
// Keys typed in a box or a dialog are left alone, and Space on a focused button presses that button, except on the row of
// tabs, where the focus still is after opening the Timer
document.addEventListener('keydown', e => {
  // Without signing in, the timer is a page of its own
  if ((state.me && state.tab !== 'timer') || !$('timer') || $('timer').hidden || dialogOpen()) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const on = e.target instanceof Element ? e.target : null;
  if (on?.closest('input, textarea, select, dialog, [contenteditable]')) return;
  const key = e.key.toLowerCase();
  if (e.code === 'Space' || key === ' ') {
    if (on?.closest('button, a, summary') && !on.closest('.views')) return;
    e.preventDefault();
    startOrPause();
  } else if (e.code === 'KeyN' || key === 'n') goToSpeech(speechIndex() + 1);
  else if (e.code === 'KeyP' || key === 'p') goToSpeech(speechIndex() - 1);
});
