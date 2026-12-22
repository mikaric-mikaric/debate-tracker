'use strict';
// The iCalendar format (.ics), which every calendar app reads
// Days as the calendar file writes them: 2026-12-24 → 20261224. All events are whole days, so time zones do not matter.
const ymd = d => d.replaceAll('-', '');
// Text in a calendar file escapes \ ; , and line breaks. A lone carriage return counts as a line break too, because some
// calendar apps start a new line there, and the rest of a name could then pass for a line of the file.
const esc = s =>
  String(s)
    .replace(/[\\;,]/g, m => '\\' + m)
    .replace(/\r\n?|\n/g, '\\n');
// Lines longer than 75 bytes continue on the next line after a space. Cut between characters, never inside one.
function fold(line) {
  const out = [];
  let cur = '',
    bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

// events: [{ uid, start, end, summary, description, url }]. All of them are whole days, so time zones do not matter; end is
// the day after the last one, as the format wants it.
function ics(events) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Debate tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Debate tracker',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const e of events)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.start)}`,
      `DTEND;VALUE=DATE:${ymd(e.end)}`,
      `SUMMARY:${esc(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

module.exports = { ics, esc, fold };
