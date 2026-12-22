// The Competition record tab: each speaker's public results on Debate Directory, matched by name
import { $, act, api, dateTime, dec, el, label, newTab, nice, state, tr, update } from '../core.js';
import { chooseProfile } from './choose.js';
import { forgetCharts, lineChart, rangeOf } from './chart.js';

export const records = {
  name: 'record',
  title: () => tr`Competition record`,
  part: 'record',
  shown: () => !!state.cur.records, // null when Debate Directory is off
  draw,
  // A first lookup takes a few seconds
  busy: () => Object.values(state.cur.records || {}).some(r => r.status === 'pending' || r.update === 'running'),
};

// [day, value, tournament] for the two charts
const speaksOf = r => (r.tours || []).filter(t => t.speaks != null).map(t => [t.date, t.speaks, t.name]);
const ratingsOf = r => r.curve || [];

function draw() {
  const { records: all, speakers } = state.cur,
    box = $('record');
  const unfolded = [...box.querySelectorAll('section')].map(s => s.querySelector('details')?.open);
  update(box, [all, speakers], () => {
    const found = speakers.map(s => all[s.id]).filter(r => r.status === 'found');
    // Both speakers' charts have the same axes, so they can be compared
    const scale = {
      speaks: rangeOf(found.map(speaksOf)),
      ratings: rangeOf(found.map(ratingsOf)),
      motions: Math.max(0.1, ...found.flatMap(r => r.motions.map(m => Math.abs(m.diff)))),
    };
    forgetCharts();
    return [...speakers.map((s, i) => card(s, all[s.id], scale, unfolded[i])), credit(found.length)];
  });
}
const credit = found =>
  el(
    'p',
    { className: 'soft credit' },
    tr`Data from` + ' ',
    newTab('https://debatedirectory.com/', 'BP Debate Directory'),
    found
      ? '. ' +
          tr`Records are saved here and change only when someone updates them. Names are matched automatically, so check that it is the right person.`
      : '.',
  );
const soft = (textContent, more) => el('p', { className: 'soft', textContent, ...more });
const profileUrl = url => (/^https:\/\//.test(url) ? url : '#');

/* ---------- a speaker's card ---------- */
function card(s, r, scale, unfolded) {
  const can = s.id === state.me.id || state.me.role === 'admin',
    head = el('h2', { textContent: label(s) });
  const change = textContent =>
    can
      ? el('button', { className: 'mini', id: 'dir-' + s.id, textContent, onclick: () => chooseProfile(s, r) })
      : null;
  const lookUp = text =>
    can
      ? el('button', {
          className: 'mini',
          id: 'dir-up-' + s.id,
          disabled: r.update === 'running',
          textContent: r.update === 'running' ? tr`Updating…` : text,
          onclick: async e => {
            e.target.disabled = true;
            await act(() => api('POST', `/users/${s.id}/directory`));
            e.target.disabled = false;
          },
        })
      : null;
  const acts = (...buttons) => el('div', { className: 'acts' }, ...buttons);

  if (r.status === 'many')
    return el(
      'section',
      {},
      head,
      soft(tr`Several people on Debate Directory have this name.` + (can ? ' ' + tr`Choose the right one.` : '')),
      el('ul', { className: 'people' }, ...r.people.map(p => person(s, p, can))),
      acts(change(tr`None of these`)),
    );
  if (r.status !== 'found') {
    const [text, again] = why(r.status);
    return el(
      'section',
      {},
      head,
      soft(text),
      again && r.fetched ? savedLine(r) : null,
      acts(again ? lookUp(again) : null, change(tr`Find profile`)),
    );
  }
  return el(
    'section',
    {},
    head,
    el(
      'p',
      { className: 'soft' },
      (r.chosen ? tr`Profile` : tr`Matched by name`) + ': ',
      newTab(profileUrl(r.url), r.name),
      r.institution ? ', ' + r.institution : '',
    ),
    savedLine(r),
    acts(lookUp(tr`Update record`), change(tr`Wrong person?`)),
    ...results(r, scale),
    tournaments(r, unfolded),
  );
}
// Why there is no record, and the button that looks again, if that can help
function why(status) {
  if (status === 'pending') return [tr`Looking up this name on Debate Directory. The first time can take a minute.`];
  if (status === 'failed')
    return [tr`Debate Directory could not be reached. The name was not looked up yet.`, tr`Try again`];
  if (status === 'off') return [tr`No competition record is shown.`];
  return [
    tr`No profile with this name is available on Debate Directory. The site sometimes hides profiles during a tournament.`,
    tr`Check again`,
  ];
}
function savedLine(r) {
  const when = r.fetched ? tr`Saved ${dateTime(r.fetched)}.` : '';
  return soft(r.update === 'failed' ? tr`The last update failed, so this is the older record. ${when}` : when, {
    role: 'status',
  });
}
// One of several people with the same name
function person(s, p, can) {
  const url = profileUrl(p.url),
    facts = [p.institution, tr('{0} tournaments', p.tournaments), p.last && tr`last seen ${nice(p.last)}`];
  return el(
    'li',
    {},
    el('div', {}, newTab(url, p.name), soft(facts.filter(Boolean).join(', '))),
    can
      ? el('button', {
          className: 'main',
          textContent: tr`Choose`,
          onclick: () => act(() => api('PUT', `/users/${s.id}/directory`, { value: url })),
        })
      : null,
  );
}

/* ---------- the results ---------- */
function results(r, scale) {
  const number = (name, value) =>
      el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value ?? '—' })),
    fixed = (value, digits) => (value == null ? null : dec(value.toFixed(digits)));
  const speaks = speaksOf(r),
    ratings = ratingsOf(r);
  return [
    el(
      'dl',
      {},
      number(tr`Speaks (last 30)`, fixed(r.speaks, 1)),
      number(tr`Rating`, r.rating),
      number(tr`Peak rating`, r.peak),
      number(tr`Points per prelim`, fixed(r.points, 2)),
    ),
    speaks.length
      ? lineChart(tr`Speaker average at each tournament`, speaks, scale.speaks, 1)
      : soft(tr`No speaker scores published.`),
    ratings.length
      ? lineChart(tr`Skill rating over time`, ratings, scale.ratings, 0)
      : soft(tr`Not enough tournaments for a rating history yet.`),
    el('h3', { textContent: tr`Points by motion type` }),
    soft(
      tr`Points per round above or below what was expected against those opponents, compared with the speaker’s own average.`,
    ),
    r.motions.length
      ? el('ul', { className: 'bars' }, ...r.motions.map(m => motionBar(m, scale.motions)))
      : soft(tr`No motion type has 5 or more rounds yet.`),
  ];
}
// From the middle to the right for more points than expected, to the left for fewer
function motionBar(m, most) {
  const below = m.diff < 0,
    width = (Math.abs(m.diff) / most) * 50,
    bar = el('i', { className: below ? 'neg' : 'pos' }),
    sign = m.diff > 0 ? '+' : below ? '−' : '';
  bar.style.width = width + '%';
  bar.style.left = (below ? 50 - width : 50) + '%';
  return el(
    'li',
    {},
    el('span', {}, tr(m.type), el('small', { textContent: ' ' + tr('{0} rounds', m.rounds) })),
    el('div', { className: 'track', ariaHidden: 'true' }, bar),
    el('b', { textContent: sign + dec(Math.abs(m.diff).toFixed(2)) }),
  );
}
function tournaments(r, open = false) {
  const heads = [tr`Date`, tr`Tournament`, tr`Speaker average`];
  const row = t =>
    el(
      'tr',
      {},
      ...[nice(t.date), t.name, t.speaks == null ? '—' : dec(t.speaks.toFixed(1))].map((textContent, i) => {
        const cell = el('td', { textContent });
        cell.dataset.l = heads[i]; // on a phone, each cell shows its heading
        return cell;
      }),
    );
  return el(
    'details',
    { open },
    el('summary', { textContent: tr`All ${r.tours.length} tournaments` }),
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ...heads.map(textContent => el('th', { textContent })))),
      el('tbody', {}, ...[...r.tours].reverse().map(row)),
    ),
  );
}
