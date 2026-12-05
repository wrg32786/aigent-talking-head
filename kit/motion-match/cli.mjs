// motion-match from the command line (npm run motion-match -- <command>). Windows-safe: node only, paths from path.join.
//   compare <reference.mp4> <render.mp4> --frames <frames.json> [--out dir] [--scale s] [--offset n|auto] [--mode motion|pixel] [--limit 0.08] [--sheets]
//        prints the report; with --out it writes report.json (and sheet-NN.png with --sheets). Exit 1 when it fails.
//   easing --series "[[0,0],[100,0.4],...]"     which easing is this
//   timeline <frames.json> [--video file.mp4] [--recipe recipe.json] [--out file.json]   write motion_timeline rows
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareFiles } from './compare.mjs';
import { buildSheets } from './sheets.mjs';
import { fit } from './easing.mjs';
import { fillFromFiles } from './timeline.mjs';

const argv = process.argv.slice(2), cmd = argv[0], opt = k => { const i = argv.indexOf('--' + k); return i > 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined; };
const VALUED = new Set(['frames', 'out', 'scale', 'offset', 'mode', 'limit', 'series', 'video', 'recipe']);
const pos = argv.slice(1).filter((a, i, l) => !a.startsWith('--') && !(i && l[i - 1].startsWith('--') && VALUED.has(l[i - 1].slice(2))));
const die = m => { console.error(m); process.exit(2); };

export async function main() {
  if (cmd === 'compare') {
    if (pos.length < 2 || !opt('frames')) die('usage: compare <reference.mp4> <render.mp4> --frames <frames.json> [--out dir] [--scale s] [--offset n|auto] [--mode motion|pixel] [--limit 0.08] [--sheets]');
    const F = JSON.parse(readFileSync(resolve(opt('frames')), 'utf8')), off = opt('offset');
    const { report } = compareFiles(resolve(pos[0]), resolve(pos[1]), F, { scale: Number(opt('scale') || 1), offset: off && off !== 'auto' ? Number(off) : undefined, mode: opt('mode') || 'motion', limit: opt('limit') ? Number(opt('limit')) : undefined });
    if (opt('out')) { const out = resolve(opt('out')); mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1)); if (argv.includes('--sheets')) report.sheets = buildSheets({ refFile: resolve(pos[0]), cloneFile: resolve(pos[1]), report, outDir: out }); }
    console.log(JSON.stringify(report, null, 1)); process.exit(report.ok === false ? 1 : 0);
  } else if (cmd === 'easing') {
    if (!opt('series')) die('usage: easing --series "[[t_ms, value], ...]"'); console.log(JSON.stringify(fit(JSON.parse(opt('series'))), null, 1));
  } else if (cmd === 'timeline') {
    if (!pos[0]) die('usage: timeline <frames.json> [--video file.mp4] [--recipe recipe.json] [--out file.json]');
    const r = fillFromFiles({ frames: resolve(pos[0]), video: opt('video') && resolve(opt('video')), recipe: opt('recipe') && resolve(opt('recipe')), out: opt('out') && resolve(opt('out')) });
    console.log(JSON.stringify({ rows: r.rows.length, fitted: r.rows.filter(x => x.source === 'easing_fit').length, written: r.written, errors: r.errors }, null, 1)); process.exit(r.errors.length ? 1 : 0);
  } else die('commands: compare, easing, timeline (see the top of kit/motion-match/cli.mjs)');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
