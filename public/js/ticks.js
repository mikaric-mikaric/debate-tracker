// The boxes on a debate, material or motion: one for each speaker, with the day they ticked it. A speaker ticks their own;
// a coach or an admin ticks anyone's. Unticking can be undone from the message that follows.
import { state, el, isGroup, label, today, toast, tr } from './core.js';
import { act, route } from './main.js';

// A group's coach sees each item's boxes folded away, because a group can have 30 students
export const folded = () => isGroup() && state.cur.manage;

// o: { id, done (the day for each speaker), put(speaker, day), said(ticked, speaker), on(day), off, count(done, all), opened }
// o.own (the Training tab): a speaker sees only their own box, and the coach always sees the folded summary
export function ticks(o) {
  const fold = folded() || (o.own && state.cur.manage),
    shown = o.own && !state.cur.manage ? state.cur.speakers.filter(s => s.id === state.me.id) : state.cur.speakers;
  const boxes = shown.map(s => {
    const on = o.done[s.id],
      c = el('input', {
        type: 'checkbox',
        id: `${o.id}-${s.id}`,
        checked: !!on,
        disabled: !(state.cur.manage || s.id === state.me.id),
      });
    c.onchange = async () => {
      const want = c.checked;
      try {
        await o.put(s, want ? today() : null);
        await route();
        const mine = s.id === state.me.id;
        toast(want ? o.said(s, mine) : mine ? tr`Cleared for you.` : tr`Cleared for ${s.name}.`, () =>
          act(() => o.put(s, on || null)),
        );
      } catch (e) {
        c.checked = !!on;
        toast(e.message);
      }
    };
    return el(
      'label',
      { className: 'tick' },
      c,
      el('span', { textContent: label(s) }),
      on ? el('time', { dateTime: on, textContent: o.on(on) }) : el('small', { textContent: o.off }),
    );
  });
  if (!fold) return boxes;
  // The coach sees how many are done, and each speaker's box when they unfold the row
  const key = o.id,
    who = el(
      'details',
      { className: 'who-done', open: o.opened.has(key) },
      el('summary', {
        textContent: o.count(state.cur.speakers.filter(s => o.done[s.id]).length, state.cur.speakers.length),
      }),
      el('div', {}, ...boxes),
    );
  who.ontoggle = () => (who.open ? o.opened.add(key) : o.opened.delete(key));
  return [who];
}
