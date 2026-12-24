'use strict';
// The backup that an admin downloads: a zip with everything that a new server needs besides the code from the repository.
// - RESTORE.txt: how to set the site up from it
// - .env: the settings, with the passwords
// - data/tracker.db: the database
// - data/uploads/: recordings that are not text yet
// What the app gets again by itself is left out: Debate Directory's files and the speech model.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR, settingsToKeep } = require('../../config');
const { version } = require('../../../package.json');
const { serverDay } = require('../../util/days');
const { copyTo } = require('./copy');
const { newZip } = require('./zip');

const AUDIO = path.join(DATA_DIR, 'uploads');

/* ---------- the settings ---------- */
// A line for the .env file. The app and Docker Compose both read this file, and they agree on single quotes, and on double
// quotes around a value without $, \ and ". A value that fits neither is written for the app, with a warning for Docker.
function line([name, value]) {
  if (!/'|\\$/.test(value)) return `${name}='${value}'`;
  if (!/["$\\]/.test(value)) return `${name}="${value}"`;
  const right = [`\`${value}\``, `"${value}"`, `'${value}'`].find(v => parseEnv(`${name}=${v}`)[name] === value);
  return right
    ? `# Docker reads the next value in another way. With Docker, set it again.\n${name}=${right}`
    : `# ${name} could not be written here. Set it again.`;
}
function settings() {
  const { site, server } = settingsToKeep();
  return [
    `# The settings of this site on ${serverDay()}. Keep this file private: it can hold passwords.`,
    ...site.map(line),
    ...(server.length
      ? ['', '# These belong to the old server. Remove the # only where the new one needs the same.']
      : []),
    ...server.map(s => line(s).replace(/^/gm, '# ')),
    '',
  ].join('\n');
}

/* ---------- the recordings ---------- */
const open = id => {
  try {
    return fs.openSync(path.join(AUDIO, String(id)));
  } catch {} // it is text by now, or was deleted
};
const recordings = () => (fs.existsSync(AUDIO) ? fs.readdirSync(AUDIO).filter(f => /^\d+$/.test(f)) : []);
// The speeches that wait for their text in this copy of the database
function waiting(db) {
  const d = new DatabaseSync(db, { readOnly: true });
  try {
    return d.prepare("SELECT id FROM speeches WHERE status IN ('queued', 'running') ORDER BY id").all();
  } finally {
    d.close();
  }
}

// Makes the zip. report({ read, total }) says how far it is, after the database has been copied.
async function everything(file, report) {
  const db = file + '.db',
    // A recording is deleted as soon as it is text. Opened now, it can still be read if that happens during the copying.
    opened = new Map(recordings().map(id => [Number(id), open(id)]));
  let zip;
  try {
    copyTo(db);
    const sizes = [fs.statSync(db).size],
      audio = [];
    for (const { id } of waiting(db)) {
      if (opened.get(id) == null) opened.set(id, open(id)); // it arrived meanwhile
      const fd = opened.get(id);
      if (fd == null) continue;
      audio.push({ id, fd });
      sizes.push(fs.fstatSync(fd).size);
    }
    const total = sizes.reduce((a, b) => a + b);
    let read = 0,
      said = 0;
    const count = bytes => {
      read += bytes;
      if (read - said < total / 100) return;
      said = read;
      report({ read, total });
    };
    zip = await newZip(file);
    const how = await fs.promises.readFile(path.join(__dirname, 'RESTORE.txt'), 'utf8');
    await zip.add('RESTORE.txt', how.replaceAll('{{version}}', version).replaceAll('{{day}}', serverDay()));
    await zip.add('.env', settings());
    await zip.add('data/tracker.db', fs.createReadStream(db, { highWaterMark: 1 << 20 }), count);
    for (const { id, fd } of audio)
      await zip.add(`data/uploads/${id}`, fs.createReadStream('', { fd, autoClose: false }), count);
    await zip.end();
  } catch (e) {
    await zip?.close().catch(() => {});
    fs.rmSync(file, { force: true });
    throw e;
  } finally {
    for (const fd of opened.values()) if (fd != null) fs.closeSync(fd);
    fs.rmSync(db, { force: true });
  }
}

module.exports = { everything, line };
