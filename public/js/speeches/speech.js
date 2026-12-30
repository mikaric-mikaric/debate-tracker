// One speech on the Speeches tab: its details, sharing, the two notes, and the transcript with comments beside each paragraph
import { $, api, confirmDelete, copyText, dialog, el, fill, nice, redraw, refresh, state, tr, visit } from '../core.js';
import { markdownNote } from '../markdown/draw.js';
import { noteField } from '../markdown/editor.js';
import { transcriptPart } from './comments.js';
import { editDetails } from './details.js';
import { facts, lengthOf, progress, takesRecording, tournamentOf } from './groups.js';
import { roundName, tournamentName } from './names.js';
import { forgetSpeech, reopen, toTournament } from './place.js';
import { addRecording } from './recording.js';
import { shareLine } from './share.js';

// s: from the list. full: with its transcript, notes and comments; missing while it is being transcribed.
// s.may says what the reader may do: write the notes (self, coach), change the details, everything else (owner).
export function speechView(s, full) {
  const group = tournamentOf(s),
    title = tournamentName(s) + ', ' + roundName(s.round);
  const back = () => {
    toTournament(group.key);
    visit();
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
    s.status === 'running' && s.progress
      ? el('progress', { max: 1, value: s.progress, ariaLabel: tr`Transcription progress` })
      : null,
    full && (full.share || (s.may.owner && full.transcript)) ? shareLine(s, full) : null,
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

function buttons(s, full, title, group) {
  const button = (name, textContent, onclick, className = 'mini') =>
    el('button', { className, id: `t-${name}-${s.id}`, textContent, onclick });
  return [
    s.may.details && takesRecording(s) && state.cur.talks.ready
      ? button('audio', tr`Add recording`, () => addRecording(s, () => reopen(s.id)), 'main')
      : null,
    s.may.details ? button('edit', tr`Edit details`, () => editDetails(s), 'mini ed') : null,
    s.may.owner && full?.transcript ? button('text', tr`Edit transcript`, () => editTranscript(full), 'mini ed') : null,
    full?.transcript
      ? button('copy', tr`Copy transcript`, () => copyText(full.transcript, tr`Transcript copied.`))
      : null,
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
      redraw(); // the address follows, or the next refresh would look for the deleted speech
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
