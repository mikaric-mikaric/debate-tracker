'use strict';
// Days are kept as text such as 2026-12-24, so they sort correctly and do not shift between time zones.
const DAY = 864e5; // in milliseconds

const startOf = day => Date.parse(day + 'T00:00:00Z');
const addDays = (day, n) => new Date(startOf(day) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((startOf(b) - startOf(a)) / DAY);
// The day of a moment, in a person's own time zone (minutes behind UTC, as their browser gives it)
const dayOf = (ms, tz = 0) => new Date(ms - tz * 60000).toISOString().slice(0, 10);
// Today in the server's own time zone (see TZ in the README), or some days from it
function serverDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return dayOf(d.getTime(), d.getTimezoneOffset());
}
// The moment a day begins in the server's own time zone
const serverMidnight = day => new Date(day + 'T00:00:00').getTime();

module.exports = { DAY, startOf, addDays, daysBetween, dayOf, serverDay, serverMidnight };
