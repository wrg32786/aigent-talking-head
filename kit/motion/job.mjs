// A motion render in the background (the MCP tool render_motion starts it; motion_status reads status.json):
//   node kit/motion/job.mjs <track> [--words <words.json>] [--out <file.mp4>] [--compare]
// Writes <track dir>/status.json: { state: running | done | failed, frame, frames, file, compare, sheet, error }.
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import { render, compare, stills } from './render.mjs';
const E = createRequire(import.meta.url)('./engine.cjs');

const a = process.argv.slice(2), name = a[0], opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
const dir = E.trackDir(name), sf = join(dir, 'status.json');
const put = o => { try { writeFileSync(sf, JSON.stringify({ track: name, pid: process.pid, at: new Date().toISOString(), ...o }, null, 1)); } catch {} };
try {
  const t = E.load(name); if (!t) throw new Error('no track ' + name);
  const words = opt('words') ? JSON.parse(readFileSync(opt('words'), 'utf8')) : undefined;
  put({ state: 'running', frame: 0 });
  const r = await render(t, { words, out: opt('out') || undefined, onProgress: (i, n) => put({ state: 'running', frame: i, frames: n }) });
  let cmp = null, sheet = null;
  const ref = E.referenceOf(t);
  if (a.includes('--compare') && ref && !words) { put({ state: 'running', frame: r.frames, frames: r.frames, step: 'side by side' }); cmp = compare(r.file, ref, join(dir, 'compare.mp4')); }
  const res = E.resolve(t, words); const times = res.scenes.filter(s => !s.full).map(s => +(s.start + Math.min(s.end - s.start - 0.05, Math.max(0.4, (s.end - s.start) * 0.7))).toFixed(2));
  sheet = (await stills(t, times, { words, out: join(dir, 'scenes.jpg') })).file;
  put({ state: 'done', file: r.file, frames: r.frames, msPerFrame: r.msPerFrame, compare: cmp, sheet, inserts: r.inserts, warnings: r.warnings });
} catch (e) { put({ state: 'failed', error: String(e.message || e).slice(0, 800) }); process.exit(1); }
