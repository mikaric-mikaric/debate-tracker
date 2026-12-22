'use strict';
// Lets only so many pieces of slow work run at the same time; the others wait for their turn, in order.
// const turn = limiter(2);  await turn(() => slowWork());
// With maxWaiting, a call that would make the line longer than that fails at once with what busy() gives, so a rush
// of requests gets a quick "try again" instead of everyone waiting for minutes.
function limiter(atOnce, maxWaiting = Infinity, busy) {
  let running = 0;
  const line = [];
  return async work => {
    if (running >= atOnce) {
      if (line.length >= maxWaiting) throw busy();
      await new Promise(go => line.push(go)); // the one that finishes passes its place on, so running stays the same
    } else running++;
    try {
      return await work();
    } finally {
      const next = line.shift();
      if (next) next();
      else running--;
    }
  };
}

module.exports = { limiter };
