// Deleting one's own account: a dialog that asks for the password, and whose Delete button only works after 5 seconds
import { $, api, dialog, el, state, tr } from '../core.js';
import { leave } from './signin.js';

const WAIT = 5; // seconds, so there is time to think again

export function deletePart() {
  const coach = state.me.role !== 'speaker';
  return [
    el('p', {
      className: 'soft',
      textContent: coach
        ? tr`Deletes your account and the teams and groups you coach, for good.`
        : tr`Deletes your account and everything in it, for good.`,
    }),
    el('button', {
      className: 'mini danger',
      id: 'pf-delete',
      textContent: tr`Delete account`,
      onclick: () => ask(coach),
    }),
  ];
}
function ask(coach) {
  // An account that only uses Google has no password, so it types its email instead
  const proof = state.me.hasPassword
    ? ['password', tr`Your password`, 'password']
    : ['email', tr`Your email address`, 'email'];
  dialog(
    tr`Delete your account?`,
    [proof],
    async v => {
      await api('DELETE', '/me', v);
      leave(tr`Your account was deleted.`);
    },
    {
      button: tr`Delete account`,
      text: coach
        ? tr`This cannot be undone. Your account goes, with your speeches, notes and comments, and every team and group you coach, with its debates, materials, files and motions. Your pupils keep their own speeches and records.`
        : tr`This cannot be undone. Your account goes, with your speeches, notes, comments, completed work, skill levels, planned tournaments and records. You leave your teams; a team with nobody left in it is deleted.`,
    },
  );
  countDown(WAIT);
}
function countDown(left) {
  if (!$('dlg').open || $('dt').textContent !== tr`Delete your account?`) return; // closed, or another dialog
  $('save').disabled = left > 0;
  $('save').textContent = left > 0 ? tr`Delete account (${left})` : tr`Delete account`;
  if (left > 0) setTimeout(() => countDown(left - 1), 1000);
}
