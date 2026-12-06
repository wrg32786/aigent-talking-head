// Type sense, the faces (ideas from Craig and Scala, Designing with Type): two faces work together when they clearly differ, or when they are one family
// (a weight or an italic of the same letters). Two faces from different families that look alike read as a mistake, not a choice. Each face has one
// job: the big word, the line under it, the words you read, the accent. A display face set small closes up, and a reading face set big says nothing. Two
// fonts and one accent is the most a reel holds before nobody knows where to look first (skills/aigent-studio/topics/font-pairing.md says the same).
// How two faces differ is kit/face-contrast.cjs, the rule Studio picks its pairs by.
// In:  roles { hero, sub, small, accent }: the faces of kit/fonts/faces.json the look sets each title role in (captions.js fontRoles, through kit/look.cjs);
//      lockups [{ faces: [family, ...] }] of lockups.json (what the overlay drew); o.shipped: the roles are a pair Studio ships, whose reason is written
//      down (kit/fonts/faces.json pairs): three of them set the big word and the words you read in faces that differ in none of the four, and let size
//      and colour tell them apart (kit/face-contrast.cjs whyOf says so), so near twins are a pair made any other way
// Out: pairing(roles, lockups, o) [{ kind, ... }]: 'near twins' { a, b, roles } two families that differ in none of weight, width, slant and edge;
//      'close accent' { a, b, ways } an accent that differs from the big word in fewer than two; 'role' { face, role, jobs } a face set for a job it is
//      not drawn for; 'too many faces' { families } more than two and one accent on screen; JOB, the four jobs in plain words
'use strict';
const FC = require('../face-contrast.cjs');
const JOB = { hero: 'the big word', sub: 'the line under it', small: 'the words you read', accent: 'the accent word' };
const MOST = 3; // two fonts and one accent

function pairing(roles = {}, lockups = [], o = {}) {
  const out = [], set = Object.entries(roles || {}).filter(([k, f]) => JOB[k] && f && f.family && f.traits);
  for (const [k, f] of set) if (Array.isArray(f.roles) && !f.roles.includes(k)) out.push({ kind: 'role', face: f.family, role: k, jobs: f.roles.filter(j => JOB[j]) });
  // the faces you read the title by: near twins of another family are a mistake whatever their job
  const seen = new Set();
  for (const [i, [k, a]] of set.entries()) for (const [l, b] of set.slice(i + 1)) {
    const key = [a.family, b.family].sort().join('|');
    if (o.shipped || k === 'accent' || l === 'accent' || a.family === b.family || seen.has(key) || FC.differ(a, b).length) continue;
    seen.add(key); out.push({ kind: 'near twins', a: a.family, b: b.family, roles: [k, l] });
  }
  // the accent is 60 to 100 percent as tall as the big word (kit/fonts/faces.json sizes), so size cannot tell them apart: the letters must
  const h = (roles || {}).hero, x = (roles || {}).accent;
  if (h && x && h.traits && x.traits && h.family !== x.family && FC.differ(x, h).length < 2) out.push({ kind: 'close accent', a: h.family, b: x.family, ways: FC.differ(x, h) });
  const families = [...new Set((Array.isArray(lockups) ? lockups : []).flatMap(l => (l && Array.isArray(l.faces) ? l.faces : [])).filter(Boolean))];
  if (families.length > MOST) out.push({ kind: 'too many faces', families });
  return out;
}

module.exports = { pairing, JOB, MOST };
