// The form with a speech's details, used when it is uploaded and to change them later. All of them are optional.
import { $, api, dialog, el, field, select, state, tr } from '../core.js';
import { PLACES, roundName } from './names.js';
import { reopen } from './place.js';

const { ROUNDS, POSITIONS, resultsFor, POINTS } = Rules;
const NONE = ['', '—'];

export function detailRows(s = {}) {
  const known = state.cur.talks.speeches.filter(x => x.tournament);
  const tournament = el('input', {
      id: 'd-tournament',
      type: 'text',
      autocomplete: 'off',
      value: s.tournament || '',
    }),
    date = el('input', { id: 'd-tdate', type: 'date', value: s.tdate || '' });
  tournament.setAttribute('list', 'd-tournaments');
  tournament.onchange = () => {
    // a known tournament brings its newest date along
    const dates = known.filter(x => x.tournament === tournament.value.trim() && x.tdate).map(x => x.tdate);
    if (dates.length && !date.value) date.value = dates.sort().at(-1);
  };

  const round = select({ id: 'd-round' }, [NONE, ...ROUNDS.map(r => [r, roundName(r)])], s.round),
    position = select({ id: 'd-position' }, [NONE, ...POSITIONS.map(p => [p, p])], s.position),
    result = el('select', { id: 'd-result' });
  // The results on offer are the ones that fit the round
  const offerResults = chosen => {
    result.replaceChildren(
      el('option', { value: '', textContent: round.value ? '—' : tr`Choose the round first.` }),
      ...resultsFor(round.value).map(r =>
        el('option', { value: r, textContent: tr(PLACES[r]), selected: r === chosen }),
      ),
    );
    result.disabled = !round.value;
  };
  offerResults(s.result);
  round.onchange = () => offerResults(result.value);

  const points = el('input', {
    id: 'd-points',
    type: 'number',
    min: POINTS.min,
    max: POINTS.max,
    step: 1,
    inputMode: 'numeric',
    value: s.points ?? '',
  });
  const names = [...new Set(known.map(x => x.tournament))];
  return [
    el(
      'label',
      {},
      tr`Tournament`,
      tournament,
      el('datalist', { id: 'd-tournaments' }, ...names.map(value => el('option', { value }))),
    ),
    field(tr`Tournament date`, date),
    el('div', { className: 'pair' }, field(tr`Round`, round), field(tr`Position`, position)),
    el('div', { className: 'pair' }, field(tr`Result`, result), field(tr`Speaker points`, points)),
    field(tr`Motion`, el('textarea', { id: 'd-motion', rows: 2, value: s.motion || '' })),
  ];
}
// What was filled in, as the server takes it
export const detailValues = () => ({
  tournament: $('d-tournament').value,
  tdate: $('d-tdate').value,
  round: $('d-round').value,
  position: $('d-position').value,
  result: $('d-result').value,
  points: $('d-points').value,
  motion: $('d-motion').value,
});

export function editDetails(s) {
  dialog(tr`Edit details`, [], async () => {
    await api('PATCH', '/speeches/' + s.id, { details: detailValues() });
    await reopen(s.id);
  });
  $('fields').replaceChildren(...detailRows(s));
  $('d-tournament').focus();
}
