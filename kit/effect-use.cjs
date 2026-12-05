// When to use what: the "use" block of everything the chat agent can pick.
//   { moments: [ids of MOMENTS], when, where, pairs, avoid, example }   plain words, one or two short sentences each
// The 51 effects keep theirs in effects/catalog.json and the 20 spoken ones in kit/spoken-fx.json. Everything else is in
// kit/effect-use.json: { <kind>: { _: { fields every item of the kind shares }, <id>: { its own }, <id>: "=other id" } }.
// What the agent builds and saves carries its own (kit/studio/memory.mjs), checked by the same rules. A font that was fetched on this
// computer (kit/font-fetch.mjs) has the block of its role (fontFace._fetched), with its name, its kind and the reel it was fetched for.
'use strict';
const fs = require('fs'), path = require('path');
const MOMENTS = {
  hook: 'the first 2 to 3 seconds', claim: 'the key promise or a bold statement', proof: 'a result, or someone else\'s words',
  number: 'a number is said', name: 'a person, product or brand is named', list: 'steps or points are counted off',
  reveal: 'the turn, "here is the thing"', objection: '"but" or "no", what not to do', story: 'telling what happened',
  cta: 'the ask at the end', transition: 'the cut between two parts', whole: 'the whole video: a look, a font, a grade, the music',
};
const FIELDS = ['when', 'where', 'pairs', 'avoid', 'example'], MIN = 8, MAX = 260;
const HYPE = /\u2014|\b(stunning|game[- ]?chang\w*|elevate|seamless\w*|unleash|next[- ]level|delve)\b/i;

// what is wrong with a use block, in plain words; [] when it is complete
function useErrs(u) {
  if (!u || typeof u !== 'object' || Array.isArray(u)) return [`use: { moments, ${FIELDS.join(', ')} }`];
  const errs = [], m = u.moments;
  if (!Array.isArray(m) || !m.length || m.some(x => !MOMENTS[x])) errs.push(`use.moments: one or more of ${Object.keys(MOMENTS).join(', ')}`);
  for (const k of FIELDS) { const v = typeof u[k] === 'string' ? u[k].trim() : '';
    if (v.length < MIN || v.length > MAX) errs.push(`use.${k}: plain words, ${MIN} to ${MAX} characters`); else if (HYPE.test(v)) errs.push(`use.${k}: plain words, no em dashes or hype`); }
  for (const k of Object.keys(u)) if (k !== 'moments' && !FIELDS.includes(k)) errs.push(`use: unknown field ${k}`);
  return errs;
}

const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
let D = null;
const data = () => D || (D = { rest: read('effect-use.json'), effect: Object.fromEntries(read('../effects/catalog.json').effects.map(e => [e.name, e.use])), spoken: Object.fromEntries(read('spoken-fx.json').effects.map(e => [e.id, e.use])) });
// the use block of a catalog id ("transition:whip-pan", "effect:noise", "spoken:room-drop"), or null
function useOf(id) {
  const i = String(id).indexOf(':'), kind = id.slice(0, i), name = id.slice(i + 1), d = data();
  if (kind === 'effect' || kind === 'spoken') return d[kind][name] || null;
  const K = d.rest[kind] || {}; let u = K[name]; if (typeof u === 'string') u = K[u.slice(1)];
  if (!u && kind === 'fontFace') return fetchedUse(require('./rules.cjs').fontFaces()[name]);
  return u && typeof u === 'object' ? { ...K._, ...u } : null;
}
// face: an entry of kit/fonts/local/faces.json. Null for a font we ship (its block is its own) and for none
function fetchedUse(face) {
  if (!face || !/^local\//.test(face.file || '')) return null; const K = data().rest.fontFace, why = face.for && !HYPE.test(face.for) ? ` Fetched for the reel ${String(face.for).slice(0, 40)}.` : ' Fetched on this computer.';
  return { ...K._, ...Object.fromEntries(Object.entries(K._fetched[(face.roles || []).includes('accent') ? 'accent' : 'hero']).map(([k, v]) => [k, v.replaceAll('{family}', face.family).replaceAll('{kind}', face.kind).replaceAll('{for}', why)])) };
}
// what can sit on one moment of the script, by moment: titles, graphics and transitions ("whole" things are not here)
const PIN = ['titleStyle', 'titleBuild', 'titleEffect', 'titleLayer', 'graphic', 'transition'];
function restByMoment() {
  const out = {};
  for (const kind of PIN) for (const [name, u] of Object.entries(data().rest[kind] || {})) if (name !== '_' && typeof u !== 'string') for (const m of useOf(`${kind}:${name}`).moments || []) (out[m] = out[m] || []).push(`${kind}:${name}`);
  return out;
}
module.exports = { MOMENTS, FIELDS, PIN, useErrs, useOf, fetchedUse, restByMoment };
