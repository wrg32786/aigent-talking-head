// The last step of a render in Studio: where the plan check of the render's own frames (kit/plan-fidelity/rendered.cjs, a row of the judge's file) found a
// drift Studio can put right, it is put right in the build and the render is made again, once, before it is handed over (lap5c: the page over the eyes and
// the stars that stayed on were handed over as they were). Nothing found, or nothing Studio can put right: it does nothing.
//   node kit/plan-fidelity/refix.mjs --name <job> --steps '<the render's steps from the reel on, as JSON: [[script, args, env], ...]>'
// In:  jobs/<job>/review/judge-reel-*.json (the newest), the job's build and fx.json
// Out: the lines of what was put right, then those steps run again as they ran (a new numbered reel, judged again)
import { requireBooks } from '../book-gates/studio.mjs';
import { spawn } from 'child_process';
import { readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url), PFR = require('./rendered.cjs'), ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const opt = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const job = join(ROOT, 'jobs', String(opt('name') || '')), review = join(job, 'review');
let last = null; try { last = readdirSync(review).filter(f => /^judge-reel.*\.json$/.test(f)).map(f => join(review, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]; } catch { /* never judged */ }
let row = null; try { row = (JSON.parse(readFileSync(last, 'utf8')).checks || []).find(c => c.id === 'plan on the render'); } catch { /* no judge file */ }
const log = row && !row.ok ? PFR.fix(join(job, 'build'), row.flags || []) : [];
if (log.length) {
  for (const l of log) console.log('plan on the render: ' + l);
  console.log('plan on the render: the render is made again with what was put right');
  let child = null; for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { if (child) child.kill(sig); process.exit(1); }); // a cancel stops the render it runs
  requireBooks(opt('name'));
  for (const [script, args, env] of JSON.parse(opt('steps') || '[]')) {
    const code = await new Promise(res => { child = spawn(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...(env || {}) } }); child.on('close', res); child.on('error', () => res(1)); });
    if (code !== 0) process.exit(code || 1);
  }
}
