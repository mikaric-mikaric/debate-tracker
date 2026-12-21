// The speech timer's rules: formats, their speeches, when points of information are allowed and when the bells ring.
// It imports nothing and does not touch the page, so the tests can run it without a browser. Times are in seconds.
// Role abbreviations stay the same in every language; names, sides and formats are dictionary keys, translated in timer.js.
const MIN = 60;
export const GRACE = 15; // after the end of a speech, before three bells
export const LAST = 30; // the clock changes colour in the last 30 seconds
const PROTECT = MIN; // protected time at the start and the end of a speech with points of information

const speech = (role, name, length, pois = false) => ({
  role,
  name,
  length,
  poi: pois ? [PROTECT, length - PROTECT] : null, // from when to when points of information are allowed
});
const bp = (role, name) => speech(role, name, 7 * MIN, true);
const ws = (role, name) => speech(role, name, 8 * MIN, true);

// pois: the format has points of information, so a speech without them says so. prep: prep time for each side.
export const FORMATS = [
  {
    id: 'bp',
    name: 'British Parliamentary',
    pois: true,
    speeches: [
      bp('PM', 'Prime Minister'),
      bp('LO', 'Leader of Opposition'),
      bp('DPM', 'Deputy Prime Minister'),
      bp('DLO', 'Deputy Leader of Opposition'),
      bp('MG', 'Member of Government'),
      bp('MO', 'Member of Opposition'),
      bp('GW', 'Government Whip'),
      bp('OW', 'Opposition Whip'),
    ],
  },
  {
    id: 'ws',
    name: 'World Schools',
    pois: true,
    speeches: [
      ws('P1', 'First Proposition speaker'),
      ws('O1', 'First Opposition speaker'),
      ws('P2', 'Second Proposition speaker'),
      ws('O2', 'Second Opposition speaker'),
      ws('P3', 'Third Proposition speaker'),
      ws('O3', 'Third Opposition speaker'),
      speech('OR', 'Opposition reply', 4 * MIN),
      speech('PR', 'Proposition reply', 4 * MIN),
    ],
  },
  {
    id: 'ap',
    name: 'Asian Parliamentary',
    pois: true,
    speeches: [
      bp('PM', 'Prime Minister'),
      bp('LO', 'Leader of Opposition'),
      bp('DPM', 'Deputy Prime Minister'),
      bp('DLO', 'Deputy Leader of Opposition'),
      bp('GW', 'Government Whip'),
      bp('OW', 'Opposition Whip'),
      speech('OR', 'Opposition reply', 4 * MIN),
      speech('GR', 'Government reply', 4 * MIN),
    ],
  },
  {
    id: 'ld',
    name: 'Lincoln-Douglas',
    pois: false,
    prep: { length: 4 * MIN, sides: ['Affirmative', 'Negative'] },
    speeches: [
      speech('AC', 'Affirmative constructive', 6 * MIN),
      speech('CX', 'Cross-examination', 3 * MIN),
      speech('NC', 'Negative constructive', 7 * MIN),
      speech('CX', 'Cross-examination', 3 * MIN),
      speech('1AR', 'First affirmative rebuttal', 4 * MIN),
      speech('NR', 'Negative rebuttal', 6 * MIN),
      speech('2AR', 'Second affirmative rebuttal', 3 * MIN),
    ],
  },
  {
    // The usual order with Pro speaking first; in a round where Con speaks first, the names are swapped
    id: 'pf',
    name: 'Public Forum',
    pois: false,
    prep: { length: 3 * MIN, sides: ['Pro', 'Con'] },
    speeches: [
      speech('PC', 'Pro constructive', 4 * MIN),
      speech('CC', 'Con constructive', 4 * MIN),
      speech('CF', 'Crossfire', 3 * MIN),
      speech('PR', 'Pro rebuttal', 4 * MIN),
      speech('CR', 'Con rebuttal', 4 * MIN),
      speech('CF', 'Crossfire', 3 * MIN),
      speech('PS', 'Pro summary', 3 * MIN),
      speech('CS', 'Con summary', 3 * MIN),
      speech('GCF', 'Grand crossfire', 3 * MIN),
      speech('PFF', 'Pro final focus', 2 * MIN),
      speech('CFF', 'Con final focus', 2 * MIN),
    ],
  },
];
export const CUSTOM = { min: 1, max: 60 };
// One speech of a chosen length. Protected time needs at least three minutes, so that some time is left between the two.
export function custom(minutes, protect) {
  const m = Math.min(CUSTOM.max, Math.max(CUSTOM.min, Math.round(Number(minutes)) || CUSTOM.min)),
    pois = !!protect && m * MIN > 2 * PROTECT;
  return { id: 'custom', name: 'Custom', pois, speeches: [speech('', 'Speech', m * MIN, pois)] };
}
export const formatById = (id, minutes, protect) =>
  id === 'custom' ? custom(minutes, protect) : FORMATS.find(f => f.id === id) || FORMATS[0];

// The bells of a speech, in order: one when protected time ends and one when it starts again, two at the end,
// three when the grace period runs out
export function bells(s) {
  return [
    ...(s.poi
      ? [
          { at: s.poi[0], count: 1 },
          { at: s.poi[1], count: 1 },
        ]
      : []),
    { at: s.length, count: 2 },
    { at: s.length + GRACE, count: 3 },
  ];
}
// The bells still to ring after this many seconds
export const bellsAfter = (s, elapsed) => bells(s).filter(b => b.at > elapsed);

// Where a speech is after this many seconds. phase is one of:
// 'open' (points of information allowed), 'protected', 'speaking' (a speech without points of information),
// 'grace' (the 15 seconds after the end) and 'over'. last is true in the last 30 seconds.
export function phase(s, elapsed) {
  const left = s.length - elapsed;
  const p =
    left <= 0
      ? elapsed < s.length + GRACE
        ? 'grace'
        : 'over'
      : !s.poi
        ? 'speaking'
        : elapsed >= s.poi[0] && elapsed < s.poi[1]
          ? 'open'
          : 'protected';
  return { phase: p, left, last: left > 0 && left <= LAST };
}

// 7:05 for 425 seconds. Parts of a second are dropped; a time below zero shows as 0:00.
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds + 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
// The time left counts down whole seconds: 7:00 at the start, 0:01 until the last second is over
export const remaining = left => clock(Math.ceil(left - 1e-9));
