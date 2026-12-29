'use strict';
// A stand-in for Python with the speech model: it "transcribes" a file by repeating what is in it. What the file starts
// with changes how it behaves: "bad" cannot be read, "crash" stops, "slow" waits a minute, and "short" does not say how far it is.
const fs = require('node:fs');
const path = require('node:path');

// Writes the program into dir. Gives the settings for the server. wait: how long it takes, in milliseconds
function transcriber(dir, wait = 50) {
  const file = path.join(dir, 'python');
  fs.writeFileSync(
    file,
    `#!${process.execPath}
const fs = require('fs'), args = process.argv.slice(3); // after the name of the script
if (args[0] === '--check') process.exit(0);
fs.writeFileSync(__dirname + '/language', args[1] || ''); // the language it was told, for the test
fs.writeFileSync(__dirname + '/hints', process.env.SPEECH_HINTS || '');
const text = fs.readFileSync(args[0], 'utf8'), say = o => console.log(JSON.stringify(o));
if (text.startsWith('slow')) fs.writeFileSync(__dirname + '/pid', String(process.pid));
if (text === 'crash') process.exit(3);
if (text === 'bad') { say({ error: 'This file could not be read as audio or video.' }); process.exit(0); }
if (!text.startsWith('short')) say({ progress: 0.5 });
setTimeout(() => say({ text, language: args[1] || 'en', seconds: 60 }), text.startsWith('slow') ? 60000 : ${wait});
`,
    { mode: 0o755 },
  );
  return { TRANSCRIBE: 'on', TRANSCRIBE_PYTHON: file };
}

module.exports = { transcriber };
