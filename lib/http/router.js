'use strict';
// Finds the route for an address. Routes write addresses the way people read them, such as /api/teams/:team/motions.
// The parts with a colon reach the handler by name (params.team). They match a number, such as a team's id; the ones
// in WORDS match letters, digits, - and _, such as the secret part of a shared link.
const WORDS = ['key'];
const ACCESS = ['public', 'temp', 'user', 'admin'];

function compile(route) {
  const names = [],
    pattern = route.path
      .replace(/\./g, '\\.')
      .replace(/:(\w+)/g, (_, name) => names.push(name) && (WORDS.includes(name) ? '([\\w-]+)' : '(\\d+)'));
  if (!ACCESS.includes(route.access)) throw new Error(`${route.method} ${route.path}: access must be one of ${ACCESS}`);
  return { ...route, names, pattern: new RegExp(`^${pattern}$`) };
}

// Gives find(method, address), which gives { route, params }, or nothing when no route fits
function router(list) {
  const byMethod = new Map(),
    seen = new Set();
  for (const route of list.map(compile)) {
    // Two routes with the same address would hide a mistake, because only the first would ever run
    const id = `${route.method} ${route.pattern}`;
    if (seen.has(id)) throw new Error(`Two routes for ${route.method} ${route.path}`);
    seen.add(id);
    byMethod.set(route.method, [...(byMethod.get(route.method) || []), route]);
  }
  return (method, address) => {
    for (const route of byMethod.get(method) || []) {
      const m = route.pattern.exec(address);
      if (m) return { route, params: Object.fromEntries(route.names.map((name, i) => [name, m[i + 1]])) };
    }
  };
}

module.exports = { router };
