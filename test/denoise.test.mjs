// kit/denoise.py (reel --clean-audio): a take with cleaner sound from DeepFilterNet3 on a cloud CPU (kit/cloud/modal_denoise.py,
// through the bridge). The take is never written to, the picture is copied, the sound keeps its exact samples and its start, the
// file is named from the take's path, size and mtime and reused only while the take is the same, and without the cloud or on
// any failure nothing is written (the reel keeps the take as it was). The cloud is a stub here: nothing reaches Modal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), KIT = join(ROOT, 'kit');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const hasPy = spawnSync(PY, ['-c', 'import wave'], { stdio: 'ignore' }).status === 0;
const skip = !(hasFfmpeg && hasPy) && 'needs Python and ffmpeg';
const ENV = { ...process.env, STUDIO_CLOUD: 'off', STUDIO_TEST: '1' };

// a take whose sound starts `delay` s after its picture, as phone takes with AAC priming do
const makeTake = (file, delay = 0) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=160x284:r=24:d=3',
  ...(delay ? ['-itsoffset', String(delay)] : []), '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=44100', '-ac', '2',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
// denoise.py with the cloud replaced by a stub that hands the sound back, `drop` bytes short
const run = (take, cleanDir, drop = 0) => spawnSync(PY, ['-c', `import sys, os, json, wave, runpy
sys.path.insert(0, ${JSON.stringify(KIT)})
from cloud import cloud_env
class Stub:
    def run(self, task, job, timeout=None):
        src, out = json.load(open(os.path.join(job, 'job.json')))['wav'], os.path.join(job, 'back.wav')
        with wave.open(src) as r, wave.open(out, 'wb') as w:
            w.setparams(r.getparams()); b = r.readframes(r.getnframes()); w.writeframes(b[:len(b) - ${drop}])
        return {'file': out}
cloud_env.provider = lambda: Stub()
sys.argv = ['denoise.py', ${JSON.stringify(take)}, ${JSON.stringify(cleanDir)}]
runpy.run_path(${JSON.stringify(join(KIT, 'denoise.py'))}, run_name='__main__')`], { encoding: 'utf8', env: ENV });
const last = r => JSON.parse(r.stdout.trim().split('\n').pop());
const probe = (f, entries) => execFileSync('ffprobe', ['-v', 'error', ...entries, '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim().split(',')[0];
const soundStart = f => +probe(f, ['-select_streams', 'a:0', '-show_entries', 'stream=start_time']) - +probe(f, ['-show_entries', 'format=start_time']);
const frames = f => +probe(f, ['-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames']);
const samples = f => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vn', '-ar', '48000', '-ac', '1', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }).length / 2;
const ls = d => { try { return readdirSync(d); } catch { return []; } };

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

test('without the cloud nothing is written and the exit says so; the take is never the output', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'denoise-')), take = join(dir, 'take.mp4'), clean = join(dir, 'clean');
  makeTake(take);
  const before = statSync(take).mtimeMs;
  const r = spawnSync(PY, [join(KIT, 'denoise.py'), take, clean], { encoding: 'utf8', env: ENV });
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /the take's sound stays as it was \(no cloud/);
  assert.deepEqual(ls(clean), [], 'nothing in the clean folder, so nothing is reused later');
  assert.equal(statSync(take).mtimeMs, before, 'the take untouched');
});

test('a cleaned sound of the wrong length is refused: nothing written, exit 3', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'denoise-')), take = join(dir, 'take.mp4'), clean = join(dir, 'clean');
  makeTake(take);
  const r = run(take, clean, 4);
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /the cleaned sound has \d+ samples x 2, not \d+ x 2/);
  assert.deepEqual(ls(clean), []);
});

test('a take whose sound starts late keeps that start; picture and samples as they were', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'denoise-')), take = join(dir, 'take.mp4'), clean = join(dir, 'clean');
  makeTake(take, 0.5);
  const lag = soundStart(take);
  assert.ok(lag > 0.4, `the test take's sound starts ${lag} s after its picture`);
  const r = run(take, clean), got = last(r);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(got.cleaned, true); assert.equal(got.reused, false);
  assert.ok(Math.abs(soundStart(got.file) - lag) < 0.002, `sound starts ${soundStart(got.file)} s in, the take's at ${lag} s`);
  assert.equal(frames(got.file), frames(take), 'the picture copied');
  assert.equal(samples(got.file), got.samples, 'the sound as long as the take\'s, sample for sample');
});

test('the cleaned file is reused only while the take is the same: a changed take or another take with the same name is cleaned anew', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'denoise-')), take = join(dir, 'take.mp4'), clean = join(dir, 'clean');
  makeTake(take);
  const other = join(dir, 'b'); mkdirSync(other); copyFileSync(take, join(other, 'take.mp4'));
  const T = new Date('2026-12-01T12:00:00Z'); utimesSync(take, T, T); utimesSync(join(other, 'take.mp4'), T, T);   // same name, size and mtime
  const a = last(run(take, clean));
  const again = last(run(take, clean));
  assert.equal(again.reused, true); assert.equal(again.file, a.file);
  const same = last(run(join(other, 'take.mp4'), clean));
  assert.equal(same.reused, false); assert.notEqual(same.file, a.file, 'same name, size and mtime, another take: its own file');
  utimesSync(take, T, new Date(T.getTime() + 10000));
  const changed = last(run(take, clean));
  assert.equal(changed.reused, false); assert.notEqual(changed.file, a.file, 'the take changed: cleaned anew');
});

test('reel --clean-audio cleans each take into job/clean/ before clip.py, keeps a take as it was on a failure, says when it does nothing, and is in the contract', () => {
  const reel = readFileSync(join(KIT, 'reel.cjs'), 'utf8');
  assert.match(reel, /const takes = !flag\('clean-audio'\) \? srcs : srcs\.map\(f => \{ try \{ const r = execFileSync\(PY, \[path\.join\(KIT, 'denoise\.py'\), path\.resolve\(f\), path\.join\(job, 'clean'\)\][^\n]*\.file; \} catch \(e\) \{[^\n]*return f; \}/);
  assert.match(reel, /sh\(PY, \[path\.join\(KIT, 'clip\.py'\), \.\.\.takes\.map/, 'clip.py cuts from the cleaned takes');
  assert.equal((reel.match(/\+ noClean\)/g) || []).length, 2, 'reused clips and precut files say --clean-audio did nothing');
  const c = JSON.parse(readFileSync(join(ROOT, 'contract.json'), 'utf8'));
  assert.ok(JSON.stringify(c).includes('"name":"clean-audio"'), 'the contract lists --clean-audio');
});
