// The start of the page: it loads the other parts, then shows the right page.
import { state, $, api, el, toast, tr } from './core.js';
import { firstPassword, googleFinish, linkHash, linkPage, login } from './auth.js';
import { draw, editTeam, shell } from './team.js';
import { waitForRecords } from './records.js';
import { refreshTalks } from './speeches.js';
import { adminView } from './admin.js';
import { googleBack, profileView } from './profile.js';
import { sharedHash, sharedView } from './shared.js';

/* ---------- routing ---------- */
export async function boot() {
  if (!state.config)
    try {
      state.config = await api('GET', '/config');
    } catch (e) {
      return login(e.message);
    }
  if (linkHash()) return linkPage(linkHash());
  if (location.hash === '#google') return googleFinish();
  const failed = {
    '#google-failed': tr`Google sign-in did not work. Try again, or use your email and password.`,
    '#google-cancelled': tr`Google sign-in was cancelled.`,
  }[location.hash];
  if (failed) history.replaceState(null, '', location.pathname);
  const back = googleBack(location.hash);
  if (back) history.replaceState(null, '', '#profile');
  // A shared speech or page of materials opens for everyone; signing in from it comes back to it, also through Google
  try {
    const was = sessionStorage.getItem('after-sign-in');
    sessionStorage.removeItem('after-sign-in');
    if (was && !sharedHash() && !failed && !back && /^#shared\//.test(was)) history.replaceState(null, '', was);
  } catch {}
  try {
    const r = await api('GET', '/me');
    state.me = r.user;
    state.teams = r.teams;
  } catch (e) {
    if (e.status === 401 && sharedHash()) {
      state.me = null;
      return sharedView(sharedHash());
    }
    return login(e.status === 401 ? failed : e.message);
  }
  if (state.me.mustChange) return firstPassword();
  state.again = null;
  if (!Lang.chosen() && state.me.lang) Lang.set(state.me.lang);
  else await tellLanguage();
  await route();
  if (back) toast(back);
}
async function tellLanguage() {
  // emails use the same language
  if (state.me && !state.me.mustChange && state.me.lang !== Lang.now())
    try {
      await api('PUT', '/me/language', { lang: Lang.now() });
      state.me.lang = Lang.now();
    } catch {}
}
document.addEventListener('lang', async () => {
  const focus = document.activeElement;
  if (state.again) {
    const typed = [...$('view').querySelectorAll('input,select')].map(i => [i.id, i.value]);
    await state.again();
    for (const [id, v] of typed) if ($(id) && v) $(id).value = v;
  } else if (state.me) {
    state.cur = null;
    await tellLanguage();
    await route();
  }
  if (focus?.closest('.lang')) focus.focus();
});
export function nav() {
  state.again = null;
  $('nav').hidden = false;
  $('notice').hidden = !state.config.mail || state.me.verified || !state.me.email.includes('@');
  $('notice-text').textContent =
    tr`Open the link we sent to ${state.me.email} to confirm your email.` +
    (state.me.role === 'speaker' ? ' ' + tr`Coaches can add you to a team after that.` : '');
  $('me').textContent = `${state.me.name} (${tr(state.me.role)})`;
  $('me').ariaCurrent = location.hash === '#profile' ? 'page' : null;
  $('panel').hidden = state.me.role !== 'admin';
  $('new-team').hidden = state.me.role !== 'coach';
  $('pick').hidden = !state.teams.length;
  const admin = location.hash === '#admin';
  $('team').replaceChildren(
    ...(admin || !state.cur ? [el('option', { value: '', textContent: tr`Open a team` })] : []),
    ...state.teams.map(t => el('option', { value: t.id, textContent: t.name })),
  );
  $('team').value = admin || !state.cur ? '' : state.cur.id;
}
$('team').onchange = e => {
  if (e.target.value) location.hash = 'team-' + e.target.value;
};
addEventListener('hashchange', () =>
  linkHash() || (sharedHash() && !state.me) ? boot() : state.me && !state.me.mustChange && route(),
);
export async function route() {
  if (sharedHash()) {
    state.cur = null;
    nav();
    return sharedView(sharedHash());
  }
  const mine = ++state.seq,
    id = +(/^#team-(\d+)$/.exec(location.hash)?.[1] || 0);
  if (location.hash === '#profile') {
    state.cur = null;
    nav();
    return profileView();
  }
  const wantAdmin = state.me.role === 'admin' && (location.hash === '#admin' || !id);
  if (wantAdmin) {
    if (location.hash !== '#admin') history.replaceState(null, '', '#admin');
    state.cur = null;
    nav();
    try {
      const d = await api('GET', '/admin');
      if (mine === state.seq) adminView(d);
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  const t = state.teams.find(x => x.id === id) || state.teams[0];
  if (!t) {
    state.cur = null;
    nav();
    return $('view').replaceChildren(
      el(
        'div',
        { className: 'in' },
        el('h1', { textContent: tr`No team yet` }),
        el('p', {
          className: 'empty',
          textContent:
            state.me.role === 'coach'
              ? tr`Ask your pupils to create speaker accounts. Then create a team (1 to 5 speakers) or a group (5 to 30 students) with their email addresses.`
              : tr`Give your coach the email you signed up with: ${state.me.email}. Your team shows up here once they add you.`,
        }),
        state.me.role === 'coach'
          ? el('button', {
              className: 'main',
              id: 'first-team',
              textContent: tr`Create team or group`,
              onclick: () => editTeam(),
            })
          : null,
      ),
    );
  }
  if (t.id !== id) history.replaceState(null, '', '#team-' + t.id);
  try {
    const d = await api('GET', '/teams/' + t.id);
    if (mine !== state.seq) return;
    const fresh = state.cur?.id !== d.id || !$('bench');
    if (state.tab === 'speeches' || state.tab === 'upload') {
      d.talks = await api('GET', `/teams/${t.id}/speeches`);
      if (mine !== state.seq) return;
      await refreshTalks(d.talks.speeches);
      if (mine !== state.seq) return;
    } else d.talks = state.cur?.id === d.id ? state.cur.talks : null;
    if (state.tab === 'references') {
      d.refs = (await api('GET', `/teams/${t.id}/references`)).refs;
      if (mine !== state.seq) return;
    } else d.refs = state.cur?.id === d.id ? state.cur.refs : null;
    if (state.tab === 'motions') {
      d.motions = (await api('GET', `/teams/${t.id}/motions`)).motions;
      if (mine !== state.seq) return;
    } else d.motions = state.cur?.id === d.id ? state.cur.motions : null;
    state.cur = d;
    nav();
    if (fresh) shell();
    draw();
    waitForRecords();
  } catch (e) {
    if (e.status === 404 && mine === state.seq) {
      state.teams = state.teams.filter(x => x.id !== t.id);
      state.cur = null;
      return route();
    }
    toast(e.message);
  }
}
$('new-team').onclick = () => editTeam();
export const reload = async () => {
  if (state.me?.role === 'admin' || location.hash === '#admin') {
    const r = await api('GET', '/me');
    state.teams = r.teams;
  }
  await route();
};
// Pick up changes made by teammates: every 20 seconds while the page is in view, and when the window comes back into focus
let polled = 0;
export async function poll() {
  if (
    document.hidden ||
    !state.me ||
    state.me.mustChange ||
    $('dlg').open ||
    ['#admin', '#profile'].includes(location.hash) ||
    sharedHash()
  )
    return;
  polled = Date.now();
  const mine = state.seq;
  try {
    const r = await api('GET', '/me');
    if (mine !== state.seq || $('dlg').open) return;
    if (
      JSON.stringify(r.user) !== JSON.stringify(state.me) ||
      JSON.stringify(r.teams) !== JSON.stringify(state.teams)
    ) {
      state.me = r.user;
      state.teams = r.teams;
      state.cur = null;
      if (state.me.mustChange) return firstPassword();
    }
    await route();
  } catch {}
}
setInterval(poll, 20000);
addEventListener('focus', () => Date.now() - polled > 5000 && poll()); // not again right after a refresh
export const act = async (fn, after) => {
  try {
    await fn();
    await route();
    after?.();
  } catch (e) {
    toast(e.message);
  }
};

boot();
