// All people with an account, on the control panel, with the backup and the test email
import { api, confirmDelete, dialog, el, refreshTeams, restart, state, toast, tr, you } from '../core.js';
import { addButton, cell, rowButton, rowEdit, section, table } from './parts.js';

const roles = () => [
  ['speaker', tr`Speaker`],
  ['coach', tr`Coach`],
  ['admin', tr`Admin`],
];

export const peopleSection = users =>
  section(
    tr`People`,
    addButton('add-user', tr`Add person`, () => editPerson()),
    el(
      'p',
      { className: 'soft' },
      tr`A copy of the whole database is saved on this server every day. Download one now and then and keep it somewhere else, in case the server is lost. It holds accounts, progress and transcripts, so keep it private.` +
        ' ',
      el('a', {
        className: 'mini',
        id: 'backup',
        href: '/api/admin/backup',
        download: '',
        textContent: tr`Download backup`,
      }),
    ),
    emailLine(),
    table([tr`Name`, tr`Email`, tr`Role`, tr`Teams`, ''], users.map(row)),
  );
function emailLine() {
  if (!state.config.mail)
    return el('p', {
      className: 'soft',
      textContent: tr`Email is off, so people cannot reset their own password. The README explains how to turn it on.`,
    });
  const test = async e => {
    e.target.disabled = true;
    try {
      await api('POST', '/admin/mail');
      toast(tr`Sent to ${state.me.email}.`);
    } catch (x) {
      toast(x.message);
    } finally {
      e.target.disabled = false;
    }
  };
  return el(
    'p',
    { className: 'soft' },
    tr`Email is on.` + ' ',
    el('button', { className: 'mini', id: 'test-mail', textContent: tr`Send me a test email`, onclick: test }),
  );
}
function row(u) {
  const others = u.id !== state.me.id; // admins delete their own account on their profile
  return [
    cell('', you(u)),
    cell(tr`Email`, u.email + (state.config.mail && !u.verified ? ' ' + tr`(not confirmed)` : '')),
    cell(tr`Role`, roles().find(([role]) => role === u.role)[1]),
    cell(tr`Teams`, u.teams.join(', ') || tr`None`),
    cell(
      '',
      rowEdit(u.name, () => editPerson(u)),
      others ? rowButton(tr`Reset password`, u.name, () => resetPassword(u)) : null,
      others ? rowButton(tr`Delete`, u.name, () => remove(u)) : null,
    ),
  ];
}

const editPerson = u =>
  dialog(
    u ? tr`Edit person` : tr`Add person`,
    [
      ['name', tr`Full name`, 'text', u?.name],
      ['email', tr`Email`, 'email', u?.email],
      ['role', tr`Role`, roles(), u?.role || 'speaker'],
    ],
    async v => {
      const { password } = await (u ? api('PATCH', '/admin/users/' + u.id, v) : api('POST', '/admin/users', v));
      if (u?.id === state.me.id)
        await restart(); // maybe no longer an admin
      else await refreshTeams();
      if (password) showPassword(v, password);
    },
  );
const resetPassword = u =>
  dialog(
    tr`Reset password?`,
    [],
    async () => showPassword(u, (await api('POST', `/admin/users/${u.id}/reset`)).password),
    {
      text: u.google
        ? tr`${u.name} will be signed out and get a new temporary password. Their Google account will be disconnected. They can connect it again with the new password.`
        : tr`${u.name} will be signed out and get a new temporary password.`,
      button: tr`Reset password`,
    },
  );
const showPassword = ({ name, email }, password) =>
  dialog(tr`Temporary password`, [], () => {}, {
    single: true,
    button: tr`Done`,
    text: tr`Email: ${email}\nTemporary password: ${password}\n\nGive these to ${name}. The password is shown only once, and they choose their own when they sign in.`,
  });
const remove = u =>
  confirmDelete(
    tr`Delete person?`,
    tr`The account of ${u.name} and their levels, speeches, comments and completion dates will be deleted. This cannot be undone.`,
    async () => {
      await api('DELETE', '/admin/users/' + u.id);
      await refreshTeams();
    },
  );
