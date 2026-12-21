import { state, $, and, api, confirmDelete, dialog, el, toast, tr, you } from './core.js';
import { boot, reload } from './main.js';

/* ---------- control panel ---------- */
const ROLES = [
  ['speaker', 'Speaker'],
  ['coach', 'Coach'],
  ['admin', 'Admin'],
];
export function adminView({ users, teams: ts, skills }) {
  const cell = (l, ...k) => {
    const c = el('td', {}, ...k);
    if (l) c.dataset.l = l;
    return c;
  };
  const table = (heads, rows) =>
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { textContent: h })))),
      el('tbody', {}, ...rows),
    );
  const btn = (label, what, onclick) =>
    el('button', {
      className: label === tr`Edit` ? 'mini ed' : 'mini',
      textContent: label,
      ariaLabel: `${label} ${what}`,
      onclick,
    });
  const coaches = users.filter(u => u.role !== 'speaker').sort((a, b) => (a.role === 'admin') - (b.role === 'admin')),
    speakers = users.filter(u => u.role === 'speaker');
  const opt = l => [['', tr`Choose…`], ...l.map(u => [u.id, `${u.name} (${u.email})`])];
  // Speakers: typed as an email, or picked from the list as "Name (email)". A whole name that only one speaker has works too.
  const shown = u => `${u.name} (${u.email})`,
    pick = { suggest: speakers.map(shown) };
  const who = v => {
    v = v.trim();
    const named = speakers.filter(u => u.name.toLowerCase() === v.toLowerCase());
    return speakers.find(u => shown(u) === v)?.email || (named.length === 1 ? named[0].email : v);
  };
  const adminTeam = t =>
    dialog(
      t ? tr`Edit team` : tr`Create team`,
      [
        ['name', tr`Team name`, 'text', t?.name],
        ['coach', tr`Coach`, opt(coaches), t?.coach.id],
        ['speaker1', tr`First speaker`, pick, t && shown(t.speakers[0])],
        ['speaker2', tr`Second speaker`, pick, t && shown(t.speakers[1])],
      ],
      async v => {
        v = { ...v, speaker1: who(v.speaker1), speaker2: who(v.speaker2) };
        await (t ? api('PATCH', '/admin/teams/' + t.id, v) : api('POST', '/admin/teams', v));
        await reload();
      },
      { text: tr`For each speaker, type their email, or start typing a name and pick it from the list.` },
    );
  const showPassword = (u, pw) =>
    dialog(tr`Temporary password`, [], () => {}, {
      single: true,
      button: tr`Done`,
      text: tr`Email: ${u.email}\nTemporary password: ${pw}\n\nGive these to ${u.name}. The password is shown only once, and they choose their own when they sign in.`,
    });
  const editUser = u =>
    dialog(
      u ? tr`Edit person` : tr`Add person`,
      [
        ['name', tr`Full name`, 'text', u?.name],
        ['email', tr`Email`, 'email', u?.email],
        ['role', tr`Role`, ROLES.map(([v, l]) => [v, tr(l)]), u?.role || 'speaker'],
      ],
      async v => {
        const r = await (u ? api('PATCH', '/admin/users/' + u.id, v) : api('POST', '/admin/users', v));
        if (u?.id === state.me.id) await boot();
        else await reload();
        if (r.password) showPassword(v, r.password);
      },
    );
  const enough = coaches.length && speakers.length > 1;
  // Default skills. After a change the panel is drawn again, so the button that was used gets the focus back.
  const again = async (fn, focus) => {
    try {
      await fn();
      await reload();
      $(focus)?.focus();
    } catch (e) {
      toast(e.message);
    }
  };
  const editDefault = d =>
    dialog(d ? tr`Edit default skill` : tr`Add default skill`, [['name', tr`Skill`, 'text', d?.name]], async v => {
      await (d ? api('PATCH', '/admin/skills/' + d.id, v) : api('POST', '/admin/skills', v));
      await reload();
    });
  const move = (d, by, id) => again(() => api('POST', `/admin/skills/${d.id}/move`, { by }), id);
  const defaultsSection = el(
    'section',
    {},
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr`Default skills` }),
      el('button', { className: 'main', id: 'add-default', textContent: tr`Add skill`, onclick: () => editDefault() }),
    ),
    el('p', {
      className: 'soft',
      textContent: tr`Every new team starts with these skills, in this order. Coaches can then change them in their own team. Changing this list does not change teams that already exist.`,
    }),
    !skills.length
      ? el('p', { className: 'empty', textContent: tr`No default skills yet. New teams start without skills.` })
      : table(
          [tr`Skill`, ''],
          skills.map((d, i) =>
            el(
              'tr',
              {},
              cell('', d.name),
              cell(
                '',
                el('button', {
                  className: 'mini arrow up',
                  id: 'dm-up-' + d.id,
                  title: tr`Move up`,
                  ariaLabel: tr`Move up ${d.name}`,
                  disabled: i === 0,
                  onclick: () => move(d, -1, i === 1 ? 'dm-down-' + d.id : 'dm-up-' + d.id),
                }),
                el('button', {
                  className: 'mini arrow down',
                  id: 'dm-down-' + d.id,
                  title: tr`Move down`,
                  ariaLabel: tr`Move down ${d.name}`,
                  disabled: i === skills.length - 1,
                  onclick: () => move(d, 1, i === skills.length - 2 ? 'dm-up-' + d.id : 'dm-down-' + d.id),
                }),
                btn(tr`Edit`, d.name, () => editDefault(d)),
                btn(tr`Delete`, d.name, () =>
                  confirmDelete(
                    tr`Delete default skill?`,
                    tr`"${d.name}" will no longer be added to new teams. Teams that already have it keep it.`,
                    async () => {
                      await api('DELETE', '/admin/skills/' + d.id);
                      await reload();
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
  );
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel' },
      el('h1', { textContent: tr`Control panel` }),
      el(
        'section',
        {},
        el(
          'div',
          { className: 'row' },
          el('h2', { textContent: tr`Teams` }),
          el('button', {
            className: 'main',
            id: 'add-team',
            textContent: tr`Create team`,
            disabled: !enough,
            onclick: () => adminTeam(),
          }),
        ),
        !ts.length
          ? el('p', {
              className: 'empty',
              textContent: enough
                ? tr`No teams yet. Each team has one coach and two speakers.`
                : tr`Add a coach and two speakers below, then create a team.`,
            })
          : table(
              [tr`Team`, tr`Coach`, tr`Speakers`, ''],
              ts.map(t =>
                el(
                  'tr',
                  {},
                  cell('', el('a', { href: '#team-' + t.id, textContent: t.name })),
                  cell(tr`Coach`, t.coach.name),
                  cell(tr`Speakers`, t.speakers.map(s => s.name).join(and())),
                  cell(
                    '',
                    btn(tr`Edit`, t.name, () => adminTeam(t)),
                    btn(tr`Delete`, t.name, () =>
                      confirmDelete(
                        tr`Delete team?`,
                        tr`"${t.name}" and all its skills, debates, materials, speeches and progress will be deleted. The people stay. This cannot be undone.`,
                        async () => {
                          await api('DELETE', '/admin/teams/' + t.id);
                          await reload();
                        },
                      ),
                    ),
                  ),
                ),
              ),
            ),
      ),
      defaultsSection,
      el(
        'section',
        {},
        el(
          'div',
          { className: 'row' },
          el('h2', { textContent: tr`People` }),
          el('button', { className: 'main', id: 'add-user', textContent: tr`Add person`, onclick: () => editUser() }),
        ),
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
        state.config.mail
          ? el(
              'p',
              { className: 'soft' },
              tr`Email is on.` + ' ',
              el('button', {
                className: 'mini',
                id: 'test-mail',
                textContent: tr`Send me a test email`,
                onclick: async e => {
                  e.target.disabled = true;
                  try {
                    await api('POST', '/admin/mail');
                    toast(tr`Sent to ${state.me.email}.`);
                  } catch (x) {
                    toast(x.message);
                  } finally {
                    e.target.disabled = false;
                  }
                },
              }),
            )
          : el('p', {
              className: 'soft',
              textContent: tr`Email is off, so people cannot reset their own password. The README explains how to turn it on.`,
            }),
        table(
          [tr`Name`, tr`Email`, tr`Role`, tr`Teams`, ''],
          users.map(u =>
            el(
              'tr',
              {},
              cell('', you(u)),
              cell(tr`Email`, u.email + (state.config.mail && !u.verified ? ' ' + tr`(not confirmed)` : '')),
              cell(tr`Role`, tr(ROLES.find(r => r[0] === u.role)[1])),
              cell(tr`Teams`, u.teams.join(', ') || tr`None`),
              cell(
                '',
                btn(tr`Edit`, u.name, () => editUser(u)),
                u.id === state.me.id
                  ? null
                  : btn(tr`Reset password`, u.name, () =>
                      dialog(
                        tr`Reset password?`,
                        [],
                        async () => {
                          const r = await api('POST', `/admin/users/${u.id}/reset`);
                          showPassword(u, r.password);
                        },
                        {
                          text: u.google
                            ? tr`${u.name} will be signed out and get a new temporary password. Their Google account will be disconnected. They can connect it again with the new password.`
                            : tr`${u.name} will be signed out and get a new temporary password.`,
                          button: tr`Reset password`,
                        },
                      ),
                    ),
                u.id === state.me.id
                  ? null
                  : btn(tr`Delete`, u.name, () =>
                      confirmDelete(
                        tr`Delete person?`,
                        tr`The account of ${u.name} and their levels, speeches, comments and completion dates will be deleted. This cannot be undone.`,
                        async () => {
                          await api('DELETE', '/admin/users/' + u.id);
                          await reload();
                        },
                      ),
                    ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
