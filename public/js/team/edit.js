// Creating, changing and deleting a team or group, for coaches. Admins do that on the control panel.
import { api, confirmDelete, dialog, refresh, state, tr } from '../core.js';

export const KINDS = () => [
  ['team', tr`Team: 1 to 5 speakers, with skills`],
  ['group', tr`Group: 5 to 30 students, without skills`],
];

// Without t, it creates one; the kind is chosen then and stays
export const editTeam = t =>
  dialog(
    !t ? tr`Create team or group` : t.kind === 'group' ? tr`Edit group` : tr`Edit team`,
    [
      ...(t ? [] : [['kind', tr`Kind`, KINDS(), 'team']]),
      ['name', t?.kind === 'group' ? tr`Group name` : tr`Team name`, 'text', t?.name],
      ['emails', tr`Pupils' emails, one per line`, 'area', t?.speakers.map(s => s.email).join('\n')],
    ],
    async v => {
      const body = { ...v, emails: v.emails.split(/[\s,;]+/).filter(Boolean) },
        { id } = await (t ? api('PATCH', '/teams/' + t.id, body) : api('POST', '/teams', body));
      state.teams = (await api('GET', '/me')).teams;
      state.cur = null;
      history.replaceState(null, '', '#team-' + id);
      await refresh();
    },
    {
      text: t
        ? tr`If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.`
        : tr`Each pupil needs a speaker account first. A team has 1 to 5 speakers, for formats from Lincoln-Douglas to World Schools. A group has 5 to 30 students who all get the same debates, materials and reference files.`,
    },
  );
export const deleteTeam = t =>
  confirmDelete(t.kind === 'group' ? tr`Delete group?` : tr`Delete team?`, goneWithTeam(t), async () => {
    await api('DELETE', '/teams/' + t.id);
    state.teams = state.teams.filter(x => x.id !== t.id);
    state.cur = null;
    await refresh();
  });
// Everything that goes with a team or group, so the coach knows what is lost. Speeches belong to their speakers and stay.
export const goneWithTeam = t =>
  t.kind === 'group'
    ? tr`"${t.name}" and all its debates, materials, motions, reference files and progress will be deleted. The students keep their accounts and speeches. This cannot be undone.`
    : tr`"${t.name}" and all its skills, debates, materials, motions, reference files and progress will be deleted. The speakers keep their accounts and speeches. This cannot be undone.`;
