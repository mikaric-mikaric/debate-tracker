// One speech on the Speeches tab: its details, sharing, the two notes, and the transcript with comments beside each paragraph
import { $, api, confirmDelete, copyText, dialog, el, fill, nice, redraw, refresh, tr } from '../core.js';
import { markdownNote } from '../markdown/draw.js';
import { noteField } from '../markdown/editor.js';
import { clock } from '../timer/timing.js';
import { transcriptPart } from './comments.js';
import { editDetails } from './details.js';
import { facts, progress, tournamentOf } from './groups.js';
import { roundName, tournamentName } from './names.js';
import { forgetSpeech, reopen, toTournament } from './place.js';
import { shareLine } from './share.js';

// s: from the list. full: with its transcript, notes and comments; missing while it is being transcribed.
// s.may says what the reader may do: write the notes (self, coach), change the details, everything else (owner).
export function speechView(s, full) {
  const group = tournamentOf(s),
    title = tournamentName(s) + ', ' + roundName(s.round);
  const back = () => {
    toTournament(group.key);
    redraw();
  };
  const head = el('div', { className: 'talk-head' });
  fill(
    head,
    el('h2', { textContent: title }),
    el('p', {
      className: 'facts',
      textContent: [facts(s, { round: false }), s.tdate ? nice(s.tdate) : null].filter(Boolean).join(' · '),
    }),
    s.motion ? el('p', { className: 'motion', textContent: s.motion }) : null,
    el('p', {
      className: s.status === 'failed' ? 'bad' : 'soft',
      textContent: s.status === 'done' ? lengthOf(s) : progress(s),
    }),
    s.status === 'running'
      ? el('progress', { max: 1, value: s.progress || 0, ariaLabel: tr`Transcription progress` })
      : null,
    full && (s.may.owner || full.share) ? shareLine(s, full) : null,
    el('div', { className: 'acts' }, ...buttons(s, full, title, group)),
  );
  return [
    el('button', {
      className: 'back',
      id: 'back-talk',
      textContent: '← ' + tr`Back to ${group.name}`,
      onclick: back,
    }),
    head,
    el(
      'div',
      { className: 'notes-row' },
      noteBox(s, full, 'self', {
        title: tr`Self-study notes`,
        empty: tr`No self-study notes yet.`,
        write: tr`Write notes`,
        edit: tr`Edit notes`,
      }),
      noteBox(s, full, 'coach', {
        title: tr`Coach feedback`,
        empty: tr`No coach feedback yet.`,
        write: tr`Write feedback`,
        edit: tr`Edit feedback`,
      }),
    ),
    ...(full ? transcriptPart(full) : []),
  ];
}
// "7:12 long, 1043 words, 145 words per minute"
function lengthOf(s) {
  const pace = s.seconds >= 30 ? ', ' + tr`${Math.round((s.words / s.seconds) * 60)} words per minute` : '';
  return tr('{0} long, {1} words', clock(s.seconds || 0), s.words) + pace;
}

function buttons(s, full, title, group) {
  const button = (name, textContent, onclick, className = 'mini') =>
    el('button', { className, id: `t-${name}-${s.id}`, textContent, onclick });
  return [
    s.may.details ? button('edit', tr`Edit details`, () => editDetails(s), 'mini ed') : null,
    s.may.owner && full ? button('text', tr`Edit transcript`, () => editTranscript(full), 'mini ed') : null,
    full ? button('copy', tr`Copy transcript`, () => copyText(full.transcript, tr`Transcript copied.`)) : null,
    s.may.owner ? button('del', tr`Delete`, () => remove(s, title, group)) : null,
  ];
}
function editTranscript(s) {
  dialog(tr`Edit transcript`, [['transcript', tr`Transcript`, 'area', s.transcript]], async v => {
    await api('PATCH', '/speeches/' + s.id, v);
    await reopen(s.id);
  });
  $('f-transcript').rows = 14;
}
const remove = (s, title, group) =>
  confirmDelete(
    tr`Delete speech?`,
    tr`"${title}", its transcript and its feedback will be deleted. This cannot be undone.`,
    async () => {
      await api('DELETE', '/speeches/' + s.id);
      forgetSpeech(s.id, group.key);
      await refresh();
    },
  );

// which: 'self' (the speaker's own notes) or 'coach'
function noteBox(s, full, which, { title, empty, write, edit }) {
  const note = full?.[which];
  const change = () =>
    dialog(title, [[which, title, noteField(title), note]], async v => {
      await api('PATCH', '/speeches/' + s.id, v);
      await reopen(s.id);
    });
  return el(
    'section',
    { className: 'note-box', id: 'box-' + which },
    el('h3', { textContent: title }),
    note ? markdownNote(note, 'note-text') : el('p', { className: 'soft', textContent: empty }),
    s.may[which] && full
      ? el('button', {
          className: note ? 'mini ed' : 'mini',
          id: 'note-' + which,
          textContent: note ? edit : write,
          onclick: change,
        })
      : null,
  );
}
