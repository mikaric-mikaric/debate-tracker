// The Timer tab: a speech timer for practice rounds, with the bells, points of information and prep time of each format.
// The rules are in timing.js. Time is measured from the clock's start, never by counting ticks, so it stays right when
// the browser slows a tab in the background; the bells are scheduled ahead with the Web Audio API for the same reason.
import { state, $, el, kept, tr } from './core.js';
import { CUSTOM, FORMATS, bellsAfter, clock, formatById, phase, remaining } from './timing.js';

// The chosen format and custom length, which way the clock counts, and whether the bells are muted. Kept in this browser, like the theme.
const KEY = 'timer',
  MUTE = 'timer-mute';
const load = () => {
  const start = { format: 'bp', minutes: 5, protect: false, down: false }; // down: the big clock shows the time left
  try {
    return { ...start, ...JSON.parse(kept.get(KEY) || '{}') };
  } catch {
    return start;
  }
};
const keep = v => kept.set(KEY, JSON.stringify(v));
const muted = () => kept.get(MUTE) === '1';
const setMuted = on => kept.set(MUTE, on ? '1' : null);

let set = load(),
  fmt = formatById(set.format, set.minutes, set.protect),
  at = 0, // which speech
  started = null, // when the clock was last started, in seconds, or null while it is paused
  before = 0, // seconds counted before that
  prep = [], // for each side: seconds used before the last start, and when it was started
  poi = null, // when the 15 seconds of a point of information end, or null when none is being timed
  ticker = null;
const POI = 15,
  FLASH = 3; // seconds the button flashes after a POI's time is over
const now = () => performance.now() / 1000;
const speech = () => fmt.speeches[at];
const elapsed = () => before + (started == null ? 0 : now() - started);
const resetPrep = () => (prep = (fmt.prep?.sides || []).map(() => ({ used: 0, since: null })));
const prepLeft = i => {
  const p = prep[i];
  return Math.max(0, fmt.prep.length - p.used - (p.since == null ? 0 : now() - p.since));
};
const running = () => started != null || prep.some(p => p.since != null);
const poiOn = () => poi != null && now() < poi + FLASH;
resetPrep();

/* ---------- bells: a short tone from the Web Audio API, no sound files. Without it (or muted) there are no bells. ---------- */
const Sound = globalThis.AudioContext || globalThis.webkitAudioContext;
let audio = null,
  planned = [];
// The browser lets a page play sound only after a click or a key, so this runs on Start
async function wake() {
  if (!Sound || muted()) return;
  try {
    audio ||= new Sound();
    if (audio.state === 'suspended') await audio.resume();
  } catch {
    audio = null;
  }
}
function cancel() {
  for (const o of planned)
    try {
      o.stop();
    } catch {}
  planned = [];
}
// One stroke of the bell at time t of the audio clock: a high tone and an overtone that fade out
function strike(t) {
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  g.connect(audio.destination);
  for (const f of [1320, 3290]) {
    const o = audio.createOscillator();
    o.frequency.value = f;
    o.connect(g);
    o.start(t);
    o.stop(t + 1.2);
    o.onended = () => {
      o.disconnect();
      planned = planned.filter(x => x !== o);
    };
    planned.push(o);
  }
}
const ring = (t, count) => {
  for (let i = 0; i < count; i++) strike(t + i * 0.45);
};
// Schedules every bell that is still to come, from the clocks as they are now. Called after every change.
function plan() {
  cancel();
  if (!audio || audio.state !== 'running' || muted()) return;
  const t = audio.currentTime,
    e = elapsed();
  if (started != null) for (const b of bellsAfter(speech(), e)) ring(t + b.at - e, b.count);
  prep.forEach((p, i) => p.since != null && ring(t + prepLeft(i), 2)); // two bells when a side's prep time is used up
}
const replan = () => wake().then(plan);

/* ---------- what the buttons and keys do ---------- */
function toggle() {
  if (started == null) {
    started = now();
    replan();
  } else {
    before = elapsed();
    started = null;
    plan();
  }
  tick();
}
// The judge presses POIs allowed when a point of information starts, and again to stop timing it
function poiToggle() {
  poi = poiOn() ? null : now() + POI;
  tick();
}
function reset() {
  started = null;
  before = 0;
  poi = null;
  plan();
  tick();
}
function go(i) {
  if (i < 0 || i >= fmt.speeches.length) return;
  at = i;
  started = null;
  before = 0;
  poi = null;
  plan();
  build();
}
function prepToggle(i) {
  const p = prep[i];
  if (p.since != null) {
    p.used += now() - p.since;
    p.since = null;
    plan();
  } else if (prepLeft(i) > 0) {
    // One side prepares at a time
    prep.forEach((q, j) => {
      if (j !== i && q.since != null) {
        q.used += now() - q.since;
        q.since = null;
      }
    });
    p.since = now();
    replan();
  }
  tick();
}
function direction(down) {
  set = { ...set, down };
  keep(set);
  show();
}
function choose(v) {
  set = { ...set, ...v };
  set.minutes = Math.min(CUSTOM.max, Math.max(CUSTOM.min, Math.round(Number(set.minutes)) || CUSTOM.min));
  keep(set);
  fmt = formatById(set.format, set.minutes, set.protect);
  at = 0;
  started = null;
  before = 0;
  resetPrep();
  plan();
  build();
}

// The display follows the clocks while one runs. A short interval is enough: the time itself comes from the clock.
function tick() {
  prep.forEach((p, i) => {
    if (p.since != null && prepLeft(i) <= 0) {
      p.used = fmt.prep.length;
      p.since = null;
    }
  });
  if (poi != null && !poiOn()) poi = null;
  const busy = running() || poi != null;
  if (busy && !ticker) ticker = setInterval(tick, 200);
  if (!busy && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  show();
}
const put = (id, text) => {
  const e = $(id);
  if (e && e.textContent !== text) e.textContent = text;
};
// What a speech's state says: nothing in a format without points of information, until the time is up
const says = p =>
  p === 'open'
    ? tr`POIs allowed`
    : p === 'protected'
      ? tr`Protected time`
      : p === 'grace'
        ? tr`Grace period`
        : p === 'over'
          ? tr`Time is up`
          : fmt.pois
            ? tr`No POIs in this speech`
            : '';
function show() {
  const box = $('tm-box');
  if (!box) return;
  const e = elapsed(),
    p = phase(speech(), e);
  // Counting up shows the time spoken and, under it, the time left. Counting down swaps them; time over shows with a minus.
  if (set.down) {
    put('tm-clock', p.left > 0 ? remaining(p.left) : '\u2212' + clock(-p.left));
    put('tm-left', tr`${clock(e)} spoken`);
  } else {
    put('tm-clock', clock(e));
    put('tm-left', p.left > 0 ? tr`${remaining(p.left)} left` : tr`${clock(-p.left)} over`);
  }
  for (const [id, on] of [
    ['tm-up', !set.down],
    ['tm-down', !!set.down],
  ])
    if ($(id)) $(id).ariaPressed = String(on);
  put('tm-state', says(p.phase));
  $('tm-state').dataset.p = p.phase;
  // While POIs are allowed, or one is being timed, the state is a button that counts a POI's 15 seconds and then flashes
  const b = $('tm-poi'),
    asButton = !!b && (p.phase === 'open' || poi != null);
  if (b) {
    $('tm-state').hidden = asButton;
    b.hidden = !asButton;
    const left = poi == null ? null : Math.max(0, Math.ceil(poi - now()));
    put('tm-poi-text', left == null ? tr`POIs allowed` : tr`POI: ${left}`);
    b.ariaPressed = String(poi != null);
    b.classList.toggle('flash', left === 0);
  }
  box.classList.toggle('last', p.last);
  box.classList.toggle('grace', p.phase === 'grace');
  box.classList.toggle('over', p.phase === 'over');
  put('tm-go', started == null ? tr`Start` : tr`Pause`);
  $('tm-go').ariaPressed = String(started != null);
  prep.forEach((q, i) => {
    const left = prepLeft(i);
    put('tm-prep-' + i, remaining(left));
    put('tm-pgo-' + i, q.since != null ? tr`Pause` : tr`Start`);
    // Its name starts with what it shows, and says whose prep time it is
    const side = tr(fmt.prep.sides[i]);
    $('tm-pgo-' + i).ariaLabel = q.since != null ? tr`Pause prep time: ${side}` : tr`Start prep time: ${side}`;
    $('tm-pgo-' + i).disabled = left <= 0;
    $('tm-pside-' + i).classList.toggle('on', q.since != null);
    $('tm-pside-' + i).classList.toggle('out', left <= 0);
  });
}

/* ---------- the tab ---------- */
export function drawTimer() {
  if (!$('timer')) return;
  if (!$('tm-box')) build();
  else show();
}
function build() {
  const main = $('timer');
  if (!main) return;
  const focus = document.activeElement?.id,
    s = speech(),
    n = fmt.speeches.length;
  const button = (id, textContent, onclick, o = {}) => el('button', { id, textContent, onclick, ...o });
  const icon = (id, kind, label, onclick, disabled = false) =>
    el('button', { id, className: 'ic tm-ic ' + kind, ariaLabel: label, title: label, onclick, disabled });
  const pick = el(
    'select',
    { id: 'tm-format', onchange: () => choose({ format: pick.value }) },
    ...FORMATS.map(f => el('option', { value: f.id, textContent: tr(f.name) })),
    el('option', { value: 'custom', textContent: tr`Custom` }),
  );
  pick.value = fmt.id;
  const minutes = el('input', {
    id: 'tm-minutes',
    type: 'number',
    min: CUSTOM.min,
    max: CUSTOM.max,
    step: 1,
    value: set.minutes,
    onchange: () => choose({ minutes: minutes.value }),
  });
  const protect = el('input', {
    id: 'tm-protect',
    type: 'checkbox',
    checked: !!set.protect,
    onchange: () => choose({ protect: protect.checked }),
  });
  // Which way the clock counts. Changing it keeps the time and only changes what the big clock shows.
  const way = el(
    'div',
    { className: 'tabs tm-way', role: 'group', ariaLabel: tr`Clock` },
    button('tm-up', tr`Count up`, () => direction(false)),
    button('tm-down', tr`Count down`, () => direction(true)),
  );
  const mute = Sound
    ? el('button', {
        className: 'mini',
        id: 'tm-mute',
        textContent: tr`Mute bells`,
        ariaPressed: String(muted()),
        onclick: () => {
          setMuted(!muted());
          mute.ariaPressed = String(muted());
          replan();
        },
      })
    : el('p', { className: 'soft', id: 'tm-silent', textContent: tr`This browser cannot play the bells.` });
  main.replaceChildren(
    ...[
      el('h2', { className: 'sr', textContent: tr`Speech timer` }),
      el(
        'div',
        { className: 'tm-set' },
        el('label', {}, tr`Format`, pick),
        ...(fmt.id === 'custom'
          ? [
              el('label', {}, tr`Minutes`, minutes),
              el(
                'label',
                { className: 'tick' },
                protect,
                el('span', { textContent: tr`Protected time in the first and last minute` }),
              ),
            ]
          : []),
        way,
        mute,
      ),
      n > 1
        ? el(
            'ol',
            { className: 'tm-list', ariaLabel: tr`Speeches in this format` },
            ...fmt.speeches.map((x, i) =>
              el(
                'li',
                {},
                button('tm-s' + i, x.role, () => go(i), {
                  ariaLabel: `${x.role}, ${tr(x.name)}`,
                  ariaCurrent: i === at ? 'step' : null,
                  className: i === at ? 'on' : '',
                }),
              ),
            ),
          )
        : null,
      el(
        'section',
        { className: 'tm', id: 'tm-box', ariaLabel: tr`Speech timer` },
        // Only the short name (PM); the long one is for screen readers and the tooltip
        el(
          'p',
          { className: 'tm-role', title: s.role ? tr(s.name) : null },
          s.role
            ? el('b', { textContent: s.role, ariaLabel: `${s.role}, ${tr(s.name)}` })
            : el('span', { textContent: tr(s.name) }),
        ),
        el('p', { className: 'tm-clock', id: 'tm-clock', role: 'timer' }),
        el('p', { className: 'tm-left', id: 'tm-left' }),
        el('p', { className: 'tm-state', id: 'tm-state', ariaLive: 'polite' }),
        // Both texts sit in the same place, the longer one hidden, so the button keeps one width
        fmt.pois
          ? el(
              'button',
              { id: 'tm-poi', className: 'tm-poi', hidden: true, onclick: poiToggle },
              el('span', { id: 'tm-poi-text' }),
              el('span', { className: 'ghost', ariaHidden: 'true', textContent: tr`POIs allowed` }),
              el('span', { className: 'ghost', ariaHidden: 'true', textContent: tr`POI: ${POI}` }),
            )
          : null,
        el(
          'div',
          { className: 'tm-acts' },
          button('tm-go', '', toggle, { className: 'main' }),
          el(
            'div',
            { className: 'tm-icons' },
            n > 1 ? icon('tm-prev', 'ic-prev', tr`Previous speech`, () => go(at - 1), at === 0) : null,
            icon('tm-reset', 'ic-reset', tr`Reset`, reset),
            n > 1 ? icon('tm-next', 'ic-next', tr`Next speech`, () => go(at + 1), at === n - 1) : null,
          ),
        ),
      ),
      fmt.prep
        ? el(
            'section',
            { className: 'tm-prep' },
            el('h3', { textContent: tr`Prep time` }),
            el(
              'div',
              { className: 'tm-sides' },
              ...fmt.prep.sides.map((side, i) =>
                el(
                  'div',
                  { className: 'tm-side', id: 'tm-pside-' + i },
                  el('b', { textContent: tr(side) }),
                  el('p', { className: 'tm-pclock', id: 'tm-prep-' + i, role: 'timer' }),
                  button('tm-pgo-' + i, '', () => prepToggle(i), { className: 'mini' }),
                ),
              ),
            ),
            button(
              'tm-preset',
              tr`Reset prep time`,
              () => {
                resetPrep();
                plan();
                tick();
              },
              { className: 'mini' },
            ),
          )
        : null,
      el(
        'p',
        { className: 'soft tm-help' },
        fmt.pois
          ? tr`One bell when protected time ends and when it starts again, two bells at the end of the speech, three bells when the 15 seconds of grace are over.`
          : tr`Two bells at the end of the speech, three bells when the 15 seconds of grace are over.`,
      ),
      el('p', {
        className: 'soft tm-help',
        textContent: tr`Keys: Space starts and pauses, N goes to the next speech, P to the previous one.`,
      }),
    ].filter(Boolean), // replaceChildren would show a null as text
  );
  show();
  if (focus && $(focus)) $(focus).focus();
}

// Space starts and pauses, N and P move between speeches, while the tab is shown. Keys typed in a box or a dialog are left alone,
// and Space on a focused button presses that button, except on the row of tabs, where it is still on the Timer just clicked.
document.addEventListener('keydown', e => {
  if (state.tab !== 'timer' || !$('timer') || $('timer').hidden || $('dlg')?.open) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const t = e.target instanceof Element ? e.target : null;
  if (t?.closest('input, textarea, select, dialog, [contenteditable]')) return;
  if (e.code === 'Space' || e.key === ' ') {
    if (t?.closest('button, a, summary') && !t.closest('.views')) return;
    e.preventDefault();
    toggle();
  } else if (e.code === 'KeyN' || e.key === 'n' || e.key === 'N') go(at + 1);
  else if (e.code === 'KeyP' || e.key === 'p' || e.key === 'P') go(at - 1);
});
