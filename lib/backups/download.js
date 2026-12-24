'use strict';
// The backup that an admin downloads, a zip with everything that a new server needs (process/everything.js). Making it can
// take minutes on a slow disk, and a web server in front of the app does not wait that long for an answer. So the page
// asks for it, hears how far it is, and gets the file when it is ready. There is one at a time, for all admins.
const fs = require('node:fs');
const path = require('node:path');
const { BACKUP_DIR, DATA_DIR } = require('../config');
const { serverDay } = require('../util/days');
const { dropLeftOvers } = require('../util/left-overs');
const log = require('../util/log');
const { secret } = require('../util/secrets');
const { make } = require('./jobs');

const DIR = path.join(BACKUP_DIR, 'download'),
  KEEP = 15 * 60e3; // after the last use
let job = null; // { state: 'making', 'ready' or 'failed', file, code, name, part, size, used, error }

const sizeOf = file => fs.statSync(file, { throwIfNoEntry: false })?.size || 0;
const remove = j => fs.rmSync(j.file, { force: true });

// Starts one. While one is being made, everyone who asks waits for that one.
function start() {
  if (job?.state === 'making') return;
  if (job) remove(job);
  const time = new Date().toTimeString().slice(0, 5).replace(':', ''),
    code = secret(8);
  job = {
    state: 'making',
    file: path.join(DIR, code + '.zip'),
    code,
    name: `debate-tracker-backup-${serverDay()}-${time}.zip`,
    part: 0, // of the zip that is written, from 0 to 1
  };
  finish(job, Date.now());
}
async function finish(mine, since) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    await make('zip', mine.file, ({ read, total }) => (mine.part = read / total));
    Object.assign(mine, { size: sizeOf(mine.file), used: Date.now(), state: 'ready' });
    log(
      `A backup to download is ready: ${mine.size} bytes, made in ${Math.round((Date.now() - since) / 1000)} seconds.`,
    );
  } catch (e) {
    Object.assign(mine, { error: e.message, state: 'failed' });
    log('The backup to download failed:', e.message);
  }
}
// How far it is, in percent. The first half is copying the database, which shows only in the size of the copy.
function progress() {
  if (job.part) return Math.round(50 + job.part * 50);
  const whole = sizeOf(path.join(DATA_DIR, 'tracker.db')),
    copied = Math.max(sizeOf(job.file + '.db.new'), sizeOf(job.file + '.db'));
  return Math.round(Math.min(1, copied / (whole || 1)) * 50);
}
// What the page shows
function look() {
  if (!job) return { state: 'none' };
  if (job.state === 'making') return { state: 'making', progress: progress() };
  if (job.state === 'failed') return { state: 'failed', error: `The backup could not be made. ${job.error}` };
  return { state: 'ready', size: job.size };
}
// The file, or nothing when it is not ready or not there any more
function ready() {
  if (job?.state !== 'ready' || !fs.existsSync(job.file)) return;
  job.used = Date.now();
  return job;
}
function cleanup() {
  if (job?.state === 'ready' && job.used < Date.now() - KEEP) {
    remove(job);
    job = null;
  }
  dropLeftOvers(DIR, new Set(job ? ['', '.db', '.db.new'].map(end => job.file + end) : [])); // from before a restart
}

module.exports = { start, look, ready, cleanup };
