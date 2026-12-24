'use strict';
// The control panel: speeches that people uploaded without an account. They stay until someone deletes them, so an admin
// can delete the old ones. One of them is read and deleted at /api/speeches/:speech, as an admin can with every speech.
const { get, all } = require('../db');
const { idOf, date } = require('../checks');
const { serverMidnight } = require('../util/days');
const { stopSpeeches } = require('../speeches/queue');

const PAGE = 50;

const routes = [
  // How many there are and the size of their texts in bytes, and the newest ones; ?before=<number of a speech> gives older ones
  {
    method: 'GET',
    path: '/api/admin/guest-speeches',
    access: 'admin',
    handle: ({ query }) => {
      const before = query.get('before'),
        list = all(
          `SELECT id, uploaded, guest_name name, motion title, status, seconds, words, share <> '' shared FROM speeches
          WHERE guest IS NOT NULL AND id < ? ORDER BY id DESC LIMIT ?`,
          before ? idOf(before) : Number.MAX_SAFE_INTEGER,
          PAGE + 1,
        ).map(s => ({ ...s, shared: !!s.shared }));
      return {
        ...get(
          'SELECT count(*) count, coalesce(sum(octet_length(transcript)), 0) size FROM speeches WHERE guest IS NOT NULL',
        ),
        speeches: list.slice(0, PAGE),
        more: list.length > PAGE,
      };
    },
  },
  // Deletes those uploaded before a day, with their comments
  {
    method: 'DELETE',
    path: '/api/admin/guest-speeches',
    access: 'admin',
    handle: ({ data }) => {
      const gone = all(
        'DELETE FROM speeches WHERE guest IS NOT NULL AND uploaded < ? RETURNING id',
        serverMidnight(date(data.before)),
      ).map(s => s.id);
      stopSpeeches(gone);
      return { deleted: gone.length };
    },
  },
];

module.exports = { routes };
