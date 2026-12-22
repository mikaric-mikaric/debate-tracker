'use strict';
// Two motions are the same when only capital letters or spaces differ, so this text stands for a motion wherever it is used:
// to skip ones a team has already, and to find practised marks on motions that are not in the bank
const keyOf = text => String(text).trim().toLowerCase().replace(/\s+/g, ' ');

module.exports = { keyOf };
