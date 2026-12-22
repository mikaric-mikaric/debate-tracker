// The clocks of the timer and what its buttons do: the speech, a point of information, and each side's prep time.
// Time is measured from when a clock was started, never by counting ticks, so it stays right in a slowed tab.
// timer.js shows them; it is told whenever something changed.
import { kept } from '../core.js';
import { planBells, wake } from './bells.js';
import { CUSTOM, bellsAfter, formatById } from './timing.js';

const now = () => performance.now() / 1000; // in seconds, like every time here
// A clock that can be started and paused. since is when it was last started, or null; used is what it counted before that.
const stopped = () => ({ used: 0, since: null });
const counted = c => c.used + (c.since == null ? 0 : now() - c.since);
function pause(c) {
  c.used = counted(c);
  c.since = null;
}

/* ---------- the format, kept in this browser ---------- */
const KEY = 'timer';
const saved = () => {
  try {
    return JSON.parse(kept.get(KEY) || '{}');
  } catch {
    return {};
  }
};
// minutes and protect are for the custom format; down: the big clock shows the time left
export const settings = { format: 'bp', minutes: 5, protect: false, down: false, ...saved() };
const chosenFormat = () => formatById(settings.format, settings.minutes, settings.protect);
let current = chosenFormat();
export const format = () => current;
let at = 0, // which speech
  speechClock = stopped(),
  prepClocks = [], // one for each side, in formats with prep time
  poiEnds = null, // when the 15 seconds of a point of information end, or null
  // timer.js: tick shows the clocks, change draws the tab for another speech or format
  shows = { tick() {}, change() {} };
export const connectTimer = functions => (shows = functions);

/* ---------- where the clocks are ---------- */
export const POI = 15;
const FLASH = 3; // seconds the button flashes after a POI's time is over
export const speechIndex = () => at;
export const speech = () => current.speeches[at];
export const elapsed = () => counted(speechClock);
export const isRunning = () => speechClock.since != null;
const poiOn = () => poiEnds != null && now() < poiEnds + FLASH;
// Whole seconds left of a point of information, 0 while it flashes, or null
export const poiLeft = () => (poiOn() ? Math.max(0, Math.ceil(poiEnds - now())) : null);
export const prepLeft = side => Math.max(0, current.prep.length - counted(prepClocks[side]));
export const isPreparing = side => prepClocks[side].since != null;

/* ---------- what the buttons and keys do ---------- */
export function startOrPause() {
  if (isRunning()) {
    pause(speechClock);
    setBells();
  } else {
    speechClock.since = now();
    wakeBells();
  }
  tick();
}
// The judge presses POIs allowed when a point of information starts, and again to stop timing it
export function startOrStopPoi() {
  poiEnds = poiOn() ? null : now() + POI;
  tick();
}
export function reset() {
  speechClock = stopped();
  poiEnds = null;
  setBells();
  tick();
}
export function goToSpeech(i) {
  if (i < 0 || i >= current.speeches.length) return;
  at = i;
  shows.change();
  reset();
}
export function startOrPausePrep(side) {
  const clock = prepClocks[side];
  if (clock.since != null) {
    pause(clock);
    setBells();
  } else if (prepLeft(side) > 0) {
    prepClocks.filter(c => c.since != null).forEach(pause); // one side prepares at a time
    clock.since = now();
    wakeBells();
  }
  tick();
}
const newPrepClocks = () => (current.prep?.sides || []).map(stopped);
export function resetPrep() {
  prepClocks = newPrepClocks();
  setBells();
  tick();
}
export function countDown(down) {
  settings.down = down;
  kept.set(KEY, JSON.stringify(settings));
  shows.tick();
}
// values: format, minutes or protect
export function chooseFormat(values) {
  Object.assign(settings, values);
  settings.minutes = Math.min(CUSTOM.max, Math.max(CUSTOM.min, Math.round(Number(settings.minutes)) || CUSTOM.min));
  kept.set(KEY, JSON.stringify(settings));
  current = chosenFormat();
  at = 0;
  prepClocks = newPrepClocks();
  shows.change();
  reset();
}

/* ---------- bells ---------- */
// Plans every bell that is still to come, from the clocks as they are now. Called after every change.
export function setBells() {
  const e = elapsed(),
    bells = isRunning() ? bellsAfter(speech(), e).map(b => ({ in: b.at - e, count: b.count })) : [];
  // two bells when a side's prep time is used up
  prepClocks.forEach((c, side) => c.since != null && bells.push({ in: prepLeft(side), count: 2 }));
  planBells(bells);
}
export const wakeBells = () => wake().then(setBells);

/* ---------- ticking ---------- */
// The display follows the clocks while one runs. A short interval is enough: the time itself comes from the clocks.
let ticker = null;
function tick() {
  prepClocks.forEach((c, side) => {
    if (c.since != null && prepLeft(side) <= 0) pause(c); // used up
  });
  if (!poiOn()) poiEnds = null;
  const busy = isRunning() || prepClocks.some(c => c.since != null) || poiEnds != null;
  if (busy && !ticker) ticker = setInterval(tick, 200);
  if (!busy && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  shows.tick();
}
prepClocks = newPrepClocks();
