'use strict';
// Sends a file from the disk, a piece at a time, so its size does not matter for the memory
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { hasCopy } = require('./reply');

// The part of the file the browser asks for, or nothing for the whole file. PDF viewers ask for parts, so the first page
// of a large file shows before the rest has arrived, and a download that broke off can go on from where it stopped.
function rangeOf(req, size, code) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''),
    condition = req.headers['if-range'];
  if (!m || (!m[1] && !m[2]) || (condition && !condition.includes(code))) return;
  const [first, last] = m[1] ? [Number(m[1]), m[2] ? Number(m[2]) : size - 1] : [size - Number(m[2]), size - 1];
  return { start: Math.max(0, first), end: Math.min(size - 1, last) };
}

// code changes when the contents change. With it, a browser that has the file already does not get it again.
async function sendFromDisk(req, res, { path, size, code }, headers) {
  let status = 200,
    part = { start: 0, end: size - 1 };
  if (code) {
    headers = { ...headers, ETag: `"${code}"`, 'Accept-Ranges': 'bytes' };
    if (hasCopy(req, code)) {
      res.writeHead(304, headers);
      return res.end();
    }
    const asked = rangeOf(req, size, code);
    if (asked && asked.start > asked.end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    if (asked) {
      part = asked;
      status = 206;
      headers['Content-Range'] = `bytes ${part.start}-${part.end}/${size}`;
    }
  }
  const file = await fs.promises.open(path); // before the headers, so a missing file is still answered as an error
  res.writeHead(status, { ...headers, 'Content-Length': part.end - part.start + 1 });
  if (req.method === 'HEAD') {
    await file.close();
    return res.end();
  }
  await pipeline(file.createReadStream(part), res);
}

// A file's name for the Content-Disposition header: plain ASCII in quotes for old browsers, and the full name in UTF-8.
// encodeURIComponent leaves ' ( ) * as they are, but the header's encoding does not allow them.
const nameHeader = name =>
  `filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(
    /['()*]/g,
    c => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  )}`;

module.exports = { sendFromDisk, nameHeader };
