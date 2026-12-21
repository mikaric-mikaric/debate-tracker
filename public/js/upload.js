// The Upload speech tab, and the form with a speech's details, which is also used to change them later.
// The tab is built once for each team, so what is typed survives the page's refreshes.
import { state, $, api, el, kept, toast, tr, you } from './core.js';
import { route } from './main.js';
import { PLACES, roundName } from './speeches.js';

const { ROUNDS, POSITIONS, resultsFor, LANGUAGES, POINTS, MAX_UPLOAD_MB } = Rules;
const langName = c => {
  try {
    return new Intl.DisplayNames([Lang.locale()], { type: 'language' }).of(c);
  } catch {
    return c;
  }
};
// The details form, used for uploading and for editing. The result offers only what fits the round.
export function detailRows(s = {}) {
  const pick = (id, label, opts, v) =>
    el(
      'label',
      {},
      label,
      el(
        'select',
        { id },
        ...opts.map(([value, textContent]) => el('option', { value, textContent, selected: value === (v ?? '') })),
      ),
    );
  const names = [...new Set(state.cur.talks.speeches.map(x => x.tournament).filter(Boolean))];
  const tour = el('input', { id: 'd-tournament', type: 'text', autocomplete: 'off', value: s.tournament || '' });
  tour.setAttribute('list', 'd-tournaments');
  const date = el('input', { id: 'd-tdate', type: 'date', value: s.tdate || '' });
  tour.onchange = () => {
    // a known tournament brings its date along
    const known = state.cur.talks.speeches
      .filter(x => x.tournament === tour.value.trim() && x.tdate)
      .sort((a, b) => (a.tdate < b.tdate ? 1 : -1))[0];
    if (known && !date.value) date.value = known.tdate;
  };
  const round = pick('d-round', tr`Round`, [['', '\u2014'], ...ROUNDS.map(r => [r, roundName(r)])], s.round);
  const result = el('select', { id: 'd-result' }),
    fillResult = v => {
      const r = round.querySelector('select').value,
        list = resultsFor(r);
      result.replaceChildren(
        el('option', { value: '', textContent: r ? '\u2014' : tr`Choose the round first.` }),
        ...list.map(x => el('option', { value: x, textContent: tr(PLACES[x]), selected: x === v })),
      );
      result.disabled = !r;
    };
  fillResult(s.result);
  round.querySelector('select').onchange = () => fillResult(result.value);
  return [
    el(
      'label',
      {},
      tr`Tournament`,
      tour,
      el('datalist', { id: 'd-tournaments' }, ...names.map(value => el('option', { value }))),
    ),
    el('label', {}, tr`Tournament date`, date),
    el(
      'div',
      { className: 'pair' },
      round,
      pick('d-position', tr`Position`, [['', '\u2014'], ...POSITIONS.map(p => [p, p])], s.position),
    ),
    el(
      'div',
      { className: 'pair' },
      el('label', {}, tr`Result`, result),
      el(
        'label',
        {},
        tr`Speaker points`,
        el('input', {
          id: 'd-points',
          type: 'number',
          min: POINTS.min,
          max: POINTS.max,
          step: 1,
          inputMode: 'numeric',
          value: s.points ?? '',
        }),
      ),
    ),
    el('label', {}, tr`Motion`, el('textarea', { id: 'd-motion', rows: 2, value: s.motion || '' })),
  ];
}
export const detailValues = () => ({
  tournament: $('d-tournament').value,
  tdate: $('d-tdate').value,
  round: $('d-round').value,
  position: $('d-position').value,
  result: $('d-result').value,
  points: $('d-points').value,
  motion: $('d-motion').value,
});
/* ---------- the tab ---------- */
export function upShell() {
  const saved = kept.get('speech-language') || ''; // the language chosen last time
  const who = state.cur.speakers.filter(s => s.id === state.me.id || state.cur.manage); // speakers upload their own; coaches and admins upload for either
  const form = el(
    'form',
    { id: 'up-form', noValidate: true },
    el(
      'label',
      {},
      tr`Recording (audio or video, one speech)`,
      el('input', { id: 'up-file', type: 'file', accept: 'audio/*,video/*' }),
    ),
    who.length > 1
      ? el(
          'label',
          {},
          tr`Speaker`,
          el('select', { id: 'up-user' }, ...who.map(s => el('option', { value: s.id, textContent: you(s) }))),
        )
      : null,
    el(
      'label',
      {},
      tr`Language spoken`,
      el(
        'select',
        { id: 'up-lang' },
        ...[['', tr`Detect automatically`], ...LANGUAGES.map(c => [c, langName(c)])].map(([value, textContent]) =>
          el('option', { value, textContent, selected: value === saved }),
        ),
      ),
    ),
    el('h3', { textContent: tr`Details of the speech` }),
    el('p', { className: 'soft', textContent: tr`All optional. You can add or change them later.` }),
    el('div', { id: 'up-details' }),
    el('label', { id: 'up-self-l' }, tr`Self-study notes`, el('textarea', { id: 'up-self', rows: 3 })),
    el('label', { id: 'up-coach-l' }, tr`Coach feedback`, el('textarea', { id: 'up-coach', rows: 3 })),
    el('p', { id: 'up-err', className: 'bad', role: 'alert' }),
    el('button', { className: 'main', id: 'up-send', textContent: tr`Upload` }),
  );
  form.onsubmit = e => {
    e.preventDefault();
    upload();
  };
  $('upload').replaceChildren(
    el('h2', { textContent: tr`Upload speech` }),
    el('p', { className: 'soft', id: 'up-note' }),
    form,
  );
  const notes = () => {
    const u = +($('up-user')?.value || state.me.id);
    $('up-self-l').hidden = !(u === state.me.id || state.me.role === 'admin');
    $('up-coach-l').hidden = !state.cur.manage;
  };
  $('up-user')?.addEventListener('change', notes);
  notes();
}
export function drawUpload() {
  const t = state.cur.talks;
  if (!t) return;
  $('up-note').textContent = t.ready
    ? tr`Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.`
    : tr`Transcription is not set up on this server yet.` +
      (state.me.role === 'admin' ? ' ' + tr`The README explains how.` : '');
  if (!$('d-tournament')) $('up-details').replaceChildren(...detailRows()); // after the speeches are loaded, for the list of tournaments
  for (const x of $('up-form').elements) if (x.id !== 'd-result') x.disabled = !t.ready;
  if (!t.ready) $('d-result').disabled = true;
}
async function upload() {
  const team = state.cur.id,
    file = $('up-file').files[0],
    send = $('up-send'),
    err = $('up-err'),
    u = $('up-user')?.value;
  err.textContent = '';
  try {
    if (!file) throw new Error(tr`Choose a recording.`);
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
      throw new Error(tr`This file is larger than 200 MB. Use an audio file instead of a video.`);
    send.disabled = true;
    const lang = $('up-lang').value;
    kept.set('speech-language', lang);
    const notes = {
      ...($('up-self-l').hidden ? {} : { self: $('up-self').value }),
      ...($('up-coach-l').hidden ? {} : { coach: $('up-coach').value }),
    };
    const { id } = await api('POST', `/teams/${team}/speeches`, {
      ...detailValues(),
      ...notes,
      language: lang,
      ...(u ? { user: +u } : {}),
    });
    send.textContent = tr`Uploading\u2026`;
    try {
      await api('PUT', `/speeches/${id}/audio`, file);
    } catch (x) {
      api('DELETE', '/speeches/' + id).catch(() => {}); // a speech without its recording would wait for ever
      throw x.status === 413
        ? new Error(tr`The server refused this file because it is too large.`)
        : x.status
          ? x
          : new Error(tr`The upload was interrupted. Try again.`);
    }
    toast(tr`Uploaded. The transcript is usually ready within a few minutes.`);
    if (state.cur?.id === team) {
      upShell();
      state.tab = 'speeches';
      state.talkAt = null;
      await route();
    }
  } catch (e) {
    err.textContent = e.message;
  } finally {
    send.disabled = false;
    send.textContent = tr`Upload`;
  }
}
