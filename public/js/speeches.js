import { state, $, api, confirmDelete, dialog, el, nice, toast, tr, you } from './core.js';
import { route } from './main.js';

/* ---------- speeches ---------- */
// A speech belongs to its speaker. The Speeches tab groups them by tournament, newest first; a tournament lists its rounds.
// Round, position and outround names are the same in every language, so they are never translated.
const ROUNDS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'OF',
  'QF',
  'SF',
  'GF',
  'ESLQF',
  'ESLSF',
  'ESLF',
  'EFLSF',
  'EFLF',
  'NSF',
  'NF',
];
const POSITIONS = ['PM', 'DPM', 'LO', 'DLO', 'GM', 'GW', 'OM', 'OW'];
const PLACES = {
  1: '1st place',
  2: '2nd place',
  3: '3rd place',
  4: '4th place',
  advanced: 'Advanced',
  eliminated: 'Eliminated',
};
const resultsFor = round => (!round ? [] : /^[1-9]$/.test(round) ? ['1', '2', '3', '4'] : ['advanced', 'eliminated']); // any round that is not 1 to 9 is an outround
const roundName = r => (/^[1-9]$/.test(r) ? tr`Round ${r}` : r || tr`No round`);
const LANGS = [
  'en',
  'hr',
  'bs',
  'sr',
  'sl',
  'mk',
  'de',
  'fr',
  'es',
  'it',
  'pt',
  'nl',
  'pl',
  'cs',
  'sk',
  'hu',
  'ro',
  'bg',
  'el',
  'tr',
  'ru',
  'uk',
  'ar',
  'he',
  'hi',
  'id',
  'ja',
  'ko',
  'zh',
];
const langName = c => {
  try {
    return new Intl.DisplayNames([Lang.locale()], { type: 'language' }).of(c);
  } catch {
    return c;
  }
};
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const talkOpen = new Map(); // full speeches (transcript, notes, comments) that were opened, by id // null: all tournaments; { t: key }: one tournament; { s: id }: one speech
export async function refreshTalks(list) {
  // someone else may have changed an open speech
  for (const s of list)
    if (talkOpen.has(s.id) && talkOpen.get(s.id).rev !== s.rev)
      talkOpen.set(s.id, await api('GET', '/speeches/' + s.id));
}
const keyOf = s => (s.tournament ? JSON.stringify([s.tournament, s.tdate]) : 'practice');
const speakerOf = s => state.cur.speakers.find(x => x.id === s.user) || { id: s.user, name: '?' };
const stateOf = s =>
  ({
    uploading: tr`Uploading\u2026`,
    queued: tr`Waiting to be transcribed\u2026`,
    running: tr`Transcribing\u2026 ${Math.round((s.progress || 0) * 100)}%`,
    failed: Lang.error(s.error),
  })[s.status] || '';
const pointsText = p => tr('{0} points', p);
// Tournaments with a date first, newest first; then those without a date, by their newest speech; practice last
function tournaments(list) {
  const groups = new Map();
  for (const s of list) {
    const k = keyOf(s);
    if (!groups.has(k)) groups.set(k, { key: k, name: s.tournament, date: s.tdate, speeches: [] });
    groups.get(k).speeches.push(s);
  }
  const rank = g => (g.key === 'practice' ? 2 : g.date ? 0 : 1),
    newest = g => Math.max(...g.speeches.map(s => s.uploaded));
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || newest(b) - newest(a),
  );
}
const groupName = g => (g.key === 'practice' ? tr`Practice / no tournament` : g.name);
const roundIndex = r => {
  const i = ROUNDS.indexOf(r);
  return i < 0 ? 99 : i;
};
const ordered = list =>
  [...list].sort(
    (a, b) =>
      roundIndex(a.round) - roundIndex(b.round) ||
      speakerOf(a).name.localeCompare(speakerOf(b).name) ||
      a.uploaded - b.uploaded,
  );
// One line about a speech: speaker, round, position, result and points, whichever are known
const facts = (s, o = {}) =>
  [
    o.speaker === false ? null : you(speakerOf(s)),
    o.round === false || !s.round ? null : roundName(s.round),
    s.position || null,
    s.result ? tr(PLACES[s.result]) : null,
    s.points != null ? pointsText(s.points) : null,
  ]
    .filter(Boolean)
    .join(' \u00b7 ');

export function drawTalks() {
  const t = state.cur.talks,
    box = $('speeches');
  if (!t) return box.replaceChildren(el('p', { className: 'soft', textContent: tr`Loading\u2026` }));
  if (state.talkAt?.s && !t.speeches.some(s => s.id === state.talkAt.s)) state.talkAt = null; // deleted, or its speaker left the team
  if (state.talkAt?.t && !t.speeches.some(s => keyOf(s) === state.talkAt.t)) state.talkAt = null;
  const full = state.talkAt?.s && talkOpen.get(state.talkAt.s);
  // Rebuilt only when something changed, so keyboard focus and scrolling stay
  const sig = JSON.stringify([Lang.now(), state.talkAt, t, full, state.cur.speakers, state.me.id]);
  if (box.sig === sig) return;
  box.sig = sig;
  const a = document.activeElement,
    fid = box.contains(a) ? a.id : '';
  if (state.talkAt?.s)
    box.replaceChildren(
      ...talkView(
        t.speeches.find(s => s.id === state.talkAt.s),
        full,
      ),
    );
  else
    box.replaceChildren(
      el('div', { className: 'row' }, el('h2', { textContent: tr`Speeches` })),
      el('p', {
        className: 'soft',
        id: 'talk-note',
        textContent: t.ready
          ? tr`Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.`
          : tr`Transcription is not set up on this server yet.` +
            (state.me.role === 'admin' ? ' ' + tr`The README explains how.` : ''),
      }),
      ...recent(t.speeches),
      ...(state.talkAt?.t ? roundList(t.speeches) : tournamentList(t.speeches)),
    );
  if (fid) $(fid)?.focus();
}
// Quick ways back into self-study: a speaker's own three newest; for coaches and admins, the team's
function recent(list) {
  const own = state.cur.speakers.some(s => s.id === state.me.id),
    mine = (own ? list.filter(s => s.user === state.me.id) : list)
      .slice()
      .sort((a, b) => b.uploaded - a.uploaded)
      .slice(0, 3);
  if (!mine.length) return [];
  return [
    el(
      'section',
      { className: 'recent' },
      el('h3', { textContent: own ? tr`Your newest speeches` : tr`Newest speeches` }),
      el(
        'ol',
        {},
        ...mine.map(s =>
          el(
            'li',
            {},
            el(
              'button',
              { id: 'recent-' + s.id, onclick: () => openTalk(s.id) },
              el('b', { textContent: s.tournament || tr`Practice / no tournament` }),
              el('span', { textContent: facts(s, { speaker: !own }) }),
              el('small', {
                className: s.status === 'failed' ? 'bad' : '',
                textContent: stateOf(s) || (s.tdate ? nice(s.tdate) : ''),
              }),
            ),
          ),
        ),
      ),
    ),
  ];
}
function tournamentList(list) {
  if (!list.length)
    return [
      el('p', { className: 'empty', textContent: tr`No speeches yet. Upload a recording in the Upload speech tab.` }),
    ];
  return [
    el('h3', { className: 'tour-h', textContent: tr`Tournaments` }),
    el(
      'ul',
      { className: 'tours' },
      ...tournaments(list).map((g, i) =>
        el(
          'li',
          {},
          el(
            'button',
            {
              id: 'tour-' + i,
              onclick: () => {
                state.talkAt = { t: g.key };
                drawTalks();
                $('back-tours')?.focus();
              },
            },
            el('b', { textContent: groupName(g) }),
            el('span', { textContent: g.key === 'practice' ? '' : g.date ? nice(g.date) : tr`No date` }),
            el('small', { textContent: tr('{0} speeches', g.speeches.length) }),
          ),
        ),
      ),
    ),
  ];
}
function roundList(list) {
  const g = tournaments(list).find(x => x.key === state.talkAt.t);
  return [
    el('button', {
      className: 'back',
      id: 'back-tours',
      textContent: '\u2190 ' + tr`All tournaments`,
      onclick: () => {
        state.talkAt = null;
        drawTalks();
      },
    }),
    el('h3', { className: 'tour-h', textContent: groupName(g) + (g.date ? ', ' + nice(g.date) : '') }),
    el(
      'ul',
      { className: 'rounds' },
      ...ordered(g.speeches).map(s =>
        el(
          'li',
          {},
          el(
            'button',
            { id: 'round-' + s.id, onclick: () => openTalk(s.id) },
            el('b', { textContent: roundName(s.round) }),
            el('span', { textContent: facts(s, { round: false }) }),
            s.motion ? el('span', { className: 'motion', textContent: s.motion }) : null,
            el('small', { className: s.status === 'failed' ? 'bad' : '', textContent: stateOf(s) }),
          ),
        ),
      ),
    ),
  ];
}
async function openTalk(id) {
  const s = state.cur.talks.speeches.find(x => x.id === id);
  try {
    if (s.status === 'done') talkOpen.set(id, await api('GET', '/speeches/' + id));
  } catch (e) {
    return toast(e.message);
  }
  state.talkAt = { s: id, back: keyOf(s) };
  drawTalks();
  scrollTo(0, $('speeches').offsetTop - 20);
  $('back-talk')?.focus();
}
const reopen = async id => {
  if (talkOpen.has(id)) talkOpen.set(id, await api('GET', '/speeches/' + id));
  await route();
};

// One speech: its details, the two notes, and the transcript with comments beside each paragraph
function talkView(s, full) {
  const g = tournaments(state.cur.talks.speeches).find(x => x.key === keyOf(s)),
    title = (s.tournament || tr`Practice / no tournament`) + ', ' + roundName(s.round);
  const pace = s.seconds >= 30 ? ', ' + tr`${Math.round((s.words / s.seconds) * 60)} words per minute` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(full.transcript);
      toast(tr`Transcript copied.`);
    } catch {
      toast(tr`Copying is blocked here. Select the text and copy it yourself.`);
    }
  };
  const note = (k, label, empty, write, edit) =>
    el(
      'section',
      { className: 'note-box', id: 'box-' + k },
      el('h3', { textContent: label }),
      full?.[k]
        ? el('p', { className: 'note-text', textContent: full[k] })
        : el('p', { className: 'soft', textContent: empty }),
      s.may[k] && full
        ? el('button', {
            className: full[k] ? 'mini ed' : 'mini',
            id: 'note-' + k,
            textContent: full[k] ? edit : write,
            onclick: () =>
              dialog(label, [[k, label, 'area', full[k]]], async v => {
                await api('PATCH', '/speeches/' + s.id, { [k]: v[k] });
                await reopen(s.id);
              }),
          })
        : null,
    );
  return [
    el('button', {
      className: 'back',
      id: 'back-talk',
      textContent: '\u2190 ' + tr`Back to ${groupName(g)}`,
      onclick: () => {
        state.talkAt = { t: g.key };
        drawTalks();
      },
    }),
    el(
      'div',
      { className: 'talk-head' },
      el('h2', { textContent: title }),
      el('p', {
        className: 'facts',
        textContent: [
          you(speakerOf(s)),
          s.position,
          s.result ? tr(PLACES[s.result]) : null,
          s.points != null ? pointsText(s.points) : null,
          s.tdate ? nice(s.tdate) : null,
        ]
          .filter(Boolean)
          .join(' \u00b7 '),
      }),
      s.motion ? el('p', { className: 'motion', textContent: s.motion }) : null,
      el('p', {
        className: s.status === 'failed' ? 'bad' : 'soft',
        textContent:
          s.status === 'done' ? tr('{0} long, {1} words', clock(s.seconds || 0), s.words) + pace : stateOf(s),
      }),
      s.status === 'running'
        ? el('progress', { max: 1, value: s.progress || 0, ariaLabel: tr`Transcription progress` })
        : null,
      el(
        'div',
        { className: 'acts' },
        s.may.details
          ? el('button', {
              className: 'mini ed',
              id: 't-edit-' + s.id,
              textContent: tr`Edit details`,
              onclick: () => editDetails(s),
            })
          : null,
        s.may.owner && full
          ? el('button', {
              className: 'mini ed',
              id: 't-text-' + s.id,
              textContent: tr`Edit transcript`,
              onclick: () => {
                dialog(tr`Edit transcript`, [['transcript', tr`Transcript`, 'area', full.transcript]], async v => {
                  await api('PATCH', '/speeches/' + s.id, v);
                  await reopen(s.id);
                });
                $('f-transcript').rows = 14;
              },
            })
          : null,
        full ? el('button', { className: 'mini', id: 't-copy-' + s.id, textContent: tr`Copy`, onclick: copy }) : null,
        s.may.owner
          ? el('button', {
              className: 'mini',
              id: 't-del-' + s.id,
              textContent: tr`Delete`,
              onclick: () =>
                confirmDelete(
                  tr`Delete speech?`,
                  tr`"${title}", its transcript and its feedback will be deleted. This cannot be undone.`,
                  async () => {
                    await api('DELETE', '/speeches/' + s.id);
                    talkOpen.delete(s.id);
                    state.talkAt = { t: g.key };
                    await route();
                  },
                ),
            })
          : null,
      ),
    ),
    el(
      'div',
      { className: 'notes-row' },
      note('self', tr`Self-study notes`, tr`No self-study notes yet.`, tr`Write notes`, tr`Edit notes`),
      note('coach', tr`Coach feedback`, tr`No coach feedback yet.`, tr`Write feedback`, tr`Edit feedback`),
    ),
    ...(full ? talkBody(full) : []),
  ];
}
// Comments sit beside their paragraph on wide screens, so the transcript reads straight through. On phones they open under it.
function talkBody(s) {
  const parts = s.transcript.split(/\n{2,}/),
    at = parts.map(() => []),
    general = [];
  for (const c of s.notes) {
    // if the text was corrected, look for the paragraph it was written about
    const fits = i => parts[i]?.startsWith(c.quote),
      i = c.paragraph === null ? -1 : fits(c.paragraph) ? c.paragraph : parts.findIndex((_, n) => fits(n));
    i < 0 ? general.push(c) : at[i].push(c);
  }
  const save = async fn => {
    await fn();
    await reopen(s.id);
  };
  const write = n =>
    dialog(
      n === null ? tr`Comment on the speech` : tr`Comment on this paragraph`,
      [['text', tr`Comment`, 'area']],
      v => save(() => api('POST', `/speeches/${s.id}/comments`, { text: v.text, paragraph: n })),
      {
        button: tr`Add comment`,
        text:
          n === null
            ? ''
            : '\u201c' + (parts[n].length > 160 ? parts[n].slice(0, 160) + '\u2026' : parts[n]) + '\u201d',
      },
    );
  const note = c =>
    el(
      'li',
      {},
      el(
        'p',
        { className: 'by' },
        el('strong', { textContent: c.name + (c.user === state.me.id ? ' ' + tr`(you)` : '') }),
        ' ' +
          new Date(c.created).toLocaleDateString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric' }),
      ),
      c.paragraph !== null && general.includes(c)
        ? el('p', {
            className: 'soft',
            textContent: tr`About a part that was changed: \u201c${c.quote.slice(0, 120)}\u2026\u201d`,
          })
        : null,
      el('p', { textContent: c.text }),
      c.user === state.me.id || state.me.role === 'admin'
        ? el(
            'div',
            { className: 'acts' },
            el('button', {
              className: 'mini ed',
              id: 'c-edit-' + c.id,
              textContent: tr`Edit`,
              ariaLabel: tr`Edit comment`,
              onclick: () =>
                dialog(tr`Edit comment`, [['text', tr`Comment`, 'area', c.text]], v =>
                  save(() => api('PATCH', '/comments/' + c.id, v)),
                ),
            }),
            el('button', {
              className: 'mini',
              id: 'c-del-' + c.id,
              textContent: tr`Delete`,
              ariaLabel: tr`Delete comment`,
              onclick: () =>
                confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, () =>
                  save(() => api('DELETE', '/comments/' + c.id)),
                ),
            }),
          )
        : null,
    );
  const side = n => {
    // On phones: "2 comments" opens them under the paragraph; with none yet, "Comment" writes the first
    const list = at[n],
      open = el('button', {
        className: 'mini toggle',
        id: `c-open-${s.id}-${n}`,
        textContent: !list.length ? tr`Comment` : list.length === 1 ? tr('1 comment') : tr('{0} comments', list.length),
      });
    if (list.length) open.ariaExpanded = 'false';
    const aside = el(
      'aside',
      {},
      list.length ? el('ul', { className: 'notes' }, ...list.map(note)) : null,
      el('button', {
        className: 'mini',
        id: `c-add-${s.id}-${n}`,
        textContent: tr`Comment`,
        ariaLabel: tr`Comment on paragraph ${n + 1}`,
        onclick: () => write(n),
      }),
    );
    open.onclick = () => {
      if (!list.length) return write(n);
      const on = !aside.classList.contains('open');
      aside.classList.toggle('open', on);
      open.ariaExpanded = String(on);
    };
    return [open, aside];
  };
  return [
    el('h3', { className: 'read-h', textContent: tr`Transcript` }),
    el(
      'div',
      { className: 'read' },
      ...parts.map((p, n) => {
        const [open, aside] = side(n);
        return el(
          'div',
          { className: 'para' + (at[n].length ? ' has' : '') },
          el('div', { className: 'txt' }, el('p', { textContent: p }), open),
          aside,
        );
      }),
    ),
    el(
      'div',
      { className: 'whole' },
      el('h3', { textContent: tr`Feedback on the whole speech` }),
      general.length
        ? el('ul', { className: 'notes' }, ...general.map(note))
        : el('p', { className: 'soft', textContent: tr`No feedback yet.` }),
      el('button', {
        className: 'main',
        id: 'c-add-' + s.id,
        textContent: tr`Add feedback`,
        onclick: () => write(null),
      }),
    ),
  ];
}
// The details form, used for uploading and for editing. The result offers only what fits the round.
function detailRows(s = {}) {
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
          min: 50,
          max: 100,
          step: 1,
          inputMode: 'numeric',
          value: s.points ?? '',
        }),
      ),
    ),
    el('label', {}, tr`Motion`, el('textarea', { id: 'd-motion', rows: 2, value: s.motion || '' })),
  ];
}
const detailValues = () => ({
  tournament: $('d-tournament').value,
  tdate: $('d-tdate').value,
  round: $('d-round').value,
  position: $('d-position').value,
  result: $('d-result').value,
  points: $('d-points').value,
  motion: $('d-motion').value,
});
function editDetails(s) {
  dialog(tr`Edit details`, [], async () => {
    await api('PATCH', '/speeches/' + s.id, { details: detailValues() });
    await reopen(s.id);
  });
  $('fields').replaceChildren(...detailRows(s));
  $('d-tournament').focus();
}

/* ---------- upload: its own tab, built once so what is typed survives refreshes ---------- */
export function upShell() {
  const saved = (() => {
    try {
      return localStorage.getItem('speech-language') || '';
    } catch {
      return '';
    }
  })();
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
        ...[['', tr`Detect automatically`], ...LANGS.map(c => [c, langName(c)])].map(([value, textContent]) =>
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
    if (file.size > 200 * 1024 * 1024)
      throw new Error(tr`This file is larger than 200 MB. Use an audio file instead of a video.`);
    send.disabled = true;
    const lang = $('up-lang').value;
    try {
      localStorage.setItem('speech-language', lang);
    } catch {}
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
    let r;
    try {
      r = await fetch(`/api/speeches/${id}/audio`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
    } catch {}
    if (!r?.ok) {
      api('DELETE', '/speeches/' + id).catch(() => {});
      throw new Error(
        r?.status === 413
          ? tr`The server refused this file because it is too large.`
          : Lang.error((await r?.json().catch(() => null))?.error || '') || tr`The upload was interrupted. Try again.`,
      );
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
