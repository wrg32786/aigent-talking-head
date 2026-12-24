// The tests/ files of npm run check that need ffmpeg, Chrome, Python packages, the text reader or the effects setup, on a machine that has them all. The check job has
// none of them, so there these files skip their drawing and sound parts and still say ok. Here a part skipped for a missing tool fails.
// (npm run smoke does the same for the test/ folder.)
//   node kit/check-tools.mjs [--shard 1/2] [name ...]
// In:  the tests/ files kit/check.mjs runs and kit/smoke.mjs does not, picked by what they use
// Out: one line a file with its time; exit 1 with the output of each file that failed or skipped
import { spawn, spawnSync } from 'node:child_process'; import './tools.cjs';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { venvPython } from '../effects/setup.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), T = join(ROOT, 'tests');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const USES = /ffmpeg|findChrome|cv2|numpy|\bPIL\b/;
const TOOL = /ffmpeg|chrome|python|opencv|effects|mask|\bcv2\b|numpy|pillow|\bocr\b|rea-video|unavailable|missing|not installed/i;

export function files() {
  const checked = read('kit', 'check.mjs') + read('kit', 'check-studio.json'), smoke = read('kit', 'smoke.mjs');
  return readdirSync(T).filter(f => /\.(test\.[mc]js|e2e\.mjs)$/.test(f) && (checked.includes(f) || /^book-gates.*(?:test|e2e)\.mjs$/.test(f)) && !smoke.includes(f) && USES.test(read('tests', f))).sort();
}

// setups of their own, on top of what the job installs: said in the output, never a failure (fast-cutout leaves its 214 MB model out of CI by its own rule)
const OWN_SETUP = /HyperFrames is not installed|birefnet-lite weights; off in CI/;

// the person mask, really started: mediapipe imports on a Linux without its graphics libraries, and stops here
const SEGMENTER = `from mediapipe.tasks.python import vision, BaseOptions
vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path='effects/vendor/claude-video-effects/models/selfie_segmenter.tflite'), output_confidence_masks=True))`;

// the lines of a passing file's output that say a part did not run for want of a tool
export function skips(out) {
  const said = out.split(/\r?\n/).filter(l => /# SKIP\b/.test(l) || (/\bskip(?:s|ped)?\b/i.test(l) && TOOL.test(l) && !/^\s*(?:ok\b|✔)/.test(l)));
  const count = out.split(/\r?\n/).filter(l => /^(?:ℹ|#) skipped [1-9]/.test(l));
  return (said.length ? said : count).map(l => l.trim()).filter(l => !OWN_SETUP.test(l));
}
export const ownSetup = out => out.split(/\r?\n/).filter(l => OWN_SETUP.test(l)).map(l => l.trim());

const run = f => new Promise(done => {
  const t0 = Date.now(); let out = '';
  const p = spawn(process.execPath, [join(T, f)], { cwd: ROOT, env: { ...process.env, CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const late = setTimeout(() => { out += '\nstopped after 8 minutes'; p.kill('SIGKILL'); }, 480000);
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => { clearTimeout(late); done({ f, code, out, s: Math.round((Date.now() - t0) / 1000), skipped: skips(out) }); });
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('--shard'), [k, n] = i < 0 ? [1, 1] : args.splice(i, 2)[1].split('/').map(Number);
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
  for (const [cmd, a] of [['ffmpeg', ['-version']], ['ffprobe', ['-version']], [py, ['-c', 'import cv2, numpy, PIL, rapidocr_onnxruntime']], [venvPython, ['-c', SEGMENTER]]]) { const r = spawnSync(cmd, a, { cwd: ROOT, encoding: 'utf8' }); if (r.status !== 0) { console.error(`${cmd} ${a.join(' ')} does not run here\n${String(r.stderr || r.error || '').trim().split('\n').slice(-6).join('\n')}`); process.exit(1); } }
  (await import('./chrome.mjs')).findChrome();
  const list = files().filter((f, j) => (args.length ? args.some(a => f.includes(a)) : j % n === k - 1)), bad = [], queue = [...list];
  if (!list.length) { console.error('no test file picked'); process.exit(1); }
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let f; (f = queue.shift());) {
      const r = await run(f), ok = r.code === 0 && !r.skipped.length; if (!ok) bad.push(r);
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.f} ${r.s} s`);
      for (const l of ownSetup(r.out)) console.log('  note: ' + l);
    }
  }));
  for (const r of bad) console.log(`\n--- ${r.f}: ${r.code === 0 ? 'skipped a part' : 'exit ' + r.code}\n${r.code === 0 ? r.skipped.join('\n') : r.out.trim().split('\n').slice(-40).join('\n')}`);
  console.log(bad.length ? `\n${bad.length} of ${list.length} files failed or skipped a part` : `\nCHECK TOOLS PASS (${list.length} files)`);
  process.exitCode = bad.length ? 1 : 0;
}
