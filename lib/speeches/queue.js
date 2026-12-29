'use strict';
// Turning recordings into text. transcribe.py does it in its own process, one recording at a time, because each uses all
// processor cores for some minutes. The others wait in line; the database remembers them, so a restart loses nothing.
// A speech is 'uploading', 'queued', 'running', and then 'done' or 'failed'.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { ROOT, DATA_DIR, transcribe } = require('../config');
const { get, all, run } = require('../db');
const { words } = require('../db/words');
const { hintsFor } = require('./hints');

const AUDIO = path.join(DATA_DIR, 'uploads'), // the recordings, until they are text
  audioOf = id => path.join(AUDIO, String(id)),
  LONGEST = 3 * 3600e3; // no transcription takes longer than this
const receiving = new Map(), // speeches whose recording is arriving, and the request that brings it
  // Speeches whose recording has not started to arrive: { since, heard }, when they were made, and when their page last said
  // that it is sending the recording
  expected = new Map();
let on = false, // the Python package is there
  job = null, // the transcription that runs now: { id, progress, child }
  stopping = false;

// hints: words the recording is likely to have, in the environment, where other users of the computer cannot read them
const transcriber = (args, stdio, hints = '') =>
  spawn(transcribe.python, [path.join(ROOT, 'transcribe.py'), ...args], {
    env: { ...process.env, DATA_DIR, SPEECH_HINTS: hints },
    stdio,
  });
const dropAudio = id => fs.rmSync(audioOf(id), { force: true });
// Speeches whose page was closed before it sent the recording
function dropStale() {
  for (const [id, { since }] of expected)
    if (since < Date.now() - transcribe.uploadWait) {
      expected.delete(id);
      run("DELETE FROM speeches WHERE id = ? AND status = 'uploading'", id);
    }
}
const expect = id => expected.set(id, { since: Date.now(), heard: Date.now() });
// For speeches whose row is already deleted: stop the work and remove the recording. An upload in progress is
// cut off, and then receive() in upload.js removes what has arrived.
function stopSpeeches(ids) {
  for (const id of ids) {
    expected.delete(id);
    if (job?.id === id) job.child.kill('SIGKILL');
    else if (receiving.has(id)) receiving.get(id).destroy();
    else dropAudio(id);
  }
}
// Whether a guest's recording does not arrive and its page is silent. Then it has lost its place in line, so nobody waits
// for a page that was closed.
const lostPlace = id => expected.get(id)?.heard < Date.now() - transcribe.guestWait;
// How many recordings of people who are not signed in are not text yet, without the speech "except" and those that lost
// their place
const guestsWaiting = except =>
  all("SELECT id FROM speeches WHERE guest IS NOT NULL AND status IN ('uploading','queued','running')").filter(
    s => s.id !== except && !lostPlace(s.id),
  ).length;
// The speeches of one person that are not text yet
const unfinished = userId =>
  all("SELECT id FROM speeches WHERE user_id = ? AND status IN ('uploading','queued','running')", userId).map(
    s => s.id,
  );

// For each recording that waits, how many are to be transcribed before it, the one being transcribed included.
// The same order as next() takes them in.
function places() {
  const waiting = all("SELECT id FROM speeches WHERE status = 'queued' ORDER BY user_id IS NULL, id");
  return new Map(waiting.map((s, i) => [s.id, i + (job ? 1 : 0)]));
}

function start() {
  if (!transcribe.on) return;
  fs.mkdirSync(AUDIO, { recursive: true });
  // Tidy up after a restart: unfinished uploads are lost, unfinished transcriptions start again
  run("DELETE FROM speeches WHERE status = 'uploading'");
  run("UPDATE speeches SET status = 'queued' WHERE status = 'running'");
  for (const f of fs.readdirSync(AUDIO))
    if (!get("SELECT 1 x FROM speeches WHERE id = ? AND status = 'queued'", Number(f) || 0)) dropAudio(f);
  const ready = ok => {
    on = ok;
    if (ok) next();
    else console.log('Speech transcription is off, because its Python package is not installed. See the README.');
  };
  transcriber(['--check'], 'ignore')
    .on('error', () => ready(false))
    .on('exit', code => ready(code === 0));
}

// What transcribe.py writes: one JSON object per line, first { progress }, at the end { text, seconds, language } or { error }
function readLines(stream, take) {
  let rest = '';
  stream.setEncoding('utf8').on('data', data => {
    const lines = (rest + data).split('\n');
    rest = lines.pop();
    for (const line of lines)
      try {
        take(JSON.parse(line));
      } catch {} // a message from a library, not from transcribe.py
  });
}
function save(s, result) {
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
}
// Starts the next recording in line, if none is running. Those of people with an account go before those of guests.
function next() {
  if (!on || job || stopping) return;
  const s = get("SELECT id, language FROM speeches WHERE status = 'queued' ORDER BY user_id IS NULL, id LIMIT 1");
  if (!s) return;
  run("UPDATE speeches SET status = 'running' WHERE id = ?", s.id);
  const args = [audioOf(s.id), ...(s.language ? [s.language] : [])],
    child = transcriber(args, ['ignore', 'pipe', 'inherit'], hintsFor(s.id)),
    mine = (job = { id: s.id, progress: 0, child }),
    limit = setTimeout(() => child.kill('SIGKILL'), LONGEST);
  let result = {},
    ended = false;
  readLines(child.stdout, message => {
    if (message.progress != null) mine.progress = message.progress;
    else result = message;
  });
  const finish = () => {
    if (stopping) return; // the recording stays, and the transcription starts again after the restart
    dropAudio(s.id);
    save(s, result);
    job = null;
    next();
  };
  // When the whole app is stopped, this child can end a moment before the stop signal reaches us. So without a result, wait for that first.
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(limit);
    if (result.text || result.error) finish();
    else setTimeout(finish, 500);
  };
  child.on('close', end).on('error', end);
}
// When the app stops: an unfinished transcription starts again after the restart
function shutdown() {
  stopping = true;
  job?.child.kill('SIGKILL');
}

module.exports = {
  ready: () => on,
  progressOf: id => (job?.id === id ? job.progress : null),
  places,
  audioOf,
  dropAudio,
  receiving,
  expected,
  expect,
  lostPlace,
  dropStale,
  unfinished,
  guestsWaiting,
  stopSpeeches,
  next,
  start,
  shutdown,
};
