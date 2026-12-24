'use strict';
// Writes a zip file a piece at a time, so its size does not matter for the memory.
//   const zip = await newZip('backup.zip');
//   await zip.add('data/notes.txt', fs.createReadStream('notes.txt'));   // or a text
//   await zip.end();
// It does only what a backup needs: at most 4 GB, and after unzipping, only their owner can read the files.
const fs = require('node:fs');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const zlib = require('node:zlib');

const MOST = 0xfffffffe; // bytes: larger numbers do not fit in this kind of zip
const LINUX = (3 << 8) | 20, // where the file rights below come from
  PRIVATE = 0o100600 * 0x10000; // a file that only its owner can read and write

// Numbers in the way a zip has them: [how many bytes, number]
const numbers = (...list) =>
  Buffer.concat(
    list.map(([bytes, n]) => {
      const b = Buffer.alloc(bytes);
      b.writeUIntLE(n, 0, bytes);
      return b;
    }),
  );
// What a zip says about a file twice: before its contents, and in the list at the end
function facts({ name, crc, packed, size, when }) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1),
    day = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  return numbers(
    [2, 20],
    [2, 0x800],
    [2, 8],
    [2, time],
    [2, day],
    [4, crc],
    [4, packed],
    [4, size],
    [2, name.length],
    [2, 0],
  );
}
const before = f => Buffer.concat([numbers([4, 0x04034b50]), facts(f), f.name]);
const listed = f =>
  Buffer.concat([
    numbers([4, 0x02014b50], [2, LINUX]),
    facts(f),
    numbers([2, 0], [2, 0], [2, 0], [4, PRIVATE], [4, f.start]),
    f.name,
  ]);

async function newZip(path) {
  const out = await fs.promises.open(path, 'wx'),
    files = [];
  let at = 0; // how much is written
  const write = async (data, where = at) => {
    for (let done = 0; done < data.length;)
      done += (await out.write(data, done, data.length - done, where + done)).bytesWritten;
    if (where === at) at += data.length;
    if (at > MOST) throw new Error('it is larger than 4 GB');
  };
  // read(bytes) is called for each piece that is read
  async function add(name, contents, read = () => {}) {
    const f = { name: Buffer.from(name), crc: 0, packed: 0, size: 0, when: new Date(), start: at };
    await write(before(f)); // the sizes are not known yet, so this is written again below
    const from = at;
    await pipeline(
      typeof contents === 'string' ? Readable.from([Buffer.from(contents)]) : contents,
      async function* (pieces) {
        for await (const piece of pieces) {
          f.crc = zlib.crc32(piece, f.crc);
          f.size += piece.length;
          read(piece.length);
          yield piece;
        }
      },
      zlib.createDeflateRaw({ level: 1, chunkSize: 1 << 20 }), // quick: small servers have little processor time, and PDFs hardly get smaller
      async pieces => {
        for await (const piece of pieces) await write(piece);
      },
    );
    f.packed = at - from;
    if (f.size > MOST) throw new Error('it is larger than 4 GB');
    await write(before(f), f.start);
    files.push(f);
  }
  async function end() {
    const start = at;
    for (const f of files) await write(listed(f));
    await write(
      numbers(
        [4, 0x06054b50],
        [2, 0],
        [2, 0],
        [2, files.length],
        [2, files.length],
        [4, at - start],
        [4, start],
        [2, 0],
      ),
    );
    await out.close();
  }
  return { add, end, close: () => out.close() };
}

module.exports = { newZip };
