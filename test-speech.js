'use strict';
// Checks uploads, permissions and the queue with a stand-in for the speech model.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('speech history', { skip: process.platform === 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-s-')), PORT = 6900 + process.pid % 1000;
  // "Transcribes" by repeating the file; "bad" fails, "crash" stops, "slow" waits
  const fake = path.join(dir, 'python');
  fs.writeFileSync(fake, `#!${process.execPath}
const a = process.argv.slice(3); if (a[0] === '--check') process.exit(0);
const t = require('fs').readFileSync(a[0], 'utf8'), say = o => console.log(JSON.stringify(o));
if (t === 'crash') process.exit(3); if (t === 'bad') { say({ error: 'This file could not be read as audio or video.' }); process.exit(0); }
say({ progress: 0.5 }); setTimeout(() => say({ text: t + ' [' + (a[1] || 'auto') + ']', language: a[1] || 'en', seconds: 60 }), t === 'slow' ? 60000 : 50);
`, { mode: 0o755 });
  const env = { ...process.env, PORT, HOST: '127.0.0.1', DATA_DIR: dir, DIRECTORY: 'off', TRANSCRIBE: 'on', TRANSCRIBE_PYTHON: fake };
  const start = async () => { const s = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => s.stdout.once('data', r)); return s; };
  let server = await start();
  const join = async (name, role) => {
    let cookie = '';
    const c = async (method, url, body, type = 'application/json') => {
      const r = await fetch(`http://127.0.0.1:${PORT}/api${url}`, { method, headers: { 'Content-Type': type, cookie }, body: type === 'application/json' ? body && JSON.stringify(body) : body });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: r.status, ...(await r.json()) };
    };
    await c('POST', '/signup', { name, email: name + '@x.org', role, password: 'long-password-1' }); c.id = (await c('GET', '/me')).user.id; return c;
  };
  const wait = async f => { for (let i = 0; i < 100; i++) { const r = await f(); if (r) return r; await new Promise(z => setTimeout(z, 50)); } throw new Error('Nothing happened in time.'); };
  try {
    const a = await join('a', 'speaker'), b = await join('b', 'speaker'), x = await join('x', 'speaker'), c = await join('c', 'coach');
    const team = (await c('POST', '/teams', { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).id, url = `/teams/${team}/speeches`;
    const list = async w => (await w('GET', url)).speeches, one = async id => (await list(c)).find(s => s.id === id), settled = id => wait(async () => { const s = await one(id); return s && ['done', 'failed'].includes(s.status) && s; });
    await wait(async () => (await a('GET', url)).ready);
    const info = { motion: '', position: 'Prime Minister', date: '2026-01-02', language: 'hr' };
    const create = async (w, v = {}) => (await w('POST', url, { ...info, ...v })).id, send = (w, id, body) => w('PUT', `/speeches/${id}/audio`, body, 'application/octet-stream');
    assert.equal((await c('POST', url, info)).status, 403); assert.equal((await x('POST', url, info)).status, 404); assert.equal((await a('POST', url, { ...info, language: '--help' })).status, 400);

    const id = await create(a);
    assert.equal((await send(b, id, 'stolen')).status, 403); assert.equal((await a('PUT', `/speeches/${id}/audio`, { x: 1 })).status, 403, 'wrong content type');
    assert.equal((await send(a, id, 'Dear judges')).status, 200); assert.equal((await send(a, id, 'again')).status, 400);
    const s = await settled(id); assert.equal(s.status, 'done'); assert.equal(s.words, 3); assert.equal(s.seconds, 60);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'uploads')), [], 'the recording is deleted');
    assert.equal((await c('GET', '/speeches/' + id)).transcript, 'Dear judges [hr]'); assert.equal((await x('GET', '/speeches/' + id)).status, 404);
    const change = { motion: 'THW test', position: 'My own role', date: '2026-01-03', transcript: 'Fixed' };
    assert.equal((await b('PATCH', '/speeches/' + id, change)).status, 403); assert.equal((await c('PATCH', '/speeches/' + id, change)).status, 403);
    assert.equal((await a('PATCH', '/speeches/' + id, change)).status, 200); assert.equal((await b('GET', '/speeches/' + id)).transcript, 'Fixed');

    for (const [body, reason] of [['bad', /could not be read/], ['crash', /unexpectedly/]]) { const n = await create(a); await send(a, n, body); const r = await settled(n); assert.equal(r.status, 'failed'); assert.match(r.error, reason); }
    const empty = await create(a); assert.equal((await send(a, empty, '')).status, 400); assert.equal(await one(empty), undefined);

    // One at a time, at most 5 waiting, and deleting stops a running one
    const slow = await create(a); await send(a, slow, 'slow'); const next = await create(a, { language: '' }); await send(a, next, 'Second');
    await wait(async () => (await one(slow)).progress === 0.5); assert.equal((await one(next)).status, 'queued');
    for (let i = 0; i < 3; i++) await create(a); assert.equal((await a('POST', url, info)).status, 400);
    assert.equal((await b('DELETE', '/speeches/' + slow)).status, 403);

    // After a restart, the unfinished transcription starts again and unfinished uploads are gone
    const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; server = await start();
    await wait(async () => (await one(slow)).progress === 0.5); assert.equal((await list(c)).filter(s => s.status === 'uploading').length, 0);
    assert.equal((await a('DELETE', '/speeches/' + slow)).status, 200); assert.equal((await settled(next)).status, 'done'); assert.equal((await a('GET', '/speeches/' + next)).transcript, 'Second [auto]');
    await wait(async () => !fs.readdirSync(path.join(dir, 'uploads')).length);
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});
