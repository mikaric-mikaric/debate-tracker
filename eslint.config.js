'use strict';
// Lint rules. Run with: npm run lint. Formatting is Prettier's job (npm run format), so no style rules are here.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'data/', 'backups/', 'coverage/', 'venv/', '.claude/'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-empty': ['error', { allowEmptyCatch: true }], // an empty catch means: it does not matter if this fails
    },
  },
  // The server, the tests and the tools
  {
    files: ['**/*.js'],
    ignores: ['public/**'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  // Classic scripts in the page. lang.js and rules.js are also loaded by the server.
  {
    files: ['public/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globals.browser,
        module: 'writable',
        require: 'readonly',
        Lang: 'readonly',
        TRANSLATIONS: 'readonly',
      },
    },
    rules: { 'no-redeclare': ['error', { builtinGlobals: false }] }, // lang.js defines Lang itself
  },
  // The page's modules. Lang and Rules come from the classic scripts above.
  {
    files: ['public/js/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser, Lang: 'readonly', Rules: 'readonly' } },
  },
];
