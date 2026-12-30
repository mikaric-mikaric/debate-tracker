// The order of the sections on the Training tab, on the control panel. The arrows change the list here; Save asks who
// gets the new order, and then sends it.
import { $, api, dialog, el, refreshTeams, toast, tr } from '../core.js';
import { cell, moveArrows, section, table } from './parts.js';

let draft = null; // the order as the arrows left it, until it is saved
const titles = () => ({
  due: tr`Due next`,
  homework: tr`Speech homework`,
  debates: tr`Debates to watch`,
  materials: tr`Learning materials`,
  skills: tr`Skills`,
});

// saved: the names in public/rules.js, in the order that new teams start with
export function sectionsSection(saved) {
  if (!$('ad-sections')) draft = null; // an order left unsaved is forgotten when the reader leaves the panel
  const list = draft || saved,
    unsaved = list.join() !== saved.join(),
    title = titles();
  const move = i => by => {
    draft = [...list];
    [draft[i], draft[i + by]] = [draft[i + by], draft[i]];
  };
  const save = () =>
    dialog(
      tr`Save the order`,
      [
        [
          'who',
          tr`Who gets this order?`,
          {
            toggle: [
              ['new', tr`Only new teams`],
              ['all', tr`Every team now`],
            ],
          },
        ],
      ],
      async v => {
        await api('PUT', '/admin/sections', { sections: list, everyone: v.who === 'all' });
        draft = null;
        await refreshTeams();
        toast(tr`The order is saved.`);
      },
    );
  return section(
    tr`Training tab order`,
    el('button', { className: 'main', id: 'save-sections', textContent: tr`Save order`, onclick: save }),
    el('p', {
      className: 'soft',
      textContent: tr`The order of the sections on the Training tab of teams and groups. Groups have no Skills.`,
    }),
    unsaved ? el('p', { id: 'sections-unsaved', textContent: tr`This order is not saved yet.` }) : null,
    table(
      [tr`Section`, ''],
      list.map((name, i) => [
        cell('', title[name]),
        cell('', ...moveArrows('sec', name, title[name], i, list.length, move(i))),
      ]),
    ),
  );
}
