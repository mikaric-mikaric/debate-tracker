// Adding the same thing to several teams at once: a box to tick for each team and group that the reader runs
import { el } from './dom.js';
import { state } from './state.js';
import { tr } from './text.js';

// forSkills: groups have no skills, so they are left out
const runs = forSkills => state.teams.filter(t => t.manage && !(forSkills && t.kind === 'group'));
// The boxes, with the open team ticked. null when there is nothing to choose.
export function teamBoxes(forSkills, id) {
  const teams = runs(forSkills);
  if (teams.length < 2) return null;
  return el(
    'fieldset',
    { id },
    el('legend', {
      textContent: teams.some(t => t.kind === 'group') ? tr`Add to these teams and groups` : tr`Add to these teams`,
    }),
    ...teams.map(t => {
      const box = el('input', { type: 'checkbox', value: t.id, checked: t.id === state.cur?.id });
      box.dataset.team = '';
      return el('label', {}, box, t.kind === 'group' ? tr`${t.name} (group)` : t.name);
    }),
  );
}
export const ticked = box => [...box.querySelectorAll('[data-team]:checked')].map(c => +c.value);
// The same as a field of a dialog, when the reader runs more than one. withTeams then adds the chosen teams to what is sent.
export const teamField = forSkills =>
  runs(forSkills).length > 1 ? [['teams', '', forSkills ? 'only-teams' : 'teams']] : [];
export const withTeams = values => ({ ...values, teams: values.teams || [state.cur.id] });
