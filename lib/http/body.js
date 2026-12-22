'use strict';
// Reads what the browser sends: JSON into memory, files straight to disk. Everything has a largest size and a time limit,
// so nobody can fill the memory or keep a connection busy by sending very much or very slowly.
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { bodyTime } = require('../config');
const { Fail, bad } = require('../errors');

// The largest JSON body, in bytes, and how long it may take to arrive. LONG is for routes with body: 'long', such as a
// long transcript. The page waits a little longer than this, so the reader gets the server's answer (see core/api.js).
const SHORT = { max: 300000, time: bodyTime },
  LONG = { max: 1500000, time: 5 * bodyTime };
const tooBig = () => new Fail(413, 'That is too much text.');

function readJson(req, long = false) {
  const { max, time } = long ? LONG : SHORT;
  return new Promise((ok, no) => {
    // A failed read is answered at once, without waiting for the rest. The answer then closes the connection (see reply.js).
    if (Number(req.headers['content-length']) > max) return no(tooBig());
    const parts = [];
    let size = 0;
    const timer = setTimeout(() => no(new Fail(408, 'The request took too long. Try again.')), time);
    const stop = error => {
      clearTimeout(timer);
      no(error);
    };
    req.on('data', part => {
      size += part.length;
      if (size > max) return stop(tooBig());
      parts.push(part);
    });
    req.on('end', () => {
      clearTimeout(timer);
      try {
        const data = JSON.parse(Buffer.concat(parts).toString() || '{}');
        if (!data || typeof data !== 'object') throw 0;
        ok(data);
      } catch {
        no(bad('The request was not valid.'));
      }
    });
    req.on('error', stop);
    req.on('close', () => clearTimeout(timer)); // the person left
  });
}

// Saves a file that is being sent, a piece at a time, so a large one never sits in memory. Gives its size.
// A sender who goes quiet is cut off by the server's idle limit (see server.js). The caller deletes the file after an error.
async function saveFile(req, to, max, tooLarge) {
  if (Number(req.headers['content-length']) > max) throw tooLarge();
  let size = 0;
  try {
    await pipeline(
      req,
      async function* (parts) {
        for await (const part of parts) {
          size += part.length;
          if (size > max) throw tooLarge();
          yield part;
        }
      },
      fs.createWriteStream(to),
    );
  } catch (e) {
    if (['ENOSPC', 'EDQUOT'].includes(e.code))
      throw new Fail(507, 'The server has no room for this file. Tell an admin.');
    throw e;
  }
  if (!size) throw bad('This file is empty.');
  return size;
}

module.exports = { readJson, saveFile };
