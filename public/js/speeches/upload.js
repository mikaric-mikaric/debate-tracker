// The Upload speech tab. Its form is made once for each team, so what is typed stays when the page refreshes itself.
import { $, api, el, field, kept, refresh, select, state, toast, tr, you } from '../core.js';
import { detailRows, detailValues } from './details.js';
import { toTournaments } from './place.js';
import { beingTranscribed, loadSpeeches, transcriptionNote } from './speeches.js';

const { LANGUAGES, MAX_UPLOAD_MB } = Rules;
const LANGUAGE = 'speech-language'; // the language chosen last time, kept in this browser

export const upload = {
  name: 'upload',
  title: () => tr`Upload speech`,
  part: 'upload',
  load: loadSpeeches,
  draw,
  start: makeForm,
  busy: beingTranscribed,
};

const languageName = code => {
  try {
    return new Intl.DisplayNames([Lang.locale()], { type: 'language' }).of(code);
  } catch {
    return code;
  }
};
function makeForm() {
  const languages = [['', tr`Detect automatically`], ...LANGUAGES.map(code => [code, languageName(code)])];
  // Speakers upload their own; coaches and admins upload for any speaker
  const speakers = state.cur.speakers.filter(s => s.id === state.me.id || state.cur.manage);
  const form = el(
    'form',
    { id: 'up-form', noValidate: true },
    field(
      tr`Recording (audio or video, one speech)`,
      el('input', { id: 'up-file', type: 'file', accept: 'audio/*,video/*' }),
    ),
    speakers.length > 1
      ? field(
          tr`Speaker`,
          select(
            { id: 'up-user', onchange: offerNotes },
            speakers.map(s => [s.id, you(s)]),
          ),
        )
      : null,
    field(tr`Language spoken`, select({ id: 'up-lang' }, languages, kept.get(LANGUAGE) || '')),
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
    send();
  };
  $('upload').replaceChildren(
    el('h2', { textContent: tr`Upload speech` }),
    el('p', { className: 'soft', id: 'up-note' }),
    form,
  );
  offerNotes();
}
// Only the notes that the reader may write for the chosen speaker
function offerNotes() {
  const speaker = +($('up-user')?.value || state.me.id);
  $('up-self-l').hidden = !(speaker === state.me.id || state.me.role === 'admin');
  $('up-coach-l').hidden = !state.cur.manage;
}

function draw() {
  const { talks } = state.cur;
  if (!talks) return; // still loading
  $('up-note').textContent = transcriptionNote();
  if (!$('d-tournament')) $('up-details').replaceChildren(...detailRows()); // it offers the names of known tournaments
  for (const box of $('up-form').elements) if (box.id !== 'd-result') box.disabled = !talks.ready;
  if (!talks.ready) $('d-result').disabled = true;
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
    const file = $('up-file').files[0];
    if (!file) throw new Error(tr`Choose a recording.`);
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
      throw new Error(tr`This file is larger than 200 MB. Use an audio file instead of a video.`);
    button.disabled = true;
    button.textContent = tr`Uploading…`;
    await sendSpeech(team, file);
    toast(tr`Uploaded. The transcript is usually ready within a few minutes.`);
    if (state.cur?.id === team) {
      makeForm(); // empty, for the next one
      state.tab = 'speeches';
      toTournaments();
      await refresh();
    }
  } catch (e) {
    problem.textContent = e.message;
  } finally {
    sending = false;
    button.textContent = tr`Upload`;
    if ($('up-send')) $('up-send').disabled = false; // maybe another team's form by now
  }
}
// In two steps: the details first, then the recording itself
async function sendSpeech(team, file) {
  const language = $('up-lang').value,
    speaker = $('up-user')?.value;
  kept.set(LANGUAGE, language);
  const { id } = await api('POST', `/teams/${team}/speeches`, {
    ...detailValues(),
    ...($('up-self-l').hidden ? {} : { self: $('up-self').value }),
    ...($('up-coach-l').hidden ? {} : { coach: $('up-coach').value }),
    ...(speaker ? { user: +speaker } : {}),
    language,
  });
  try {
    await api('PUT', `/speeches/${id}/audio`, file);
  } catch (e) {
    api('DELETE', '/speeches/' + id).catch(() => {}); // a speech without its recording would wait for ever
    if (e.status === 413) throw new Error(tr`The server refused this file because it is too large.`);
    throw e.status ? e : new Error(tr`The upload was interrupted. Try again.`);
  }
}
