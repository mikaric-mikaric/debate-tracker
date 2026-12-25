// Keeps an open page up to date with what others change: it looks at the server every 20 seconds while the page is in
// view, and when the reader comes back to it. An answer that did not change costs the server little (304 Not Modified).
import { api, dialogOpen, refresh, restart, state } from './core.js';
import { sharedAddress } from './sharing/view.js';
import { openTab } from './team/tabs.js';

const USUAL = 20, // seconds between two looks
  SOON = 3, // while the open tab waits for the server, for example for a transcript
  SOON_LOOKS = 20, // that many times, and after that:
  STILL_WAITING = 10,
  LONGEST = 300; // each time the server does not answer, the next look is twice as late, up to this
let timer = null,
  loadedAt = 0, // when the page was last loaded from the server, or began to look
  soonLooks = 0,
  failures = 0;

// Called by main.js after every load, so the next look is counted from it
export function justLoaded() {
  loadedAt = Date.now();
  plan();
}
function plan() {
  clearTimeout(timer);
  // A little earlier or later each time, so the pages of many people do not ask all at once
  if (!document.hidden) timer = setTimeout(look, seconds() * 1000 * (0.9 + Math.random() * 0.2));
}
function seconds() {
  if (failures) return Math.min(LONGEST, USUAL * 2 ** failures);
  if (!state.cur || !openTab().busy?.()) {
    soonLooks = 0;
    return USUAL;
  }
  return soonLooks++ < SOON_LOOKS ? SOON : STILL_WAITING;
}
// Not on a page that others do not change, and not under a dialog, where the reader is in the middle of something
const mayLook = () =>
  state.me &&
  !state.me.mustChange &&
  !dialogOpen() &&
  !['#admin', '#profile'].includes(location.hash) &&
  !sharedAddress();

async function look() {
  if (!mayLook()) return plan();
  loadedAt = Date.now(); // coming back to the page can call this twice at the same moment
  const page = state.seq;
  try {
    const { user, teams } = await api('GET', '/me');
    failures = 0;
    if (page !== state.seq || !mayLook()) return plan(); // meanwhile the reader opened something else
    Object.assign(state, { me: user, teams });
    await (user.mustChange ? restart() : refresh());
  } catch {
    // No message: the reader did not ask for anything
    failures++;
    plan();
  }
}
// The reader came back to the page, or is online again
function comeBack() {
  if (document.hidden) clearTimeout(timer);
  else if (Date.now() - loadedAt > 5000) look();
  else plan();
}
document.addEventListener('visibilitychange', comeBack);
addEventListener('focus', comeBack);
addEventListener('online', () => {
  failures = 0;
  comeBack();
});
