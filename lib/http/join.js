'use strict';
// Puts the modules of the page (public/js) into one file, so that a first visit is one download instead of about a
// hundred, one step after another. Each module becomes a function that runs once, after the modules it imports:
//   import { $, el as make } from '../core.js';   becomes   const { $, el: make } = $modules['/js/core.js'];
//   export const tr = …                           becomes   const tr = …    and tr is among what the function returns
// It knows only the ways to import and export that this app uses. When a file has another one, imports something that is
// not there, or needs a file that needs it back, the app does not start and says which file it is.
const path = require('node:path').posix;

const IMPORT = /^import (?:\{([^}]*)\} from )?'(\.[^']+)';(?: \/\/.*)?$/gm,
  PASS_ON = /^export \* from '(\.[^']+)';(?: \/\/.*)?$/gm,
  EXPORT = /^export (?=(?:async )?(?:const|function) (?:\{([^}]*)\}|([\w$]+)))/gm;
const namesIn = list =>
  list
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);

// start: the address of the first module. read(address): the text of a module, or undefined.
function joinModules(start, read) {
  const exported = new Map(), // address → the names it exports, for the modules that are in the file already
    parts = [];

  function add(address, way) {
    if (exported.has(address)) return;
    if (way.includes(address)) throw new Error(`These modules need each other: ${[...way, address].join(' → ')}`);
    const text = read(address);
    if (text === undefined) throw new Error(`${way.at(-1)} imports ${address}, which does not exist`);
    const from = file => {
      const other = path.join(address, '..', file);
      add(other, [...way, address]);
      return other;
    };
    const names = [],
      passedOn = [];
    const body = text
      .replace(PASS_ON, (_, file) => {
        const other = from(file);
        passedOn.push(other);
        return '';
      })
      .replace(IMPORT, (_, list = '', file) => {
        const other = from(file),
          wanted = namesIn(list);
        for (const name of wanted.map(w => w.split(' as ')[0]))
          if (!exported.get(other).includes(name))
            throw new Error(`${address} imports ${name}, which ${other} does not export`);
        return wanted.length ? `const { ${wanted.join(', ').replaceAll(' as ', ': ')} } = $modules['${other}'];` : '';
      })
      .replace(EXPORT, (_, list, name) => {
        names.push(...(name ? [name] : namesIn(list).map(n => n.split(': ').at(-1))));
        return '';
      });
    const unknown = /^(?:import|export)\b.*/m.exec(body);
    if (unknown) throw new Error(`${address}: lib/http/join.js does not know this way to write it: ${unknown[0]}`);
    const given = [...passedOn.map(other => `...$modules['${other}']`), ...names].join(', ');
    parts.push(`/* ---------- ${address} ---------- */
$modules['${address}'] = (() => {
${body}
return { ${given} };
})();
`);
    exported.set(address, [...names, ...passedOn.flatMap(other => exported.get(other))]);
  }
  add(start, []);
  return `const $modules = {};\n${parts.join('\n')}`;
}

module.exports = { joinModules };
