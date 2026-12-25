// Puts texts into one zip file, here in the browser: zip([['Open.md', 'text'], …]) gives a Blob. It does not compress
// them, because texts are small and it keeps this short. Names must differ.
const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
const crc32 = bytes => {
  let crc = 0xffffffff;
  for (const b of bytes) crc = TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
};
// Numbers in the way a zip has them: [how many bytes, number]
const numbers = (...list) =>
  new Uint8Array(list.flatMap(([bytes, n]) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255)));

export function zip(files, when = new Date()) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1),
    day = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate(),
    text = new TextEncoder(),
    parts = [],
    list = []; // comes at the end, and says where each file starts
  let at = 0;
  for (const [title, contents] of files) {
    const name = text.encode(title),
      data = text.encode(contents);
    // What a zip says about a file twice. 0x800: the name is UTF-8. The 0 after it: not compressed.
    const facts = numbers(
      [2, 20],
      [2, 0x800],
      [2, 0],
      [2, time],
      [2, day],
      [4, crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
    );
    parts.push(numbers([4, 0x04034b50]), facts, name, data);
    list.push(numbers([4, 0x02014b50], [2, 20]), facts, numbers([2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name);
    at += 4 + facts.length + name.length + data.length;
  }
  const size = list.reduce((sum, part) => sum + part.length, 0),
    end = numbers([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]);
  return new Blob([...parts, ...list, end], { type: 'application/zip' });
}
