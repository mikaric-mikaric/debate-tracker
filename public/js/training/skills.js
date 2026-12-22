// The skills on the Training tab: each speaker's level from 1 to 10, with a note. Speakers set their own.
import {
  $,
  act,
  api,
  confirmDelete,
  dialog,
  el,
  iconButton,
  isGroup,
  label,
  refresh,
  state,
  teamField,
  tr,
  updateRows,
  withTeams,
} from '../core.js';
import { markdownNote } from '../markdown/draw.js';
import { noteField } from '../markdown/editor.js';
import { editIcons } from './icons.js';
import { size } from './lists.js';

const { min, max } = Rules.LEVEL;
const LEVELS = Array.from({ length: max - min + 1 }, (_, i) => min + i);

// A black panel of its own under the lists. A team of three or more shows each skill's speakers one under another.
export function skillsPanel() {
  const many = size() > 2 ? 'many' : size() === 1 ? 'one' : '';
  return el(
    'div',
    { className: 'in bench-in' },
    isGroup()
      ? el('div', { id: 'bench', hidden: true })
      : el(
          'div',
          { id: 'bench', className: many },
          el(
            'div',
            { id: 'heads' },
            el('h3', { textContent: tr`Skills` }),
            ...state.cur.speakers.map(s => el('h3', { className: 'sp', textContent: label(s) })),
          ),
          el('ul', { id: 'skills' }),
          state.cur.manage
            ? el('button', {
                className: 'main',
                id: 'add-skill',
                textContent: tr`Add skill`,
                onclick: () => editSkill(),
              })
            : null,
        ),
  );
}
export function drawSkills() {
  if (isGroup()) return;
  updateRows(
    $('skills'),
    state.cur.skills,
    row,
    state.cur.manage
      ? tr`No skills yet. Add one so the speakers can set their levels.`
      : tr`No skills yet. Your coach adds them.`,
  );
}

const row = skill =>
  el(
    'li',
    {},
    el(
      'div',
      { className: 'title-row' },
      el('b', { textContent: skill.name }),
      editIcons(
        's' + skill.id,
        skill.name,
        () => editSkill(skill),
        () => remove(skill),
      ),
    ),
    ...state.cur.speakers.map(s => level(skill, s)),
  );
// One speaker's level and note
function level(skill, s) {
  const mine = s.id === state.me.id,
    can = mine || state.me.role === 'admin',
    now = skill.levels[s.id] || { level: null, note: '' };
  const save = values => api('PUT', `/skills/${skill.id}/levels/${s.id}`, { ...now, ...values });
  const editNote = () =>
    dialog(
      mine ? tr`${skill.name}: your note` : tr`${skill.name}: note for ${s.name}`,
      [['note', tr`Note`, noteField(tr`Note`, 8), now.note]],
      async v => {
        await save(v);
        await refresh();
      },
    );
  const noteName = now.note
    ? tr`Edit note on ${skill.name} for ${s.name}`
    : tr`Add note on ${skill.name} for ${s.name}`;
  // Pressing the level that is set clears it
  const step = i => {
    const className = i <= now.level ? 'on' : '';
    if (!can) return el('i', { className });
    return el('button', {
      id: `l${skill.id}-${s.id}-${i}`,
      className,
      ariaLabel: tr('{0}: {1} of 10', s.name, i),
      ariaPressed: String(i === now.level),
      onclick: () => act(() => save({ level: i === now.level ? null : i })),
    });
  };
  return el(
    'div',
    { className: 'lv' },
    // The speaker's name, with a small note icon after it for whoever may write the note
    el(
      'p',
      { className: 'lv-top' },
      el('span', { className: 'name', textContent: label(s) }),
      can ? iconButton('ic ic-note' + (now.note ? ' has' : ''), `n${skill.id}-${s.id}`, noteName, editNote) : null,
    ),
    el(
      'div',
      { className: 'seg', role: 'group', ariaLabel: tr`${s.name}, level` },
      ...LEVELS.map(step),
      el('span', { textContent: now.level ? tr('{0} of 10', now.level) : tr`Not rated` }),
    ),
    now.note ? markdownNote(now.note, 'lv-note') : null,
  );
}

const editSkill = skill =>
  dialog(
    skill ? tr`Edit skill` : tr`Add skill`,
    [['name', tr`Skill`, 'text', skill?.name], ...(skill ? [] : teamField(true))],
    async v => {
      await (skill ? api('PATCH', '/skills/' + skill.id, v) : api('POST', '/skills', withTeams(v)));
      await refresh();
    },
  );
const remove = skill =>
  confirmDelete(
    tr`Delete skill?`,
    size() === 2
      ? tr`"${skill.name}" and both speakers' levels and notes for it will be deleted. This cannot be undone.`
      : tr`"${skill.name}" and the levels and notes for it will be deleted. This cannot be undone.`,
    async () => {
      await api('DELETE', '/skills/' + skill.id);
      await refresh();
    },
  );
