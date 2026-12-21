'use strict';
// Small functions on their own, without a server: the calendar's months and marks, and how tournaments are matched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-unit-'));
process.env.DATA_DIR = dir;
process.env.DIRECTORY = 'off'; // lib/calendar.js opens a database when it loads
const { merge, addDays, daysBetween, dayOf } = require('./lib/calendar');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const grid = () => import(pathToFileURL(path.join(__dirname, 'public/js/calgrid.js')).href);

test('months: shifting, last days, and weeks that start on Monday', async () => {
  const { shift, lastDay, monthCells, daysFrom, monthOf } = await grid();
  assert.equal(shift('2026-12', 1), '2027-01');
  assert.equal(shift('2026-01', -1), '2025-12');
  assert.equal(shift('2026-05', -13), '2025-04');
  assert.equal(shift('2026-05', 24), '2028-05');
  assert.equal(lastDay('2026-02'), '2026-02-28');
  assert.equal(lastDay('2024-02'), '2024-02-29');
  assert.equal(lastDay('2026-12'), '2026-12-31');
  const feb = monthCells('2026-02'); // 1 February 2026 is a Sunday, so six empty cells come first
  assert.equal(feb.filter(c => c === null).length, 6);
  assert.equal(feb[6], '2026-02-01');
  assert.equal(feb.length, 34);
  assert.equal(monthCells('2024-01')[0], '2024-01-01', 'a month that starts on Monday has no empty cells');
  assert.equal(monthCells('2026-03').length, 6 + 31, 'a month that needs six rows');
  assert.deepEqual(daysFrom('2026-02-27', '2026-03-02'), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  assert.deepEqual(daysFrom('2026-03-02', '2026-03-01'), []);
  assert.equal(monthOf('2026-03-15'), '2026-03');
});

test('marks: which marks go on which day, with filters', async () => {
  const { marks } = await grid();
  const data = {
    from: '2026-03-01',
    to: '2026-03-31',
    tours: [
      { kind: 'directory', date: '2026-03-13', end: '', speakers: [1] },
      { kind: 'planned', date: '2026-03-30', end: '2026-04-02', speakers: [2] },
      { kind: 'both', date: '2026-03-13', end: '', speakers: [1, 2] },
    ],
    practice: [{ user: 2, date: '2026-03-05' }],
    items: [{ id: 1, due: '2026-03-13' }],
    done: [{ id: 1, user: 1, date: '2026-03-12' }],
    levels: [
      { user: 1, before: null, after: 5, date: '2026-03-12' },
      { user: 2, before: 5, after: null, date: '2026-03-12' },
      { user: 1, before: 6, after: 4, date: '2026-03-20' },
      { user: 2, before: 4, after: 8, date: '2026-03-20' },
    ],
  };
  let m = marks(data);
  assert.deepEqual(
    m.get('2026-03-13').map(x => x.kind),
    ['both', 'directory', 'due'],
    'tournaments first, in the order of the legend',
  );
  assert.deepEqual(
    [...m.keys()].filter(d => d >= '2026-03-30'),
    ['2026-03-30', '2026-03-31'],
    'a planned tournament is on each of its days, but only inside the months asked for',
  );
  assert.deepEqual(
    m.get('2026-03-12').map(x => x.kind),
    ['done', 'up', 'down'],
    'first rating is up, cleared is down',
  );
  assert.deepEqual(
    m.get('2026-03-20').map(x => x.kind),
    ['up', 'down'],
  );
  m = marks(data, 2);
  assert.deepEqual(
    m.get('2026-03-13').map(x => x.kind),
    ['both', 'due'],
    "one speaker: their tournaments, and the team's due dates",
  );
  assert.deepEqual(
    m.get('2026-03-12').map(x => x.kind),
    ['down'],
  );
  assert.ok(m.has('2026-03-05'));
  m = marks(data, 1, new Set(['due', 'both', 'up']));
  assert.deepEqual(
    m.get('2026-03-13').map(x => x.kind),
    ['directory'],
  );
  assert.deepEqual(
    m.get('2026-03-12').map(x => x.kind),
    ['done'],
  );
  assert.ok(!m.has('2026-03-05'));
});

test('tournaments: recorded speeches meet Debate Directory, plans give way', () => {
  assert.equal(addDays('2026-02-27', 3), '2026-03-02');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(daysBetween('2026-03-13', '2026-03-16'), 3);
  assert.equal(
    dayOf(Date.UTC(2026, 2, 5, 23, 30), -60),
    '2026-03-06',
    'half past midnight in Belgrade is the next day',
  );
  assert.equal(dayOf(Date.UTC(2026, 2, 5, 23, 30), 0), '2026-03-05');
  const dd = (name, date, speakers = [1]) => ({ name, date, speakers }),
    rec = (name, date, speakers = [1], speeches = 1) => ({ name, date, speakers, speeches });
  const kinds = t => t.map(x => [x.kind, x.name, x.date]);
  // The same day, or up to three days later, is the same tournament; four days later or a day earlier is not
  assert.deepEqual(kinds(merge([rec('Open', '2026-03-13')], [dd('Belgrade Open', '2026-03-13')], [])), [
    ['both', 'Belgrade Open', '2026-03-13'],
  ]);
  assert.deepEqual(kinds(merge([rec('Open', '2026-03-16')], [dd('Belgrade Open', '2026-03-13')], [])), [
    ['both', 'Belgrade Open', '2026-03-13'],
  ]);
  assert.deepEqual(kinds(merge([rec('Open', '2026-03-17')], [dd('Belgrade Open', '2026-03-13')], [])), [
    ['directory', 'Belgrade Open', '2026-03-13'],
    ['recorded', 'Open', '2026-03-17'],
  ]);
  assert.deepEqual(kinds(merge([rec('Open', '2026-03-12')], [dd('Belgrade Open', '2026-03-13')], [])), [
    ['recorded', 'Open', '2026-03-12'],
    ['directory', 'Belgrade Open', '2026-03-13'],
  ]);
  // The nearest one wins; several recorded groups can join one tournament, and their speakers and speeches add up
  let t = merge(
    [rec('Cup', '2026-03-15', [2], 3), rec('Cup day 2', '2026-03-16', [1], 2)],
    [dd('Early', '2026-03-12'), dd('Cup', '2026-03-14')],
    [],
  );
  assert.deepEqual(kinds(t), [
    ['directory', 'Early', '2026-03-12'],
    ['both', 'Cup', '2026-03-14'],
  ]);
  assert.deepEqual(t[1].speakers, [1, 2]);
  assert.equal(t[1].speeches, 5);
  assert.deepEqual(t[1].also, ['Cup day 2'], 'a name that differs only in case is not listed again');
  // A plan disappears when a tournament is on its days (or within three days of its start); otherwise it stays
  const plan = (id, start, end = '') => ({ id, user_id: 1, name: 'Plan ' + id, start, end });
  t = merge(
    [rec('Open', '2026-03-14')],
    [dd('Far', '2026-05-20')],
    [plan(1, '2026-03-12'), plan(2, '2026-05-10', '2026-05-21'), plan(3, '2026-06-01'), plan(4, '2026-03-15')],
  );
  assert.deepEqual(kinds(t), [
    ['recorded', 'Open', '2026-03-14'],
    ['planned', 'Plan 4', '2026-03-15'],
    ['directory', 'Far', '2026-05-20'],
    ['planned', 'Plan 3', '2026-06-01'],
  ]);
  assert.equal(t[1].plan, 4);
});
