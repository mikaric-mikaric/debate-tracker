'use strict';
// Small functions on their own, without a server: the calendar's months and marks, how tournaments are matched,
// the speech timer's formats and bells, and how Markdown reference files are read.
const { ROOT, settingsFor, tempDir, removeDir } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const zlib = require('node:zlib');

const dir = tempDir('units');
Object.assign(process.env, settingsFor(dir)); // some of the files below open a database when they load
test.after(() => removeDir(dir));
const { esc, fold } = require('../lib/calendar/ics');
const { merge } = require('../lib/calendar/merge');
const { addDays, daysBetween, dayOf } = require('../lib/util/days');

// The page's modules that need no page
const load = file => import(pathToFileURL(path.join(ROOT, 'public/js', file)).href);
const grid = () => load('calendar/grid.js');
const timing = () => load('timer/timing.js');
const md = () => load('markdown/parse.js');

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

test('speech timer: formats, their speeches and prep time', async () => {
  const { FORMATS, formatById } = await timing();
  const f = id => formatById(id),
    roles = id => f(id).speeches.map(s => s.role),
    minutes = id => f(id).speeches.map(s => s.length / 60);
  assert.deepEqual(roles('bp'), ['PM', 'LO', 'DPM', 'DLO', 'MG', 'MO', 'GW', 'OW']);
  assert.ok(f('bp').speeches.every(s => s.length === 420 && s.poi[0] === 60 && s.poi[1] === 360));
  assert.deepEqual(
    roles('ws'),
    ['P1', 'O1', 'P2', 'O2', 'P3', 'O3', 'OR', 'PR'],
    'sides alternate, Opposition replies first',
  );
  assert.deepEqual(minutes('ws'), [8, 8, 8, 8, 8, 8, 4, 4]);
  assert.deepEqual(f('ws').speeches[0].poi, [60, 420]);
  assert.equal(f('ws').speeches[6].poi, null, 'no points of information in a reply');
  assert.deepEqual(roles('ap'), ['PM', 'LO', 'DPM', 'DLO', 'GW', 'OW', 'OR', 'GR']);
  assert.deepEqual(minutes('ap'), [7, 7, 7, 7, 7, 7, 4, 4]);
  assert.deepEqual(roles('ld'), ['AC', 'CX', 'NC', 'CX', '1AR', 'NR', '2AR']);
  assert.deepEqual(minutes('ld'), [6, 3, 7, 3, 4, 6, 3]);
  assert.deepEqual(f('ld').prep, { length: 240, sides: ['Affirmative', 'Negative'] });
  assert.deepEqual(roles('pf'), ['PC', 'CC', 'CF', 'PR', 'CR', 'CF', 'PS', 'CS', 'GCF', 'PFF', 'CFF']);
  assert.deepEqual(minutes('pf'), [4, 4, 3, 4, 4, 3, 3, 3, 3, 2, 2]);
  assert.equal(f('pf').prep.length, 180);
  assert.ok(
    ['ld', 'pf'].every(id => f(id).speeches.every(s => !s.poi)),
    'no points of information in LD and PF',
  );
  assert.equal(formatById('nonsense').id, 'bp', 'an unknown format falls back to the first');
  assert.deepEqual(
    FORMATS.map(x => x.id),
    ['bp', 'ws', 'ap', 'ld', 'pf'],
  );
});

test('speech timer: a custom speech', async () => {
  const { custom, formatById } = await timing();
  assert.deepEqual(custom(5, true).speeches[0], { role: '', name: 'Speech', length: 300, poi: [60, 240] });
  assert.equal(custom(5, false).speeches[0].poi, null);
  assert.equal(custom(5, false).pois, false);
  assert.equal(custom(2, true).speeches[0].poi, null, 'two minutes leave no time between the protected minutes');
  assert.deepEqual(custom(3, true).speeches[0].poi, [60, 120]);
  assert.equal(custom(0, false).speeches[0].length, 60, 'at least one minute');
  assert.equal(custom(99, false).speeches[0].length, 3600, 'at most an hour');
  assert.equal(custom('abc', false).speeches[0].length, 60);
  assert.equal(custom('7.4', false).speeches[0].length, 420);
  assert.equal(formatById('custom', 10, true).speeches[0].length, 600);
});

test('speech timer: bells', async () => {
  const { bells, bellsAfter, custom, formatById } = await timing();
  const pm = formatById('bp').speeches[0],
    reply = formatById('ws').speeches[7];
  assert.deepEqual(bells(pm), [
    { at: 60, count: 1 },
    { at: 360, count: 1 },
    { at: 420, count: 2 },
    { at: 435, count: 3 },
  ]);
  assert.deepEqual(bells(reply), [
    { at: 240, count: 2 },
    { at: 255, count: 3 },
  ]);
  assert.deepEqual(bells(custom(1, false).speeches[0]), [
    { at: 60, count: 2 },
    { at: 75, count: 3 },
  ]);
  assert.deepEqual(
    bellsAfter(pm, 60).map(b => b.at),
    [360, 420, 435],
    'a bell that has just rung is not rung again',
  );
  assert.deepEqual(
    bellsAfter(pm, 59.9).map(b => b.at),
    [60, 360, 420, 435],
  );
  assert.deepEqual(bellsAfter(pm, 435), []);
});

test('speech timer: protected time, points of information, grace and the last 30 seconds', async () => {
  const { phase, formatById } = await timing();
  const pm = formatById('bp').speeches[0],
    ac = formatById('ld').speeches[0],
    at = (s, t) => phase(s, t).phase;
  assert.deepEqual(
    [0, 59.9, 60, 200, 359.9, 360, 419.9, 420, 434.9, 435, 900].map(t => at(pm, t)),
    ['protected', 'protected', 'open', 'open', 'open', 'protected', 'protected', 'grace', 'grace', 'over', 'over'],
  );
  assert.deepEqual(
    [0, 359, 360, 374, 375].map(t => at(ac, t)),
    ['speaking', 'speaking', 'grace', 'grace', 'over'],
  );
  assert.equal(phase(pm, 389).last, false);
  assert.equal(phase(pm, 390).last, true, 'the last 30 seconds');
  assert.equal(phase(pm, 419.5).last, true);
  assert.equal(phase(pm, 420).last, false, 'after time is not the last 30 seconds');
  assert.equal(phase(pm, 100).left, 320);
  assert.equal(phase(pm, 430).left, -10);
});

test('speech timer: m:ss', async () => {
  const { clock, remaining } = await timing();
  assert.equal(clock(0), '0:00');
  assert.equal(clock(59.99), '0:59');
  assert.equal(clock(60), '1:00');
  assert.equal(clock(425.7), '7:05');
  assert.equal(clock(3600), '60:00');
  assert.equal(clock(-3), '0:00');
  assert.equal(clock(1 - 1e-12), '0:01', 'a rounding error just short of a second still counts it');
  assert.equal(remaining(420), '7:00');
  assert.equal(remaining(419.2), '7:00', 'the time left counts down whole seconds');
  assert.equal(remaining(0.4), '0:01');
  assert.equal(remaining(0), '0:00');
  assert.equal(remaining(-5), '0:00');
});

test('markdown: bold, italic, code and web links inside a line', async () => {
  const { inline } = await md();
  assert.deepEqual(inline('plain words'), ['plain words']);
  assert.deepEqual(inline('a **b** c'), ['a ', { t: 'strong', text: 'b' }, ' c']);
  assert.deepEqual(inline('*one* and _two_'), [{ t: 'em', text: 'one' }, ' and ', { t: 'em', text: 'two' }]);
  assert.deepEqual(inline('run `npm test`'), ['run ', { t: 'code', text: 'npm test' }]);
  assert.deepEqual(inline('see [the site](https://example.com/a)'), [
    'see ',
    { t: 'a', href: 'https://example.com/a', text: 'the site' },
  ]);
  assert.deepEqual(inline('[x](javascript:alert(1))'), ['[x](javascript:alert(1))'], 'only web links become links');
  assert.deepEqual(inline('snake_case_name and 2*3*4'), ['snake_case_name and 2*3*4'], 'inside words nothing changes');
  assert.deepEqual(inline('<b>tag</b>'), ['<b>tag</b>'], 'HTML stays text');
  assert.deepEqual(inline(''), ['']);
});

test('markdown: headings, paragraphs, lists, quotes, code and rules', async () => {
  const { parse } = await md();
  const t = s => [s];
  assert.deepEqual(parse('\uFEFF# Title #\n\nOne\nline\n\n###### Six'), [
    { t: 'h', level: 1, text: t('Title') },
    { t: 'p', text: t('One line') },
    { t: 'h', level: 6, text: t('Six') },
  ]);
  assert.deepEqual(parse('- a\n* b\n  goes on\n1. one\n2) two\nafter'), [
    { t: 'ul', items: [t('a'), ['b', ' ', 'goes on']] },
    { t: 'ol', items: [t('one'), t('two')] },
    { t: 'p', text: t('after') },
  ]);
  assert.deepEqual(parse('> first\n> same\n>\n> second\n\nout'), [
    { t: 'quote', paras: [t('first same'), t('second')] },
    { t: 'p', text: t('out') },
  ]);
  assert.deepEqual(parse('```\n# not a heading\n  kept\n```\n---\n***'), [
    { t: 'pre', text: '# not a heading\n  kept' },
    { t: 'hr' },
    { t: 'hr' },
  ]);
  assert.deepEqual(parse('~~~\nnever closed'), [{ t: 'pre', text: 'never closed' }], 'a code block runs to the end');
  assert.deepEqual(parse('#no space\r\nnext'), [{ t: 'p', text: t('#no space next') }]);
  assert.deepEqual(parse(''), []);
});

test("a calendar day's one icon follows the order the user chose", async () => {
  const { firstKind, FIRST, KINDS } = await grid();
  const day = (...kinds) => kinds.map(kind => ({ kind }));
  assert.deepEqual([...FIRST].sort(), [...KINDS].sort(), 'every kind has a place');
  assert.equal(firstKind(day('both', 'planned', 'practice')), 'planned');
  assert.equal(firstKind(day('directory', 'recorded', 'both')), 'both');
  assert.equal(firstKind(day('directory', 'recorded')), 'recorded');
  assert.equal(firstKind(day('practice', 'directory')), 'directory');
  assert.equal(firstKind(day('due', 'practice', 'up')), 'practice');
  assert.equal(firstKind(day('done', 'due')), 'due');
  assert.equal(firstKind(day('down', 'up', 'done')), 'done');
  assert.equal(firstKind(day('down', 'up')), 'up');
  assert.equal(firstKind(day('down')), 'down');
  assert.equal(firstKind([]), null);
});

test('calendar text cannot start a line of its own', () => {
  assert.equal(esc('a\r\nb\nc\rd'), 'a\\nb\\nc\\nd');
  assert.equal(esc('x;y,z\\'), 'x\\;y\\,z\\\\');
  assert.ok(!/[\r\n]/.test(esc('Team\rBEGIN:VEVENT\rSUMMARY:x')));
});

test('long lines of the calendar file are cut at 75 bytes, never inside a letter', () => {
  assert.equal(fold('SUMMARY:short'), 'SUMMARY:short');
  const text = 'SUMMARY:' + 'čćžšđ 🎤 '.repeat(30),
    lines = fold(text).split('\r\n');
  assert.ok(lines.length > 5);
  for (const l of lines) assert.ok(Buffer.byteLength(l) <= 75, l);
  assert.ok(lines.slice(1).every(l => l.startsWith(' ')));
  assert.equal(lines.map((l, i) => (i ? l.slice(1) : l)).join(''), text, 'nothing is lost');
  assert.doesNotMatch(lines.join(''), /\ufffd/);
});

test('a zip made in the browser can be read again, names and texts in every script', async () => {
  const { zip } = await load('speeches/zip.js'),
    files = [
      ['2026-12-01 Beograd Open.md', '**Motion:** THW test\n'],
      ['Ћирилица č.md', 'Поштовани судије, đaci'],
      ['Empty.md', ''],
    ],
    bytes = Buffer.from(await zip(files).arrayBuffer());
  // The list at the end says where each file is
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), files.length);
  let at = bytes.readUInt32LE(end + 16);
  for (const [name, text] of files) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const crc = bytes.readUInt32LE(at + 16),
      size = bytes.readUInt32LE(at + 24),
      long = bytes.readUInt16LE(at + 28),
      start = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.toString('utf8', at + 46, at + 46 + long), name);
    assert.equal(bytes.readUInt32LE(start), 0x04034b50);
    const data = bytes.subarray(start + 30 + long, start + 30 + long + size);
    assert.equal(data.toString(), text);
    assert.equal(crc, zlib.crc32(data));
    at += 46 + long;
  }
  assert.equal(at, end);
});
