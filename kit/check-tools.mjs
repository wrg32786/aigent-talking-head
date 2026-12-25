// The tests/ files of npm run check that need ffmpeg, Chrome, Python packages, the text reader or the effects setup, on a machine that has them all. The check job has
// none of them, so there these files skip their drawing and sound parts and still say ok. Here a part skipped for a missing tool fails, and
// so does one whose tool, fixture or reader does not work (CHECK_TOOLS=1, tests/fixtures/tools.cjs).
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
const ALSO = ['teardown-extras.test.mjs', 'studio-sizes.test.mjs', 'py-utf8.test.mjs']; // these reach the tools through Python files or Studio, so USES does not see it
const TOOL = /ffmpeg|chrome|python|opencv|effects|mask|\bcv2\b|numpy|pillow|\bocr\b|rea-video|node packages|unavailable|missing|not installed/i;
const WITHOUT = /\bno (?:chrome|ffmpeg|python|opencv|pillow|numpy)\b|\bchrome canvas unavailable\b|\bnot (?:checked|drawn)\b/i; // left out, without the word skip

export function files() {
  const checked = read('kit', 'check.mjs') + read('kit', 'check-studio.json'), smoke = read('kit', 'smoke.mjs');
  return readdirSync(T).filter(f => /\.(test\.[mc]js|e2e\.mjs)$/.test(f) && (checked.includes(f) || /^book-gates.*(?:test|e2e)\.mjs$/.test(f)) && !smoke.includes(f) && (ALSO.includes(f) || USES.test(read('tests', f)))).sort();
}

// '1/2' is the first half; the halves together are every file, once
export function shard(list, s = '1/1') {
  const m = /^(\d+)\/(\d+)$/.exec(s), k = m && +m[1], n = m && +m[2];
  if (!m || k < 1 || k > n) throw new Error(`--shard ${s}: it is k/n, with k from 1 to n`);
  return list.filter((f, j) => j % n === k - 1);
}

// setups of their own, on top of what the job installs: said in the output, never a failure (fast-cutout leaves its 214 MB model out of CI by its own rule)
const OWN_SETUP = /# (?:SKIP )?HyperFrames is not installed|^skip a real fast mask \(needs the birefnet-lite weights and the memory for them; off in CI\)$/;

// the person mask, really started: mediapipe imports on a Linux without its graphics libraries, and stops here
const SEGMENTER = `from mediapipe.tasks.python import vision, BaseOptions
vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path='effects/vendor/claude-video-effects/models/selfie_segmenter.tflite'), output_confidence_masks=True))`;

// the lines of a passing file's output that say a part did not run for want of a tool, and the skips node:test counts but no line names
const lines = out => out.split(/\r?\n/).map(l => l.trim()), marked = l => /# SKIP\b/.test(l) || /^﹣ /.test(l);
export function skips(out) {
  const all = lines(out), said = all.filter(l => marked(l) || (!/^(?:ok\b|✔|# Subtest:)/.test(l) && ((/\bskip(?:s|ped)?\b/i.test(l) && TOOL.test(l)) || WITHOUT.test(l))));
  const counted = all.reduce((n, l) => n + +(/^(?:ℹ|#) skipped (\d+)$/.exec(l) || [0, 0])[1], 0), named = all.filter(marked).length;
  return [...said.filter(l => !OWN_SETUP.test(l)), ...(counted > named ? [`${counted} skipped, ${named} of them named`] : [])];
}
export const ownSetup = out => lines(out).filter(l => OWN_SETUP.test(l));

// the file and everything it started: a server or a browser left behind holds the output open
const stop = p => { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', timeout: 10000 }); else try { process.kill(-p.pid, 'SIGKILL'); } catch {} };
// code is 0 only for a file that ended by itself, in time, with exit 0
export const run = (f, ms = 480000) => new Promise(done => {
  const t0 = Date.now(), env = { ...process.env, CI: '1', CHECK_TOOLS: '1', STUDIO_TEST: '1' }; let out = '', late, giveUp; delete env.STUDIO_TEST_CLOUD; // a test never reaches the cloud
  const end = code => { clearTimeout(late); clearTimeout(giveUp); done({ f, code, out, s: Math.round((Date.now() - t0) / 1000), skipped: skips(out) }); };
  const p = spawn(process.execPath, [resolve(T, f)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  let stopped = false; late = setTimeout(() => { stopped = true; out += `\nstopped after ${ms / 1000} s`; stop(p); giveUp = setTimeout(() => { p.stdout.destroy(); p.stderr.destroy(); p.unref(); end('late'); }, 10000); }, ms);
  p.on('error', e => { out += '\n' + e.message; end('error'); });
  p.on('close', code => end(stopped ? 'late' : code));
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), i = args.indexOf('--shard'), part = i < 0 ? '1/1' : args.splice(i, 2)[1] || ''; let list;
  try { list = shard(files(), part); } catch (e) { console.error(e.message); process.exit(1); }
  if (args.length) list = files().filter(f => args.some(a => f.includes(a))); // named files run whatever the shard
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
  for (const [cmd, a] of [['ffmpeg', ['-version']], ['ffprobe', ['-version']], [py, ['-c', 'import cv2, numpy, PIL, rapidocr_onnxruntime']], [venvPython, ['-c', 'import rembg, onnxruntime']], [venvPython, ['-c', SEGMENTER]]]) { const r = spawnSync(cmd, a, { cwd: ROOT, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' }); if (r.status !== 0) { console.error(`${cmd} ${a.join(' ')} does not run here\n${String(r.stderr || r.error || '').trim().split('\n').slice(-6).join('\n')}`); process.exit(1); } }
  (await import('./chrome.mjs')).findChrome();
  const bad = [], queue = [...list];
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
