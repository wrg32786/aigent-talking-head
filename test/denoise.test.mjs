// kit/denoise.py (reel --clean-audio, cut.json "cleanAudio"): a take with cleaner sound from DeepFilterNet3 on a cloud CPU
// (kit/cloud/modal_denoise.py, through the bridge). The take is never written to, the picture is copied, the sound keeps its
// exact samples, and without the cloud or on any failure the sound stays as it was with a note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), KIT = join(ROOT, 'kit');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const hasPy = spawnSync(PY, ['-c', 'import wave'], { stdio: 'ignore' }).status === 0;

test('the weights come only from the repo at a pinned commit, by sha256, as tensors; nothing kept warm; through the bridge', () => {
  const app = readFileSync(join(KIT, 'cloud', 'modal_denoise.py'), 'utf8');
  assert.match(app, /ZIP_URL = f"https:\/\/raw\.githubusercontent\.com\/Rikorose\/DeepFilterNet\/\{DF_COMMIT\}\/models\/DeepFilterNet3\.zip"/);
  assert.match(app, /DF_COMMIT = "[0-9a-f]{40}"/); assert.match(app, /"zip": "[0-9a-f]{64}"/);
  assert.match(app, /weights_only=True/); assert.match(app, /"deepfilternet==0\.5\.6"/);
  assert.ok(!/min_containers|gpu=/.test(app) && /scaledown_window=15/.test(app), 'a CPU app, nothing kept warm');
  const bridge = readFileSync(join(KIT, 'cloud', 'modal_bridge.py'), 'utf8');
  assert.match(bridge, /own_fn\("modal_denoise", "denoise"\)/);
  assert.equal((bridge.match(/\[task\]\(job, job_dir\)/g) || []).length, 1, 'one dispatch');
  assert.match(bridge, /"denoise": run_denoise/);
});

test('without the cloud the take keeps its sound, with a note; picture and sound keep their frames and samples; the take is never the output', { skip: !(hasFfmpeg && hasPy) && 'needs Python and ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'denoise-')), take = join(dir, 'take.mp4'), out = join(dir, 'clean.mkv');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=160x284:r=24:d=3', '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=44100', '-ac', '2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', take]);
  const before = statSync(take).mtimeMs;
  const r = spawnSync(PY, [join(KIT, 'denoise.py'), take, out], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: '' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /the take's sound stays as it was \(no cloud/);
  const got = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(got.cleaned, false);
  const frames = f => +execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(',')[0];
  const samples = f => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vn', '-ar', '48000', '-ac', '1', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).length / 2;
  assert.equal(frames(out), frames(take), 'the picture copied');
  assert.equal(samples(out), got.samples, 'the sound as long as the take\'s, sample for sample');
  assert.ok(Math.abs(got.samples / 48000 - 3) < 0.03);
  assert.equal(statSync(take).mtimeMs, before, 'the take untouched');
  const same = spawnSync(PY, [join(KIT, 'denoise.py'), take, take], { encoding: 'utf8' });
  assert.notEqual(same.status, 0); assert.match(same.stderr, /never written to/);
});

test('reel --clean-audio cleans each take into job/clean/ before clip.py, keeps a take as it was on a failure, and is in the contract', () => {
  const reel = readFileSync(join(KIT, 'reel.cjs'), 'utf8');
  assert.match(reel, /const takes = !flag\('clean-audio'\) \? srcs : srcs\.map\(f => \{ const o = path\.join\(job, 'clean', [^\n]*sh\(PY, \[path\.join\(KIT, 'denoise\.py'\), path\.resolve\(f\), o\][^\n]*catch \(e\) \{[^\n]*return f; \}/);
  assert.match(reel, /sh\(PY, \[path\.join\(KIT, 'clip\.py'\), \.\.\.takes\.map/, 'clip.py cuts from the cleaned takes');
  const c = JSON.parse(readFileSync(join(ROOT, 'contract.json'), 'utf8'));
  assert.ok(JSON.stringify(c).includes('"name":"clean-audio"'), 'the contract lists --clean-audio');
});
