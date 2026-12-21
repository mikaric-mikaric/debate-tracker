// The start of the page: it loads the other parts, then shows the right page.
import { S, $, api, dialog, el, toast, tr } from './core.js';
import { firstPassword, googleFinish, linkHash, linkPage, login } from './auth.js';
import { draw, shell } from './team.js';
import { waitForRecords } from './records.js';
import { refreshTalks } from './speeches.js';
import { adminView } from './admin.js';

/* ---------- routing ---------- */
export async function boot() {
  if (!S.config)
    try {
      S.config = await api('GET', '/config');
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
  try {
    const r = await api('GET', '/me');
    S.me = r.user;
    S.teams = r.teams;
  } catch (e) {
    return login(e.status === 401 ? failed : e.message);
  }
  if (S.me.mustChange) return firstPassword();
  S.again = null;
  if (!Lang.chosen() && S.me.lang) Lang.set(S.me.lang);
  else await tellLanguage();
  await route();
}
async function tellLanguage() {
  // emails use the same language
  if (S.me && !S.me.mustChange && S.me.lang !== Lang.now())
    try {
      await api('PUT', '/me/language', { lang: Lang.now() });
      S.me.lang = Lang.now();
    } catch {}
}
document.addEventListener('lang', async () => {
  const focus = document.activeElement;
  if (S.again) {
    const typed = [...$('view').querySelectorAll('input,select')].map(i => [i.id, i.value]);
    await S.again();
    for (const [id, v] of typed) if ($(id) && v) $(id).value = v;
  } else if (S.me) {
    S.cur = null;
    await tellLanguage();
    await route();
  }
  if (focus?.closest('.lang')) focus.focus();
});
function nav() {
  S.again = null;
  $('nav').hidden = false;
  $('pw').hidden = !S.me.hasPassword;
  $('remind').hidden = !S.config.mail || S.me.role !== 'speaker';
  $('notice').hidden = !S.config.mail || S.me.verified || !S.me.email.includes('@');
  $('notice-text').textContent =
    tr`Open the link we sent to ${S.me.email} to confirm your email.` +
    (S.me.role === 'speaker' ? ' ' + tr`Coaches can add you to a team after that.` : '');
  $('me').textContent = `${S.me.name} (${tr(S.me.role)})`;
  $('panel').hidden = S.me.role !== 'admin';
  $('new-team').hidden = S.me.role !== 'coach';
  $('pick').hidden = !S.teams.length;
  const admin = location.hash === '#admin';
  $('team').replaceChildren(
    ...(admin || !S.cur ? [el('option', { value: '', textContent: tr`Open a team` })] : []),
    ...S.teams.map(t => el('option', { value: t.id, textContent: t.name })),
  );
  $('team').value = admin || !S.cur ? '' : S.cur.id;
}
$('team').onchange = e => {
  if (e.target.value) location.hash = 'team-' + e.target.value;
};
addEventListener('hashchange', () => (linkHash() ? boot() : S.me && !S.me.mustChange && route()));
export async function route() {
  const mine = ++S.seq,
    id = +(/^#team-(\d+)$/.exec(location.hash)?.[1] || 0);
  const wantAdmin = S.me.role === 'admin' && (location.hash === '#admin' || !id);
  if (wantAdmin) {
    if (location.hash !== '#admin') history.replaceState(null, '', '#admin');
    S.cur = null;
    nav();
    try {
      const d = await api('GET', '/admin');
      if (mine === S.seq) adminView(d);
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  const t = S.teams.find(x => x.id === id) || S.teams[0];
  if (!t) {
    S.cur = null;
    nav();
    return $('view').replaceChildren(
      el(
        'div',
        { className: 'in' },
        el('h1', { textContent: tr`No team yet` }),
        el('p', {
          className: 'empty',
          textContent:
            S.me.role === 'coach'
              ? tr`Ask your two pupils to create speaker accounts. Then create a team with their email addresses.`
              : tr`Give your coach the email you signed up with: ${S.me.email}. Your team shows up here once they add you.`,
        }),
        S.me.role === 'coach'
          ? el('button', {
              className: 'main',
              id: 'first-team',
              textContent: tr`Create team`,
              onclick: () => editTeam(),
            })
          : null,
      ),
    );
  }
  if (t.id !== id) history.replaceState(null, '', '#team-' + t.id);
  try {
    const d = await api('GET', '/teams/' + t.id);
    if (mine !== S.seq) return;
    const fresh = S.cur?.id !== d.id || !$('bench');
    if (S.tab === 'speeches' || S.tab === 'upload') {
      d.talks = await api('GET', `/teams/${t.id}/speeches`);
      if (mine !== S.seq) return;
      await refreshTalks(d.talks.speeches);
      if (mine !== S.seq) return;
    } else d.talks = S.cur?.id === d.id ? S.cur.talks : null;
    S.cur = d;
    nav();
    if (fresh) shell();
    draw();
    waitForRecords();
  } catch (e) {
    if (e.status === 404 && mine === S.seq) {
      S.teams = S.teams.filter(x => x.id !== t.id);
      S.cur = null;
      return route();
    }
    toast(e.message);
  }
}
// For coaches. Admins use the control panel instead.
export const editTeam = t =>
  dialog(
    t ? tr`Edit team` : tr`Create team`,
    [
      ['name', tr`Team name`, 'text', t?.name],
      ['email1', tr`First pupil's email`, 'email', t?.speakers[0].email],
      ['email2', tr`Second pupil's email`, 'email', t?.speakers[1].email],
    ],
    async v => {
      const r = await (t ? api('PATCH', '/teams/' + t.id, v) : api('POST', '/teams', v));
      S.teams = (await api('GET', '/me')).teams;
      S.cur = null;
      history.replaceState(null, '', '#team-' + r.id);
      await route();
    },
    {
      text: t
        ? tr`If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.`
        : tr`Both pupils need a speaker account first.`,
    },
  );
$('new-team').onclick = () => editTeam();
export const reload = async () => {
  if (S.me?.role === 'admin' || location.hash === '#admin') {
    const r = await api('GET', '/me');
    S.teams = r.teams;
  }
  await route();
};
// Pick up changes made by teammates
export async function poll() {
  if (document.hidden || !S.me || S.me.mustChange || $('dlg').open || location.hash === '#admin') return;
  const mine = S.seq;
  try {
    const r = await api('GET', '/me');
    if (mine !== S.seq || $('dlg').open) return;
    if (JSON.stringify(r.user) !== JSON.stringify(S.me) || JSON.stringify(r.teams) !== JSON.stringify(S.teams)) {
      S.me = r.user;
      S.teams = r.teams;
      S.cur = null;
      if (S.me.mustChange) return firstPassword();
    }
    await route();
  } catch {}
}
setInterval(poll, 20000);
addEventListener('focus', poll);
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
