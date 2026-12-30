// The shared page of one speech: its details, the transcript, and comments from visitors
import { $, api, el, field, nice, toast, tr } from '../core.js';
import { PLACES, pointsText, roundName, shownTournament } from '../speeches/names.js';
import { frame } from './frame.js';
import { visitorComment } from './visitor-comment.js';

// again: loads the page again, after a comment was added or deleted
export function speechPage(key, s, again) {
  const facts = [
    s.speaker || tr`Guest`,
    s.position,
    s.result ? tr(PLACES[s.result]) : null,
    s.points != null ? pointsText(s.points) : null,
    s.tdate ? nice(s.tdate) : null,
  ];
  const who =
    s.share === 'users' ? tr`Shared with people signed in to this site.` : tr`Shared with anyone who has the link.`;
  frame(
    el('h1', {
      textContent:
        (shownTournament(s.tournament) || (s.byGuest ? tr`Shared speech` : tr`Practice speech`)) +
        (s.round ? ', ' + roundName(s.round) : ''),
    }),
    el('p', { className: 'facts', textContent: facts.filter(Boolean).join(' · ') }),
    s.motion ? el('p', { className: 'motion', textContent: s.motion }) : null,
    el('p', { className: 'soft', textContent: who + (s.team ? ' ' + tr`You can also open it in your team.` : '') }),
    el('h2', { className: 'read-h', textContent: tr`Transcript` }),
    el('div', { className: 'read plain-read' }, ...s.transcript.split(/\n{2,}/).map(p => el('p', { textContent: p }))),
    el(
      'section',
      { className: 'visitors' },
      el('h2', { textContent: tr`Comments from visitors` }),
      s.comments.length
        ? el('ul', { className: 'notes' }, ...s.comments.map(c => visitorComment(c, again)))
        : el('p', { className: 'soft', textContent: s.guests ? tr`No comments yet.` : tr`Comments are turned off.` }),
      s.guests ? commentForm(key, s.signedIn, again) : null,
    ),
  );
}
function commentForm(key, signedIn, again) {
  const name = signedIn ? null : el('input', { type: 'text', id: 'v-name', autocomplete: 'name', maxLength: 60 }),
    text = el('textarea', { id: 'v-text', rows: 4 });
  const form = el(
    'form',
    { id: 'v-form', className: 'visit-form', noValidate: true },
    el('h3', { textContent: tr`Leave a comment` }),
    name ? field(tr`Your name`, name) : null,
    field(tr`Comment`, text),
    el('p', { className: 'bad', id: 'v-err', role: 'alert' }),
    el('button', { className: 'main', id: 'v-send', textContent: tr`Add comment` }),
    name
      ? el('p', {
          className: 'soft',
          textContent: tr`Your name and comment are shown to everyone who can read this speech.`,
        })
      : null,
  );
  form.onsubmit = async e => {
    e.preventDefault();
    $('v-send').disabled = true;
    $('v-err').textContent = '';
    try {
      await api('POST', `/public/speeches/${key}/comments`, { name: name?.value, text: text.value });
      toast(tr`Your comment is added.`);
      await again();
    } catch (x) {
      $('v-err').textContent = x.message;
      $('v-send').disabled = false;
    }
  };
  return form;
}
