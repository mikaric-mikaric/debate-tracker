// Motions from the team's own bank: the coach adds, imports, changes and deletes them
import {
  $,
  api,
  confirmDelete,
  deleteButton,
  dialog,
  editButton,
  el,
  refresh,
  state,
  teamField,
  toast,
  tr,
  withTeams,
} from '../core.js';
import { categoryChoices, categoryName, formatChoices, formatName, levelChoices, levelName } from './names.js';
import { anyOf, matches, view } from './view.js';

const chosen = () =>
  state.cur.motions.filter(
    m =>
      (!view.category || m.category === view.category) &&
      (!view.level || m.level === view.level) &&
      (!view.format || m.format === view.format) &&
      matches(m.text, m.info, m.source),
  );

export const bank = {
  title: () => (state.cur.manage ? tr`Team bank` : tr`From your coach`),
  intro: () =>
    state.cur.manage
      ? tr`Motions for practice, with their info slides. Everyone here sees them, and each pupil marks the ones they practised.`
      : tr`Motions from your coach. Pick one at random, prepare it against the clock, then mark it as practised.`,
  filters: () => [
    { id: 'm-cat', key: 'category', name: tr`Category`, all: tr`All categories`, choices: categoryChoices() },
    { id: 'm-level', key: 'level', name: tr`Level`, all: tr`All levels`, choices: levelChoices() },
    { id: 'm-format', key: 'format', name: tr`Format`, all: tr`All formats`, choices: formatChoices() },
  ],
  // The motions come with the tab, so there is nothing more to load
  load: () => {},
  list() {
    const list = chosen();
    return {
      motions: list.slice(0, view.limit),
      total: list.length,
      of: state.cur.motions.length,
      more: list.length > view.limit,
    };
  },
  empty: () =>
    state.cur.manage
      ? tr`No motions yet. Add them one by one, or import a list.`
      : tr`No motions yet. Your coach adds them.`,
  about: m =>
    [categoryName(m.category), levelName(m.level), formatName(m.format), m.source].filter(Boolean).join(' · '),
  mark: (m, speaker, date) => api('PUT', `/motions/${m.id}/practised/${speaker}`, { date }),
  // weak: the reader's weak motion types, for a tough motion
  pick: (weak, shown) => {
    const list = weak ? chosen().filter(m => weak.categories.includes(m.category)) : chosen();
    return anyOf(list, shown);
  },
  find: id => state.cur.motions.find(m => m.id === id),

  /* ---------- for the coach ---------- */
  tools: () =>
    state.cur.manage
      ? el(
          'div',
          { className: 'm-add' },
          el('button', { className: 'main', id: 'add-motion', textContent: tr`Add motion`, onclick: () => edit() }),
          el('button', { className: 'mini', id: 'import-motions', textContent: tr`Import`, onclick: importMany }),
        )
      : null,
  buttons: m =>
    state.cur.manage
      ? [editButton('me-' + m.id, m.text, () => edit(m)), deleteButton('mx-' + m.id, m.text, () => remove(m))]
      : [],
};

const detailFields = m => [
  ['category', tr`Category`, categoryChoices(), m?.category || 'other'],
  ['level', tr`Level`, levelChoices(), m?.level || 'open'],
  ['format', tr`Format`, formatChoices(), m?.format || 'any'],
  ['source', tr`Source, such as a tournament and round (optional)`, 'text', m?.source],
];
const edit = m =>
  dialog(
    m ? tr`Edit motion` : tr`Add motion`,
    [
      ['text', tr`Motion`, 'area', m?.text],
      ['info', tr`Info slide (optional)`, 'area', m?.info],
      ...detailFields(m),
      ...(m ? [] : teamField()),
    ],
    async v => {
      await (m ? api('PATCH', '/motions/' + m.id, v) : api('POST', '/motions', withTeams(v)));
      await refresh();
    },
  );
const remove = m =>
  confirmDelete(
    tr`Delete motion?`,
    tr`"${m.text}" and its practised marks will be deleted. This cannot be undone.`,
    async () => {
      await api('DELETE', '/motions/' + m.id);
      await refresh();
    },
  );
function importMany() {
  dialog(
    tr`Import motions`,
    [['lines', tr`Motions, one per line`, 'area'], ...detailFields(), ...teamField()],
    async v => {
      const { added, skipped } = await api('POST', '/motions/import', withTeams(v));
      await refresh();
      toast(skipped ? tr`${added} added, ${skipped} skipped as already there.` : tr`${added} added.`);
    },
    {
      text: tr`Paste up to ${Rules.MOTION.import} motions, one per line. They all get the same category, level and format. Empty lines, and motions already in the bank, are skipped.`,
      button: tr`Import`,
    },
  );
  $('f-lines').rows = 10;
}
