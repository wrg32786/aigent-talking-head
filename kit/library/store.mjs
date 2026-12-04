// The store: reads the recipe files under library/recipes/<account>/<shortcode>.json, checks each against the schema, and
// keeps them in memory by id. A recipe that fails is left out and reported in problems() rather than silently served.
// LIBRARY_DIR (a folder with the same layout) replaces the shipped folder, which is how the tests use their own.
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { validate } from './schema.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const dir = () => process.env.LIBRARY_DIR || join(ROOT, 'library', 'recipes');
let cache = null; // { dir, stamp, recipes: Map, problems: [] }

// the newest change time of the recipe files, so an edited or added recipe is picked up without a restart
function stamp(d) {
  let t = 0;
  for (const a of existsSync(d) ? readdirSync(d) : []) {
    const ad = join(d, a); if (!statSync(ad).isDirectory()) continue;
    for (const f of readdirSync(ad)) if (f.endsWith('.json')) t = Math.max(t, statSync(join(ad, f)).mtimeMs);
  }
  return t;
}

export function all() {
  const d = dir(), s = stamp(d);
  if (cache && cache.dir === d && cache.stamp === s) return cache;
  const recipes = new Map(), problems = [];
  for (const a of existsSync(d) ? readdirSync(d).sort() : []) {
    const ad = join(d, a); if (!statSync(ad).isDirectory()) continue;
    for (const f of readdirSync(ad).filter(f => f.endsWith('.json')).sort()) {
      const file = `${a}/${f}`;
      try {
        const r = JSON.parse(readFileSync(join(ad, f), 'utf8')), errs = validate(r);
        if (errs.length) problems.push({ file, errors: errs });
        else if (r.id !== `${a}/${f.slice(0, -5)}`) problems.push({ file, errors: [`id ${r.id} does not match the file path`] });
        else if (recipes.has(r.id)) problems.push({ file, errors: ['duplicate id'] });
        else recipes.set(r.id, r);
      } catch (e) { problems.push({ file, errors: [e.message] }); }
    }
  }
  cache = { dir: d, stamp: s, recipes, problems };
  return cache;
}
export const get = id => all().recipes.get(String(id || '').trim()) || null;
export const list = () => [...all().recipes.values()];
export const problems = () => all().problems;
export const reset = () => { cache = null; };
