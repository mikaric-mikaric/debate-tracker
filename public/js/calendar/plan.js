// The dialog that adds or changes a planned tournament. A plan belongs to a speaker: speakers plan their own; a coach or
// an admin chooses the speaker. A ticked box adds it to the other speakers' calendars too.
import { $, api, dialog, el, field, fill, inTeam, isGroup, select, state, today, tr } from '../core.js';
import { monthOf } from './grid.js';
import { goTo, view } from './view.js';

export function editPlan(plan) {
  const day = view.day && view.day >= today() ? view.day : ''; // the chosen day, unless it is over
  const name = el('input', { type: 'text', id: 'p-name', autocomplete: 'off', value: plan?.name || '' }),
    start = el('input', { type: 'date', id: 'p-start', value: plan?.date || day }),
    end = el('input', { type: 'date', id: 'p-end', value: plan?.end || '' });
  const { speakers, manage } = state.cur;
  const speaker =
    !plan && manage && !inTeam()
      ? select(
          { id: 'p-user' },
          speakers.map(s => [s.id, s.name]),
        )
      : null;
  // Not when changing one, not in a group, and not for a speaker on their own
  const others =
    plan || isGroup() || speakers.length < 2 ? null : el('input', { type: 'checkbox', id: 'p-partner', checked: true });

  dialog(plan ? tr`Edit planned tournament` : tr`Add planned tournament`, [], async () => {
    const values = { name: name.value, start: start.value, end: end.value };
    if (plan) await api('PATCH', '/plans/' + plan.plan, values);
    else
      await api('POST', `/teams/${state.cur.id}/plans`, {
        ...values,
        user: speaker ? Number(speaker.value) : state.me.id,
        partner: !!others?.checked,
      });
    await goTo(monthOf(values.start), values.start);
  });
  fill(
    $('fields'),
    field(tr`Tournament`, name),
    el('div', { className: 'pair' }, field(tr`First day`, start), field(tr`Last day (optional)`, end)),
    speaker ? field(tr`Speaker`, speaker) : null,
    others ? el('label', { className: 'tick' }, others, el('span', { textContent: whoElse(speaker) })) : null,
  );
  name.focus();
}
function whoElse(speaker) {
  if (state.cur.speakers.length > 2)
    return speaker ? tr`Also add it for the other speakers` : tr`Also add it to my teammates' calendars`;
  return speaker ? tr`Also add it for the other speaker` : tr`Also add it to my partner's calendar`;
}
