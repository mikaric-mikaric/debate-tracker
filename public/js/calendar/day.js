// What is on the chosen day of the calendar
import { shownTournament } from '../speeches/names.js';
import {
  api,
  confirmDelete,
  deleteButton,
  editButton,
  el,
  inTeam,
  nice,
  pair,
  refresh,
  speakerOf,
  state,
  tr,
  word,
} from '../core.js';
import { editPlan } from './plan.js';
import { dayName, EVENTS, mark, names } from './view.js';

export function dayPart(day, events) {
  if (!day) return [el('p', { className: 'soft', textContent: tr`Choose a day to see what is on it.` })];
  return [
    el('h3', { textContent: dayName(day) }),
    events.length
      ? el('ul', {}, ...events.map(e => el('li', {}, mark(e.kind), el('div', {}, ...describe(e)))))
      : el('p', { className: 'soft', textContent: tr`Nothing on this day.` }),
  ];
}
// What the list says about a due date and about a tick, for each kind of thing
const DUE = {
  debate: () => tr`Debate to watch, due`,
  material: () => tr`Learning material, due`,
  speech: () => tr`Speech homework, due`,
};
const DONE = {
  debate: who => tr`Watched by ${who}`,
  material: who => tr`Completed by ${who}`,
  speech: who => tr`Speech homework done by ${who}`,
};
// A title and a line under it. An event holds what it is about: a tournament, a speech, an item or a level.
function describe(e) {
  if (e.tour) return tournament(e.tour);
  if (e.talk) return lines(tr`Practice speech`, names([e.talk.user]));
  if (e.kind === 'due') return lines(e.item.title, DUE[e.item.kind]());
  if (e.kind === 'done') {
    const speaker = speakerOf(e.item.user),
      who = speaker ? word(speaker) : '';
    return lines(e.item.title, DONE[e.item.kind](who));
  }
  const { skill, user, before, after } = e.level,
    level = n => (n == null ? tr`Not rated` : tr('{0} of 10', n));
  return lines(skill, `${names([user])}: ${level(before)} → ${level(after)}`);
}
const lines = (title, text) => [el('b', { textContent: title }), el('p', { className: 'soft', textContent: text })];

function tournament(t) {
  const facts = [
    names(t.speakers),
    t.end ? `${nice(t.date)} – ${nice(t.end)}` : '',
    t.speeches === 1 ? tr`1 recorded speech` : t.speeches ? tr('{0} recorded speeches', t.speeches) : '',
  ];
  return [
    el('b', { textContent: shownTournament(t.name) }),
    t.also.length ? el('p', { className: 'soft', textContent: tr`Also saved as ${t.also.join(', ')}` }) : null,
    el('p', { textContent: tr(EVENTS[t.kind]) }),
    el('p', { className: 'soft', textContent: facts.filter(Boolean).join(' · ') }),
    t.kind === 'planned' && t.can
      ? el(
          'div',
          { className: 'acts' },
          editButton('plan-e-' + t.plan, t.name, () => editPlan(t)),
          deleteButton('plan-d-' + t.plan, t.name, () => remove(t)),
        )
      : null,
  ];
}
const remove = t =>
  confirmDelete(tr`Delete planned tournament?`, goneFrom(t) + ' ' + tr`This cannot be undone.`, async () => {
    await api('DELETE', '/plans/' + t.plan);
    await refresh();
  });
// Whose calendar it disappears from, said from the reader's side
function goneFrom({ name, speakers }) {
  if (speakers.length === 1 && speakers[0] === state.me.id) return tr`"${name}" will be deleted from your calendar.`;
  if (!inTeam() || !pair()) return tr`"${name}" will be deleted from the calendar of ${names(speakers)}.`;
  if (speakers.length > 1) return tr`"${name}" will be deleted from both your calendars.`;
  return tr`"${name}" will be deleted from your partner's calendar.`;
}
