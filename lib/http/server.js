'use strict';
// The web server and its limits. They are wide enough for slow phones and large recordings, and narrow enough that broken
// or hostile connections cannot pile up.
const http = require('node:http');
const { handler } = require('./handler');

const SECOND = 1000,
  MINUTE = 60 * SECOND;

function createServer(routes) {
  const server = http.createServer(
    {
      headersTimeout: 30 * SECOND, // to say what they want
      requestTimeout: 60 * MINUTE, // for everything they send. Recordings can take long; text has its own limit (see body.js).
      // Between two requests a connection stays open, so the next one is quicker: the page asks every 20 seconds. Longer
      // than web servers in front of the app keep theirs (up to 2 minutes), or they could use one that is just closing.
      keepAliveTimeout: 130 * SECOND,
    },
    handler(routes),
  );
  server.timeout = 2 * MINUTE; // without a single byte in either direction, such as a phone that lost its signal
  server.maxConnections = 1000; // a browser opens up to 6. New ones are refused for as long as there are this many.
  return server;
}

// Stops taking requests, gives the ones in progress a moment to finish, and then calls done
function closeServer(server, done, wait = 5 * SECOND) {
  // Connections that wait for a next request are closed at once, and the others as soon as their answer is out
  const idle = setInterval(() => server.closeIdleConnections(), 100);
  const late = setTimeout(() => server.closeAllConnections(), wait);
  server.close(() => {
    clearInterval(idle);
    clearTimeout(late);
    done();
  });
}

module.exports = { createServer, closeServer };
