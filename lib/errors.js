'use strict';
// An error that becomes an answer to the browser: a status number and a sentence that the page shows.
// Any other error is written to the server log, and the browser only hears that something went wrong.
class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = message => new Fail(400, message);
const denied = () => new Fail(403, 'You do not have permission to do that.');
const missing = () => new Fail(404, 'Not found. It may have been deleted.');

module.exports = { Fail, bad, denied, missing };
