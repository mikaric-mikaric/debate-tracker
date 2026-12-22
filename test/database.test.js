'use strict';
// Databases from older versions are upgraded when the app starts, without losing data
const { ROOT, settingsFor, tempDir, removeDir } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const VERSION = 12; // how many numbered upgrades there are (see lib/db/upgrades.js)

const open = dir => new DatabaseSync(path.join(dir, 'tracker.db'));
const run = (dir, ...args) => execFileSync(process.execPath, args, { cwd: ROOT, env: settingsFor(dir), stdio: 'pipe' }),
  load = dir => run(dir, '-e', "require('./lib/db')"); // opening the database upgrades it

test('a version 1.0 database is upgraded without losing data', () => {
  const d = tempDir('old');
  const o = open(d);
  o.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE skills (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, name TEXT NOT NULL);
    INSERT INTO users VALUES (1, 'oldadmin', 'Old', 'admin', 'x', 0); INSERT INTO teams VALUES (5, 'A', 1); INSERT INTO skills VALUES (9, 5, 'S');`);
  o.close();
  for (let i = 0; i < 2; i++) assert.match(run(d, 'create-admin.js', 'oldadmin').toString(), /Password reset/);
  const n = open(d);
  assert.equal(n.prepare('SELECT t.name FROM skills s JOIN teams t ON t.id = s.team_id').get().name, 'A');
  n.exec("INSERT INTO teams (name, coach_id) VALUES ('A', 1)");
  n.exec('DELETE FROM teams WHERE id = 5');
  assert.equal(n.prepare('SELECT count(*) c FROM skills').get().c, 0, 'links between tables still work');
  n.close();
  removeDir(d);
});

test('speeches from version 1.12 move from teams to speakers', () => {
  const d = tempDir('old');
  const o = open(d);
  o.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE speeches (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, motion TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('uploading','queued','running','done','failed')), error TEXT NOT NULL DEFAULT '', seconds INTEGER, transcript TEXT NOT NULL DEFAULT '');
    CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, speech_id INTEGER NOT NULL REFERENCES speeches(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      paragraph INTEGER, quote TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, created INTEGER NOT NULL, changed INTEGER NOT NULL);
    INSERT INTO users VALUES (1, 'c@x.org', 'C', 'coach', 'x', 0), (2, 'a@x.org', 'A', 'speaker', 'x', 0); INSERT INTO teams VALUES (5, 'T', 1);
    INSERT INTO speeches (id, team_id, user_id, date, motion, position, status, transcript) VALUES
      (7, 5, 2, '2026-01-02', 'THW', 'Prime Minister', 'done', 'Hi'), (8, 5, 2, '2026-01-03', '', 'Члан владе', 'done', 'Yo'), (9, 5, 2, '2026-01-04', '', 'Whip-ish', 'done', 'Ok');
    INSERT INTO comments VALUES (1, 7, 1, NULL, '', 'Good', 1, 1);`);
  o.close();
  load(d);
  const n = open(d);
  n.exec('PRAGMA foreign_keys = ON');
  assert.deepEqual(
    n
      .prepare('SELECT id, position, self_note, motion, uploaded FROM speeches ORDER BY id')
      .all()
      .map(r => ({ ...r })),
    [
      { id: 7, position: 'PM', self_note: '', motion: 'THW', uploaded: Date.UTC(2026, 0, 2) },
      { id: 8, position: 'GM', self_note: '', motion: '', uploaded: Date.UTC(2026, 0, 3) },
      { id: 9, position: '', self_note: 'Position: Whip-ish', motion: '', uploaded: Date.UTC(2026, 0, 4) },
    ],
  );
  assert.equal(n.prepare('SELECT count(*) c FROM comments').get().c, 1, 'comments are kept');
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, VERSION, 'all numbered upgrades ran');
  assert.deepEqual(
    n
      .prepare('SELECT words FROM speeches ORDER BY id')
      .all()
      .map(r => r.words),
    [1, 1, 1],
    'word counts are filled in',
  );
  n.exec('DELETE FROM teams WHERE id = 5');
  assert.equal(n.prepare('SELECT count(*) c FROM speeches').get().c, 3, 'deleting a team keeps the speeches');
  n.exec('DELETE FROM speeches WHERE id = 7');
  assert.equal(n.prepare('SELECT count(*) c FROM comments').get().c, 0, 'comments still go with their speech');
  n.close();
  removeDir(d);
});

test('numbered database upgrades run once, and a newer database is refused', () => {
  const d = tempDir('old');
  load(d); // a new, empty database gets every step
  let n = open(d);
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, VERSION);
  // A database from 1.13.3 has the tables but no step number yet, so step 1 changes nothing and step 2 adds the word counts
  n.exec(`PRAGMA user_version = 0; ALTER TABLE speeches DROP COLUMN words;
    INSERT INTO users (id, username, name, role, password) VALUES (1, 'a@x.org', 'A', 'speaker', 'x');
    INSERT INTO speeches (user_id, uploaded, status, transcript) VALUES (1, 1, 'done', 'Three short words'), (1, 2, 'queued', '')`);
  n.close();
  load(d);
  load(d);
  n = open(d);
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, VERSION);
  assert.ok(n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'default_skills'").get());
  assert.deepEqual(
    n
      .prepare('SELECT words FROM speeches ORDER BY id')
      .all()
      .map(r => r.words),
    [3, 0],
  );
  // Step 4 (1.16.0): levels from 1 to 5 are doubled, and notes stay. The new table takes levels up to 10, and no more.
  n.exec(`PRAGMA user_version = 3; DROP TABLE skill_levels; DROP TABLE level_changes; DROP TABLE plans;
    CREATE TABLE skill_levels (skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, level INTEGER CHECK (level BETWEEN 1 AND 5), note TEXT NOT NULL DEFAULT '', PRIMARY KEY (skill_id, user_id));
    INSERT INTO users (id, username, name, role, password) VALUES (2, 'c@x.org', 'C', 'coach', 'x'), (3, 'b@x.org', 'B', 'speaker', 'x');
    INSERT INTO teams (id, name, coach_id) VALUES (1, 'T', 2); INSERT INTO skills (id, team_id, name) VALUES (1, 1, 'Rebuttal');
    INSERT INTO skill_levels VALUES (1, 1, 3, 'Keep going'), (1, 3, NULL, 'Only a note')`);
  n.close();
  load(d);
  load(d);
  n = open(d);
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, VERSION);
  assert.deepEqual(
    n
      .prepare('SELECT user_id, level, note FROM skill_levels ORDER BY user_id')
      .all()
      .map(r => ({ ...r })),
    [
      { user_id: 1, level: 6, note: 'Keep going' },
      { user_id: 3, level: null, note: 'Only a note' },
    ],
  );
  n.exec('UPDATE skill_levels SET level = 10 WHERE user_id = 1');
  assert.throws(() => n.exec('UPDATE skill_levels SET level = 11 WHERE user_id = 1'), /CHECK/);
  assert.ok(
    n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'plans'").get() &&
      n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'level_changes'").get(),
  );
  n.exec('PRAGMA user_version = 99');
  n.close();
  assert.throws(
    () => load(d),
    e => /newer version/.test(e.stderr.toString()),
  );
  removeDir(d);
});
