import { state, $, api, dec, dialog, el, label, ms, nice, tr } from './core.js';
import { act, poll, route } from './main.js';

/* ---------- competition record (Debate Directory) ---------- */
let recordTimer;
export function waitForRecords() {
  // a first lookup takes a few seconds
  clearTimeout(recordTimer);
  const busy =
    state.tab === 'speeches' || state.tab === 'upload'
      ? state.cur?.talks?.speeches.some(s => ['uploading', 'queued', 'running'].includes(s.status))
      : state.cur?.records &&
        Object.values(state.cur.records).some(r => r.status === 'pending' || r.update === 'running');
  if (busy)
    recordTimer = setTimeout(() => {
      if (state.cur && !$('dlg').open) poll();
      else waitForRecords();
    }, 3000);
}
const svg = (t, a = {}, ...k) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', t);
  for (const n in a) e.setAttribute(n, a[n]);
  e.append(...k);
  return e;
};
const sizes = new ResizeObserver(es => es.forEach(e => e.target.redraw?.()));
// One line over time. pts are [date, value, tooltip title]; both speakers share the same axes, so they can be compared
function lineChart(title, pts, range, digits) {
  const box = el('div', {
    className: 'plot',
    tabIndex: 0,
    role: 'img',
    ariaLabel: tr`${title}. ${pts.length} points, from ${dec(pts[0][1].toFixed(digits))} on ${nice(pts[0][0])} to ${dec(pts.at(-1)[1].toFixed(digits))} on ${nice(pts.at(-1)[0])}. Use the arrow keys to read each one.`,
  });
  const tip = el('div', { className: 'tip', hidden: true });
  let at = -1,
    width = 0,
    show;
  box.redraw = () => {
    const W = box.clientWidth;
    if (!W || W === width) return;
    width = W;
    const H = 210,
      L = 44,
      R = 12,
      T = 12,
      B = 28,
      [x0, x1, lo, hi] = range,
      X = d => L + ((ms(d) - x0) / (x1 - x0)) * (W - L - R),
      Y = v => T + ((hi - v) / (hi - lo)) * (H - T - B);
    const s = svg('svg', { width: W, height: H, 'aria-hidden': 'true' }),
      raw = (hi - lo) / 6,
      p = 10 ** Math.floor(Math.log10(raw)),
      step = [1, 2, 5, 10].find(m => m * p >= raw) * p;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step)
      s.append(
        svg('line', { class: 'grid', x1: L, x2: W - R, y1: Y(v), y2: Y(v) }),
        svg('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, dec(String(+v.toFixed(2)))),
      );
    const y0 = new Date(x0).getUTCFullYear(),
      y1 = new Date(x1).getUTCFullYear(),
      every = Math.ceil((y1 - y0 + 1) / Math.max(1, Math.floor((W - L) / 56)));
    for (let y = y0; y <= y1; y += every) {
      const x = X(y + '-01-01');
      if (x >= L && x <= W - 24)
        s.append(
          svg('line', { class: 'grid', x1: x, x2: x, y1: H - B, y2: H - B + 5 }),
          svg('text', { x, y: H - 8, 'text-anchor': 'middle' }, String(y)),
        );
    }
    const q = pts.map(p => [X(p[0]), Y(p[1])]),
      cross = svg('line', { class: 'cross', y1: T, y2: H - B, visibility: 'hidden' }),
      dot = svg('circle', { class: 'dot', r: 6, visibility: 'hidden' });
    s.append(
      cross,
      svg('path', { class: 'line', d: q.map((c, i) => (i ? 'L' : 'M') + c.map(n => n.toFixed(1)).join(' ')).join('') }),
    );
    if (q.length <= W / 16) s.append(...q.map(c => svg('circle', { class: 'dot', cx: c[0], cy: c[1], r: 4 })));
    s.append(dot);
    show = i => {
      at = i;
      const on = i >= 0;
      tip.hidden = !on;
      for (const e of [cross, dot]) e.setAttribute('visibility', on ? 'visible' : 'hidden');
      if (!on) return;
      const [x, y] = q[i];
      cross.setAttribute('x1', x);
      cross.setAttribute('x2', x);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      tip.replaceChildren(
        el('b', { textContent: dec(pts[i][1].toFixed(digits)) }),
        el('span', { textContent: pts[i][2] || '' }),
        el('span', { textContent: nice(pts[i][0]) }),
      );
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px';
      tip.style.top = (y > H / 2 ? y - tip.offsetHeight - 14 : y + 14) + 'px';
    };
    box.onpointermove = box.onpointerdown = e => {
      const x = e.clientX - box.getBoundingClientRect().left;
      show(q.reduce((b, c, i) => (Math.abs(c[0] - x) < Math.abs(q[b][0] - x) ? i : b), 0));
    };
    box.replaceChildren(s, tip);
    show(-1);
  };
  box.onpointerleave = box.onblur = () => show?.(-1);
  box.onkeydown = e => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) {
      e.preventDefault();
      show(Math.max(0, Math.min(pts.length - 1, at < 0 ? pts.length - 1 : at + d)));
    }
  };
  sizes.observe(box);
  return el('figure', {}, el('figcaption', { textContent: title }), box);
}
function rangeOf(series) {
  const p = series.flat();
  if (!p.length) return null;
  const t = p.map(x => ms(x[0])),
    v = p.map(x => x[1]),
    pad = (Math.max(...v) - Math.min(...v)) * 0.12 || 1,
    a = Math.min(...t),
    b = Math.max(...t);
  return [a - (a === b ? 15e9 : 0), b + (a === b ? 15e9 : 0), Math.min(...v) - pad, Math.max(...v) + pad];
}
const speaksOf = r => (r.tours || []).filter(t => t.speaks != null).map(t => [t.date, t.speaks, t.name]),
  ratingsOf = r => r.curve || [];
const signed = v => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + dec(Math.abs(v).toFixed(2));
function motionBars(r, max) {
  if (!r.motions.length)
    return el('p', { className: 'soft', textContent: tr`No motion type has 5 or more rounds yet.` });
  return el(
    'ul',
    { className: 'bars' },
    ...r.motions.map(m => {
      const i = el('i', { className: m.diff < 0 ? 'neg' : 'pos' }),
        w = (Math.abs(m.diff) / max) * 50;
      i.style.width = w + '%';
      i.style.left = (m.diff < 0 ? 50 - w : 50) + '%';
      return el(
        'li',
        {},
        el('span', {}, tr(m.type), el('small', { textContent: ' ' + tr('{0} rounds', m.rounds) })),
        el('div', { className: 'track', ariaHidden: 'true' }, i),
        el('b', { textContent: signed(m.diff) }),
      );
    }),
  );
}
function chooseProfile(s) {
  const r = state.cur.records[s.id],
    save = v => api('PUT', `/users/${s.id}/directory`, v),
    done = async () => {
      await route();
    };
  dialog(
    tr`Find the right profile`,
    [['value', tr`Name on tabs, or a Debate Directory link`, 'text', '']],
    async v => {
      await save(v);
      await done();
    },
    {
      text: tr`Use this if the record belongs to someone else with the same name, or if tournaments spell the name differently.`,
      button: tr`Look up`,
    },
  );
  const alt = (id, t, choice) =>
    el('button', {
      type: 'button',
      className: 'mini',
      id,
      textContent: t,
      onclick: async () => {
        try {
          await save({ choice });
          $('dlg').close();
          await done();
        } catch (e) {
          $('err').textContent = e.message;
        }
      },
    });
  $('fields').append(
    el(
      'div',
      { className: 'acts' },
      alt('dir-auto', tr`Use account name`, 'auto'),
      r.status === 'off' ? null : alt('dir-off', tr`Show no record`, 'off'),
    ),
  );
}
function recordCard(s, speaks, ratings, max) {
  const r = state.cur.records[s.id],
    can = s.id === state.me.id || state.me.role === 'admin',
    head = el('h2', { textContent: label(s) });
  const change = t =>
    can
      ? el('button', { className: 'mini', id: 'dir-' + s.id, textContent: t, onclick: () => chooseProfile(s) })
      : null;
  const refresh = t =>
    can
      ? el('button', {
          className: 'mini',
          id: 'dir-up-' + s.id,
          disabled: r.update === 'running',
          textContent: r.update === 'running' ? tr`Updating\u2026` : t,
          onclick: e => {
            e.target.disabled = true;
            act(() => api('POST', `/users/${s.id}/directory`)).finally(() => (e.target.disabled = false));
          },
        })
      : null;
  const when = r.fetched
    ? tr`Saved ${new Date(r.fetched).toLocaleString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.`
    : '';
  const savedWhen = () =>
    el('p', {
      className: 'soft',
      role: 'status',
      textContent: r.update === 'failed' ? tr`The last update failed, so this is the older record. ${when}` : when,
    });
  const note = (t, b, again) =>
    el(
      'section',
      {},
      head,
      el('p', { className: 'soft', textContent: t }),
      again && r.fetched ? savedWhen() : null,
      el('div', { className: 'acts' }, again ? refresh(again) : null, change(b)),
    );
  if (r.status === 'pending')
    return note(tr`Looking up this name on Debate Directory. The first time can take a minute.`, tr`Find profile`);
  if (r.status === 'failed')
    return note(
      tr`Debate Directory could not be reached. The name was not looked up yet.`,
      tr`Find profile`,
      tr`Try again`,
    );
  if (r.status === 'off') return note(tr`No competition record is shown.`, tr`Find profile`);
  if (r.status === 'none')
    return note(
      tr`No profile with this name is available on Debate Directory. The site sometimes hides profiles during a tournament.`,
      tr`Find profile`,
      tr`Check again`,
    );
  if (r.status === 'many')
    return el(
      'section',
      {},
      head,
      el('p', {
        className: 'soft',
        textContent:
          tr`Several people on Debate Directory have this name.` + (can ? ' ' + tr`Choose the right one.` : ''),
      }),
      el(
        'ul',
        { className: 'people' },
        ...r.people.map(p => {
          const url = /^https:\/\//.test(p.url) ? p.url : '#';
          return el(
            'li',
            {},
            el(
              'div',
              {},
              el('a', { href: url, target: '_blank', rel: 'noopener', textContent: p.name }),
              el('p', {
                className: 'soft',
                textContent: [
                  p.institution,
                  tr('{0} tournaments', p.tournaments),
                  p.last && tr`last seen ${nice(p.last)}`,
                ]
                  .filter(Boolean)
                  .join(', '),
              }),
            ),
            can
              ? el('button', {
                  className: 'main',
                  textContent: tr`Choose`,
                  onclick: () => act(() => api('PUT', `/users/${s.id}/directory`, { value: url })),
                })
              : null,
          );
        }),
      ),
      el('div', { className: 'acts' }, change(tr`None of these`)),
    );
  const stat = (l, v) => el('div', {}, el('dt', { textContent: l }), el('dd', { textContent: v ?? '\u2014' })),
    sp = speaksOf(r),
    ra = ratingsOf(r);
  return el(
    'section',
    {},
    head,
    el(
      'p',
      { className: 'soft' },
      (r.chosen ? tr`Profile` : tr`Matched by name`) + ': ',
      el('a', {
        href: /^https:\/\//.test(r.url) ? r.url : '#',
        target: '_blank',
        rel: 'noopener',
        textContent: r.name,
      }),
      r.institution ? ', ' + r.institution : '',
    ),
    savedWhen(),
    el('div', { className: 'acts' }, refresh(tr`Update record`), change(tr`Wrong person?`)),
    el(
      'dl',
      {},
      stat(tr`Speaks (last 30)`, r.speaks == null ? null : dec(r.speaks.toFixed(1))),
      stat(tr`Rating`, r.rating),
      stat(tr`Peak rating`, r.peak),
      stat(tr`Points per prelim`, r.points == null ? null : dec(r.points.toFixed(2))),
    ),
    sp.length
      ? lineChart(tr`Speaker average at each tournament`, sp, speaks, 1)
      : el('p', { className: 'soft', textContent: tr`No speaker scores published.` }),
    ra.length
      ? lineChart(tr`Skill rating over time`, ra, ratings, 0)
      : el('p', { className: 'soft', textContent: tr`Not enough tournaments for a rating history yet.` }),
    el('h3', { textContent: tr`Points by motion type` }),
    el('p', {
      className: 'soft',
      textContent: tr`Points per round above or below what was expected against those opponents, compared with the speaker\u2019s own average.`,
    }),
    motionBars(r, max),
    el(
      'details',
      {},
      el('summary', { textContent: tr`All ${r.tours.length} tournaments` }),
      el(
        'table',
        {},
        el(
          'thead',
          {},
          el('tr', {}, ...[tr`Date`, tr`Tournament`, tr`Speaker average`].map(h => el('th', { textContent: h }))),
        ),
        el(
          'tbody',
          {},
          ...[...r.tours].reverse().map(t =>
            el(
              'tr',
              {},
              ...[
                [tr`Date`, nice(t.date)],
                [tr`Tournament`, t.name],
                [tr`Speaker average`, t.speaks == null ? '\u2014' : dec(t.speaks.toFixed(1))],
              ].map(([l, textContent]) => {
                const c = el('td', { textContent });
                c.dataset.l = l;
                return c;
              }),
            ),
          ),
        ),
      ),
    ),
  );
}
export function drawRecords() {
  const sig = JSON.stringify([state.cur.records, state.cur.speakers]);
  if ($('record').sig === sig) return;
  $('record').sig = sig;
  const open = [...$('record').querySelectorAll('section')].map(s => s.querySelector('details')?.open),
    focus = document.activeElement?.id,
    rs = state.cur.speakers.map(s => state.cur.records[s.id]),
    found = rs.filter(r => r.status === 'found');
  const speaks = rangeOf(found.map(speaksOf)),
    ratings = rangeOf(found.map(ratingsOf)),
    max = Math.max(0.1, ...found.flatMap(r => r.motions.map(m => Math.abs(m.diff))));
  sizes.disconnect();
  $('record').replaceChildren(
    ...state.cur.speakers.map(s => recordCard(s, speaks, ratings, max)),
    el(
      'p',
      { className: 'soft credit' },
      tr`Data from` + ' ',
      el('a', {
        href: 'https://debatedirectory.com/',
        target: '_blank',
        rel: 'noopener',
        textContent: 'BP Debate Directory',
      }),
      found.length
        ? '. ' +
            tr`Records are saved here and change only when someone updates them. Names are matched automatically, so check that it is the right person.`
        : '.',
    ),
  );
  $('record')
    .querySelectorAll('section')
    .forEach((s, i) => {
      const d = s.querySelector('details');
      if (d && open[i]) d.open = true;
    });
  if (focus?.startsWith('dir-')) $(focus)?.focus();
}
