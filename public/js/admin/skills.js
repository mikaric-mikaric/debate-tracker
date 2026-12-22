// Default skills, on the control panel: every new team starts with a copy of them
import { api, confirmDelete, dialog, el, refreshTeams, tr } from '../core.js';
import { addButton, cell, moveArrows, rowButton, rowEdit, section, table } from './parts.js';

export const skillsSection = skills =>
  section(
    tr`Default skills`,
    addButton('add-default', tr`Add skill`, () => edit()),
    el('p', {
      className: 'soft',
      textContent: tr`Every new team starts with these skills, in this order. Coaches can then change them in their own team. Changing this list does not change teams that already exist.`,
    }),
    skills.length
      ? table(
          [tr`Skill`, ''],
          skills.map((skill, i) => [
            cell('', skill.name),
            cell(
              '',
              ...moveArrows('dm', skill.id, skill.name, i, skills.length, by =>
                api('POST', `/admin/skills/${skill.id}/move`, { by }),
              ),
              rowEdit(skill.name, () => edit(skill)),
              rowButton(tr`Delete`, skill.name, () => remove(skill)),
            ),
          ]),
        )
      : el('p', { className: 'empty', textContent: tr`No default skills yet. New teams start without skills.` }),
  );
const edit = skill =>
  dialog(
    skill ? tr`Edit default skill` : tr`Add default skill`,
    [['name', tr`Skill`, 'text', skill?.name]],
    async v => {
      await (skill ? api('PATCH', '/admin/skills/' + skill.id, v) : api('POST', '/admin/skills', v));
      await refreshTeams();
    },
  );
const remove = skill =>
  confirmDelete(
    tr`Delete default skill?`,
    tr`"${skill.name}" will no longer be added to new teams. Teams that already have it keep it.`,
    async () => {
      await api('DELETE', '/admin/skills/' + skill.id);
      await refreshTeams();
    },
  );
