'use strict';
// Motion types that the reader should practise, for the Tough motion button
const { recordOf } = require('../directory/records');
const { isSpeaker, pupilsOf, teamFor } = require('../teams/access');

// Debate Directory's motion types mapped to the bank's categories, so Tough motion also works on the bank
const CATEGORY = [
  ['economics', /econom|business|financ/],
  ['politics', /politic|government|democra/],
  ['ir', /international|foreign|global|war|geopolit/],
  ['philosophy', /philosoph/],
  ['ethics', /ethic|moral/],
  ['social', /social|welfare|health|family/],
  ['science', /scien|tech/],
  ['education', /educat|school/],
  ['gender', /gender|feminis|lgbt/],
  ['religion', /relig/],
  ['environment', /environ|climate|animal/],
  ['culture', /culture|media|art|entertain/],
  ['law', /law|justice|crime|criminal/],
  ['sport', /sport/],
];
const categoryOf = type => CATEGORY.find(([, r]) => r.test(String(type).toLowerCase()))?.[0];
// Motion types where the reader does worse than expected on Debate Directory: a speaker's own, or for a coach the
// average of the team's pupils who have a record. why says why there are none: 'none' (no record) or 'strong'.
function weakTypes(user, t) {
  const people = isSpeaker(t.id, user.id) ? [user.id] : pupilsOf(t.id);
  const sums = new Map();
  let found = 0;
  for (const id of people) {
    const r = recordOf(id);
    if (r.status !== 'found') continue;
    found++;
    for (const m of r.motions || []) {
      const a = sums.get(m.type) || { n: 0, sum: 0 };
      a.n++;
      a.sum += m.diff;
      sums.set(m.type, a);
    }
  }
  const types = [...sums]
    .map(([type, a]) => ({ type, diff: a.sum / a.n }))
    .filter(x => x.diff < 0)
    .sort((a, b) => a.diff - b.diff)
    .map(x => x.type);
  return {
    types,
    categories: [...new Set(types.map(categoryOf).filter(Boolean))],
    why: !found ? 'none' : types.length ? '' : 'strong',
  };
}

const routes = [
  {
    method: 'GET',
    path: '/api/teams/:team/weak-types',
    access: 'user',
    handle: ({ user, params }) => weakTypes(user, teamFor(user, params.team)),
  },
];

module.exports = { weakTypes, routes };
