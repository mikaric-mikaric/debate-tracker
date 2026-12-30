'use strict';
// The tables of the database, and every change to them since the first version.
// The database remembers how many of these steps it has had (PRAGMA user_version). Each step runs once, in order, in one
// transaction: if it fails, nothing of it is kept and the app does not start.
// To change the tables, add a new step at the end. Never change an old one, because databases that already had it would
// not get the change.
const { words } = require('./words');

const columns = (db, table) =>
  db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map(c => c.name);
const addColumn = (db, table, name, type) => {
  if (!columns(db, table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
};

const UPGRADES = [
  // 1: everything up to version 1.13.3. Before there were numbered steps, each change looked at the tables to see if it was needed,
  // so this step works on a database from any older version, and on an empty one.
  db => {
    db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE, -- the email address people sign in with
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','coach','speaker')),
      password TEXT NOT NULL,
      must_change INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT
    );
    -- Exactly two places per team. One person can hold a place in many teams.
    CREATE TABLE IF NOT EXISTS team_speakers (
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      slot INTEGER NOT NULL CHECK (slot IN (1,2)),
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      PRIMARY KEY (team_id, slot),
      UNIQUE (team_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS skill_levels (
      skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      level INTEGER CHECK (level BETWEEN 1 AND 5),
      note TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (skill_id, user_id)
    );
    -- Debates to watch and learning materials
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('debate','material')),
      link TEXT NOT NULL,
      motion TEXT NOT NULL DEFAULT '',
      comment TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS completions (
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      PRIMARY KEY (item_id, user_id)
    );
    -- Transcripts. The recording itself is deleted once it has been transcribed.
    -- A speech belongs to its speaker, not to a team, so it follows them when they change teams.
    CREATE TABLE IF NOT EXISTS speeches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      uploaded INTEGER NOT NULL,             -- when, in milliseconds
      tournament TEXT NOT NULL DEFAULT '',   -- empty for practice
      tournament_date TEXT NOT NULL DEFAULT '',
      round TEXT NOT NULL DEFAULT '',        -- 1 to 9, or an outround such as QF
      position TEXT NOT NULL DEFAULT '',     -- PM, DPM, LO, DLO, GM, GW, OM or OW
      result TEXT NOT NULL DEFAULT '',       -- 1 to 4 in rounds 1 to 9; advanced or eliminated in outrounds
      points INTEGER,                        -- speaker points, 50 to 100
      motion TEXT NOT NULL DEFAULT '',
      self_note TEXT NOT NULL DEFAULT '',    -- written by the speaker
      coach_note TEXT NOT NULL DEFAULT '',   -- written by their coach
      language TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('uploading','queued','running','done','failed')),
      error TEXT NOT NULL DEFAULT '',
      seconds INTEGER,
      transcript TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS skills_team ON skills(team_id);
    CREATE INDEX IF NOT EXISTS items_team ON items(team_id);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    `);

    // Version 1.0 allowed each team name only once in the whole site. Coaches now name their own teams, so that rule is removed.
    if (/UNIQUE/.test(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'teams'").get().sql)) {
      db.exec(`
        CREATE TABLE teams_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT
        );
        INSERT INTO teams_new SELECT id, name, coach_id FROM teams;
        DROP TABLE teams;
        ALTER TABLE teams_new RENAME TO teams;
      `);
    }

    // Version 1.12 and older kept speeches in a team, and deleted them with it. Now they belong to the speaker and have tournament details.
    // Old positions were written out, sometimes translated; they become short codes. Anything else written there moves to the speaker's note, so it is not lost.
    if (columns(db, 'speeches').includes('team_id')) {
      const { cyrillic } = require('../../public/lang.js');
      const CODES = {
        PM: ['Prime Minister', 'Premijer'],
        DPM: ['Deputy Prime Minister', 'Zamenik premijera'],
        LO: ['Leader of Opposition', 'Vođa opozicije'],
        DLO: ['Deputy Leader of Opposition', 'Zamenik vođe opozicije'],
        GM: ['Member of Government', 'Član vlade'],
        OM: ['Member of Opposition', 'Član opozicije'],
        GW: ['Government Whip', 'Vip vlade'],
        OW: ['Opposition Whip', 'Vip opozicije'],
      };
      const code = p => {
        const v = p.trim().toLowerCase();
        return (
          Object.keys(CODES).find(
            k => k.toLowerCase() === v || CODES[k].some(n => n.toLowerCase() === v || cyrillic(n).toLowerCase() === v),
          ) || ''
        );
      };
      db.exec(`
        CREATE TABLE speeches_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          uploaded INTEGER NOT NULL,
          tournament TEXT NOT NULL DEFAULT '',
          tournament_date TEXT NOT NULL DEFAULT '',
          round TEXT NOT NULL DEFAULT '',
          position TEXT NOT NULL DEFAULT '',
          result TEXT NOT NULL DEFAULT '',
          points INTEGER,
          motion TEXT NOT NULL DEFAULT '',
          self_note TEXT NOT NULL DEFAULT '',
          coach_note TEXT NOT NULL DEFAULT '',
          language TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL CHECK (status IN ('uploading','queued','running','done','failed')),
          error TEXT NOT NULL DEFAULT '',
          seconds INTEGER,
          transcript TEXT NOT NULL DEFAULT ''
        );
        INSERT INTO speeches_new (id, user_id, uploaded, position, motion, language, status, error, seconds, transcript)
          SELECT id, user_id, coalesce(unixepoch(date), unixepoch()) * 1000, position, motion, language, status, error, seconds, transcript FROM speeches;
        DROP TABLE speeches;
        ALTER TABLE speeches_new RENAME TO speeches;
      `);
      for (const r of db.prepare("SELECT id, position FROM speeches WHERE position <> ''").all()) {
        const c = code(r.position);
        db.prepare(
          "UPDATE speeches SET position = ?, self_note = CASE WHEN ? = '' THEN 'Position: ' || ? ELSE self_note END WHERE id = ?",
        ).run(c, c, r.position, r.id);
      }
    }
    db.exec('CREATE INDEX IF NOT EXISTS speeches_user ON speeches(user_id)');

    // Version 1.1 and older had no Google sign-in. google_sub is Google's permanent ID for an account.
    if (!columns(db, 'users').includes('google_sub')) db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_sub)');

    // Version 1.2 and older had no Debate Directory records. directory holds a speaker's own choice of profile.
    if (!columns(db, 'users').includes('directory')) db.exec('ALTER TABLE users ADD COLUMN directory TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS directory_records (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      version TEXT NOT NULL,
      json TEXT NOT NULL,
      refresh INTEGER NOT NULL DEFAULT 0
    )`);
    // refresh: 0 = saved, 1 = an update was asked for, 2 = the last update failed. Version 1.3 did not have it.
    if (!columns(db, 'directory_records').includes('refresh'))
      db.exec('ALTER TABLE directory_records ADD COLUMN refresh INTEGER NOT NULL DEFAULT 0');

    // Version 1.6 and older had no due dates, speech comments or email.
    addColumn(db, 'items', 'due', "TEXT NOT NULL DEFAULT ''");
    addColumn(db, 'users', 'verified', 'INTEGER NOT NULL DEFAULT 0'); // the person has shown that the email address is theirs
    addColumn(db, 'users', 'reminders', 'INTEGER NOT NULL DEFAULT 1');
    addColumn(db, 'users', 'lang', "TEXT NOT NULL DEFAULT ''"); // for emails; empty until the page has told us
    db.exec(`
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      speech_id INTEGER NOT NULL REFERENCES speeches(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      paragraph INTEGER,                 -- empty for a comment on the whole speech
      quote TEXT NOT NULL DEFAULT '',    -- the start of that paragraph, to find it again after the text is corrected
      text TEXT NOT NULL,
      created INTEGER NOT NULL,
      changed INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comments_speech ON comments(speech_id);
    CREATE TABLE IF NOT EXISTS email_links (  -- password resets and email confirmations
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('reset','confirm')),
      email TEXT NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reminders (  -- what has been sent
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      due TEXT NOT NULL,
      PRIMARY KEY (item_id, user_id, due)
    );
    `);
  },
  // 2 (1.14.0): the word count is saved, so the list of speeches does not count the words of every transcript each time it is shown
  db => {
    addColumn(db, 'speeches', 'words', 'INTEGER NOT NULL DEFAULT 0');
    const save = db.prepare('UPDATE speeches SET words = ? WHERE id = ?');
    for (const r of db.prepare("SELECT id, transcript FROM speeches WHERE transcript <> ''").all())
      save.run(words(r.transcript), r.id);
  },
  // 3 (1.15.0): default skills, which every new team gets a copy of. The admin sets them and their order.
  db =>
    db.exec(`CREATE TABLE IF NOT EXISTS default_skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    place INTEGER NOT NULL  -- the order: lowest first
  )`),
  // 4 (1.16.0): skill levels go from 1 to 10 instead of 1 to 5, so old levels are doubled. Level changes are kept for the calendar,
  // and speakers can enter tournaments they plan to go to.
  db =>
    db.exec(`
    CREATE TABLE skill_levels_new (
      skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      level INTEGER CHECK (level BETWEEN 1 AND 10),
      note TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (skill_id, user_id)
    );
    INSERT INTO skill_levels_new SELECT skill_id, user_id, level * 2, note FROM skill_levels;
    DROP TABLE skill_levels;
    ALTER TABLE skill_levels_new RENAME TO skill_levels;
    CREATE TABLE IF NOT EXISTS level_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- the speaker whose level it is
      before INTEGER,                    -- empty: not rated
      after INTEGER,
      at INTEGER NOT NULL                -- when, in milliseconds
    );
    CREATE INDEX IF NOT EXISTS level_changes_skill ON level_changes(skill_id, at);
    CREATE TABLE IF NOT EXISTS plans (   -- tournaments a speaker plans to go to
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start TEXT NOT NULL,
      end TEXT NOT NULL DEFAULT ''       -- empty for one day
    );
    CREATE INDEX IF NOT EXISTS plans_user ON plans(user_id, start);
    CREATE INDEX IF NOT EXISTS speeches_user_date ON speeches(user_id, tournament_date);
  `),
  // 5 (1.22.0): a private address for each person's calendar subscription (Google Calendar and others). Empty when off.
  db => {
    addColumn(db, 'users', 'feed', 'TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_feed ON users(feed)');
  },
  // 6 (1.23.0): a team has from 1 to 5 speakers, and a group from 5 to 30 students (a group has no skills). Coaches add
  // reference files (PDF, Markdown, text) that pupils see from a set time, or once they finish a debate or material.
  db => {
    addColumn(db, 'teams', 'kind', "TEXT NOT NULL DEFAULT 'team' CHECK (kind IN ('team','group'))");
    if (/IN \(1,\s*2\)/.test(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'team_speakers'").get().sql))
      db.exec(`
    CREATE TABLE team_speakers_new (
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 30),
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      PRIMARY KEY (team_id, slot),
      UNIQUE (team_id, user_id)
    );
    INSERT INTO team_speakers_new SELECT team_id, slot, user_id FROM team_speakers;
    DROP TABLE team_speakers;
    ALTER TABLE team_speakers_new RENAME TO team_speakers;
    `);
    db.exec(`
    CREATE INDEX IF NOT EXISTS team_speakers_user ON team_speakers(user_id);
    CREATE TABLE IF NOT EXISTS ref_files (  -- the files themselves, kept in the database so backups hold them too
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- who uploaded it
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('pdf','md','txt')),
      size INTEGER NOT NULL,
      data BLOB NOT NULL,
      uploaded INTEGER NOT NULL          -- when, in milliseconds
    );
    CREATE TABLE IF NOT EXISTS refs (     -- a file in one team's References tab, and when its pupils see it
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      file_id INTEGER NOT NULL REFERENCES ref_files(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      at INTEGER,                        -- seen from this moment, in milliseconds; empty: no time set
      item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,  -- seen by each pupil once they tick off this debate or material
      after INTEGER NOT NULL DEFAULT 0,  -- 1 when it waits for an item, so it stays hidden if that item is deleted
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS refs_team ON refs(team_id);
    CREATE INDEX IF NOT EXISTS refs_file ON refs(file_id);
  `);
  },
  // 7 (1.24.0): sharing outside the team. A speaker can share a speech with anyone who has its link, or only with people
  // signed in to this site, and let visitors comment. A coach can share debates, materials and reference files the same
  // way, on one page of their own. share is '' (not shared), 'public' or 'users' (signed-in people only).
  db => {
    addColumn(db, 'speeches', 'share', "TEXT NOT NULL DEFAULT ''");
    addColumn(db, 'speeches', 'share_key', 'TEXT'); // the secret part of the speech's link
    addColumn(db, 'speeches', 'guests', 'INTEGER NOT NULL DEFAULT 0'); // 1: visitors may comment
    addColumn(db, 'items', 'share', "TEXT NOT NULL DEFAULT ''");
    addColumn(db, 'refs', 'share', "TEXT NOT NULL DEFAULT ''");
    addColumn(db, 'users', 'library', 'TEXT'); // the secret part of a coach's page of shared materials
    db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS speeches_share ON speeches(share_key);
    CREATE UNIQUE INDEX IF NOT EXISTS users_library ON users(library);
    CREATE TABLE IF NOT EXISTS visitor_comments (  -- comments on a shared speech from outside its team
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      speech_id INTEGER NOT NULL REFERENCES speeches(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,  -- empty for a guest who is not signed in
      name TEXT NOT NULL,
      text TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS visitor_comments_speech ON visitor_comments(speech_id);
  `);
  },
  // 8 (1.26.0): a motion bank in each team and group, and each pupil's marks for the motions they practised
  db => {
    db.exec(`
    CREATE TABLE IF NOT EXISTS motions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      info TEXT NOT NULL DEFAULT '',          -- the info slide, if the motion has one
      category TEXT NOT NULL DEFAULT 'other', -- codes from MOTION in public/rules.js
      level TEXT NOT NULL DEFAULT 'open',
      format TEXT NOT NULL DEFAULT 'any',
      source TEXT NOT NULL DEFAULT '',        -- where it was set, such as a tournament and round
      created INTEGER NOT NULL                -- when, in milliseconds
    );
    CREATE INDEX IF NOT EXISTS motions_team ON motions(team_id);
    CREATE TABLE IF NOT EXISTS motion_practice (  -- a pupil practised this motion on this day
      motion_id INTEGER NOT NULL REFERENCES motions(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      PRIMARY KEY (motion_id, user_id)
    );
  `);
  },
  // 9 (after 1.26.0): indexes for lookups that read a whole table before: a coach's teams (their page of shared materials, the
  // calendar), the reference files waiting for a debate or material, and the files one person uploaded
  db =>
    db.exec(`
    CREATE INDEX IF NOT EXISTS teams_coach ON teams(coach_id);
    CREATE INDEX IF NOT EXISTS refs_item ON refs(item_id);
    CREATE INDEX IF NOT EXISTS ref_files_user ON ref_files(user_id);
  `),
  // 10 (1.28.0): a learning material can be one of the coach's reference files instead of a web link
  db => {
    addColumn(db, 'items', 'ref_id', 'INTEGER REFERENCES refs(id) ON DELETE SET NULL');
    db.exec('CREATE INDEX IF NOT EXISTS items_ref ON items(ref_id)');
  },
  // 11 (1.30.0): settings for the whole site that the admin changes in the control panel, such as the order of the tabs
  db =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `),
  // 12 (1.31.0): reference files that speakers add (by: the speaker; empty for the coach's own), and practised marks on
  // motions outside a team's bank (from Debate Directory or from speeches), kept by the motion's text
  db => {
    addColumn(db, 'refs', 'by', 'INTEGER REFERENCES users(id) ON DELETE CASCADE');
    db.exec(`
    CREATE INDEX IF NOT EXISTS refs_by ON refs(by);
    CREATE TABLE IF NOT EXISTS motion_marks (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL,   -- the motion's text, in small letters with single spaces
      date TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );
  `);
  },
  // 13 (1.35.0): people who are not signed in upload speeches too. Such a speech has no user_id. guest is the hash of the
  // secret in its owner's browser, and guest_name what they typed, if anything. The table is built again, because SQLite
  // cannot take NOT NULL off a column.
  db => {
    const last = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'speeches'").get()?.seq ?? 0,
      old = columns(db, 'speeches');
    db.exec(`
    CREATE TABLE speeches_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      uploaded INTEGER NOT NULL,
      tournament TEXT NOT NULL DEFAULT '',
      tournament_date TEXT NOT NULL DEFAULT '',
      round TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL DEFAULT '',
      result TEXT NOT NULL DEFAULT '',
      points INTEGER,
      motion TEXT NOT NULL DEFAULT '',
      self_note TEXT NOT NULL DEFAULT '',
      coach_note TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('uploading','queued','running','done','failed')),
      error TEXT NOT NULL DEFAULT '',
      seconds INTEGER,
      words INTEGER NOT NULL DEFAULT 0,
      share TEXT NOT NULL DEFAULT '',
      share_key TEXT,
      guests INTEGER NOT NULL DEFAULT 0,
      guest TEXT,
      guest_name TEXT NOT NULL DEFAULT '',
      transcript TEXT NOT NULL DEFAULT '',
      CHECK ((user_id IS NULL) <> (guest IS NULL))
    );
    INSERT INTO speeches_new (${old}) SELECT ${old} FROM speeches;
    DROP TABLE speeches;
    ALTER TABLE speeches_new RENAME TO speeches;
    CREATE INDEX speeches_user ON speeches(user_id);
    CREATE INDEX speeches_user_date ON speeches(user_id, tournament_date);
    CREATE UNIQUE INDEX speeches_share ON speeches(share_key);
    CREATE INDEX speeches_guest ON speeches(guest) WHERE guest IS NOT NULL;
    `);
    // The number of a deleted speech is not given out again
    db.prepare("DELETE FROM sqlite_sequence WHERE name = 'speeches'").run();
    db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('speeches', ?)").run(last);
  },
  // 14 (1.37.0): how much of the tutorial a person has seen: 0 nothing, 1 the part before they are in a team, 2 all of it,
  // or they skipped it. People who already had an account do not get it by themselves.
  db => {
    addColumn(db, 'users', 'tutorial', 'INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE users SET tutorial = 2');
  },
  // 15 (1.41.0): "New" marks. Which speeches each person has opened, when a coach's feedback last changed, and from when
  // on marks count for an account: what was there before is never marked new.
  db => {
    addColumn(db, 'speeches', 'coach_changed', 'INTEGER NOT NULL DEFAULT 0');
    addColumn(db, 'users', 'marks_since', 'INTEGER NOT NULL DEFAULT 0');
    db.prepare('UPDATE users SET marks_since = ?').run(Date.now());
    db.exec(`CREATE TABLE IF NOT EXISTS speech_seen (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      speech_id INTEGER NOT NULL REFERENCES speeches(id) ON DELETE CASCADE,
      at INTEGER NOT NULL,
      PRIMARY KEY (user_id, speech_id)
    );
    CREATE INDEX IF NOT EXISTS speech_seen_speech ON speech_seen(speech_id);`);
  },
  // 16 (1.44.0): speech homework, and which pupils each one is for
  db =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      motion TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      due TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL          -- when, in milliseconds; only later speeches count
    );
    CREATE INDEX IF NOT EXISTS homework_team ON homework(team_id);
    CREATE TABLE IF NOT EXISTS homework_pupils (
      homework_id INTEGER NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      done INTEGER,                     -- by hand: 1 ticked, 0 cleared; empty: a speech decides
      date TEXT NOT NULL DEFAULT '',    -- the day it was ticked by hand
      PRIMARY KEY (homework_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS homework_pupils_user ON homework_pupils(user_id);
    CREATE TABLE IF NOT EXISTS homework_reminders (  -- what has been sent
      homework_id INTEGER NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      due TEXT NOT NULL,
      PRIMARY KEY (homework_id, user_id, due)
    );
  `),
  // 17 (1.47.0): the order of the sections on a team's Training tab. Empty: the order in public/rules.js.
  db => addColumn(db, 'teams', 'sections', "TEXT NOT NULL DEFAULT ''"),
  // 18 (1.48.0): which of the two lists on the Training tab a speaker has unfolded, such as 'debates,materials'
  db => addColumn(db, 'users', 'open_lists', "TEXT NOT NULL DEFAULT ''"),
];

const version = db => db.prepare('PRAGMA user_version').get().user_version;
function upgrade(db) {
  if (version(db) > UPGRADES.length)
    throw new Error(
      'This database was made by a newer version of Debate tracker. Install that version again, or go back to a backup made by this one.',
    );
  // Foreign keys are off while the tables change, so a table can be built again under its old name
  db.exec('PRAGMA foreign_keys = OFF');
  for (let step = 1; step <= UPGRADES.length; step++) {
    db.exec('BEGIN IMMEDIATE'); // another process that starts at the same moment (such as remind.js) waits here, then sees the steps as done
    try {
      if (version(db) < step) {
        UPGRADES[step - 1](db);
        db.exec(`PRAGMA user_version = ${step}`);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  db.exec('PRAGMA foreign_keys = ON');
}

module.exports = { upgrade };
