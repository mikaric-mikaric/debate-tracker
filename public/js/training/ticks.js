// The boxes on a debate, material or motion: one for each speaker, with the day they ticked it. A speaker ticks their own;
// a coach or an admin ticks anyone's. Unticking can be undone from the message that follows.
import { act, el, isGroup, label, refresh, state, toast, today, tr } from '../core.js';

// A group's coach sees each item's boxes folded away, because a group can have 30 students
export const folded = () => isGroup() && state.cur.manage;

// t.id       the start of the boxes' ids
// t.done     the day each speaker ticked it, by speaker id
// t.put      (speaker, day or null) saves it
// t.said     (speaker, whether it is the reader) the message after ticking
// t.on       (day) the text beside a ticked box; t.off beside an empty one
// t.count    (how many, of how many) the line over the folded boxes
// t.opened   a Set that remembers which are unfolded
// t.own      a speaker sees only their own box, and whoever runs the team always sees the folded ones
export function ticks(t) {
  const { speakers, manage } = state.cur,
    shown = t.own && !manage ? speakers.filter(s => s.id === state.me.id) : speakers,
    boxes = shown.map(s => box(t, s));
  if (!folded() && !(t.own && manage)) return boxes;
  const all = el(
    'details',
    { className: 'who-done', open: t.opened.has(t.id) },
    el('summary', { textContent: t.count(speakers.filter(s => t.done[s.id]).length, speakers.length) }),
    el('div', {}, ...boxes),
  );
  all.ontoggle = () => (all.open ? t.opened.add(t.id) : t.opened.delete(t.id));
  return [all];
}
function box(t, s) {
  const date = t.done[s.id],
    mine = s.id === state.me.id,
    input = el('input', {
      type: 'checkbox',
      id: `${t.id}-${s.id}`,
      checked: !!date,
      disabled: !(state.cur.manage || mine),
    });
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
