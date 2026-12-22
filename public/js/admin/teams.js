// All teams and groups, on the control panel
import { $, api, confirmDelete, dialog, el, listed, refreshTeams, tr } from '../core.js';
import { goneWithTeam, KINDS } from '../team/edit.js';
import { addButton, cell, rowButton, rowEdit, section, table } from './parts.js';

export function teamsSection(teams, users) {
  const enough = users.some(u => u.role !== 'speaker') && users.some(u => u.role === 'speaker');
  return section(
    tr`Teams`,
    addButton('add-team', tr`Create team or group`, () => editTeam(null, users), !enough),
    teams.length
      ? table(
          [tr`Team`, tr`Coach`, tr`Speakers`, ''],
          teams.map(t => row(t, users)),
        )
      : el('p', {
          className: 'empty',
          textContent: enough
            ? tr`No teams yet. Each team has one coach and 1 to 5 speakers; each group has one coach and 5 to 30 students.`
            : tr`Add a coach and at least one speaker below, then create a team.`,
        }),
  );
}
function row(t, users) {
  const group = t.kind === 'group';
  return [
    cell('', el('a', { href: '#team-' + t.id, textContent: t.name }), group ? ' ' + tr`(group)` : null),
    cell(tr`Coach`, t.coach.name),
    cell(tr`Speakers`, group ? tr('{0} students', t.size) : listed(t.speakers.map(s => s.name))),
    cell(
      '',
      rowEdit(t.name, () => editTeam(t, users)),
      rowButton(tr`Delete`, t.name, () =>
        confirmDelete(group ? tr`Delete group?` : tr`Delete team?`, goneWithTeam(t), async () => {
          await api('DELETE', '/admin/teams/' + t.id);
          await refreshTeams();
        }),
      ),
    ),
  ];
}

const shown = person => `${person.name} (${person.email})`;
function editTeam(t, users) {
  const speakers = users.filter(u => u.role === 'speaker'),
    // coaches first, then admins, who can coach too
    coaches = users.filter(u => u.role !== 'speaker').sort((a, b) => (a.role === 'admin') - (b.role === 'admin'));
  // Speakers are written one per line: as an email, as "Name (email)", or as a whole name that only one speaker has
  const emailOf = line => {
    const text = line.trim(),
      named = speakers.filter(u => u.name.toLowerCase() === text.toLowerCase());
    return speakers.find(u => shown(u) === text)?.email || (named.length === 1 ? named[0].email : text);
  };
  dialog(
    !t ? tr`Create team or group` : t.kind === 'group' ? tr`Edit group` : tr`Edit team`,
    [
      ...(t ? [] : [['kind', tr`Kind`, KINDS(), 'team']]),
      ['name', t?.kind === 'group' ? tr`Group name` : tr`Team name`, 'text', t?.name],
      ['coach', tr`Coach`, [['', tr`Choose…`], ...coaches.map(u => [u.id, shown(u)])], t?.coach.id],
      ['speakers', tr`Speakers, one per line`, 'area', t?.speakers.map(shown).join('\n')],
      ['find', tr`Find a speaker to add`, { suggest: speakers.map(shown) }],
    ],
    async ({ kind, name, coach, speakers }) => {
      const body = { kind, name, coach, speakers: speakers.split('\n').map(emailOf).filter(Boolean) };
      await (t ? api('PATCH', '/admin/teams/' + t.id, body) : api('POST', '/admin/teams', body));
      await refreshTeams();
    },
    {
      text: tr`A team has 1 to 5 speakers, and a group 5 to 30 students. Type each speaker's email on its own line, or find them by name below.`,
    },
  );
  // A speaker chosen from the suggestions goes onto the list, and the box is emptied for the next one
  $('f-find').addEventListener('change', e => {
    const chosen = e.target.value.trim(),
      box = $('f-speakers'),
      lines = box.value.split('\n').filter(line => line.trim());
    if (!speakers.some(u => shown(u) === chosen)) return;
    if (!lines.includes(chosen)) box.value = [...lines, chosen].join('\n');
    e.target.value = '';
  });
}
