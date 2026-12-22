import { state, $, and, api, confirmDelete, dialog, el, toast, tr, you } from './core.js';
import { boot, reload } from './main.js';
import { KINDS, goneWithTeam } from './team.js';

/* ---------- control panel ---------- */
const ROLES = [
  ['speaker', 'Speaker'],
  ['coach', 'Coach'],
  ['admin', 'Admin'],
];
// The names of the tabs, for the tab order
const TAB_NAMES = () => ({
  training: tr`Training`,
  speeches: tr`Speeches`,
  record: tr`Competition record`,
  calendar: tr`Calendar`,
  motions: tr`Motions`,
  timer: tr`Timer`,
  references: tr`References`,
});
export function adminView({ users, teams: ts, skills, tabs = [] }) {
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
  // Speakers: one per line, as an email, as "Name (email)", or as a whole name that only one speaker has.
  // Typing a name in the box under the list and choosing it from the suggestions adds a line.
  const shown = u => `${u.name} (${u.email})`;
  const who = v => {
    v = v.trim();
    const named = speakers.filter(u => u.name.toLowerCase() === v.toLowerCase());
    return speakers.find(u => shown(u) === v)?.email || (named.length === 1 ? named[0].email : v);
  };
  const adminTeam = t => {
    dialog(
      !t ? tr`Create team or group` : t.kind === 'group' ? tr`Edit group` : tr`Edit team`,
      [
        ...(t ? [] : [['kind', tr`Kind`, KINDS(), 'team']]),
        ['name', t?.kind === 'group' ? tr`Group name` : tr`Team name`, 'text', t?.name],
        ['coach', tr`Coach`, opt(coaches), t?.coach.id],
        ['speakers', tr`Speakers, one per line`, 'area', t?.speakers.map(shown).join('\n')],
        ['find', tr`Find a speaker to add`, { suggest: speakers.map(shown) }, ''],
      ],
      async v => {
        const list = v.speakers.split('\n').map(who).filter(Boolean);
        const body = { kind: v.kind, name: v.name, coach: v.coach, speakers: list };
        await (t ? api('PATCH', '/admin/teams/' + t.id, body) : api('POST', '/admin/teams', body));
        await reload();
      },
      {
        text: tr`A team has 1 to 5 speakers, and a group 5 to 30 students. Type each speaker's email on its own line, or find them by name below.`,
      },
    );
    // A speaker chosen from the suggestions goes onto the list, and the box is emptied for the next one
    $('f-find').addEventListener('change', e => {
      const v = e.target.value.trim();
      if (!speakers.some(u => shown(u) === v)) return;
      const box = $('f-speakers'),
        lines = box.value.split('\n').filter(l => l.trim());
      if (!lines.includes(v)) box.value = [...lines, v].join('\n');
      e.target.value = '';
    });
  };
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
  const enough = coaches.length && speakers.length > 0;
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
  const names = TAB_NAMES();
  const moveTab = (i, by, id) =>
    again(async () => {
      const list = [...tabs];
      [list[i], list[i + by]] = [list[i + by], list[i]];
      state.config.tabs = (await api('PUT', '/admin/tabs', { tabs: list })).tabs;
    }, id);
  const tabsSection = el(
    'section',
    {},
    el('h2', { textContent: tr`Tab order` }),
    el('p', {
      className: 'soft',
      textContent: tr`The order of the tabs on every team and group page, for everyone. Upload speech always comes first.`,
    }),
    table(
      [tr`Tab`, ''],
      tabs.map((t, i) =>
        el(
          'tr',
          {},
          cell('', names[t] || t),
          cell(
            '',
            el('button', {
              className: 'mini arrow up',
              id: 'tab-up-' + t,
              title: tr`Move up`,
              ariaLabel: tr`Move up ${names[t]}`,
              disabled: i === 0,
              onclick: () => moveTab(i, -1, i === 1 ? 'tab-down-' + t : 'tab-up-' + t),
            }),
            el('button', {
              className: 'mini arrow down',
              id: 'tab-down-' + t,
              title: tr`Move down`,
              ariaLabel: tr`Move down ${names[t]}`,
              disabled: i === tabs.length - 1,
              onclick: () => moveTab(i, 1, i === tabs.length - 2 ? 'tab-up-' + t : 'tab-down-' + t),
            }),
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
            textContent: tr`Create team or group`,
            disabled: !enough,
            onclick: () => adminTeam(),
          }),
        ),
        !ts.length
          ? el('p', {
              className: 'empty',
              textContent: enough
                ? tr`No teams yet. Each team has one coach and 1 to 5 speakers; each group has one coach and 5 to 30 students.`
                : tr`Add a coach and at least one speaker below, then create a team.`,
            })
          : table(
              [tr`Team`, tr`Coach`, tr`Speakers`, ''],
              ts.map(t =>
                el(
                  'tr',
                  {},
                  cell(
                    '',
                    el('a', { href: '#team-' + t.id, textContent: t.name }),
                    t.kind === 'group' ? ' ' + tr`(group)` : null,
                  ),
                  cell(tr`Coach`, t.coach.name),
                  cell(
                    tr`Speakers`,
                    t.kind === 'group'
                      ? tr('{0} students', t.size)
                      : t.speakers.map(s => s.name).join(t.size > 2 ? ', ' : and()),
                  ),
                  cell(
                    '',
                    btn(tr`Edit`, t.name, () => adminTeam(t)),
                    btn(tr`Delete`, t.name, () =>
                      confirmDelete(
                        t.kind === 'group' ? tr`Delete group?` : tr`Delete team?`,
                        goneWithTeam(t),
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
      tabsSection,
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
