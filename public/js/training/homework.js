// Speech homework on the Training tab: give a speech on this motion, by a date if there is one. A pupil's speech with the
// same motion ticks it; the pupil, the coach and admins can also tick and clear it by hand.
import {
  $,
  api,
  confirmDelete,
  dialog,
  el,
  isGroup,
  nice,
  redraw,
  refresh,
  state,
  today,
  tr,
  updateRows,
  you,
} from '../core.js';
import { uploadFor } from '../speeches/upload.js';
import { editIcons } from './icons.js';
import { allDone, askedOf, byDue, dueText, isLate, view, waiting } from './lists.js';
import { ticks, whoTicks } from './ticks.js';

const day = ms => new Date(ms).toLocaleDateString('sv'); // YYYY-MM-DD here
// The homework as the other parts of the tab read it: done holds the day for each pupil who did it
export const homework = () =>
  (state.cur.homework || []).map(h => ({
    ...h,
    title: h.motion,
    done: {
      ...Object.fromEntries(Object.entries(h.spoken).map(([user, at]) => [user, day(at)])),
      ...h.done,
    },
  }));

export const homeworkPart = () =>
  el(
    'section',
    { id: 'homework' },
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr`Speech homework` }),
      state.cur.manage
        ? el('button', { className: 'main', id: 'add-homework', textContent: tr`Add homework`, onclick: () => edit() })
        : null,
    ),
    el('ul', { id: 'list-homework' }),
  );

export function drawHomework() {
  updateRows(
    $('list-homework'),
    byDue(homework()).map(h => ({ ...h, today: today() })),
    row,
    state.cur.manage
      ? tr`No speech homework yet. Set a motion and choose who gives a speech on it.`
      : tr`No speech homework yet. Your coach adds it.`,
  );
}

function row(h) {
  const asked = askedOf(h),
    mine = whoTicks().filter(s => h.pupils.includes(s.id)),
    [next] = waiting(h); // a speaker: themselves; a coach: the first pupil who still has to give the speech
  return el(
    'li',
    { className: asked.length && allDone(h) ? 'done' : '' },
    el('b', { textContent: h.motion }),
    editIcons(
      'h' + h.id,
      h.motion,
      () => edit(h),
      () => remove(h),
    ),
    h.comment ? el('p', { className: 'note', textContent: h.comment }) : null,
    h.due ? el('p', { className: isLate(h) ? 'due late' : 'due', textContent: dueText(h) }) : null,
    // A pupil who only sees a partner's homework
    mine.length || state.cur.manage
      ? null
      : el('p', { className: 'soft', textContent: tr`For ${asked.map(you).join(', ')}` }),
    next
      ? el('button', {
          className: 'mini upload-it',
          id: 'wu' + h.id,
          textContent: tr`Upload speech`,
          ariaLabel: tr`Upload a speech on ${h.motion}`,
          onclick: () => uploadFor(h.motion, next.id),
        })
      : null,
    ...ticks({
      id: 'w' + h.id,
      done: h.done,
      who: mine,
      put: (s, date) => api('PUT', `/homework/${h.id}/done/${s.id}`, { date }),
      said: (s, own) => (own ? tr`Marked as done for you.` : tr`Marked as done for ${s.name}.`),
      on: date => (h.due && date > h.due ? tr`Done ${nice(date)}, late` : tr`Done ${nice(date)}`),
      off: tr`Not done yet`,
      count: (done, of) => tr`Done by ${done} of ${of}`,
      opened: view.ticks,
    }),
  );
}

const remove = h =>
  confirmDelete(
    tr`Delete homework?`,
    tr`"${h.motion}" and who has done it will be deleted. Speeches stay. This cannot be undone.`,
    async () => {
      await api('DELETE', '/homework/' + h.id);
      await refresh();
    },
  );

// The boxes of who it is for, with one box that ticks them all. value holds the chosen pupils' numbers.
const pupilBoxes = chosen => id => {
  const all = el('input', { type: 'checkbox', id: id + '-all' }),
    boxes = state.cur.speakers.map(s =>
      el('input', { type: 'checkbox', value: s.id, id: `${id}-${s.id}`, checked: chosen.includes(s.id) }),
    ),
    set = el(
      'fieldset',
      { id },
      el('legend', { textContent: isGroup() ? tr`Which students` : tr`Which speakers` }),
      el('label', {}, all, tr`Everyone`),
      ...state.cur.speakers.map((s, i) => el('label', {}, boxes[i], s.name)),
    );
  const read = () => {
    set.value = boxes.filter(b => b.checked).map(b => Number(b.value));
    all.checked = set.value.length === boxes.length;
    all.indeterminate = !all.checked && set.value.length > 0;
  };
  all.onchange = () => {
    for (const b of boxes) b.checked = all.checked;
    read();
  };
  set.onchange = e => e.target !== all && read();
  read();
  return set;
};

function edit(h) {
  dialog(
    h ? tr`Edit homework` : tr`Add homework`,
    [
      ['motion', tr`Motion`, 'area', h?.motion],
      ['comment', tr`Comments (optional)`, 'area', h?.comment],
      ['due', tr`Due date (optional)`, 'date', h?.due],
      ['pupils', '', pupilBoxes(h?.pupils || [])],
    ],
    async v => {
      if (h) await api('PATCH', '/homework/' + h.id, v);
      else await api('POST', `/teams/${state.cur.id}/homework`, v);
      await refresh();
      redraw();
    },
    { text: tr`A speech with the same motion, uploaded or logged after this, marks it as done.` },
  );
}
