'use strict';
// Problems, for the server log. Never log passwords, tokens or what people wrote.
module.exports = (...what) => console.error(new Date().toISOString(), ...what);
