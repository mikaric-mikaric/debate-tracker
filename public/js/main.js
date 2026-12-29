// The start of the page: finds out who is reading it, then shows the page that the address asks for:
//   #shared/speech/…, #shared/library/…   a shared speech or materials page, also for people who are not signed in
//   #confirm-…, #reset-…                  links from emails
//   #google, #google-…                    on the way back from signing in with Google, or from connecting it
//   #timer, #transcribe, #sign-in         the pages of people who are not signed in (guest/guest.js)
//   #profile, #admin                      the reader's profile; the control panel
//   #team-5                               a team or group. Without an address, the first one; for people who
//                                         are not signed in, the timer.
import { $, api, connectPage, state, toast, tr } from './core.js';
import { emailLink, finishGoogle, firstPassword, openEmailLink } from './account/finish.js';
import { googleBack, profileView } from './account/profile.js';
import { returnTo } from './account/return.js';
import { login } from './account/signin.js';
import { lastAddress, readAddress, setAddress, teamAddress } from './address.js';
import { adminView, loadAdmin } from './admin/admin.js';
import { guestPage } from './guest/guest.js';
import { drawHeader } from './header.js';
import { justLoaded } from './polling.js';
import { sharedAddress, sharedView } from './sharing/view.js';
import { noTeamPage } from './team/none.js';
import { TABS } from './team/tabs.js';
import { drawTeam, teamPage, writeAddress } from './team/team.js';
import { labelHelp } from './tour/help.js';
import { tutorialIfNew } from './tour/tutorial.js';

const redraw = () => state.cur && $('views') && drawTeam();
const visit = () => {
  writeAddress(true);
  redraw();
};
connectPage({ restart, refresh, refreshTeams, redraw, visit });

const isAdmin = () => state.me.role === 'admin';

/* ---------- who is reading ---------- */
async function restart() {
  try {
    state.config ??= await api('GET', '/config');
  } catch (e) {
    return login(e.message);
  }
  if (emailLink()) return openEmailLink(emailLink());
  if (location.hash === '#google') return finishGoogle();
  const failed = {
    '#google-failed': tr`Google sign-in did not work. Try again, or use your email and password.`,
    '#google-cancelled': tr`Google sign-in was cancelled.`,
  }[location.hash];
  const connected = googleBack(location.hash); // how connecting Google from the profile went
  if (failed) setAddress(location.pathname);
  if (connected) setAddress('#profile');
  try {
    const { user, teams } = await api('GET', '/me');
    Object.assign(state, { me: user, teams });
  } catch (e) {
    if (e.status !== 401) return login(e.message);
    state.me = null;
    if (sharedAddress()) return sharedView();
    return failed ? login(failed) : guestPage();
  }
  if (state.me.mustChange) return firstPassword();
  state.again = null;
  // Whoever signed in from a shared page comes back to it
  const back = returnTo();
  if (back && !connected && !sharedAddress()) setAddress(back);
  else if (/^#(sign-in|timer|transcribe)/.test(location.hash)) setAddress(location.pathname);
  if (!Lang.chosen() && state.me.lang) Lang.set(state.me.lang);
  else await saveLanguage();
  await refresh();
  if (connected) toast(connected);
}
// Emails are written in the language that the reader uses here
async function saveLanguage() {
  if (state.me.mustChange || state.me.lang === Lang.now()) return;
  try {
    await api('PUT', '/me/language', { lang: Lang.now() });
    state.me.lang = Lang.now();
  } catch {} // it is tried again the next time the page opens
}

/* ---------- which page ---------- */
// Loads what the address asks for and draws it. Whoever calls it does not have to wait for it, or catch anything.
async function refresh() {
  const page = ++state.seq;
  try {
    await showPage(page);
  } catch (e) {
    if (state.me && page === state.seq) toast(e.message); // when signed out, the sign-in page says why
  } finally {
    justLoaded();
  }
  if (page === state.seq) tutorialIfNew();
}
async function showPage(page) {
  const isWanted = () => page === state.seq, // false once the reader has gone on to another page
    address = location.hash || lastAddress(), // without one, where the site was left
    asked = readAddress(address);
  const show = draw => {
    state.cur = null;
    drawHeader();
    return draw();
  };
  if (sharedAddress()) return show(sharedView);
  if (location.hash === '#profile') return show(profileView);
  if (isAdmin() && (address === '#admin' || !asked)) {
    setAddress('#admin');
    state.cur = null;
    drawHeader();
    const everything = await loadAdmin();
    if (isWanted()) adminView(everything);
    return;
  }
  const team = state.teams.find(t => t.id === asked?.team) || state.teams[0];
  if (!team) return show(noTeamPage);
  const { tab, rest } = team.id === asked?.team ? asked : {};
  if (tab) state.tab = tab;
  TABS.find(t => t.name === state.tab)?.at?.(rest);
  setAddress(teamAddress(team.id, tab, rest));
  try {
    await teamPage(team.id, isWanted);
    if (isWanted()) drawHeader();
  } catch (e) {
    if (!e.noTeam || !isWanted()) throw e;
    state.teams = state.teams.filter(t => t.id !== team.id);
    return showPage(page); // another team, or none
  }
}
// The same, with the menu of teams, which an admin changes on the control panel
async function refreshTeams() {
  if (isAdmin()) state.teams = (await api('GET', '/me')).teams;
  await refresh();
}

/* ---------- another address, another language ---------- */
addEventListener('hashchange', () => {
  if (emailLink() || (sharedAddress() && !state.me)) restart();
  else if (!state.me) state.config ? guestPage() : restart();
  else if (!state.me.mustChange) refresh();
});
document.addEventListener('lang', async () => {
  const focus = document.activeElement;
  if (state.again) {
    // A sign-in card, or a page for guests: draw it again and put back what was typed or chosen
    const typed = [...$('view').querySelectorAll('input, select, textarea')].map(box => [box.id, box.value, box.files]);
    await state.again();
    for (const [id, value, files] of typed)
      if (value && $(id)) {
        if (files) $(id).files = files;
        else $(id).value = value;
      }
  } else if (state.me) {
    await saveLanguage();
    await refresh();
  }
  if (focus?.closest('.lang')) focus.focus();
});

labelHelp();
restart();
