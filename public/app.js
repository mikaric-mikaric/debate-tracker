'use strict';
{
const $ = i => document.getElementById(i);
const tr = Lang.t; // tr`Text ${value}` gives the text in the chosen language; the dictionary is in lang.js
const dec = s => Lang.now() === 'en' ? s : s.replace('.', ','); // decimal comma in Serbian
// Values from the database are only ever set as text, never as HTML
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
let tab = 'training', config = null, me = null, teams = [], cur = null, seq = 0, filt = { debates: 'all', materials: 'all' }, submit = null, toastTimer;

async function api(method, url, data) {
  let r;
  try { r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(data || {}) }); }
  catch { throw new Error(tr`Could not reach the server. Check your connection and try again.`); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 && me) { me = null; cur = null; if ($('dlg').open) $('dlg').close(); login(tr`You were signed out. Sign in again.`); }
  throw Object.assign(new Error(Lang.error(j.error || tr`Something went wrong.`)), { status: r.status });
}
function toast(m, undo) {
  clearTimeout(toastTimer); $('tmsg').textContent = m; $('undo').hidden = !undo;
  $('undo').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, 8000);
}

/* ---------- dialog: fields are [name, label, type, value], type is text, url, email, date, area, password, an option list, or 'teams' ---------- */
function dialog(title, fields, fn, o = {}) {
  submit = async () => {
    const v = {};
    for (const [n, , t] of fields) v[n] = t === 'teams' ? [...$('fields').querySelectorAll('[data-team]:checked')].map(c => +c.value) : $('f-' + n).value;
    await fn(v);
  };
  $('dt').textContent = title; $('dtext').textContent = o.text || ''; $('dtext').hidden = !o.text; $('err').textContent = '';
  $('save').textContent = o.button || tr`Save`; $('cancel').hidden = !!o.single;
  $('fields').replaceChildren(...fields.map(([n, label, t, value]) => {
    if (t === 'teams') return el('fieldset', {}, el('legend', { textContent: label }), ...teams.filter(x => x.manage).map(x => {
      const c = el('input', { type: 'checkbox', value: x.id, checked: x.id === value }); c.dataset.team = ''; return el('label', {}, c, x.name); }));
    if (t?.suggest) { // type freely, or pick from a list that also matches what is typed
      const i = el('input', { type: 'text', id: 'f-' + n, autocomplete: 'off', spellcheck: false }), list = el('datalist', { id: 'l-' + n }, ...t.suggest.map(value => el('option', { value })));
      i.setAttribute('list', 'l-' + n); if (value != null) i.value = value; return el('label', {}, label, i, list);
    }
    const i = Array.isArray(t) ? el('select', {}, ...t.map(([value, textContent]) => el('option', { value, textContent })))
      : t === 'area' ? el('textarea', { rows: 3 })
      : el('input', { type: t === 'password' || t === 'date' ? t : 'text', inputMode: t === 'url' || t === 'email' ? t : 'text', autocomplete: t === 'password' ? (n === 'current' ? 'current-password' : 'new-password') : 'off' });
    i.id = 'f-' + n; if (value != null) i.value = value; return el('label', {}, label, i);
  }));
  if (!$('dlg').open) $('dlg').showModal();
  ($('fields').querySelector('input,textarea,select') || $('save')).focus();
}
$('form').onsubmit = async e => {
  e.preventDefault(); if ($('save').disabled) return;
  const fn = submit; $('save').disabled = true; $('err').textContent = '';
  try { await fn(); if (submit === fn) $('dlg').close(); } catch (x) { $('err').textContent = x.message; } finally { $('save').disabled = false; }
};
$('cancel').onclick = () => $('dlg').close();
$('dlg').addEventListener('close', () => { submit = null; $('fields').replaceChildren(); $('dtext').textContent = ''; });
const confirmDelete = (title, text, fn) => dialog(title, [], fn, { text, button: tr`Delete` });

/* ---------- sign in and passwords ---------- */
const field = (id, o) => el('input', { id, ...o });
// One card for both forms: rows are [label, input], go runs when the form is sent
function card(title, text, rows, button, go, other, google) {
  $('nav').hidden = $('notice').hidden = true;
  const err = el('p', { className: 'err', role: 'alert' }), b = el('button', { className: 'main', textContent: button });
  const f = el('form', { noValidate: true }, el('h1', { textContent: title }), text ? el('p', { textContent: text }) : null, ...rows.map(([l, i]) => el('label', {}, l, i)), err, b, google ? googleLink() : null,
    other ? el('button', { type: 'button', className: 'alt', textContent: other[0], onclick: other[1] }) : null);
  f.onsubmit = async e => {
    e.preventDefault(); b.disabled = true; err.textContent = '';
    try { await go(); await boot(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; }
  };
  $('view').replaceChildren(el('div', { id: 'login' }, f)); (rows[0]?.[1] || b).focus(); return err;
}
let again = null; // redraws the current sign-in page in another language
const googleLink = () => config?.google ? el('a', { className: 'google', href: '/auth/google', textContent: tr`Continue with Google` }) : null;
const emailField = id => field(id, { type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: false });
function login(msg) {
  again = () => login();
  const u = emailField('u'), p = field('p', { type: 'password', autocomplete: 'current-password' });
  card('Debate tracker', '', [[tr`Email`, u], [tr`Password`, p]], tr`Sign in`, () => api('POST', '/login', { email: u.value, password: p.value }), [tr`Create an account`, signup], true).textContent = msg || '';
  if (config?.mail) $('login').querySelector('form').append(el('button', { type: 'button', className: 'alt', id: 'forgot', textContent: tr`Forgot password?`, onclick: () => forgot(u.value) }));
}
function forgot(value) {
  again = () => forgot('');
  const u = emailField('fe'); u.value = value;
  card(tr`Reset your password`, tr`Enter the email you sign in with. You will get a link to choose a new password.`, [[tr`Email`, u]], tr`Send link`, async () => {
    await api('POST', '/forgot', { email: u.value });
    toast(tr`If there is an account with that email, a link is on its way. Check your spam folder too.`);
  }, [tr`Back to sign in`, () => login()]);
}
// Pages opened from a link in an email
function linkPage([, kind, token]) {
  again = () => linkPage([0, kind, token]);
  history.replaceState(null, '', location.pathname); // the link should not stay in the address bar
  me = null; cur = null; const back = [tr`Cancel`, () => boot()];
  if (kind === 'confirm') return card(tr`Confirm your email`, tr`This shows that the email address of your Debate tracker account is yours.`, [], tr`Confirm email`, async () => { const { email } = await api('POST', '/confirm', { token }); toast(tr`${email} is confirmed.`); }, back);
  const n = field('rn', { type: 'password', autocomplete: 'new-password' }), n2 = field('rn2', { type: 'password', autocomplete: 'new-password' });
  card(tr`Choose a new password`, tr`Use at least 10 characters. You will be signed out on your other devices.`, [[tr`New password`, n], [tr`Repeat new password`, n2]], tr`Save password`, async () => {
    if (n.value !== n2.value) throw new Error(tr`The new passwords do not match.`);
    await api('POST', '/reset', { token, password: n.value }); toast(tr`Your new password is saved.`);
  }, back);
}
const linkHash = () => /^#(reset|confirm)-([\w-]+)$/.exec(location.hash);
function signup() {
  again = signup;
  const n = field('sn', { autocomplete: 'name' }), u = emailField('se'), r = el('select', { id: 'sr' }, el('option', { value: 'speaker', textContent: tr`Speaker` }), el('option', { value: 'coach', textContent: tr`Coach` }));
  const p = field('sp', { type: 'password', autocomplete: 'new-password' }), p2 = field('sp2', { type: 'password', autocomplete: 'new-password' });
  card(tr`Create an account`, '', [[tr`Full name`, n], [tr`Email`, u], [tr`I am a`, r], [tr`Password (at least 10 characters)`, p], [tr`Repeat password`, p2]], tr`Create account`, async () => {
    if (p.value !== p2.value) throw new Error(tr`The passwords do not match.`);
    await api('POST', '/signup', { name: n.value, email: u.value, role: r.value, password: p.value, lang: Lang.now() });
  }, [tr`I already have an account`, () => login()], true);
}
// After Google: choose a role, or connect an account that already uses this email
async function googleFinish() {
  again = googleFinish;
  let p; try { p = await api('GET', '/google'); } catch (e) { history.replaceState(null, '', location.pathname); return login(e.message); }
  const back = [tr`Cancel`, () => { history.replaceState(null, '', location.pathname); login(); }];
  const send = async v => { await api('POST', '/google', v); history.replaceState(null, '', location.pathname); };
  if (p.existing) {
    const w = field('gp', { type: 'password', autocomplete: 'current-password' });
    return card(tr`Connect Google`, tr`There is already an account for ${p.email}. Enter its password once to connect it. After that you can use either way to sign in.`, [[tr`Password`, w]], tr`Connect`, () => send({ password: w.value }), back);
  }
  const n = field('gn', { value: p.name, autocomplete: 'name' }), r = el('select', { id: 'gr' }, el('option', { value: 'speaker', textContent: tr`Speaker` }), el('option', { value: 'coach', textContent: tr`Coach` }));
  card(tr`Finish your account`, tr`You are signing up with ${p.email}.`, [[tr`Full name`, n], [tr`I am a`, r]], tr`Create account`, () => send({ name: n.value, role: r.value, lang: Lang.now() }), back);
}
function firstPassword() {
  again = firstPassword;
  const mk = (id, autocomplete) => field(id, { type: 'password', autocomplete }), c = mk('pc', 'current-password'), n = mk('pn', 'new-password'), n2 = mk('pn2', 'new-password');
  card(tr`Choose your password`, tr`Welcome, ${me.name}. Replace your temporary password to continue. Use at least 10 characters.`, [[tr`Temporary password`, c], [tr`New password`, n], [tr`Repeat new password`, n2]], tr`Save password`, async () => {
    if (n.value !== n2.value) throw new Error(tr`The new passwords do not match.`);
    await api('POST', '/password', { current: c.value, next: n.value });
  });
}
$('pw').onclick = () => dialog(tr`Change password`, [['current', tr`Current password`, 'password'], ['next', tr`New password (at least 10 characters)`, 'password'], ['again', tr`Repeat new password`, 'password']], async v => {
  if (v.next !== v.again) throw new Error(tr`The new passwords do not match.`);
  await api('POST', '/password', v); toast(tr`Password changed. Your other devices were signed out.`);
});
$('notice-send').onclick = async e => { e.target.disabled = true; try { await api('POST', '/me/confirm'); toast(tr`A new link is on its way to ${me.email}. Check your spam folder too.`); } catch (x) { toast(x.message); } finally { e.target.disabled = false; } };
$('remind').onclick = () => dialog(tr`Email reminders`, [['on', tr`Email me the day before something is due`, [['yes', tr`Yes`], ['no', tr`No`]], me.reminders ? 'yes' : 'no']], async v => { await api('PUT', '/me/reminders', { on: v.on === 'yes' }); me.reminders = v.on === 'yes'; },
  { text: me.verified ? tr`Reminders go to ${me.email}.` : tr`Reminders start once you confirm ${me.email}.` });
$('out').onclick = async () => { try { await api('POST', '/logout'); } catch (e) { return toast(e.message); } me = null; cur = null; teams = []; tab = 'training'; history.replaceState(null, '', location.pathname); login(); };

/* ---------- routing ---------- */
async function boot() {
  if (!config) try { config = await api('GET', '/config'); } catch (e) { return login(e.message); }
  if (linkHash()) return linkPage(linkHash());
  if (location.hash === '#google') return googleFinish();
  const failed = { '#google-failed': tr`Google sign-in did not work. Try again, or use your email and password.`, '#google-cancelled': tr`Google sign-in was cancelled.` }[location.hash];
  if (failed) history.replaceState(null, '', location.pathname);
  try { const r = await api('GET', '/me'); me = r.user; teams = r.teams; }
  catch (e) { return login(e.status === 401 ? failed : e.message); }
  if (me.mustChange) return firstPassword();
  again = null;
  if (!Lang.chosen() && me.lang) Lang.set(me.lang); else await tellLanguage();
  await route();
}
async function tellLanguage() { // emails use the same language
  if (me && !me.mustChange && me.lang !== Lang.now()) try { await api('PUT', '/me/language', { lang: Lang.now() }); me.lang = Lang.now(); } catch {}
}
document.addEventListener('lang', async () => {
  const focus = document.activeElement;
  if (again) {
    const typed = [...$('view').querySelectorAll('input,select')].map(i => [i.id, i.value]);
    await again(); for (const [id, v] of typed) if ($(id) && v) $(id).value = v;
  } else if (me) { cur = null; await tellLanguage(); await route(); }
  if (focus?.closest('.lang')) focus.focus();
});
function nav() {
  again = null;
  $('nav').hidden = false; $('pw').hidden = !me.hasPassword; $('remind').hidden = !config.mail || me.role !== 'speaker';
  $('notice').hidden = !config.mail || me.verified || !me.email.includes('@');
  $('notice-text').textContent = tr`Open the link we sent to ${me.email} to confirm your email.` + (me.role === 'speaker' ? ' ' + tr`Coaches can add you to a team after that.` : ''); $('me').textContent = `${me.name} (${tr(me.role)})`; $('panel').hidden = me.role !== 'admin'; $('new-team').hidden = me.role !== 'coach'; $('pick').hidden = !teams.length;
  const admin = location.hash === '#admin';
  $('team').replaceChildren(...(admin || !cur ? [el('option', { value: '', textContent: tr`Open a team` })] : []), ...teams.map(t => el('option', { value: t.id, textContent: t.name })));
  $('team').value = admin || !cur ? '' : cur.id;
}
$('team').onchange = e => { if (e.target.value) location.hash = 'team-' + e.target.value; };
addEventListener('hashchange', () => linkHash() ? boot() : me && !me.mustChange && route());
async function route() {
  const mine = ++seq, id = +(/^#team-(\d+)$/.exec(location.hash)?.[1] || 0);
  const wantAdmin = me.role === 'admin' && (location.hash === '#admin' || !id);
  if (wantAdmin) {
    if (location.hash !== '#admin') history.replaceState(null, '', '#admin');
    cur = null; nav();
    try { const d = await api('GET', '/admin'); if (mine === seq) adminView(d); } catch (e) { toast(e.message); }
    return;
  }
  const t = teams.find(x => x.id === id) || teams[0];
  if (!t) { cur = null; nav(); return $('view').replaceChildren(el('div', { className: 'in' }, el('h1', { textContent: tr`No team yet` }),
      el('p', { className: 'empty', textContent: me.role === 'coach' ? tr`Ask your two pupils to create speaker accounts. Then create a team with their email addresses.` : tr`Give your coach the email you signed up with: ${me.email}. Your team shows up here once they add you.` }),
      me.role === 'coach' ? el('button', { className: 'main', id: 'first-team', textContent: tr`Create team`, onclick: () => editTeam() }) : null)); }
  if (t.id !== id) history.replaceState(null, '', '#team-' + t.id);
  try { const d = await api('GET', '/teams/' + t.id); if (mine !== seq) return; const fresh = cur?.id !== d.id || !$('bench'); if (tab === 'speeches' || tab === 'upload') { d.talks = await api('GET', `/teams/${t.id}/speeches`); if (mine !== seq) return; await refreshTalks(d.talks.speeches); if (mine !== seq) return; } else d.talks = cur?.id === d.id ? cur.talks : null;
    cur = d; nav(); if (fresh) shell(); draw(); waitForRecords(); }
  catch (e) {
    if (e.status === 404 && mine === seq) { teams = teams.filter(x => x.id !== t.id); cur = null; return route(); }
    toast(e.message);
  }
}
// For coaches. Admins use the control panel instead.
const editTeam = t => dialog(t ? tr`Edit team` : tr`Create team`, [['name', tr`Team name`, 'text', t?.name], ['email1', tr`First pupil's email`, 'email', t?.speakers[0].email], ['email2', tr`Second pupil's email`, 'email', t?.speakers[1].email]],
  async v => {
    const r = await (t ? api('PATCH', '/teams/' + t.id, v) : api('POST', '/teams', v));
    teams = (await api('GET', '/me')).teams; cur = null; history.replaceState(null, '', '#team-' + r.id); await route();
  }, { text: t ? tr`If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.` : tr`Both pupils need a speaker account first.` });
$('new-team').onclick = () => editTeam();
const reload = async () => { if (me?.role === 'admin' || location.hash === '#admin') { const r = await api('GET', '/me'); teams = r.teams; } await route(); };
// Pick up changes made by teammates
async function poll() {
  if (document.hidden || !me || me.mustChange || $('dlg').open || location.hash === '#admin') return;
  const mine = seq;
  try { const r = await api('GET', '/me'); if (mine !== seq || $('dlg').open) return; if (JSON.stringify(r.user) !== JSON.stringify(me) || JSON.stringify(r.teams) !== JSON.stringify(teams)) { me = r.user; teams = r.teams; cur = null; if (me.mustChange) return firstPassword(); } await route(); } catch {}
}
setInterval(poll, 20000); addEventListener('focus', poll);

/* ---------- team page ---------- */
const nice = v => { const [y, m, d] = v.split('-'); return new Date(y, m - 1, d).toLocaleDateString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric' }); };
const today = () => { const d = new Date; return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const you = p => p.name + (p.id === me.id ? ' ' + tr`(you)` : '');
const and = () => ' ' + tr('and') + ' ';
const many = () => teams.filter(t => t.manage).length > 1;
// Dictionary keys, translated where they are used
const K = {
  debates: { kind: 'debate', title: 'Debates to watch', filter: 'Filter debates', add: 'Add debate', edit: 'Edit debate', del: 'Delete debate?', count: '{0} of {1} watched', done: 'Watched {0}', late: 'Watched {0}, late', not: 'Not watched', by: 'Watched by {0}.', none: 'No debates yet. Your coach adds them.', first: 'No debates yet. Both speakers will see what you add.' },
  materials: { kind: 'material', title: 'Learning materials', filter: 'Filter materials', add: 'Add material', edit: 'Edit material', del: 'Delete material?', count: '{0} of {1} completed', done: 'Completed {0}', late: 'Completed {0}, late', not: 'Not completed', by: 'Completed by {0}.', none: 'No materials yet. Your coach adds them.', first: 'No materials yet. Both speakers will see what you add.' },
};

function shell() {
  filt = { debates: 'all', materials: 'all' };
  const add = (text, id, fn) => cur.manage ? el('button', { className: 'main', id, textContent: text, onclick: fn }) : null;
  const list = k => el('section', {}, el('div', { className: 'row' }, el('h2', { textContent: tr(K[k].title) }), add(tr(K[k].add), 'add-' + k, () => editItem(k))),
    el('div', { className: 'prog', id: 'prog-' + k }),
    el('div', { className: 'tabs', id: 'tabs-' + k, role: 'group', ariaLabel: tr(K[k].filter) }, ...[['all', tr`All`], ...cur.speakers.map(s => [s.id, tr`Left for ${s.name}`]), ['done', tr`Both done`]].map(([f, textContent]) => {
      const b = el('button', { textContent, onclick: () => { filt[k] = f; draw(); } }); b.dataset.f = f; return b; })),
    el('ul', { id: 'list-' + k }));
  $('view').replaceChildren(
    el('header', {}, el('div', { className: 'in' }, el('div', { className: 'row' }, el('h1', { textContent: cur.name }), me.role !== 'coach' ? null : el('div', {},
      el('button', { className: 'mini', id: 'edit-team', textContent: tr`Edit team`, onclick: () => editTeam(cur) }),
      el('button', { className: 'mini', id: 'delete-team', textContent: tr`Delete team`, onclick: () => { const t = cur; confirmDelete(tr`Delete team?`, tr`"${t.name}" and all its skills, debates, materials, speeches and progress will be deleted. This cannot be undone.`, async () => { await api('DELETE', '/teams/' + t.id); teams = teams.filter(x => x.id !== t.id); cur = null; await route(); }); } }))),
      el('div', { className: 'who' }, el('span', {}, tr`Coach` + ': ', el('b', { textContent: you(cur.coach) })), el('span', {}, tr`Speakers` + ': ', el('b', { textContent: cur.speakers.map(you).join(and()) }))),
      el('div', { className: 'views', role: 'group', ariaLabel: tr`View` }, ...[['training', tr`Training`], ['speeches', tr`Speeches`], ['upload', tr`Upload speech`], ...(cur.records ? [['record', tr`Competition record`]] : [])].map(([v, textContent]) => {
        const b = el('button', { id: 'view-' + v, textContent, onclick: () => { tab = v; if (v === 'speeches') talkAt = null; draw(); if (v === 'speeches' || v === 'upload') act(async () => {}); } }); b.dataset.v = v; return b; })),
      el('div', { id: 'bench' }, el('div', { id: 'heads' }, el('h3', { textContent: tr`Skills` }), ...cur.speakers.map(s => el('h3', { className: 'sp', textContent: you(s) }))), el('ul', { id: 'skills' }), add(tr`Add skill`, 'add-skill', () => editSkill())))),
    el('main', { className: 'in', id: 'lists' }, el('section', { id: 'due', hidden: true }), list('debates'), list('materials')), el('main', { className: 'in', id: 'record' }), el('main', { className: 'in', id: 'speeches' }), el('main', { className: 'in', id: 'upload' }));
  talkOpen.clear(); talkAt = null; upShell();
}
// Due dates. A speaker sees what they still have to do; coaches and admins see it for both speakers.
const waiting = d => cur.speakers.filter(s => !d.done[s.id] && (cur.manage || s.id === me.id));
const isLate = d => !!d.due && d.due < today() && waiting(d).length > 0;
function dueText(d) {
  const left = Math.round((ms(d.due) - ms(today())) / 864e5);
  return !waiting(d).length ? tr`Due date was ${nice(d.due)}` : left < 0 ? tr`Late, was due ${nice(d.due)}` : left === 0 ? tr`Due today` : left === 1 ? tr`Due tomorrow` : tr`Due ${nice(d.due)}`;
}
// Open items with a due date come first, soonest at the top; the rest stay newest first
const byDue = list => { const key = d => d.due && waiting(d).length ? d.due : '9'; return [...list].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0); };
const titleOf = (k, d) => k === 'debates' ? d.motion : d.comment || d.link;
function drawDue() {
  const open = byDue(Object.keys(K).flatMap(k => cur[k].map(d => ({ ...d, k })))).filter(d => d.due && waiting(d).length), late = open.filter(isLate).length;
  const sig = JSON.stringify([today(), open, cur.speakers]); if ($('due').sig === sig) return; $('due').sig = sig; $('due').hidden = !open.length;
  $('due').replaceChildren(el('h2', { textContent: late ? tr`Due next, ${late} late` : tr`Due next` }), el('ol', {}, ...open.slice(0, 5).map(d => el('li', { className: isLate(d) ? 'late' : '' },
    el('strong', { textContent: dueText(d) }), el('span', { textContent: titleOf(d.k, d) }), cur.manage ? el('small', { textContent: waiting(d).map(s => s.name).join(and()) }) : null))),
    open.length > 5 ? el('p', { textContent: tr`And ${open.length - 5} more below.` }) : '');
}
// Rows that did not change stay in place, so keyboard focus is kept
function fill(ul, rows, make, empty) {
  const a = document.activeElement, fid = ul.contains(a) ? a.id : '', old = new Map([...ul.children].map(n => [n.dataset.k, n]));
  const nodes = rows.length ? rows.map(d => { const sig = JSON.stringify(d), o = old.get(String(d.id)); if (o && o.sig === sig) return o; const n = make(d); n.dataset.k = d.id; n.sig = sig; return n; }) : [el('li', { className: 'none', textContent: empty })];
  if (nodes.length !== ul.children.length || nodes.some((n, i) => n !== ul.children[i])) { ul.replaceChildren(...nodes); if (fid) $(fid)?.focus(); }
}
const acts = (id, what, edit, del) => cur.manage ? el('div', { className: 'acts' },
  el('button', { className: 'mini', id: 'e-' + id, textContent: tr`Edit`, ariaLabel: tr`Edit ${what}`, onclick: edit }), el('button', { className: 'mini', id: 'd-' + id, textContent: tr`Delete`, ariaLabel: tr`Delete ${what}`, onclick: del })) : null;
const act = async (fn, after) => { try { await fn(); await route(); after?.(); } catch (e) { toast(e.message); } };

function draw() {
  const rec = tab === 'record' && !!cur.records;
  const talk = tab === 'speeches', up = tab === 'upload';
  $('bench').hidden = $('lists').hidden = rec || talk || up; $('record').hidden = !rec; $('speeches').hidden = !talk; $('upload').hidden = !up;
  for (const b of document.querySelectorAll('.views button')) b.setAttribute('aria-pressed', b.dataset.v === (rec ? 'record' : talk ? 'speeches' : up ? 'upload' : 'training'));
  if (rec) return drawRecords();
  if (talk) return drawTalks();
  if (up) return drawUpload();
  fill($('skills'), cur.skills, skillRow, cur.manage ? tr`No skills yet. Add one so the speakers can set their levels.` : tr`No skills yet. Your coach adds them.`);
  drawDue();
  for (const k in K) {
    const all = byDue(cur[k]).map(d => ({ ...d, today: today() })), f = filt[k];
    $('prog-' + k).replaceChildren(...cur.speakers.map(s => { const n = all.filter(d => d.done[s.id]).length, i = el('i'); i.style.width = (all.length ? n / all.length * 100 : 0) + '%';
      return el('div', {}, el('p', {}, el('span', { textContent: you(s) }), el('span', { textContent: tr(K[k].count, n, all.length) })), el('div', { className: 'bar' }, i)); }));
    for (const b of $('tabs-' + k).children) b.setAttribute('aria-pressed', b.dataset.f === String(f));
    fill($('list-' + k), all.filter(d => f === 'all' || (f === 'done' ? cur.speakers.every(s => d.done[s.id]) : !d.done[f])), d => itemRow(k, d),
      !all.length ? tr(cur.manage ? K[k].first : K[k].none) : f === 'done' ? tr`Nothing finished by both yet.` : tr`Nothing left.`);
  }
}
function skillRow(d) {
  return el('li', {}, el('div', {}, el('b', { textContent: d.name }), acts('s' + d.id, d.name, () => editSkill(d),
    () => confirmDelete(tr`Delete skill?`, tr`"${d.name}" and both speakers' levels and notes for it will be deleted. This cannot be undone.`, async () => { await api('DELETE', '/skills/' + d.id); await route(); }))),
  ...cur.speakers.map(s => {
    const x = d.levels[s.id] || { level: null, note: '' }, can = s.id === me.id || me.role === 'admin', put = v => api('PUT', `/skills/${d.id}/levels/${s.id}`, { ...x, ...v });
    return el('div', { className: 'lv' }, el('p', { className: 'name', textContent: you(s) }),
      el('div', { className: 'seg', role: 'group', ariaLabel: tr`${s.name}, level` }, ...[1, 2, 3, 4, 5].map(i => { const className = i <= x.level ? 'on' : '';
        return can ? el('button', { id: `l${d.id}-${s.id}-${i}`, className, ariaLabel: tr('{0}: {1} of 5', s.name, i), ariaPressed: String(i === x.level), onclick: () => act(() => put({ level: i === x.level ? null : i })) }) : el('i', { className }); }),
        el('span', { textContent: x.level ? tr('{0} of 5', x.level) : tr`Not rated` })),
      x.note ? el('p', { textContent: x.note }) : null,
      can ? el('button', { className: 'mini', id: `n${d.id}-${s.id}`, textContent: x.note ? tr`Edit note` : tr`Add note`, ariaLabel: x.note ? tr`Edit note on ${d.name} for ${s.name}` : tr`Add note on ${d.name} for ${s.name}`, onclick: () => dialog(tr`${d.name}: note for ${s.name}`, [['note', tr`Note`, 'area', x.note]], async v => { await put(v); await route(); }) }) : null);
  }));
}
function itemRow(k, d) {
  const title = titleOf(k, d), note = k === 'debates' ? d.comment : '';
  return el('li', { className: cur.speakers.every(s => d.done[s.id]) ? 'done' : '' }, el('b', { textContent: title }),
    /^https?:\/\//.test(d.link) ? el('a', { href: d.link, target: '_blank', rel: 'noopener', textContent: k === 'debates' ? tr`Watch on YouTube` : d.comment ? d.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70) : tr`Open link` }) : null,
    note ? el('p', { className: 'note', textContent: note }) : null,
    d.due ? el('p', { className: isLate(d) ? 'due late' : 'due', textContent: dueText(d) }) : null,
    ...cur.speakers.map(s => {
      const on = d.done[s.id], put = date => api('PUT', `/items/${d.id}/done/${s.id}`, { date });
      const c = el('input', { type: 'checkbox', id: `c${d.id}-${s.id}`, checked: !!on, disabled: !(cur.manage || s.id === me.id) });
      c.onchange = async () => {
        const want = c.checked;
        try { await put(want ? today() : null); await route(); toast(want ? tr(K[k].by, s.name) : tr`Cleared for ${s.name}.`, () => act(() => put(on || null))); }
        catch (e) { c.checked = !!on; toast(e.message); }
      };
      return el('label', { className: 'tick' }, c, el('span', { textContent: you(s) }), on ? el('time', { dateTime: on, textContent: tr(d.due && on > d.due ? K[k].late : K[k].done, nice(on)) }) : el('small', { textContent: tr(K[k].not) }));
    }),
    acts('i' + d.id, title, () => editItem(k, d), () => confirmDelete(tr(K[k].del), tr`"${title}" and its completion dates will be deleted for both speakers. This cannot be undone.`, async () => { await api('DELETE', '/items/' + d.id); await route(); })));
}
const teamField = () => many() ? [['teams', tr`Add to these teams`, 'teams', cur.id]] : [];
const withTeams = v => ({ ...v, teams: v.teams || [cur.id] });
const editSkill = d => dialog(d ? tr`Edit skill` : tr`Add skill`, [['name', tr`Skill`, 'text', d?.name], ...(d ? [] : teamField())],
  async v => { await (d ? api('PATCH', '/skills/' + d.id, v) : api('POST', '/skills', withTeams(v))); await route(); });
const editItem = (k, d) => dialog(tr(d ? K[k].edit : K[k].add),
  [['link', k === 'debates' ? tr`YouTube link` : tr`Link`, 'url', d?.link], ...(k === 'debates' ? [['motion', tr`Motion`, 'area', d?.motion]] : []), ['comment', k === 'debates' ? tr`Comments (optional)` : tr`Comment`, 'area', d?.comment], ['due', tr`Due date (optional)`, 'date', d?.due], ...(d ? [] : teamField())],
  async v => { await (d ? api('PATCH', '/items/' + d.id, v) : api('POST', '/items', withTeams({ ...v, kind: K[k].kind }))); if (filt[k] === 'done') filt[k] = 'all'; await route(); });

/* ---------- competition record (Debate Directory) ---------- */
let recordTimer;
function waitForRecords() { // a first lookup takes a few seconds
  clearTimeout(recordTimer);
  const busy = tab === 'speeches' || tab === 'upload' ? cur?.talks?.speeches.some(s => ['uploading', 'queued', 'running'].includes(s.status)) : cur?.records && Object.values(cur.records).some(r => r.status === 'pending' || r.update === 'running');
  if (busy) recordTimer = setTimeout(() => { if (cur && !$('dlg').open) poll(); else waitForRecords(); }, 3000);
}
const ms = d => Date.parse(d + 'T00:00:00Z'), svg = (t, a = {}, ...k) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const n in a) e.setAttribute(n, a[n]); e.append(...k); return e; };
const sizes = new ResizeObserver(es => es.forEach(e => e.target.redraw?.()));
// One line over time. pts are [date, value, tooltip title]; both speakers share the same axes, so they can be compared
function lineChart(title, pts, range, digits) {
  const box = el('div', { className: 'plot', tabIndex: 0, role: 'img', ariaLabel: tr`${title}. ${pts.length} points, from ${dec(pts[0][1].toFixed(digits))} on ${nice(pts[0][0])} to ${dec(pts.at(-1)[1].toFixed(digits))} on ${nice(pts.at(-1)[0])}. Use the arrow keys to read each one.` });
  const tip = el('div', { className: 'tip', hidden: true }); let at = -1, width = 0, show;
  box.redraw = () => {
    const W = box.clientWidth; if (!W || W === width) return; width = W;
    const H = 210, L = 44, R = 12, T = 12, B = 28, [x0, x1, lo, hi] = range, X = d => L + (ms(d) - x0) / (x1 - x0) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const s = svg('svg', { width: W, height: H, 'aria-hidden': 'true' }), raw = (hi - lo) / 6, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(m => m * p >= raw) * p;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) s.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }), svg('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, dec(String(+v.toFixed(2)))));
    const y0 = new Date(x0).getUTCFullYear(), y1 = new Date(x1).getUTCFullYear(), every = Math.ceil((y1 - y0 + 1) / Math.max(1, Math.floor((W - L) / 56)));
    for (let y = y0; y <= y1; y += every) { const x = X(y + '-01-01'); if (x >= L && x <= W - 24) s.append(svg('line', { class: 'grid', x1: x, x2: x, y1: H - B, y2: H - B + 5 }), svg('text', { x, y: H - 8, 'text-anchor': 'middle' }, String(y))); }
    const q = pts.map(p => [X(p[0]), Y(p[1])]), cross = svg('line', { class: 'cross', y1: T, y2: H - B, visibility: 'hidden' }), dot = svg('circle', { class: 'dot', r: 6, visibility: 'hidden' });
    s.append(cross, svg('path', { class: 'line', d: q.map((c, i) => (i ? 'L' : 'M') + c.map(n => n.toFixed(1)).join(' ')).join('') }));
    if (q.length <= W / 16) s.append(...q.map(c => svg('circle', { class: 'dot', cx: c[0], cy: c[1], r: 4 })));
    s.append(dot);
    show = i => {
      at = i; const on = i >= 0; tip.hidden = !on; for (const e of [cross, dot]) e.setAttribute('visibility', on ? 'visible' : 'hidden'); if (!on) return;
      const [x, y] = q[i]; cross.setAttribute('x1', x); cross.setAttribute('x2', x); dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      tip.replaceChildren(el('b', { textContent: dec(pts[i][1].toFixed(digits)) }), el('span', { textContent: pts[i][2] || '' }), el('span', { textContent: nice(pts[i][0]) }));
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = (y > H / 2 ? y - tip.offsetHeight - 14 : y + 14) + 'px';
    };
    box.onpointermove = box.onpointerdown = e => { const x = e.clientX - box.getBoundingClientRect().left; show(q.reduce((b, c, i) => Math.abs(c[0] - x) < Math.abs(q[b][0] - x) ? i : b, 0)); };
    box.replaceChildren(s, tip); show(-1);
  };
  box.onpointerleave = box.onblur = () => show?.(-1);
  box.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(pts.length - 1, at < 0 ? pts.length - 1 : at + d))); } };
  sizes.observe(box);
  return el('figure', {}, el('figcaption', { textContent: title }), box);
}
function rangeOf(series) {
  const p = series.flat(); if (!p.length) return null;
  const t = p.map(x => ms(x[0])), v = p.map(x => x[1]), pad = (Math.max(...v) - Math.min(...v)) * 0.12 || 1, a = Math.min(...t), b = Math.max(...t);
  return [a - (a === b ? 15e9 : 0), b + (a === b ? 15e9 : 0), Math.min(...v) - pad, Math.max(...v) + pad];
}
const speaksOf = r => (r.tours || []).filter(t => t.speaks != null).map(t => [t.date, t.speaks, t.name]), ratingsOf = r => r.curve || [];
const signed = v => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + dec(Math.abs(v).toFixed(2));
function motionBars(r, max) {
  if (!r.motions.length) return el('p', { className: 'soft', textContent: tr`No motion type has 5 or more rounds yet.` });
  return el('ul', { className: 'bars' }, ...r.motions.map(m => {
    const i = el('i', { className: m.diff < 0 ? 'neg' : 'pos' }), w = Math.abs(m.diff) / max * 50; i.style.width = w + '%'; i.style.left = (m.diff < 0 ? 50 - w : 50) + '%';
    return el('li', {}, el('span', {}, tr(m.type), el('small', { textContent: ' ' + tr('{0} rounds', m.rounds) })), el('div', { className: 'track', ariaHidden: 'true' }, i), el('b', { textContent: signed(m.diff) }));
  }));
}
function chooseProfile(s) {
  const r = cur.records[s.id], save = v => api('PUT', `/users/${s.id}/directory`, v), done = async () => { await route(); };
  dialog(tr`Find the right profile`, [['value', tr`Name on tabs, or a Debate Directory link`, 'text', '']], async v => { await save(v); await done(); },
    { text: tr`Use this if the record belongs to someone else with the same name, or if tournaments spell the name differently.`, button: tr`Look up` });
  const alt = (id, t, choice) => el('button', { type: 'button', className: 'mini', id, textContent: t, onclick: async () => { try { await save({ choice }); $('dlg').close(); await done(); } catch (e) { $('err').textContent = e.message; } } });
  $('fields').append(el('div', { className: 'acts' }, alt('dir-auto', tr`Use account name`, 'auto'), r.status === 'off' ? null : alt('dir-off', tr`Show no record`, 'off')));
}
function recordCard(s, speaks, ratings, max) {
  const r = cur.records[s.id], can = s.id === me.id || me.role === 'admin', head = el('h2', { textContent: you(s) });
  const change = t => can ? el('button', { className: 'mini', id: 'dir-' + s.id, textContent: t, onclick: () => chooseProfile(s) }) : null;
  const refresh = t => can ? el('button', { className: 'mini', id: 'dir-up-' + s.id, disabled: r.update === 'running', textContent: r.update === 'running' ? tr`Updating\u2026` : t, onclick: e => { e.target.disabled = true; act(() => api('POST', `/users/${s.id}/directory`)).finally(() => e.target.disabled = false); } }) : null;
  const when = r.fetched ? tr`Saved ${new Date(r.fetched).toLocaleString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.` : '';
  const state = () => el('p', { className: 'soft', role: 'status', textContent: r.update === 'failed' ? tr`The last update failed, so this is the older record. ${when}` : when });
  const note = (t, b, again) => el('section', {}, head, el('p', { className: 'soft', textContent: t }), again && r.fetched ? state() : null, el('div', { className: 'acts' }, again ? refresh(again) : null, change(b)));
  if (r.status === 'pending') return note(tr`Looking up this name on Debate Directory. The first time can take a minute.`, tr`Find profile`);
  if (r.status === 'failed') return note(tr`Debate Directory could not be reached. The name was not looked up yet.`, tr`Find profile`, tr`Try again`);
  if (r.status === 'off') return note(tr`No competition record is shown.`, tr`Find profile`);
  if (r.status === 'none') return note(tr`No profile with this name is available on Debate Directory. The site sometimes hides profiles during a tournament.`, tr`Find profile`, tr`Check again`);
  if (r.status === 'many') return el('section', {}, head, el('p', { className: 'soft', textContent: tr`Several people on Debate Directory have this name.` + (can ? ' ' + tr`Choose the right one.` : '') }),
    el('ul', { className: 'people' }, ...r.people.map(p => { const url = /^https:\/\//.test(p.url) ? p.url : '#';
      return el('li', {}, el('div', {}, el('a', { href: url, target: '_blank', rel: 'noopener', textContent: p.name }), el('p', { className: 'soft', textContent: [p.institution, tr('{0} tournaments', p.tournaments), p.last && tr`last seen ${nice(p.last)}`].filter(Boolean).join(', ') })),
        can ? el('button', { className: 'main', textContent: tr`Choose`, onclick: () => act(() => api('PUT', `/users/${s.id}/directory`, { value: url })) }) : null); })), el('div', { className: 'acts' }, change(tr`None of these`)));
  const stat = (l, v) => el('div', {}, el('dt', { textContent: l }), el('dd', { textContent: v ?? '\u2014' })), sp = speaksOf(r), ra = ratingsOf(r);
  return el('section', {}, head,
    el('p', { className: 'soft' }, (r.chosen ? tr`Profile` : tr`Matched by name`) + ': ', el('a', { href: /^https:\/\//.test(r.url) ? r.url : '#', target: '_blank', rel: 'noopener', textContent: r.name }), r.institution ? ', ' + r.institution : ''), state(),
    el('div', { className: 'acts' }, refresh(tr`Update record`), change(tr`Wrong person?`)),
    el('dl', {}, stat(tr`Speaks (last 30)`, r.speaks == null ? null : dec(r.speaks.toFixed(1))), stat(tr`Rating`, r.rating), stat(tr`Peak rating`, r.peak), stat(tr`Points per prelim`, r.points == null ? null : dec(r.points.toFixed(2)))),
    sp.length ? lineChart(tr`Speaker average at each tournament`, sp, speaks, 1) : el('p', { className: 'soft', textContent: tr`No speaker scores published.` }),
    ra.length ? lineChart(tr`Skill rating over time`, ra, ratings, 0) : el('p', { className: 'soft', textContent: tr`Not enough tournaments for a rating history yet.` }),
    el('h3', { textContent: tr`Points by motion type` }), el('p', { className: 'soft', textContent: tr`Points per round above or below what was expected against those opponents, compared with the speaker\u2019s own average.` }), motionBars(r, max),
    el('details', {}, el('summary', { textContent: tr`All ${r.tours.length} tournaments` }), el('table', {}, el('thead', {}, el('tr', {}, ...[tr`Date`, tr`Tournament`, tr`Speaker average`].map(h => el('th', { textContent: h })))),
      el('tbody', {}, ...[...r.tours].reverse().map(t => el('tr', {}, ...[[tr`Date`, nice(t.date)], [tr`Tournament`, t.name], [tr`Speaker average`, t.speaks == null ? '\u2014' : dec(t.speaks.toFixed(1))]].map(([l, textContent]) => { const c = el('td', { textContent }); c.dataset.l = l; return c; })))))));
}
function drawRecords() {
  const sig = JSON.stringify([cur.records, cur.speakers]); if ($('record').sig === sig) return; $('record').sig = sig;
  const open = [...$('record').querySelectorAll('section')].map(s => s.querySelector('details')?.open), focus = document.activeElement?.id, rs = cur.speakers.map(s => cur.records[s.id]), found = rs.filter(r => r.status === 'found');
  const speaks = rangeOf(found.map(speaksOf)), ratings = rangeOf(found.map(ratingsOf)), max = Math.max(0.1, ...found.flatMap(r => r.motions.map(m => Math.abs(m.diff))));
  sizes.disconnect();
  $('record').replaceChildren(...cur.speakers.map(s => recordCard(s, speaks, ratings, max)),
    el('p', { className: 'soft credit' }, tr`Data from` + ' ', el('a', { href: 'https://debatedirectory.com/', target: '_blank', rel: 'noopener', textContent: 'BP Debate Directory' }), found.length ? '. ' + tr`Records are saved here and change only when someone updates them. Names are matched automatically, so check that it is the right person.` : '.'));
  $('record').querySelectorAll('section').forEach((s, i) => { const d = s.querySelector('details'); if (d && open[i]) d.open = true; });
  if (focus?.startsWith('dir-')) $(focus)?.focus();
}

/* ---------- speeches ---------- */
// A speech belongs to its speaker. The Speeches tab groups them by tournament, newest first; a tournament lists its rounds.
// Round, position and outround names are the same in every language, so they are never translated.
const ROUNDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'OF', 'QF', 'SF', 'GF', 'ESLQF', 'ESLSF', 'ESLF', 'EFLSF', 'EFLF', 'NSF', 'NF'];
const POSITIONS = ['PM', 'DPM', 'LO', 'DLO', 'GM', 'GW', 'OM', 'OW'];
const PLACES = { 1: '1st place', 2: '2nd place', 3: '3rd place', 4: '4th place', advanced: 'Advanced', eliminated: 'Eliminated' };
const resultsFor = round => !round ? [] : /^[1-9]$/.test(round) ? ['1', '2', '3', '4'] : ['advanced', 'eliminated']; // any round that is not 1 to 9 is an outround
const roundName = r => /^[1-9]$/.test(r) ? tr`Round ${r}` : r || tr`No round`;
const LANGS = ['en', 'hr', 'bs', 'sr', 'sl', 'mk', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'hi', 'id', 'ja', 'ko', 'zh'];
const langName = c => { try { return new Intl.DisplayNames([Lang.locale()], { type: 'language' }).of(c); } catch { return c; } };
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const talkOpen = new Map(); // full speeches (transcript, notes, comments) that were opened, by id
let talkAt = null; // null: all tournaments; { t: key }: one tournament; { s: id }: one speech
async function refreshTalks(list) { // someone else may have changed an open speech
  for (const s of list) if (talkOpen.has(s.id) && talkOpen.get(s.id).rev !== s.rev) talkOpen.set(s.id, await api('GET', '/speeches/' + s.id));
}
const keyOf = s => s.tournament ? JSON.stringify([s.tournament, s.tdate]) : 'practice';
const speakerOf = s => cur.speakers.find(x => x.id === s.user) || { id: s.user, name: '?' };
const stateOf = s => ({ uploading: tr`Uploading\u2026`, queued: tr`Waiting to be transcribed\u2026`, running: tr`Transcribing\u2026 ${Math.round((s.progress || 0) * 100)}%`, failed: Lang.error(s.error) })[s.status] || '';
const pointsText = p => tr('{0} points', p);
// Tournaments with a date first, newest first; then those without a date, by their newest speech; practice last
function tournaments(list) {
  const groups = new Map();
  for (const s of list) { const k = keyOf(s); if (!groups.has(k)) groups.set(k, { key: k, name: s.tournament, date: s.tdate, speeches: [] }); groups.get(k).speeches.push(s); }
  const rank = g => g.key === 'practice' ? 2 : g.date ? 0 : 1, newest = g => Math.max(...g.speeches.map(s => s.uploaded));
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || newest(b) - newest(a));
}
const groupName = g => g.key === 'practice' ? tr`Practice / no tournament` : g.name;
const roundIndex = r => { const i = ROUNDS.indexOf(r); return i < 0 ? 99 : i; };
const ordered = list => [...list].sort((a, b) => roundIndex(a.round) - roundIndex(b.round) || speakerOf(a).name.localeCompare(speakerOf(b).name) || a.uploaded - b.uploaded);
// One line about a speech: speaker, round, position, result and points, whichever are known
const facts = (s, o = {}) => [o.speaker === false ? null : you(speakerOf(s)), o.round === false || !s.round ? null : roundName(s.round), s.position || null, s.result ? tr(PLACES[s.result]) : null, s.points != null ? pointsText(s.points) : null].filter(Boolean).join(' \u00b7 ');

function drawTalks() {
  const t = cur.talks, box = $('speeches');
  if (!t) return box.replaceChildren(el('p', { className: 'soft', textContent: tr`Loading\u2026` }));
  if (talkAt?.s && !t.speeches.some(s => s.id === talkAt.s)) talkAt = null; // deleted, or its speaker left the team
  if (talkAt?.t && !t.speeches.some(s => keyOf(s) === talkAt.t)) talkAt = null;
  const full = talkAt?.s && talkOpen.get(talkAt.s);
  // Rebuilt only when something changed, so keyboard focus and scrolling stay
  const sig = JSON.stringify([Lang.now(), talkAt, t, full, cur.speakers, me.id]); if (box.sig === sig) return; box.sig = sig;
  const a = document.activeElement, fid = box.contains(a) ? a.id : '';
  if (talkAt?.s) box.replaceChildren(...talkView(t.speeches.find(s => s.id === talkAt.s), full));
  else box.replaceChildren(el('div', { className: 'row' }, el('h2', { textContent: tr`Speeches` })),
    el('p', { className: 'soft', id: 'talk-note', textContent: t.ready ? tr`Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.` : tr`Transcription is not set up on this server yet.` + (me.role === 'admin' ? ' ' + tr`The README explains how.` : '') }),
    ...recent(t.speeches), ...(talkAt?.t ? roundList(t.speeches) : tournamentList(t.speeches)));
  if (fid) $(fid)?.focus();
}
// Quick ways back into self-study: a speaker's own three newest; for coaches and admins, the team's
function recent(list) {
  const own = cur.speakers.some(s => s.id === me.id), mine = (own ? list.filter(s => s.user === me.id) : list).slice().sort((a, b) => b.uploaded - a.uploaded).slice(0, 3);
  if (!mine.length) return [];
  return [el('section', { className: 'recent' }, el('h3', { textContent: own ? tr`Your newest speeches` : tr`Newest speeches` }),
    el('ol', {}, ...mine.map(s => el('li', {}, el('button', { id: 'recent-' + s.id, onclick: () => openTalk(s.id) },
      el('b', { textContent: s.tournament || tr`Practice / no tournament` }), el('span', { textContent: facts(s, { speaker: !own }) }), el('small', { className: s.status === 'failed' ? 'bad' : '', textContent: stateOf(s) || (s.tdate ? nice(s.tdate) : '') }))))))];
}
function tournamentList(list) {
  if (!list.length) return [el('p', { className: 'empty', textContent: tr`No speeches yet. Upload a recording in the Upload speech tab.` })];
  return [el('h3', { className: 'tour-h', textContent: tr`Tournaments` }), el('ul', { className: 'tours' }, ...tournaments(list).map((g, i) => el('li', {}, el('button', { id: 'tour-' + i, onclick: () => { talkAt = { t: g.key }; drawTalks(); $('back-tours')?.focus(); } },
    el('b', { textContent: groupName(g) }), el('span', { textContent: g.key === 'practice' ? '' : g.date ? nice(g.date) : tr`No date` }), el('small', { textContent: tr('{0} speeches', g.speeches.length) })))))];
}
function roundList(list) {
  const g = tournaments(list).find(x => x.key === talkAt.t);
  return [el('button', { className: 'back', id: 'back-tours', textContent: '\u2190 ' + tr`All tournaments`, onclick: () => { talkAt = null; drawTalks(); } }),
    el('h3', { className: 'tour-h', textContent: groupName(g) + (g.date ? ', ' + nice(g.date) : '') }),
    el('ul', { className: 'rounds' }, ...ordered(g.speeches).map(s => el('li', {}, el('button', { id: 'round-' + s.id, onclick: () => openTalk(s.id) },
      el('b', { textContent: roundName(s.round) }), el('span', { textContent: facts(s, { round: false }) }), s.motion ? el('span', { className: 'motion', textContent: s.motion }) : null,
      el('small', { className: s.status === 'failed' ? 'bad' : '', textContent: stateOf(s) })))))];
}
async function openTalk(id) {
  const s = cur.talks.speeches.find(x => x.id === id);
  try { if (s.status === 'done') talkOpen.set(id, await api('GET', '/speeches/' + id)); } catch (e) { return toast(e.message); }
  talkAt = { s: id, back: keyOf(s) }; drawTalks(); scrollTo(0, $('speeches').offsetTop - 20); $('back-talk')?.focus();
}
const reopen = async id => { if (talkOpen.has(id)) talkOpen.set(id, await api('GET', '/speeches/' + id)); await route(); };

// One speech: its details, the two notes, and the transcript with comments beside each paragraph
function talkView(s, full) {
  const g = tournaments(cur.talks.speeches).find(x => x.key === keyOf(s)), title = (s.tournament || tr`Practice / no tournament`) + ', ' + roundName(s.round);
  const pace = s.seconds >= 30 ? ', ' + tr`${Math.round(s.words / s.seconds * 60)} words per minute` : '';
  const copy = async () => { try { await navigator.clipboard.writeText(full.transcript); toast(tr`Transcript copied.`); } catch { toast(tr`Copying is blocked here. Select the text and copy it yourself.`); } };
  const note = (k, label, empty, write, edit) => el('section', { className: 'note-box', id: 'box-' + k },
    el('h3', { textContent: label }), full?.[k] ? el('p', { className: 'note-text', textContent: full[k] }) : el('p', { className: 'soft', textContent: empty }),
    s.may[k] && full ? el('button', { className: 'mini', id: 'note-' + k, textContent: full[k] ? edit : write, onclick: () => dialog(label, [[k, label, 'area', full[k]]], async v => { await api('PATCH', '/speeches/' + s.id, { [k]: v[k] }); await reopen(s.id); }) }) : null);
  return [el('button', { className: 'back', id: 'back-talk', textContent: '\u2190 ' + tr`Back to ${groupName(g)}`, onclick: () => { talkAt = { t: g.key }; drawTalks(); } }),
    el('div', { className: 'talk-head' }, el('h2', { textContent: title }),
      el('p', { className: 'facts', textContent: [you(speakerOf(s)), s.position, s.result ? tr(PLACES[s.result]) : null, s.points != null ? pointsText(s.points) : null, s.tdate ? nice(s.tdate) : null].filter(Boolean).join(' \u00b7 ') }),
      s.motion ? el('p', { className: 'motion', textContent: s.motion }) : null,
      el('p', { className: s.status === 'failed' ? 'bad' : 'soft', textContent: s.status === 'done' ? tr('{0} long, {1} words', clock(s.seconds || 0), s.words) + pace : stateOf(s) }),
      s.status === 'running' ? el('progress', { max: 1, value: s.progress || 0, ariaLabel: tr`Transcription progress` }) : null,
      el('div', { className: 'acts' },
        s.may.details ? el('button', { className: 'mini', id: 't-edit-' + s.id, textContent: tr`Edit details`, onclick: () => editDetails(s) }) : null,
        s.may.owner && full ? el('button', { className: 'mini', id: 't-text-' + s.id, textContent: tr`Edit transcript`, onclick: () => { dialog(tr`Edit transcript`, [['transcript', tr`Transcript`, 'area', full.transcript]], async v => { await api('PATCH', '/speeches/' + s.id, v); await reopen(s.id); }); $('f-transcript').rows = 14; } }) : null,
        full ? el('button', { className: 'mini', id: 't-copy-' + s.id, textContent: tr`Copy`, onclick: copy }) : null,
        s.may.owner ? el('button', { className: 'mini', id: 't-del-' + s.id, textContent: tr`Delete`, onclick: () => confirmDelete(tr`Delete speech?`, tr`"${title}", its transcript and its feedback will be deleted. This cannot be undone.`, async () => { await api('DELETE', '/speeches/' + s.id); talkOpen.delete(s.id); talkAt = { t: g.key }; await route(); }) }) : null)),
    el('div', { className: 'notes-row' }, note('self', tr`Self-study notes`, tr`No self-study notes yet.`, tr`Write notes`, tr`Edit notes`), note('coach', tr`Coach feedback`, tr`No coach feedback yet.`, tr`Write feedback`, tr`Edit feedback`)),
    ...(full ? talkBody(full) : [])];
}
// Comments sit beside their paragraph on wide screens, so the transcript reads straight through. On phones they open under it.
function talkBody(s) {
  const parts = s.transcript.split(/\n{2,}/), at = parts.map(() => []), general = [];
  for (const c of s.notes) { // if the text was corrected, look for the paragraph it was written about
    const fits = i => parts[i]?.startsWith(c.quote), i = c.paragraph === null ? -1 : fits(c.paragraph) ? c.paragraph : parts.findIndex((_, n) => fits(n));
    i < 0 ? general.push(c) : at[i].push(c);
  }
  const save = async fn => { await fn(); await reopen(s.id); };
  const write = n => dialog(n === null ? tr`Comment on the speech` : tr`Comment on this paragraph`, [['text', tr`Comment`, 'area']], v => save(() => api('POST', `/speeches/${s.id}/comments`, { text: v.text, paragraph: n })),
    { button: tr`Add comment`, text: n === null ? '' : '\u201c' + (parts[n].length > 160 ? parts[n].slice(0, 160) + '\u2026' : parts[n]) + '\u201d' });
  const note = c => el('li', {}, el('p', { className: 'by' }, el('strong', { textContent: c.name + (c.user === me.id ? ' ' + tr`(you)` : '') }), ' ' + new Date(c.created).toLocaleDateString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric' })),
    c.paragraph !== null && general.includes(c) ? el('p', { className: 'soft', textContent: tr`About a part that was changed: \u201c${c.quote.slice(0, 120)}\u2026\u201d` }) : null, el('p', { textContent: c.text }),
    c.user === me.id || me.role === 'admin' ? el('div', { className: 'acts' },
      el('button', { className: 'mini', id: 'c-edit-' + c.id, textContent: tr`Edit`, ariaLabel: tr`Edit comment`, onclick: () => dialog(tr`Edit comment`, [['text', tr`Comment`, 'area', c.text]], v => save(() => api('PATCH', '/comments/' + c.id, v))) }),
      el('button', { className: 'mini', id: 'c-del-' + c.id, textContent: tr`Delete`, ariaLabel: tr`Delete comment`, onclick: () => confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, () => save(() => api('DELETE', '/comments/' + c.id))) })) : null);
  const side = n => {
    // On phones: "2 comments" opens them under the paragraph; with none yet, "Comment" writes the first
    const list = at[n], open = el('button', { className: 'mini toggle', id: `c-open-${s.id}-${n}`, textContent: !list.length ? tr`Comment` : list.length === 1 ? tr('1 comment') : tr('{0} comments', list.length) });
    if (list.length) open.ariaExpanded = 'false';
    const aside = el('aside', {}, list.length ? el('ul', { className: 'notes' }, ...list.map(note)) : null, el('button', { className: 'mini', id: `c-add-${s.id}-${n}`, textContent: tr`Comment`, ariaLabel: tr`Comment on paragraph ${n + 1}`, onclick: () => write(n) }));
    open.onclick = () => { if (!list.length) return write(n); const on = !aside.classList.contains('open'); aside.classList.toggle('open', on); open.ariaExpanded = String(on); };
    return [open, aside];
  };
  return [el('h3', { className: 'read-h', textContent: tr`Transcript` }),
    el('div', { className: 'read' }, ...parts.map((p, n) => { const [open, aside] = side(n); return el('div', { className: 'para' + (at[n].length ? ' has' : '') }, el('div', { className: 'txt' }, el('p', { textContent: p }), open), aside); })),
    el('div', { className: 'whole' }, el('h3', { textContent: tr`Feedback on the whole speech` }), general.length ? el('ul', { className: 'notes' }, ...general.map(note)) : el('p', { className: 'soft', textContent: tr`No feedback yet.` }), el('button', { className: 'main', id: 'c-add-' + s.id, textContent: tr`Add feedback`, onclick: () => write(null) }))];
}
// The details form, used for uploading and for editing. The result offers only what fits the round.
function detailRows(s = {}) {
  const pick = (id, label, opts, v) => el('label', {}, label, el('select', { id }, ...opts.map(([value, textContent]) => el('option', { value, textContent, selected: value === (v ?? '') }))));
  const names = [...new Set(cur.talks.speeches.map(x => x.tournament).filter(Boolean))];
  const tour = el('input', { id: 'd-tournament', type: 'text', autocomplete: 'off', value: s.tournament || '' }); tour.setAttribute('list', 'd-tournaments');
  const date = el('input', { id: 'd-tdate', type: 'date', value: s.tdate || '' });
  tour.onchange = () => { // a known tournament brings its date along
    const known = cur.talks.speeches.filter(x => x.tournament === tour.value.trim() && x.tdate).sort((a, b) => a.tdate < b.tdate ? 1 : -1)[0];
    if (known && !date.value) date.value = known.tdate;
  };
  const round = pick('d-round', tr`Round`, [['', '\u2014'], ...ROUNDS.map(r => [r, roundName(r)])], s.round);
  const result = el('select', { id: 'd-result' }), fillResult = v => {
    const r = round.querySelector('select').value, list = resultsFor(r);
    result.replaceChildren(el('option', { value: '', textContent: r ? '\u2014' : tr`Choose the round first.` }), ...list.map(x => el('option', { value: x, textContent: tr(PLACES[x]), selected: x === v })));
    result.disabled = !r;
  };
  fillResult(s.result); round.querySelector('select').onchange = () => fillResult(result.value);
  return [el('label', {}, tr`Tournament`, tour, el('datalist', { id: 'd-tournaments' }, ...names.map(value => el('option', { value })))), el('label', {}, tr`Tournament date`, date),
    el('div', { className: 'pair' }, round, pick('d-position', tr`Position`, [['', '\u2014'], ...POSITIONS.map(p => [p, p])], s.position)),
    el('div', { className: 'pair' }, el('label', {}, tr`Result`, result), el('label', {}, tr`Speaker points`, el('input', { id: 'd-points', type: 'number', min: 50, max: 100, step: 1, inputMode: 'numeric', value: s.points ?? '' }))),
    el('label', {}, tr`Motion`, el('textarea', { id: 'd-motion', rows: 2, value: s.motion || '' }))];
}
const detailValues = () => ({ tournament: $('d-tournament').value, tdate: $('d-tdate').value, round: $('d-round').value, position: $('d-position').value, result: $('d-result').value, points: $('d-points').value, motion: $('d-motion').value });
function editDetails(s) {
  dialog(tr`Edit details`, [], async () => { await api('PATCH', '/speeches/' + s.id, { details: detailValues() }); await reopen(s.id); });
  $('fields').replaceChildren(...detailRows(s)); $('d-tournament').focus();
}

/* ---------- upload: its own tab, built once so what is typed survives refreshes ---------- */
function upShell() {
  const saved = (() => { try { return localStorage.getItem('speech-language') || ''; } catch { return ''; } })();
  const who = cur.speakers.filter(s => s.id === me.id || cur.manage); // speakers upload their own; coaches and admins upload for either
  const form = el('form', { id: 'up-form', noValidate: true },
    el('label', {}, tr`Recording (audio or video, one speech)`, el('input', { id: 'up-file', type: 'file', accept: 'audio/*,video/*' })),
    who.length > 1 ? el('label', {}, tr`Speaker`, el('select', { id: 'up-user' }, ...who.map(s => el('option', { value: s.id, textContent: you(s) })))) : null,
    el('label', {}, tr`Language spoken`, el('select', { id: 'up-lang' }, ...[['', tr`Detect automatically`], ...LANGS.map(c => [c, langName(c)])].map(([value, textContent]) => el('option', { value, textContent, selected: value === saved })))),
    el('h3', { textContent: tr`Details of the speech` }), el('p', { className: 'soft', textContent: tr`All optional. You can add or change them later.` }),
    el('div', { id: 'up-details' }),
    el('label', { id: 'up-self-l' }, tr`Self-study notes`, el('textarea', { id: 'up-self', rows: 3 })),
    el('label', { id: 'up-coach-l' }, tr`Coach feedback`, el('textarea', { id: 'up-coach', rows: 3 })),
    el('p', { id: 'up-err', className: 'bad', role: 'alert' }), el('button', { className: 'main', id: 'up-send', textContent: tr`Upload` }));
  form.onsubmit = e => { e.preventDefault(); upload(); };
  $('upload').replaceChildren(el('h2', { textContent: tr`Upload speech` }), el('p', { className: 'soft', id: 'up-note' }), form);
  const notes = () => { const u = +($('up-user')?.value || me.id); $('up-self-l').hidden = !(u === me.id || me.role === 'admin'); $('up-coach-l').hidden = !cur.manage; };
  $('up-user')?.addEventListener('change', notes); notes();
}
function drawUpload() {
  const t = cur.talks; if (!t) return;
  $('up-note').textContent = t.ready ? tr`Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.` : tr`Transcription is not set up on this server yet.` + (me.role === 'admin' ? ' ' + tr`The README explains how.` : '');
  if (!$('d-tournament')) $('up-details').replaceChildren(...detailRows()); // after the speeches are loaded, for the list of tournaments
  for (const x of $('up-form').elements) if (x.id !== 'd-result') x.disabled = !t.ready; if (!t.ready) $('d-result').disabled = true;
}
async function upload() {
  const team = cur.id, file = $('up-file').files[0], send = $('up-send'), err = $('up-err'), u = $('up-user')?.value;
  err.textContent = '';
  try {
    if (!file) throw new Error(tr`Choose a recording.`);
    if (file.size > 200 * 1024 * 1024) throw new Error(tr`This file is larger than 200 MB. Use an audio file instead of a video.`);
    send.disabled = true;
    const lang = $('up-lang').value; try { localStorage.setItem('speech-language', lang); } catch {}
    const notes = { ...($('up-self-l').hidden ? {} : { self: $('up-self').value }), ...($('up-coach-l').hidden ? {} : { coach: $('up-coach').value }) };
    const { id } = await api('POST', `/teams/${team}/speeches`, { ...detailValues(), ...notes, language: lang, ...(u ? { user: +u } : {}) });
    send.textContent = tr`Uploading\u2026`;
    let r; try { r = await fetch(`/api/speeches/${id}/audio`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file }); } catch {}
    if (!r?.ok) {
      api('DELETE', '/speeches/' + id).catch(() => {});
      throw new Error(r?.status === 413 ? tr`The server refused this file because it is too large.` : Lang.error((await r?.json().catch(() => null))?.error || '') || tr`The upload was interrupted. Try again.`);
    }
    toast(tr`Uploaded. The transcript is usually ready within a few minutes.`);
    if (cur?.id === team) { upShell(); tab = 'speeches'; talkAt = null; await route(); }
  } catch (e) { err.textContent = e.message; }
  finally { send.disabled = false; send.textContent = tr`Upload`; }
}

/* ---------- control panel ---------- */
const ROLES = [['speaker', 'Speaker'], ['coach', 'Coach'], ['admin', 'Admin']];
function adminView({ users, teams: ts }) {
  const cell = (l, ...k) => { const c = el('td', {}, ...k); if (l) c.dataset.l = l; return c; };
  const table = (heads, rows) => el('table', {}, el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { textContent: h })))), el('tbody', {}, ...rows));
  const btn = (label, what, onclick) => el('button', { className: 'mini', textContent: label, ariaLabel: `${label} ${what}`, onclick });
  const coaches = users.filter(u => u.role !== 'speaker').sort((a, b) => (a.role === 'admin') - (b.role === 'admin')), speakers = users.filter(u => u.role === 'speaker');
  const opt = l => [['', tr`Choose…`], ...l.map(u => [u.id, `${u.name} (${u.email})`])];
  // Speakers: typed as an email, or picked from the list as "Name (email)". A whole name that only one speaker has works too.
  const shown = u => `${u.name} (${u.email})`, pick = { suggest: speakers.map(shown) };
  const who = v => { v = v.trim(); const named = speakers.filter(u => u.name.toLowerCase() === v.toLowerCase());
    return speakers.find(u => shown(u) === v)?.email || (named.length === 1 ? named[0].email : v); };
  const adminTeam = t => dialog(t ? tr`Edit team` : tr`Create team`, [['name', tr`Team name`, 'text', t?.name], ['coach', tr`Coach`, opt(coaches), t?.coach.id], ['speaker1', tr`First speaker`, pick, t && shown(t.speakers[0])], ['speaker2', tr`Second speaker`, pick, t && shown(t.speakers[1])]],
    async v => { v = { ...v, speaker1: who(v.speaker1), speaker2: who(v.speaker2) }; await (t ? api('PATCH', '/admin/teams/' + t.id, v) : api('POST', '/admin/teams', v)); await reload(); },
    { text: tr`For each speaker, type their email, or start typing a name and pick it from the list.` });
  const showPassword = (u, pw) => dialog(tr`Temporary password`, [], () => {}, { single: true, button: tr`Done`, text: tr`Email: ${u.email}\nTemporary password: ${pw}\n\nGive these to ${u.name}. The password is shown only once, and they choose their own when they sign in.` });
  const editUser = u => dialog(u ? tr`Edit person` : tr`Add person`, [['name', tr`Full name`, 'text', u?.name], ['email', tr`Email`, 'email', u?.email], ['role', tr`Role`, ROLES.map(([v, l]) => [v, tr(l)]), u?.role || 'speaker']],
    async v => {
      const r = await (u ? api('PATCH', '/admin/users/' + u.id, v) : api('POST', '/admin/users', v));
      if (u?.id === me.id) await boot(); else await reload();
      if (r.password) showPassword(v, r.password);
    });
  const enough = coaches.length && speakers.length > 1;
  $('view').replaceChildren(el('main', { className: 'in panel' }, el('h1', { textContent: tr`Control panel` }),
    el('section', {}, el('div', { className: 'row' }, el('h2', { textContent: tr`Teams` }), el('button', { className: 'main', id: 'add-team', textContent: tr`Create team`, disabled: !enough, onclick: () => adminTeam() })),
      !ts.length ? el('p', { className: 'empty', textContent: enough ? tr`No teams yet. Each team has one coach and two speakers.` : tr`Add a coach and two speakers below, then create a team.` })
        : table([tr`Team`, tr`Coach`, tr`Speakers`, ''], ts.map(t => el('tr', {}, cell('', el('a', { href: '#team-' + t.id, textContent: t.name })), cell(tr`Coach`, t.coach.name), cell(tr`Speakers`, t.speakers.map(s => s.name).join(and())),
          cell('', btn(tr`Edit`, t.name, () => adminTeam(t)), btn(tr`Delete`, t.name, () => confirmDelete(tr`Delete team?`, tr`"${t.name}" and all its skills, debates, materials, speeches and progress will be deleted. The people stay. This cannot be undone.`, async () => { await api('DELETE', '/admin/teams/' + t.id); await reload(); }))))))),
    el('section', {}, el('div', { className: 'row' }, el('h2', { textContent: tr`People` }), el('button', { className: 'main', id: 'add-user', textContent: tr`Add person`, onclick: () => editUser() })),
      el('p', { className: 'soft' }, tr`A copy of the whole database is saved on this server every day. Download one now and then and keep it somewhere else, in case the server is lost. It holds accounts, progress and transcripts, so keep it private.` + ' ',
        el('a', { className: 'mini', id: 'backup', href: '/api/admin/backup', download: '', textContent: tr`Download backup` })),
      config.mail ? el('p', { className: 'soft' }, tr`Email is on.` + ' ', el('button', { className: 'mini', id: 'test-mail', textContent: tr`Send me a test email`, onclick: async e => { e.target.disabled = true; try { await api('POST', '/admin/mail'); toast(tr`Sent to ${me.email}.`); } catch (x) { toast(x.message); } finally { e.target.disabled = false; } } })) : el('p', { className: 'soft', textContent: tr`Email is off, so people cannot reset their own password. The README explains how to turn it on.` }),
      table([tr`Name`, tr`Email`, tr`Role`, tr`Teams`, ''], users.map(u => el('tr', {}, cell('', you(u)), cell(tr`Email`, u.email + (config.mail && !u.verified ? ' ' + tr`(not confirmed)` : '')), cell(tr`Role`, tr(ROLES.find(r => r[0] === u.role)[1])), cell(tr`Teams`, u.teams.join(', ') || tr`None`),
        cell('', btn(tr`Edit`, u.name, () => editUser(u)),
          u.id === me.id ? null : btn(tr`Reset password`, u.name, () => dialog(tr`Reset password?`, [], async () => { const r = await api('POST', `/admin/users/${u.id}/reset`); showPassword(u, r.password); }, { text: u.google ? tr`${u.name} will be signed out and get a new temporary password. Their Google account will be disconnected. They can connect it again with the new password.` : tr`${u.name} will be signed out and get a new temporary password.`, button: tr`Reset password` })),
          u.id === me.id ? null : btn(tr`Delete`, u.name, () => confirmDelete(tr`Delete person?`, tr`The account of ${u.name} and their levels, speeches, comments and completion dates will be deleted. This cannot be undone.`, async () => { await api('DELETE', '/admin/users/' + u.id); await reload(); })))))))));
}
boot();
}
