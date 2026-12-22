'use strict';
// The files themselves: PDF, Markdown and text. A person uploads a file first and then adds it to one or more teams (refs.js).
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('../config');
const { get, run, added } = require('../db');
const { Fail, bad } = require('../errors');
const { saveFile } = require('../http/body');
const { sendFromDisk, nameHeader } = require('../http/files');
const { REF_TYPES, MAX_REF_MB } = require('../../public/rules.js');
const { DAY } = require('../util/days');
const { limiter } = require('../util/limiter');
const { secret } = require('../util/secrets');
const copies = require('./copies');

const MAX = MAX_REF_MB * 1024 * 1024,
  INCOMING = path.join(DATA_DIR, 'incoming'), // files that are still arriving
  KEEP_LOOSE = DAY; // an uploaded file that was never added to a team is deleted after a day
const tooBig = () => new Fail(413, 'This file is larger than 20 MB.');
// Anyone can sign up as a coach, so one person's uploads that were never added to a team are limited, and so is the
// number of files they send at the same time.
const MAX_LOOSE = 20,
  AT_ONCE = 2,
  sending = new Map(); // uploads in progress, by person
const turn = limiter(1); // so only one file at a time is in memory
const loose = userId =>
  get('SELECT count(*) n FROM ref_files WHERE user_id = ? AND id NOT IN (SELECT file_id FROM refs)', userId).n;
const tooManyLoose = () =>
  new Fail(429, 'Too many files were uploaded without being added to a team. Try again tomorrow.');
const wrongKind = () => bad('Choose a PDF, Markdown (.md) or text (.txt) file.');

// What the browser says the file is called. Only the name is kept, never a folder.
function fileName(v) {
  const name = path.basename(String(v || '').replace(/\\/g, '/')).trim();
  if (!name) throw wrongKind();
  if (name.length > 200) throw bad('The file name is too long.');
  const type = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase();
  if (!type || !Object.hasOwn(REF_TYPES, type)) throw wrongKind();
  return { name, type };
}
// A PDF says so near its start. Text files must be readable text (UTF-8), so the page can show them.
function check(type, data) {
  if (!data.length) throw bad('This file is empty.');
  if (type === 'pdf') {
    if (!data.subarray(0, 1024).includes('%PDF-')) throw bad('This file is not a PDF.');
    return;
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    if (text.includes('\0')) throw 0;
  } catch {
    throw bad('This text file could not be read. Save it as UTF-8 text and try again.');
  }
}

// Receives a file and stores it. It is not in any team yet.
async function receive(req, user, sentName) {
  const { name, type } = fileName(sentName);
  if (loose(user.id) >= MAX_LOOSE) throw tooManyLoose();
  if ((sending.get(user.id) || 0) >= AT_ONCE) throw new Fail(429, 'Wait until your other uploads have finished.');
  sending.set(user.id, (sending.get(user.id) || 0) + 1);
  const arrived = path.join(INCOMING, secret(12));
  try {
    await fs.promises.mkdir(INCOMING, { recursive: true });
    await saveFile(req, arrived, MAX, tooBig);
    return await turn(async () => {
      const data = await fs.promises.readFile(arrived);
      check(type, data);
      if (loose(user.id) >= MAX_LOOSE) throw tooManyLoose(); // checked again: others may have arrived meanwhile
      const saved = run(
        'INSERT INTO ref_files (user_id, name, type, size, data, uploaded) VALUES (?, ?, ?, ?, ?, ?)',
        user.id,
        name,
        type,
        data.length,
        data,
        Date.now(),
      );
      return { id: added(saved), name, type, size: data.length };
    });
  } finally {
    await fs.promises.rm(arrived, { force: true });
    if (sending.get(user.id) > 1) sending.set(user.id, sending.get(user.id) - 1);
    else sending.delete(user.id);
  }
}
// A Markdown or text file's new contents
function changeText(id, type, text) {
  const data = Buffer.from(text, 'utf8');
  if (data.length > MAX) throw tooBig();
  check(type, data);
  run('UPDATE ref_files SET data = ?, size = ? WHERE id = ?', data, data.length, id);
  copies.outdated(id);
}

// Files together with where they are used
const ROW = `SELECT r.*, f.name, f.type, f.size FROM refs r JOIN ref_files f ON f.id = r.file_id`;
// Sends a reference file (a row of ROW). A PDF opens in the browser; text files are shown by the page, or saved with
// ?download=1. Only the person's own browser keeps a copy, and it asks each time whether they may still see the file.
async function sendFile({ req, res, query }, r) {
  const copy = await copies.copyOf(r.file_id),
    inline = r.type === 'pdf' && !query.has('download');
  // The browser's own PDF viewer shows the file. It runs nothing from this site, so the page's script rules are not needed here.
  if (inline) res.removeHeader('Content-Security-Policy');
  await sendFromDisk(req, res, copy, {
    'Content-Type': r.type === 'pdf' ? REF_TYPES.pdf : 'text/plain; charset=utf-8',
    'Cache-Control': 'private, no-cache',
    'X-Frame-Options': 'DENY', // no other site can show it in a frame
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; ${nameHeader(r.name)}`,
  });
}

const dropLoose = fileId => run('DELETE FROM ref_files WHERE id = ? AND id NOT IN (SELECT file_id FROM refs)', fileId);
function cleanup() {
  // The unused files are found by number first. Their time stands after the contents in the database, so asking every
  // file for it would read all of them from the disk.
  run(
    `DELETE FROM ref_files WHERE id IN (SELECT f.id FROM ref_files f WHERE NOT EXISTS (SELECT 1 FROM refs WHERE file_id = f.id))
      AND uploaded < ?`,
    Date.now() - KEEP_LOOSE,
  );
  copies.cleanup();
}
// Leftovers from before a restart
function start() {
  fs.rmSync(INCOMING, { recursive: true, force: true });
  copies.start();
}

module.exports = { receive, changeText, ROW, sendFile, dropLoose, cleanup, start };
