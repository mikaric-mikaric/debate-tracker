'use strict';
// Speeches: uploads, the transcription queue, details, notes and comments
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { DATA_DIR, words, get, all, run, tx } = require('../db');
const { Fail, bad, denied, missing, anyDate, idOf, FIELD } = require('./common');
const { mayOn, isSpeaker, teamFor, manages, speechOf } = require('./access');
const { people } = require('./teams');
const { shareInfo, visitorsOf } = require('./share');
const Rules = require('../public/rules.js');
const { ROUNDS, POSITIONS, resultsFor, POINTS } = Rules;
const ROOT = path.join(__dirname, '..'); // where transcribe.py and the venv folder are

/* ---------- speech transcription ---------- */
const AUDIO = path.join(DATA_DIR, 'uploads'),
  audioOf = id => path.join(AUDIO, String(id));
const MAX_UPLOAD = Rules.MAX_UPLOAD_MB * 1024 * 1024,
  WAITING = 5; // per file, and per speaker
const LANGUAGES = ['', ...Rules.LANGUAGES]; // empty: the speech model detects it
const PYTHON =
  process.env.TRANSCRIBE_PYTHON ||
  [path.join(ROOT, 'venv', 'bin', 'python'), path.join(ROOT, 'venv', 'Scripts', 'python.exe')].find(f =>
    fs.existsSync(f),
  ) ||
  'python3';
const receiving = new Set(); // uploads in progress
const UPLOAD_WAIT = Number(process.env.UPLOAD_WAIT_MS) || 10 * 60e3,
  expected = new Map(); // speeches whose recording has not started to arrive, and since when
let speechOn = false,
  speechJob = null,
  stopping = false; // speechJob: { id, progress, child }
const transcriber = (args, stdio) =>
  spawn(PYTHON, [path.join(ROOT, 'transcribe.py'), ...args], { env: { ...process.env, DATA_DIR }, stdio });
const dropAudio = id => fs.rmSync(audioOf(id), { force: true });
function dropStale() {
  // the page was closed before it sent the recording
  for (const [id, since] of expected)
    if (since < Date.now() - UPLOAD_WAIT) {
      expected.delete(id);
      run("DELETE FROM speeches WHERE id = ? AND status = 'uploading'", id);
    }
}
// For speeches whose row is already deleted: stop the work and remove the recording. An upload in progress ends by itself.
function stopSpeeches(ids) {
  for (const id of ids) {
    expected.delete(id);
    if (speechJob?.id === id) speechJob.child.kill('SIGKILL');
    else if (!receiving.has(id)) dropAudio(id);
  }
}
const unfinished = id =>
  all("SELECT id, user_id FROM speeches WHERE user_id = ? AND status IN ('uploading','queued','running')", id);
function startSpeech() {
  if (process.env.TRANSCRIBE === 'off') return;
  fs.mkdirSync(AUDIO, { recursive: true });
  // Tidy up after a restart: unfinished uploads are lost, unfinished transcriptions start again
  run("DELETE FROM speeches WHERE status = 'uploading'");
  run("UPDATE speeches SET status = 'queued' WHERE status = 'running'");
  for (const f of fs.readdirSync(AUDIO))
    if (!get("SELECT 1 x FROM speeches WHERE id = ? AND status = 'queued'", Number(f) || 0)) dropAudio(f);
  const ready = ok => {
    speechOn = ok;
    if (ok) nextSpeech();
    else console.log('Speech transcription is off, because its Python package is not installed. See the README.');
  };
  transcriber(['--check'], 'ignore')
    .on('error', () => ready(false))
    .on('exit', code => ready(code === 0));
}
function nextSpeech() {
  // one at a time, because each uses all processor cores
  if (!speechOn || speechJob) return;
  const s = get("SELECT * FROM speeches WHERE status = 'queued' ORDER BY id LIMIT 1");
  if (!s) return;
  run("UPDATE speeches SET status = 'running' WHERE id = ?", s.id);
  const child = transcriber([audioOf(s.id), ...(s.language ? [s.language] : [])], ['ignore', 'pipe', 'inherit']),
    job = (speechJob = { id: s.id, progress: 0, child });
  let rest = '',
    result = {},
    closed = false;
  child.stdout.setEncoding('utf8').on('data', d => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const l of lines) {
      let j;
      try {
        j = JSON.parse(l);
      } catch {
        continue;
      }
      if (j.progress != null) job.progress = j.progress;
      else result = j;
    }
  });
  const limit = setTimeout(() => child.kill('SIGKILL'), 3 * 3600e3);
  const finish = () => {
    if (stopping) return; // the recording stays, and the transcription starts again after the restart
    dropAudio(s.id);
    if (result.text)
      run(
        "UPDATE speeches SET status = 'done', transcript = ?, words = ?, seconds = ?, language = ? WHERE id = ?",
        result.text,
        words(result.text),
        result.seconds,
        result.language || s.language,
        s.id,
      );
    else
      run(
        "UPDATE speeches SET status = 'failed', error = ? WHERE id = ?",
        result.error ||
          'The transcription stopped unexpectedly. Upload the recording again, or ask an admin to check the server log.',
        s.id,
      );
    speechJob = null;
    nextSpeech();
  };
  // When the whole app is stopped, this child can end a moment before the stop signal reaches us. So without a result, wait for that first.
  const ended = () => {
    if (closed) return;
    closed = true;
    clearTimeout(limit);
    if (result.text || result.error) finish();
    else setTimeout(finish, 500);
  };
  child.on('close', ended).on('error', ended);
}
// One speech in a list. may and notes are worked out beforehand, so a long list does not ask the database again for each speech.
const speechView = (s, may, notes = { comments: 0, rev: '0:0' }) => ({
  id: s.id,
  user: s.user_id,
  uploaded: s.uploaded,
  tournament: s.tournament,
  tdate: s.tournament_date,
  round: s.round,
  position: s.position,
  result: s.result,
  points: s.points,
  motion: s.motion,
  language: s.language,
  status: s.status,
  error: s.error,
  seconds: s.seconds,
  words: s.words,
  may,
  ...notes,
  ...(speechJob?.id === s.id ? { progress: speechJob.progress } : {}),
});
const notesOf = id =>
  get(
    "SELECT count(*) comments, count(*) || ':' || coalesce(max(changed), 0) rev FROM comments WHERE speech_id = ?",
    id,
  );
// Everything a list shows, without the transcripts and notes, which can be long
const LISTED =
  'id, user_id, uploaded, tournament, tournament_date, round, position, result, points, motion, language, status, error, seconds, words';

// Speech details. ROUNDS, POSITIONS and resultsFor are in public/rules.js.
function speechDetails(b) {
  // all optional
  const pick = (v, list, message) => {
    v = v ?? '';
    if (v !== '' && !list.includes(v)) throw bad(message);
    return v;
  };
  const round = pick(b.round, ROUNDS, 'Choose a round from the list.');
  if (b.result && !round) throw bad('Choose the round before the result.');
  const p = b.points ?? '';
  if (p !== '' && !(Number.isInteger(Number(p)) && Number(p) >= POINTS.min && Number(p) <= POINTS.max))
    throw bad('Speaker points must be a whole number from 50 to 100.');
  return {
    tournament: FIELD.tournament.optional(b.tournament),
    tournament_date: b.tdate ? anyDate(b.tdate) : '',
    round,
    position: pick(b.position, POSITIONS, 'Choose a position from the list.'),
    result: pick(b.result, resultsFor(round), 'Choose a result from the list.'),
    points: p === '' ? null : Number(p),
    motion: FIELD.motion.optional(b.motion),
  };
}

function ownComment(user, id) {
  const c = get('SELECT * FROM comments WHERE id = ?', idOf(id));
  if (!c) throw missing();
  speechOf(user, c.speech_id);
  if (c.user_id !== user.id && user.role !== 'admin') throw denied();
  return c;
}

const routes = [
  // Speech history
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/speeches$/,
    access: 'user',
    handle: ({ user, params }) => {
      const t = teamFor(user, params[1]),
        ids = JSON.stringify(people(t, false, user).speakers.map(x => x.id)); // a group's student: only their own
      // Everything the team's speakers have spoken, also in earlier teams
      const list = all(
        `SELECT ${LISTED} FROM speeches WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC`,
        ids,
      );
      const notes = new Map(
        all(
          `SELECT c.speech_id id, count(*) comments, count(*) || ':' || max(c.changed) rev FROM comments c JOIN speeches s ON s.id = c.speech_id
      WHERE s.user_id IN (SELECT value FROM json_each(?)) GROUP BY c.speech_id`,
          ids,
        ).map(r => [r.id, { comments: r.comments, rev: r.rev }]),
      );
      const may = new Map(); // the same few speakers own every speech here
      for (const s of list) if (!may.has(s.user_id)) may.set(s.user_id, mayOn(user, s.user_id));
      return { ready: speechOn, speeches: list.map(s => speechView(s, may.get(s.user_id), notes.get(s.id))) };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/teams\/(\d+)\/speeches$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params[1]),
        who = data.user ? idOf(data.user) : user.id; // coaches and admins upload for a speaker
      if (!isSpeaker(t.id, who) || !(who === user.id || manages(user, t))) throw denied();
      if (!speechOn) throw bad('Transcription is not set up on this server.');
      if (!LANGUAGES.includes(data.language)) throw bad('Choose a language.');
      dropStale();
      if (
        get("SELECT count(*) n FROM speeches WHERE user_id = ? AND status IN ('uploading','queued','running')", who)
          .n >= WAITING
      )
        throw bad(`There are already ${WAITING} recordings waiting. Try again when one is finished.`);
      const d = speechDetails(data),
        may = mayOn(user, who);
      const notes = [
        may.self ? FIELD.selfNote.optional(data.self) : '',
        may.coach ? FIELD.coachNote.optional(data.coach) : '',
      ];
      const id = Number(
        run(
          `INSERT INTO speeches (user_id, uploaded, tournament, tournament_date, round, position, result, points, motion, self_note, coach_note, language, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploading')`,
          who,
          Date.now(),
          ...Object.values(d),
          ...notes,
          data.language,
        ).lastInsertRowid,
      );
      expected.set(id, Date.now());
      return { id };
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/speeches\/(\d+)\/audio$/,
    access: 'user',
    handle: async ({ req, user, params }) => {
      const s = speechOf(user, params[1], 'details');
      if (s.status !== 'uploading' || receiving.has(s.id)) throw bad('This speech already has a recording.');
      receiving.add(s.id);
      expected.delete(s.id);
      try {
        if (Number(req.headers['content-length']) > MAX_UPLOAD)
          throw new Fail(413, 'This file is larger than 200 MB. Use an audio file instead of a video.');
        let n = 0;
        await pipeline(
          req,
          async function* (parts) {
            for await (const p of parts) {
              n += p.length;
              if (n > MAX_UPLOAD)
                throw new Fail(413, 'This file is larger than 200 MB. Use an audio file instead of a video.');
              yield p;
            }
          },
          fs.createWriteStream(audioOf(s.id)),
        );
        if (!n) throw bad('This file is empty.');
        if (!run("UPDATE speeches SET status = 'queued' WHERE id = ?", s.id).changes) throw missing(); // deleted meanwhile
      } catch (e) {
        dropAudio(s.id);
        run('DELETE FROM speeches WHERE id = ?', s.id);
        throw e;
      } finally {
        receiving.delete(s.id);
      }
      nextSpeech();
      return {};
    },
    body: 'file',
  },
  {
    method: 'GET',
    path: /^\/api\/speeches\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const s = speechOf(user, params[1]);
      return {
        ...speechView(s, mayOn(user, s.user_id), notesOf(s.id)),
        transcript: s.transcript,
        self: s.self_note,
        coach: s.coach_note,
        notes: all(
          'SELECT c.id, c.user_id user, u.name, c.paragraph, c.quote, c.text, c.created FROM comments c JOIN users u ON u.id = c.user_id WHERE c.speech_id = ? ORDER BY c.id',
          s.id,
        ),
        ...shareInfo(s), // shared outside the team, and how
        visitors: visitorsOf(s, user), // comments from outside the team
      };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/speeches\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      // Each part is changed only if it was sent, and only by those who may
      const s = speechOf(user, params[1]),
        may = mayOn(user, s.user_id),
        need = k => {
          if (!may[k]) throw denied();
        };
      const d = data.details && (need('details'), speechDetails(data.details));
      if (data.self !== undefined) need('self');
      if (data.coach !== undefined) need('coach');
      if (data.transcript !== undefined) {
        need('owner');
        if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      }
      tx(() => {
        if (d)
          run(
            'UPDATE speeches SET tournament = ?, tournament_date = ?, round = ?, position = ?, result = ?, points = ?, motion = ? WHERE id = ?',
            ...Object.values(d),
            s.id,
          );
        if (data.self !== undefined)
          run('UPDATE speeches SET self_note = ? WHERE id = ?', FIELD.selfNote.optional(data.self), s.id);
        if (data.coach !== undefined)
          run('UPDATE speeches SET coach_note = ? WHERE id = ?', FIELD.coachNote.optional(data.coach), s.id);
        if (data.transcript !== undefined) {
          const v = FIELD.transcript(data.transcript);
          run('UPDATE speeches SET transcript = ?, words = ? WHERE id = ?', v, words(v), s.id);
        }
      });
      return {};
    },
    body: 'long',
  },
  {
    method: 'DELETE',
    path: /^\/api\/speeches\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const s = speechOf(user, params[1], 'owner'); // the speaker or an admin, as before
      run('DELETE FROM speeches WHERE id = ?', s.id);
      stopSpeeches([s.id]);
      return {};
    },
  },

  // Comments on paragraphs: everyone who reads the speech writes, and people change their own
  {
    method: 'POST',
    path: /^\/api\/speeches\/(\d+)\/comments$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const s = speechOf(user, params[1]),
        n = data.paragraph ?? null;
      if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      const quote = n === null ? '' : Number.isSafeInteger(n) && s.transcript.split(/\n{2,}/)[n]; // the page splits it the same way
      if (quote === undefined || quote === false) throw bad('That paragraph is not there any more. Reload the page.');
      if (get('SELECT count(*) n FROM comments WHERE speech_id = ?', s.id).n >= 500)
        throw bad('This speech has too many comments.');
      run(
        'INSERT INTO comments (speech_id, user_id, paragraph, quote, text, created, changed) VALUES (?, ?, ?, ?, ?, ?, ?)',
        s.id,
        user.id,
        n,
        quote.slice(0, 300),
        FIELD.comment(data.text),
        Date.now(),
        Date.now(),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/comments\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      run(
        'UPDATE comments SET text = ?, changed = ? WHERE id = ?',
        FIELD.comment(data.text),
        Date.now(),
        ownComment(user, params[1]).id,
      );
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/comments\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      run('DELETE FROM comments WHERE id = ?', ownComment(user, params[1]).id);
      return {};
    },
  },
];

// When the app stops: an unfinished transcription starts again after the restart
function shutdown() {
  stopping = true;
  speechJob?.child.kill('SIGKILL');
}

module.exports = { startSpeech, stopSpeeches, unfinished, dropStale, shutdown, routes };
