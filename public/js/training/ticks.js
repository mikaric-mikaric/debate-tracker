// The boxes on a debate, material or motion, with the day it was ticked. A speaker sees and ticks only their own. A coach or
// an admin sees one line, such as "Done by 1 of 2", which unfolds to a box for each speaker; they tick anyone's.
// Unticking can be undone from the message that follows.
import { act, el, isGroup, label, refresh, state, toast, today, tr } from '../core.js';

// A group's coach sees lists with a line for each student folded away, because a group can have 30
export const folded = () => isGroup() && state.cur.manage;

// Whose boxes the reader sees: a speaker only their own, a coach or an admin everyone's
export const whoTicks = () => {
  const { speakers, manage } = state.cur;
  return manage ? speakers : speakers.filter(s => s.id === state.me.id);
};

// t.id       the start of the boxes' ids
// t.who      the speakers who get a box; without it, everyone the reader ticks
// t.done     the day each speaker ticked it, by speaker id
// t.put      (speaker, day or null) saves it
// t.said     (speaker, whether it is the reader) the message after ticking
// t.on       (day) the text beside a ticked box; t.off beside an empty one
// t.count    (how many, of how many) the line over the folded boxes
// t.opened   a Set that remembers which are unfolded
export function ticks(t) {
  const speakers = t.who || whoTicks();
  if (!state.cur.manage) return speakers.map(s => box(t, s));
  const all = el(
    'details',
    { className: 'who-done', open: t.opened.has(t.id) },
    el('summary', {
      id: t.id + '-all',
      textContent: t.count(speakers.filter(s => t.done[s.id]).length, speakers.length),
    }),
    el('div', {}, ...speakers.map(s => box(t, s))),
  );
  all.ontoggle = () => (all.open ? t.opened.add(t.id) : t.opened.delete(t.id));
  return [all];
}
function box(t, s) {
  const date = t.done[s.id],
    mine = s.id === state.me.id,
    input = el('input', { type: 'checkbox', id: `${t.id}-${s.id}`, checked: !!date });
  input.onchange = async () => {
    const on = input.checked;
    try {
      await t.put(s, on ? today() : null);
      await refresh();
      toast(on ? t.said(s, mine) : mine ? tr`Cleared for you.` : tr`Cleared for ${s.name}.`, () =>
        act(() => t.put(s, date || null)),
      );
    } catch (e) {
      input.checked = !!date;
      toast(e.message);
    }
  };
  return el(
    'label',
    { className: 'tick' },
    input,
    el('span', { textContent: label(s) }),
    date ? el('time', { dateTime: date, textContent: t.on(date) }) : el('small', { textContent: t.off }),
  );
}
