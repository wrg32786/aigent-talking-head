// Loads the measured creator studies and their cited principles.
// In: library/eye or LIBRARY_EYE_DIR
// Out: validated entries, principles and rejected file reports
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { validate } from './eye-schema.mjs';

let cache;
function load() {
  const dir = process.env.LIBRARY_EYE_DIR || fileURLToPath(new URL('../../library/eye', import.meta.url));
  const files = ['principles.json'];
  for (const account of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
    if (account.isDirectory()) for (const file of readdirSync(join(dir, account.name)).sort()) {
      if (file.endsWith('.json')) files.push(account.name + '/' + file);
    }
  }
  const stamp = JSON.stringify([dir, ...files.map(f => [f, statSync(join(dir, f), {throwIfNoEntry:false})?.mtimeMs])]);
  if (cache?.stamp === stamp) return cache;
  const entries = new Map(), problems = [], rules = new Map();
  const read = f => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  try {
    for (const p of read(files[0]).principles) rules.set(p.id, p);
  } catch (e) { problems.push({file: files[0], errors: [e.message]}); }
  for (const file of files.slice(1)) {
    try {
      const id = file.slice(0,-5), entry = read(file), errors = validate(entry, id, rules);
      if (errors.length) problems.push({file, errors});
      else entries.set(id, entry);
    } catch (e) { problems.push({file, errors: [e.message]}); }
  }
  return cache = { stamp, entries, problems, rules };
}
export const eyeOf = id => load().entries.get(id) || null;
export const eyes = () => [...load().entries.values()];
export const principles = () => [...load().rules.values()];
export const eyeProblems = () => load().problems;
