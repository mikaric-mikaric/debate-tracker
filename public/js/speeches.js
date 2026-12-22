import {
  state,
  $,
  api,
  confirmDelete,
  copyText,
  dayOf,
  deleteButton,
  dialog,
  editButton,
  el,
  label,
  nice,
  toast,
  tr,
} from './core.js';
import { route } from './main.js';
import { linkBox, sharedLink, shareChoices, visitorNote } from './shared.js';
import { clock } from './timing.js';
import { detailRows, detailValues } from './upload.js';
import { mdNote } from './files.js';
import { mdField } from './mdedit.js';

/* ---------- speeches ---------- */
// A speech belongs to its speaker. The Speeches tab groups them by tournament, newest first; a tournament lists its rounds.
// Round, position and outround names are the same in every language, so they are never translated.
// ROUNDS, POSITIONS, resultsFor and LANGUAGES are shared with the server, in public/rules.js.
const { ROUNDS } = Rules;
export const PLACES = {
  1: '1st place',
  2: '2nd place',
  3: '3rd place',
  4: '4th place',
  advanced: 'Advanced',
  eliminated: 'Eliminated',
};
export const roundName = r => (/^[1-9]$/.test(r) ? tr`Round ${r}` : r || tr`No round`);
export const talkOpen = new Map(); // full speeches (transcript, notes, comments) that were opened, by id
// Where the tab is, in state.talkAt: null for all tournaments, { t: key } for one tournament, { s: id } for one speech
export async function refreshTalks(list) {
  // Someone else may have changed an open speech (rev counts its comments, words change with a corrected transcript),
  // or the speech on the page was opened while it was being transcribed and is now ready
  for (const s of list) {
    const open = talkOpen.get(s.id),
      shown = state.talkAt?.s === s.id;
    if (open ? open.rev !== s.rev || open.words !== s.words : shown && s.status === 'done')
      talkOpen.set(s.id, await api('GET', '/speeches/' + s.id));
  }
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
    o.speaker === false ? null : label(speakerOf(s)),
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
      // replaceChildren would show a missing part as the word "null", so empty parts are left out
      ...talkView(
        t.speeches.find(s => s.id === state.talkAt.s),
        full,
      ).filter(x => x != null),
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
            el('small', {
              textContent: g.speeches.length === 1 ? tr`1 speech` : tr('{0} speeches', g.speeches.length),
            }),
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
  const note = (k, label, empty, write, edit) =>
    el(
      'section',
      { className: 'note-box', id: 'box-' + k },
      el('h3', { textContent: label }),
      full?.[k] ? mdNote(full[k], 'note-text') : el('p', { className: 'soft', textContent: empty }),
      s.may[k] && full
        ? el('button', {
            className: full[k] ? 'mini ed' : 'mini',
            id: 'note-' + k,
            textContent: full[k] ? edit : write,
            onclick: () =>
              dialog(label, [[k, label, mdField(label, { breaks: true }), full[k]]], async v => {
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
        textContent: [facts(s, { round: false }), s.tdate ? nice(s.tdate) : null].filter(Boolean).join(' \u00b7 '),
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
      full && (s.may.owner || full.share) ? shareLine(s, full) : null,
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
        full
          ? el('button', {
              className: 'mini',
              id: 't-copy-' + s.id,
              textContent: tr`Copy transcript`,
              onclick: () => copyText(full.transcript, tr`Transcript copied.`),
            })
          : null,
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
// Sharing outside the team: who can read it, whether visitors comment, and its link. The speaker (or an admin) changes it.
function shareLine(s, full) {
  const url = full.key ? sharedLink('speech', full.key) : '';
  const say = !full.share
    ? tr`Not shared. Only the team and coaches read it.`
    : (full.share === 'public'
        ? tr`Shared: anyone with the link can read the details and the transcript.`
        : tr`Shared: people signed in to this site who have the link can read the details and the transcript.`) +
      ' ' +
      (full.guests ? tr`Visitors can comment.` : tr`Visitors cannot comment.`);
  const set = body => async () => {
    await api('PUT', `/speeches/${s.id}/share`, body);
    await reopen(s.id);
  };
  return el(
    'div',
    { className: 'share-line', id: 'share-' + s.id },
    el('p', { textContent: say }),
    url ? linkBox('share-url-' + s.id, url) : null,
    s.may.owner
      ? el(
          'div',
          { className: 'acts' },
          el('button', {
            className: 'mini ed',
            id: 't-share-' + s.id,
            textContent: full.share ? tr`Change sharing` : tr`Share`,
            onclick: () =>
              dialog(
                tr`Share this speech`,
                [
                  ['share', tr`Who can read it`, shareChoices(), full.share],
                  [
                    'guests',
                    tr`Comments from visitors`,
                    [
                      ['', tr`Off`],
                      ['1', tr`On: visitors can comment, also without an account`],
                    ],
                    full.guests ? '1' : '',
                  ],
                ],
                v => set({ share: v.share, guests: !!v.guests })(),
                {
                  text: tr`A shared speech shows its details and the transcript, never the notes or your team's comments. Only people with the link find it.`,
                },
              ),
          }),
          full.key
            ? el('button', {
                className: 'mini',
                id: 't-renew-' + s.id,
                textContent: tr`New link`,
                onclick: () =>
                  dialog(tr`Make a new link?`, [], set({ share: full.share, guests: full.guests, renew: true }), {
                    text: tr`The old link stops working. Send the new one to the people who should still read the speech.`,
                    button: tr`New link`,
                  }),
              })
            : null,
        )
      : null,
  );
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
        ' ' + dayOf(c.created),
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
            editButton(
              'c-edit-' + c.id,
              '',
              () =>
                dialog(tr`Edit comment`, [['text', tr`Comment`, 'area', c.text]], v =>
                  save(() => api('PATCH', '/comments/' + c.id, v)),
                ),
              tr`Edit comment`,
            ),
            deleteButton(
              'c-del-' + c.id,
              '',
              () =>
                confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, () =>
                  save(() => api('DELETE', '/comments/' + c.id)),
                ),
              tr`Delete comment`,
            ),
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
    s.share || s.visitors.length
      ? el(
          'section',
          { className: 'whole visitors' },
          el('h3', { textContent: tr`Comments from visitors` }),
          s.visitors.length
            ? el('ul', { className: 'notes' }, ...s.visitors.map(c => visitorNote(c, () => reopen(s.id))))
            : el('p', { className: 'soft', textContent: tr`No comments from visitors yet.` }),
        )
      : null,
  ];
}
function editDetails(s) {
  dialog(tr`Edit details`, [], async () => {
    await api('PATCH', '/speeches/' + s.id, { details: detailValues() });
    await reopen(s.id);
  });
  $('fields').replaceChildren(...detailRows(s));
  $('d-tournament').focus();
}
