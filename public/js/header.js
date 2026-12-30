// The top of the page, for people who are signed in: the menu of teams, their name, the admin's control panel, signing
// out, and the line that asks them to confirm their email
import { $, api, el, state, toast, tr } from './core.js';
import { leave } from './account/signin.js';
import { editTeam } from './team/edit.js';

export function drawHeader() {
  state.again = null; // the page is no longer a sign-in or shared page
  const { me, cur, teams } = state,
    admin = location.hash === '#admin';
  $('nav').hidden = false;
  $('nav').className = '';
  $('brand').removeAttribute('href');
  $('notice').hidden = !state.config.mail || me.verified || !me.email.includes('@');
  $('notice-text').textContent =
    tr`Open the link we sent to ${me.email} to confirm your email.` +
    (me.role === 'speaker' ? ' ' + tr`Coaches can add you to a team after that.` : '');
  // A very long name is cut, so that it does not push the menu onto a second row
  const name = me.name.length > 24 ? me.name.slice(0, 23) + '…' : me.name,
    who = l => `${name} (${Lang.text(l, me.role)})`;
  $('me').title = me.name;
  $('me').textContent = who(Lang.now());
  Lang.reserve($('me'), who);
  $('me').ariaCurrent = location.hash === '#profile' ? 'page' : null;
  $('panel').hidden = me.role !== 'admin';
  $('new-team').hidden = me.role !== 'coach';
  $('pick').hidden = !teams.length;
  const open = admin ? null : cur;
  $('team').replaceChildren(
    ...(open ? [] : [el('option', { value: '', textContent: tr`Open a team` })]),
    ...teams.map(t =>
      el('option', { value: t.id, textContent: t.fresh ? t.name + ' · ' + tr`${t.fresh} new` : t.name }),
    ),
  );
  $('team').value = open ? open.id : '';
}

$('team').onchange = e => {
  if (e.target.value) location.hash = 'team-' + e.target.value;
};
$('new-team').onclick = () => editTeam();
$('notice-send').onclick = async e => {
  e.target.disabled = true;
  try {
    await api('POST', '/me/confirm');
    toast(tr`A new link is on its way to ${state.me.email}. Check your spam folder too.`);
  } catch (x) {
    toast(x.message);
  } finally {
    e.target.disabled = false;
  }
};
$('out').onclick = async () => {
  try {
    await api('POST', '/logout');
    leave();
  } catch (e) {
    toast(e.message);
  }
};
