// The Upload speech tab. Its form is made once for each team, so what is typed stays when the page refreshes itself.
import { $, api, el, field, refresh, select, state, today, toast, tr, you, visit } from '../core.js';
import { pastHeader } from '../team/tab-row.js';
import { detailRows, detailValues } from './details.js';
import { HOMEWORK } from './names.js';
import { toTournaments } from './place.js';
import { chosenFile, fileField, languageField, sendRecording, uploading } from './recording.js';
import { beingTranscribed, loadSpeeches, transcriptionNote } from './speeches.js';

export const upload = {
  name: 'upload',
  title: () => tr`Upload speech`,
  part: 'upload',
  load: loadSpeeches,
  draw,
  open: () => (wanted = null),
  opened: pastHeader,
  start: makeForm,
  busy: beingTranscribed,
};

function makeForm() {
  // Speakers upload their own; coaches and admins upload for any speaker
  const speakers = state.cur.speakers.filter(s => s.id === state.me.id || state.cur.manage);
  const form = el(
    'form',
    { id: 'up-form', noValidate: true },
    fileField('up-file'),
    speakers.length > 1
      ? field(
          tr`Speaker`,
          select(
            { id: 'up-user', onchange: offerNotes },
            speakers.map(s => [s.id, you(s)]),
          ),
        )
      : null,
    languageField('up-lang'),
    el('h3', { textContent: tr`Details of the speech` }),
    el('p', { className: 'soft', textContent: tr`All optional. You can add or change them later.` }),
    el('div', { id: 'up-details' }),
    el('label', { id: 'up-self-l' }, tr`Self-study notes`, el('textarea', { id: 'up-self', rows: 3 })),
    el('label', { id: 'up-coach-l' }, tr`Coach feedback`, el('textarea', { id: 'up-coach', rows: 3 })),
    el('p', { id: 'up-err', className: 'bad', role: 'alert' }),
    el('button', { className: 'main', id: 'up-send' }),
  );
  form.onchange = nameButton;
  form.onsubmit = e => {
    e.preventDefault();
    send();
  };
  $('upload').replaceChildren(
    el('h2', { textContent: tr`Upload speech` }),
    el('p', { className: 'soft', id: 'up-note' }), // why the form is off
    form,
    el('p', { className: 'soft', id: 'up-about' }), // at the bottom, so the form comes first
  );
  offerNotes();
  nameButton();
}
// The shortcut on speech homework: opens this tab with the homework's motion, today's date and the pupil filled in.
// What else was typed or chosen stays. It waits in wanted until the form has its details, which come with the list of
// speeches.
let wanted = null;
export function uploadFor(motion, pupil) {
  wanted = { team: state.cur.id, motion, pupil };
  state.tab = upload.name;
  visit();
  scrollTo(0, $('upload').offsetTop - 20);
  refresh();
}
function fillWanted() {
  const { team, motion, pupil } = wanted || {};
  wanted = null;
  if (team !== state.cur.id) return; // another team was opened meanwhile
  $('d-motion').value = motion;
  $('d-tournament').value = tr(HOMEWORK);
  $('d-tdate').value = today();
  if ($('up-user')) {
    $('up-user').value = pupil;
    offerNotes();
  }
}
// Without a recording, the speech is only logged
const chosen = () => !!$('up-file').files.length;
const nameButton = () => {
  if (!sending) $('up-send').textContent = chosen() ? tr`Upload` : tr`Save without recording`;
};
// Only the notes that the reader may write for the chosen speaker
function offerNotes() {
  const speaker = +($('up-user')?.value || state.me.id);
  $('up-self-l').hidden = !(speaker === state.me.id || state.me.role === 'admin');
  $('up-coach-l').hidden = !state.cur.manage;
}

function draw() {
  const { talks } = state.cur;
  if (!talks) return; // still loading
  $('up-note').hidden = talks.ready;
  $('up-about').hidden = !talks.ready;
  $(talks.ready ? 'up-about' : 'up-note').textContent = transcriptionNote();
  nameButton();
  if (!$('d-tournament')) $('up-details').replaceChildren(...detailRows()); // it offers the names of known tournaments
  if (wanted) fillWanted();
  // Logging a speech works without the speech model; only the recording and its language need it
  for (const id of ['up-file', 'up-lang']) $(id).disabled = !talks.ready;
  if (sending) $('up-send').disabled = true;
}

let sending = false; // one recording at a time, also when the page refreshes itself during a long upload
async function send() {
  if (sending) return;
  sending = true;
  const team = state.cur.id,
    button = $('up-send'),
    problem = $('up-err');
  problem.textContent = '';
  try {
    const file = chosen() ? chosenFile('up-file') : null;
    button.disabled = true;
    button.textContent = file ? tr`Uploading…` : tr`Saving…`;
    await sendSpeech(team, file);
    toast(file ? tr`Uploaded. The transcript is usually ready within a few minutes.` : tr`Saved without a recording.`);
    if (state.cur?.id === team) {
      makeForm(); // empty, for the next one
      state.tab = 'speeches';
      toTournaments();
      visit();
      await refresh();
    }
  } catch (e) {
    problem.textContent = e.message;
  } finally {
    sending = false;
    if ($('up-send')) {
      $('up-send').disabled = false; // maybe another team's form by now
      nameButton();
    }
  }
}
// In two steps: the details first, then the recording itself
async function sendSpeech(team, file) {
  const language = $('up-lang').value,
    speaker = $('up-user')?.value;
  const { id } = await api('POST', `/teams/${team}/speeches`, {
    ...detailValues(),
    ...($('up-self-l').hidden ? {} : { self: $('up-self').value }),
    ...($('up-coach-l').hidden ? {} : { coach: $('up-coach').value }),
    ...(speaker ? { user: +speaker } : {}),
    ...(file ? { language } : { recording: false }),
  });
  if (file)
    await sendRecording('/speeches/' + id, file, percent => {
      if ($('up-send')) $('up-send').textContent = uploading(percent);
    });
}
