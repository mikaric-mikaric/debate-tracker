'use strict';
// How many words a transcript has. It is counted when a transcript is saved, so lists of speeches do not read whole texts.
const words = text => (text.match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu) || []).length;

module.exports = { words };
