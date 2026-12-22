'use strict';
// Sends answers. Text is compressed when the browser accepts it, and an answer that the browser already has is not sent again.
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { Fail } = require('../errors');
const log = require('../util/log');
const { sha } = require('../util/secrets');

const gzip = promisify(zlib.gzip); // in a helper thread, so other people's requests go on meanwhile
const PATIENCE = 1000; // milliseconds, see refuseEarly
const WORTH_IT = 1400; // bytes: a smaller answer fits in one network packet anyway

const accepts = (req, encoding) =>
  new RegExp(`\\b${encoding}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`).test(req.headers['accept-encoding'] || '');
// Whether the browser already has this version. If-None-Match lists the codes it has, or *. Some web servers in front of the
// app add their own ending to a code, such as -gzip, so it only has to be in there.
function hasCopy(req, code) {
  const has = (req.headers['if-none-match'] || '').trim();
  return has === '*' || has.includes(code);
}
// W/ says that two answers with the same code mean the same, though one may be compressed and the other not
const weakTag = code => `W/"${code}"`;

// The page asks for the same answers every 20 seconds. With keep, an answer carries a code made from its contents (ETag),
// so when nothing changed the browser only hears "not modified" and uses its own copy. Only the browser may keep it
// ('private'), and it asks again each time ('no-cache'). Errors and the admin's lists are never kept ('no-store').
async function sendJson(req, res, status, data, keep = false) {
  const text = JSON.stringify(data),
    headers = { 'Cache-Control': keep ? 'private, no-cache' : 'no-store', Vary: 'Accept-Encoding' };
  if (keep) {
    const code = sha(text).slice(0, 32);
    headers.ETag = weakTag(code);
    if (hasCopy(req, code)) {
      res.writeHead(304, headers);
      return res.end();
    }
  }
  headers['Content-Type'] = 'application/json; charset=utf-8';
  let body = Buffer.from(text);
  if (body.length > WORTH_IT && accepts(req, 'gzip')) {
    body = await gzip(body);
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

// Answers a request that went wrong. A Fail holds a sentence for the person; anything else goes to the server log.
function sendError(req, res, e) {
  const left = ['ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE'].includes(e.code); // they closed the page or lost the connection
  if (!(e instanceof Fail) && !left) log(req.method, req.url.split('?')[0], e);
  // Part of the answer is out already, or the person left: there is nobody to tell
  if (res.headersSent || res.destroyed) return res.destroy();
  const [status, error] = e instanceof Fail ? [e.status, e.message] : [500, 'Something went wrong on the server.'];
  return req.complete ? sendJson(req, res, status, { error }) : refuseEarly(req, res, status, { error });
}
// Refuses something that is still arriving, such as a file that is too large. The answer goes out at once. The connection
// closes a moment later, and what arrives until then is thrown away: if it closed at once, the computer that is still
// sending would often report a broken connection and lose the answer. Someone who goes on sending is cut off.
function refuseEarly(req, res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    Connection: 'close',
  });
  res.write(body);
  const close = () => {
    clearTimeout(timer);
    res.end();
  };
  const timer = setTimeout(close, PATIENCE);
  req.once('end', close).once('close', close).resume();
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

module.exports = { sendJson, sendError, sendText, accepts, hasCopy, weakTag };
