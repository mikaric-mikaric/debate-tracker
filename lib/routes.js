'use strict';
// Every address of the API, from the part of the site it belongs to. For a new part, write a file that gives routes and
// add it here. A route is { method, path, access, handle, body }:
// - path: such as '/api/teams/:team/motions'. The parts with a colon reach the handler as params.team (see http/router.js).
// - access: 'public', 'temp' (signed in, also before choosing a first password), 'user' or 'admin'
// - handle({ req, res, user, params, query, data }): gives what is sent back as JSON. user is the row of the signed-in
//   person, query the part of the address after ?, and data the JSON the browser sent. To refuse, throw one of errors.js.
//   Who may see and change what is decided with the functions in teams/access.js.
// - body (optional): 'long' allows a longer JSON body; 'file' takes raw bytes, which the handler reads with saveFile
module.exports = [
  require('./accounts/signin'),
  require('./accounts/google'),
  require('./accounts/profile'),
  require('./teams/view'),
  require('./teams/members'),
  require('./teams/skills'),
  require('./teams/items'),
  require('./teams/homework'),
  require('./directory/records'),
  require('./speeches/speeches'),
  require('./speeches/upload'),
  require('./speeches/comments'),
  require('./speeches/guests'),
  require('./calendar/calendar'),
  require('./calendar/plans'),
  require('./calendar/feed'),
  require('./references/refs'),
  require('./references/material-files'),
  require('./sharing/speeches'),
  require('./sharing/library'),
  require('./motions/bank'),
  require('./motions/outside'),
  require('./motions/weak-types'),
  require('./admin/users'),
  require('./admin/teams'),
  require('./admin/default-skills'),
  require('./admin/tabs'),
  require('./admin/sections'),
  require('./admin/guest-speeches'),
  require('./admin/system'),
].flatMap(part => part.routes);
