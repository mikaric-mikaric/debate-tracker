'use strict';
// Load test. Run with: npm run load-test, or node tools/load-test.js [people] [users at once] [seconds]
// Fills a temporary database with fake teams, skills, debates and speeches, starts the server on it, and lets that many
// users at once open their team page, speeches and calendar again and again, without pauses. Then it times the control
// panel while those users keep going, because the panel blocks everyone while it runs. Never touches your real data.
// Defaults: 10000 people, 100 at once, 15 seconds. The database for 10000 people is about 1.2 GB and takes ~15 s to make.
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const ROOT = path.join(__dirname, '..');
const [PEOPLE, AT_ONCE, SECONDS] = [10000, 100, 15].map((d, i) => Number(process.argv[2 + i]) || d);
const PORT = 3999,
  base = `http://127.0.0.1:${PORT}/api`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-load-'));
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

// Fills the database. db.js reads DATA_DIR when it loads, so it is loaded only here.
function seed() {
  process.env.DATA_DIR = dir;
  const { run, tx } = require(path.join(ROOT, 'db.js'));
  const coaches = Math.max(1, Math.round(PEOPLE * 0.06)),
    speakers = PEOPLE - coaches - 1,
    teams = Math.floor(speakers / 2);
  const words = 'the motion house would ban argument rebuttal government opposition because impact'.split(' ');
  const transcript = () =>
    Array.from({ length: 8 }, () =>
      Array.from({ length: 110 }, () => words[(Math.random() * words.length) | 0]).join(' '),
    ).join('\n\n');
  const user = (email, name, role) =>
    run(
      "INSERT INTO users (username, name, role, password, must_change, verified) VALUES (?, ?, ?, 'x:y', 0, 1)",
      email,
      name,
      role,
    );
  tx(() => {
    user('admin@x.org', 'Admin', 'admin');
    for (let i = 0; i < coaches; i++) user(`c${i}@x.org`, `Coach ${i}`, 'coach');
    for (let i = 0; i < speakers; i++) user(`s${i}@x.org`, `Speaker ${i}`, 'speaker');
  });
  const coach = i => 2 + (i % coaches),
    speaker = i => 2 + coaches + i;
  tx(() => {
    for (let t = 0; t < teams; t++) {
      const id = Number(run('INSERT INTO teams (name, coach_id) VALUES (?, ?)', `Team ${t}`, coach(t)).lastInsertRowid);
      const [a, b] = [speaker(2 * t), speaker(2 * t + 1)];
      run('INSERT INTO team_speakers VALUES (?, 1, ?)', id, a);
      run('INSERT INTO team_speakers VALUES (?, 2, ?)', id, b);
      for (let k = 0; k < 12; k++) {
        const skill = Number(run('INSERT INTO skills (team_id, name) VALUES (?, ?)', id, `Skill ${k}`).lastInsertRowid);
        for (const s of [a, b]) run("INSERT INTO skill_levels VALUES (?, ?, ?, 'note')", skill, s, 1 + (k % 10));
      }
      for (let k = 0; k < 20; k++) {
        const item = run(
          "INSERT INTO items (team_id, kind, link, motion, comment, due) VALUES (?, ?, 'https://youtube.com/x', 'THW motion', '', ?)",
          id,
          k % 2 ? 'debate' : 'material',
          `2026-12-${String(1 + k).padStart(2, '0')}`,
        ).lastInsertRowid;
        run("INSERT INTO completions VALUES (?, ?, '2026-12-10')", item, a);
      }
    }
  });
  for (let from = 0; from < speakers; from += 500)
    tx(() => {
      for (let u = from; u < Math.min(from + 500, speakers); u++)
        for (let k = 0; k < 15; k++)
          run(
            `INSERT INTO speeches (user_id, uploaded, tournament, tournament_date, round, position, status, transcript, words, seconds)
             VALUES (?, ?, ?, ?, ?, 'PM', 'done', ?, 900, 420)`,
            speaker(u),
            Date.now() - k * 7 * 864e5,
            k % 3 ? `Open ${k % 5}` : '',
            k % 3 ? `2026-${String(1 + (k % 12)).padStart(2, '0')}-05` : '',
            String(1 + (k % 9)),
            transcript(),
          );
    });
  // Signed-in sessions: AT_ONCE speakers spread over all teams, and the admin
  const users = Array.from({ length: AT_ONCE }, (_, i) => {
    const n = Math.floor((i * speakers) / AT_ONCE);
    run('INSERT INTO sessions VALUES (?, ?, ?)', sha('tok' + i), speaker(n), Date.now() + 864e5);
    return { token: 'tok' + i, team: Math.floor(n / 2) + 1 };
  });
  run('INSERT INTO sessions VALUES (?, ?, ?)', sha('admin'), 1, Date.now() + 864e5);
  return users;
}

const times = {};
let count = 0,
  errors = 0;
async function hit(name, token, url) {
  const start = performance.now(),
    r = await fetch(base + url, { headers: { cookie: 'sid=' + token } });
  await r.arrayBuffer();
  if (!r.ok) errors++;
  (times[name] ??= []).push(performance.now() - start);
  count++;
}
async function visitor({ token, team }, until) {
  while (Date.now() < until) {
    await hit('me', token, '/me');
    await hit('team', token, `/teams/${team}`);
    await hit('speeches', token, `/teams/${team}/speeches`);
    await hit('calendar', token, `/teams/${team}/calendar?from=2026-11-01&to=2026-12-31&tz=0`);
  }
}

(async () => {
  let server;
  try {
    console.log(`Filling a database with ${PEOPLE} people in ${dir} ...`);
    const users = seed();
    const size = fs.statSync(path.join(dir, 'tracker.db')).size;
    console.log(`Database: ${(size / 1e6).toFixed(0)} MB. Starting the server ...`);
    server = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: {
        ...process.env,
        DATA_DIR: dir,
        PORT,
        HOST: '127.0.0.1',
        NODE_NO_WARNINGS: '1',
        BACKUP: 'off',
        TRANSCRIBE: 'off',
        DIRECTORY: 'off',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise(r => server.stdout.once('data', r));

    console.log(`${AT_ONCE} users at once, for ${SECONDS} seconds ...`);
    const until = Date.now() + SECONDS * 1000,
      started = Date.now();
    const running = Promise.all(users.map(u => visitor(u, until)));
    await new Promise(r => setTimeout(r, (SECONDS * 1000) / 2));
    await hit('admin panel', 'admin', '/admin'); // in the middle, while the others keep going
    await running;
    const secs = (Date.now() - started) / 1000;

    console.log(`\n${count} requests, ${Math.round(count / secs)} per second, ${errors} errors\n`);
    const ms = v => v.toFixed(0).padStart(6) + ' ms';
    console.log('request      median     95%       99%       slowest');
    for (const [name, v] of Object.entries(times)) {
      v.sort((a, b) => a - b);
      const at = p => v[Math.min(v.length - 1, Math.floor(v.length * p))];
      console.log(`${name.padEnd(11)} ${ms(at(0.5))} ${ms(at(0.95))} ${ms(at(0.99))} ${ms(v.at(-1))}`);
    }
    if (errors) process.exitCode = 1;
  } finally {
    server?.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
