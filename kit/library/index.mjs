// The door of the creator library (library/recipes, kit/library). Everything outside this folder calls these functions and
// nothing else, so the store and the scoring can change behind them.
//   closest(brief, { n = 3 })  the n recipes closest to what is being made: [{ id, score, why, recipe }], best first
//   get(id)                    one recipe by id ("kalylsfilms/DgX1p06g24W"), or null
//   list()                     every recipe's id, creator, style skill, summary and the numbers retrieval uses
//   styles()                   the creators and their style skills, with how many recipes each has
//   problems()                 recipe files that were left out, with why (empty when the library is healthy)
// The brief is described in score.mjs. Retrieval only suggests; it never writes a look or touches a render.
// In: a brief, or the id of a recipe
// Out: recipes, or what is wrong with the files that were left out
import { features } from './derive.mjs';
import { eyes } from './eye.mjs';
import { rank } from './score.mjs';
import * as store from './store.mjs';

export const closest = (brief, { n = 3, refs = [] } = {}) => ranked(brief, store.list(), Math.max(1, Math.min(Number(n) || 3, 8)), refs);
export const get = store.get;
export const problems = store.problems;
export const reset = store.reset;
export function list() {
  return store.list().map(r => { const f = features(r); return { id: r.id, creator: r.source.account, skill: f.skill, summary: r.summary, topics: r.topics, energy: f.energyLabel, density: f.densityLabel, beatsPer10s: f.beats, url: r.source.url }; });
}
export function styles() {
  const by = new Map();
  for (const r of store.list()) { const f = features(r), s = by.get(f.style) || { style: f.style, skill: f.skill, reels: 0 }; s.reels++; by.set(f.style, s); }
  return [...by.values()].sort((a, b) => a.style < b.style ? -1 : 1);
}

export { eyes, eyeOf, principles, eyeProblems } from './eye.mjs';
export { eyeCard } from './eye-card.mjs';
export { compare } from './eye-compare.mjs';

function refIndex(recipe, refs) {
  const code = recipe.id.split('/').pop();
  return refs.findIndex(ref => {
    if ([recipe.id, code, recipe.source.url].includes(ref)) return true;
    try {
      const u = new URL(ref);
      return /^(www\.)?instagram\.com$/i.test(u.hostname) && /^\/(reels?|p)\/([^/]+)\/?$/.exec(u.pathname)?.[2] === code;
    } catch { return false; }
  });
}
function ranked(brief, recipes, n, refs) {
  const rows = rank(brief, recipes, refs.length ? recipes.length : n);
  const order = r => { const i = refIndex(r.recipe, refs); return i < 0 ? Infinity : i; };
  if (!refs.length) return rows.slice(0,n);
  return rows.sort((a,b) => order(a) - order(b)).slice(0,n).map(r =>
    Number.isFinite(order(r)) ? {...r, why: ['Matches a supplied reference', ...r.why]} : r);
}
export function closestEyes(brief, {n = 3, refs = []} = {}) {
  const byId = new Map(eyes().map(e => [e.id, e]));
  return ranked(brief, store.list().filter(r => byId.has(r.id)), n, refs).map(r => ({...r, eye: byId.get(r.id)}));
}
