// The page where people who are not signed in upload a speech (#transcribe), with the speeches uploaded in this browser
import { $, api, dayOf, el, field, state, tr, update } from '../core.js';
import { progress, underWay } from '../speeches/groups.js';
import { chosenFile, fileField, languageField, sendRecording, uploading } from '../speeches/recording.js';

const SOON = 4, // seconds between two looks while something is not ready
  SENDING = 20; // seconds between two signs that a recording is still being sent, which keep its place in line

let timer = null,
  sending = false, // one recording at a time, also when the page is drawn again during a long upload
  sent = 0, // how much of it has gone, in percent
  look = null; // loads the list of the page that was drawn last

// Runs again() after some seconds, if the reader is still on that page then. While the page is out of view it waits.
// Only one such wait is under way: a new one replaces the one before.
export function later(page, seconds, again) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (page !== state.seq) return;
    if (document.hidden) later(page, seconds, again);
    else again();
  }, seconds * 1000);
}
export const stopWaiting = () => clearTimeout(timer);

export async function transcribe() {
  const page = state.seq;
  let data;
  try {
    data = await api('GET', '/guest/speeches');
  } catch (e) {
    if (page !== state.seq) return;
    draw(el('p', { className: 'bad', role: 'alert', textContent: e.message }));
    return later(page, SOON, transcribe);
  }
  if (page !== state.seq) return;
  const notes = el('div', { id: 'g-notes' }),
    mine = el('div', { id: 'g-mine' }),
    form = makeForm();
  draw(notes, form, mine);
  let ready = data.ready;
  const show = data => {
    ready = data.ready;
    update(notes, [data.full, ready], () => [
      data.full
        ? el('p', {
            id: 'g-full',
            textContent: tr`Several speeches are already waiting to be transcribed. Try transcribing yours again later.`,
          })
        : null,
      ready ? null : el('p', { className: 'bad', textContent: tr`Transcription is not set up on this server.` }),
    ]);
    for (const box of form.elements) box.disabled = !ready;
    showSending(ready);
    update(mine, data.speeches, () => list(data.speeches));
    if (data.speeches.some(underWay)) later(page, SOON, look);
  };
  let asked = 0;
  look = async () => {
    if (page !== state.seq) return;
    const n = ++asked;
    try {
      const data = await api('GET', '/guest/speeches');
      if (page === state.seq && n === asked) show(data);
    } catch {
      if (page === state.seq && n === asked) later(page, SOON, look);
    }
  };
  form.onsubmit = e => {
    e.preventDefault();
    send(() => ready);
  };
  show(data);
}

function draw(...contents) {
  $('view').replaceChildren(
    el(
      'main',
      { id: 'guest', className: 'in' },
      el('h1', { textContent: tr`Upload speech` }),
      ...contents,
      // At the bottom, so the form comes first
      el(
        'div',
        { id: 'g-about' },
        el('p', {
          className: 'soft',
          textContent: tr`Upload a recording and get its text. The recording is transcribed on this server and then deleted. No account is needed.`,
        }),
        el('p', {
          className: 'soft',
          textContent: tr`The text stays on this site until you delete it. Admins of this site can read it, and may delete it if texts take up too much space. Download what you want to keep.`,
        }),
      ),
    ),
  );
}

const makeForm = () =>
  el(
    'form',
    { id: 'g-form', noValidate: true },
    fileField('g-file'),
    languageField('g-lang'),
    field(tr`Your name (optional)`, el('input', { type: 'text', id: 'g-name', autocomplete: 'name', maxLength: 60 })),
    field(tr`Title or motion (optional)`, el('input', { type: 'text', id: 'g-title', maxLength: 1000 })),
    el('p', { id: 'g-err', className: 'bad', role: 'alert' }),
    el('button', { className: 'main', id: 'g-send', textContent: tr`Upload` }),
  );

function showSending(ready) {
  const button = $('g-send');
  if (!button) return;
  button.disabled = sending || !ready;
  button.textContent = sending ? uploading(sent) : tr`Upload`;
}

function list(speeches) {
  if (!speeches.length) return [];
  return [
    el('h2', { textContent: tr`Your speeches in this browser` }),
    el('p', {
      className: 'soft',
      textContent: tr`Only this browser finds them. If you clear its cookies, you can no longer open the ones you did not share.`,
    }),
    el(
      'ul',
      { id: 'g-list' },
      ...speeches.map(s =>
        el(
          'li',
          {},
          el('a', { href: '#transcribe-' + s.id, id: 'g-s-' + s.id, textContent: s.title || tr`Speech` }),
          el('p', { className: 'soft', textContent: [dayOf(s.uploaded), s.name].filter(Boolean).join(' · ') }),
          el('p', { className: s.status === 'failed' ? 'bad' : 'soft', textContent: progress(s) || tr`Done` }),
        ),
      ),
    ),
  ];
}

// Empties the form for the next speech, but leaves what was typed for that one during the upload
function emptyForm(file, { name, title }) {
  if ($('g-file')?.files[0] !== file) return;
  $('g-file').value = '';
  if ($('g-name').value === name) $('g-name').value = '';
  if ($('g-title').value === title) $('g-title').value = '';
}

// In two steps: the details first, then the recording itself
async function send(isReady) {
  if (sending) return;
  sending = true;
  let signs;
  $('g-err').textContent = '';
  try {
    const file = chosenFile('g-file'),
      details = { language: $('g-lang').value, name: $('g-name').value, title: $('g-title').value };
    showSending(isReady());
    const { id } = await api('POST', '/guest/speeches', details);
    const address = '/guest/speeches/' + id;
    signs = setInterval(() => api('PUT', address + '/sending').catch(() => {}), SENDING * 1000);
    await sendRecording(address, file, percent => {
      sent = percent;
      showSending(isReady());
    });
    emptyForm(file, details);
  } catch (e) {
    if ($('g-err')) $('g-err').textContent = e.message;
  } finally {
    clearInterval(signs);
    sending = false;
    sent = 0;
    showSending(isReady());
    look?.(); // the new one, or that too many are waiting
  }
}
