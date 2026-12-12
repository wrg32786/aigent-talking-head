// kit/retime.py: one piece of a take at another speed (cut.json "speed"). Slow motion gets RIFE frames on the cloud GPU
// (kit/cloud/modal_rife.py) or, without it, frames blended here with a note; the sound plays at the new speed with its
// pitch kept from 0.5 to 2 and is silent outside that; picture and sound are exactly n frames long and stay in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), KIT = join(ROOT, 'kit');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const hasPy = spawnSync(PY, ['-c', 'import numpy'], { stdio: 'ignore' }).status === 0;
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const py = code => JSON.parse(execFileSync(PY, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(KIT)})\nfrom retime import plan, sound_filter\n${code}`], { encoding: 'utf8' }).trim().split('\n').pop());

test('the plan: frames at the new speed, the sound kept only where atempo keeps it clean, the speed bounded', { skip: !hasPy && 'needs a Python with numpy' }, () => {
  assert.deepEqual(py('print(json.dumps([plan(1.0, 3.0, 0.5), plan(1.0, 3.0, 2), plan(0, 1, 1)]))'), [[24, 71, 95], [24, 71, 25], [0, 23, 24]]);
  assert.deepEqual(py('print(json.dumps([sound_filter(s) for s in (0.25, 0.5, 1.5, 2, 2.5)]))'), [null, 'atempo=0.5', 'atempo=1.5', 'atempo=2', null]);
  assert.deepEqual(py('o=[]\nfor s in (0.2, 4.5):\n  try: plan(0, 1, s); o.append("ran")\n  except ValueError: o.append("refused")\nprint(json.dumps(o))'), ['refused', 'refused']);
  const app = readFileSync(join(KIT, 'cloud', 'modal_rife.py'), 'utf8');
  assert.match(app, /ZIP_ID = "1ZKjcbmt1hypiFprJPIKW0Tt0lr_2i7bg"/, 'the README\'s 4.25 link only');
  assert.match(app, /"zip": "[0-9a-f]{64}"/); assert.match(app, /weights_only=True/); assert.match(app, /strict=True/);
  assert.ok(!/huggingface|hf_hub|snapshot_download/i.test(app), 'never a re-upload');
  assert.ok(!/min_containers/.test(app) && /scaledown_window=15/.test(app), 'nothing kept warm');
  assert.match(readFileSync(join(KIT, 'cloud', 'modal_bridge.py'), 'utf8'), /own_fn\("modal_rife", "retime"\)/, 'through the bridge, behind its test guard');
  const disp = readFileSync(join(KIT, 'cloud', 'modal_bridge.py'), 'utf8').match(/\[task\]\(job, job_dir\)/g) || [];
  assert.equal(disp.length, 1, 'one dispatch (a merge once left two, and the second ran the task again without retime)');
  assert.match(readFileSync(join(KIT, 'cloud', 'modal_bridge.py'), 'utf8'), /"depth": run_depth, "retime": run_retime/);
});

test('slowed, sped up or past atempo: exact length, sound as long as the picture and on its beat', { skip: !(hasPy && hasFfmpeg) && 'needs Python and ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'retime-')), take = join(dir, 'take.mkv');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "color=c=black:s=160x284:r=24:d=4,drawbox=color=white:t=fill:enable='lt(mod(t,0.5),0.0834)'",
    '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,0.5),0.0834)':s=48000:d=4", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', take]);
  for (const [speed, frames, sound] of [[0.5, 95, 'atempo'], [2, 25, 'atempo'], [0.3, 158, 'silent']]) {
    const out = join(dir, `out-${speed}.mp4`), r = spawnSync(PY, [join(KIT, 'retime.py'), take, '1.0', '3.0', String(speed), out], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: '' } });
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout.trim().split('\n').pop());
    assert.deepEqual([got.frames, got.sound], [frames, sound]);
    if (speed < 1) assert.match(r.stderr, /without the cloud GPU .* blended on this machine/, 'says it blended');
    const m = JSON.parse(execFileSync(PY, ['-c', `
import subprocess, json, numpy as np
f = ${JSON.stringify(out)}
info = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,nb_frames,duration", "-of", "json", f], capture_output=True, text=True).stdout
v = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", "scale=8:8,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout, np.uint8).reshape(-1, 64).mean(1)
a = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], capture_output=True).stdout, np.float32)
a = a[: len(a) // 480 * 480]; env = np.abs(a).reshape(-1, 480).max(1)
fl = [k / 24 for k in range(1, len(v)) if v[k] > 128 >= v[k - 1]]; bp = [k / 100 for k in range(1, len(env)) if env[k] > 0.2 >= env[k - 1]]
print(json.dumps({"streams": json.loads(info)["streams"], "flashes": fl, "beeps": bp}))`], { encoding: 'utf8' }));
    const vs = m.streams.find(s => s.codec_type === 'video'), as = m.streams.find(s => s.codec_type === 'audio');
    assert.equal(+vs.nb_frames, frames);
    assert.ok(Math.abs(+vs.duration - frames / 24) < 0.002 && Math.abs(+as.duration - frames / 24) < 0.03, `picture ${vs.duration} s, sound ${as.duration} s, want ${frames / 24}`);
    if (sound === 'atempo') {
      assert.ok(m.beeps.length >= 1 && m.flashes.length >= 1, 'something to measure: ' + JSON.stringify(m));
      const worst = Math.max(...m.beeps.map(b => Math.min(...m.flashes.map(x => Math.abs(b - x)))));
      assert.ok(worst <= 1 / 24, `a beep is ${(worst * 1000).toFixed(0)} ms from its flash`);
    }
  }
});

test('a --rebuild stops when a speed differs from the one the captions were drafted with; the same speed or none passes', () => {
  const RT = createRequire(import.meta.url)('../kit/retime.cjs');
  const cut = speed => ({ segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'b.mp4', in: 1, out: 3, ...(speed ? { speed } : {}) }] });
  const caps = speed => ({ speedMap: RT.speedMap(cut(speed)) });
  assert.match(RT.drift(cut(0.5), caps(null)), /^segment 1: .*Redraft the captions.*autocaption\.mjs --out captions\.js --force/, 'a new speed stops');
  assert.match(RT.drift(cut(0.5), caps(0.4)), /^segment 1:/, 'a changed speed stops');
  assert.match(RT.drift(cut(null), caps(0.5)), /^segment 1:/, 'a speed taken off stops');
  assert.equal(RT.drift(cut(0.5), caps(0.5)), null, 'the same speed passes');
  assert.equal(RT.drift(cut(null), caps(null)), null, 'no speed passes');
  assert.equal(RT.drift(cut(null), {}), null, 'captions from before the stamp, with no speed, pass');
  const done = { segs: [{ file: 'retimed/x.mp4', in: 0, out: 4, speed: 0.5, retimed: { file: 'b.mp4', in: 1, out: 3, speed: 0.5 } }] };
  assert.deepEqual(RT.speedMap(done), [[0, 0.5, 'b.mp4', 1, 3, 4]], 'a retimed segment maps to its original and its length on the reel');
  assert.match(readFileSync(join(KIT, 'autocaption.mjs'), 'utf8'), /const sm = RT\.speedMap\(C\); if \(sm\.length\) caps\.speedMap = sm;/, 'the captions are stamped when drafted, and only when a speed is set');
  assert.match(readFileSync(join(KIT, 'reel.cjs'), 'utf8'), /if \(flag\('rebuild'\)\) \{ const RT = require\('\.\/retime\.cjs'\)[^\n]*RT\.drift\(c,[^\n]*die\(why\)/, 'the rebuild checks before it renders');
});

test('apply: the piece becomes its own clip, the segment points at it, its words follow at the new speed, and a changed speed starts again from the original', { skip: !(hasPy && hasFfmpeg) && 'needs Python and ffmpeg' }, () => {
  const RT = createRequire(import.meta.url)('../kit/retime.cjs'), build = mkdtempSync(join(tmpdir(), 'retime-build-'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=160x284:r=24:d=4', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(build, 'take.mp4')]);
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': [[0.2, 0.6, 'before'], [1.2, 1.6, 'one'], [2.0, 2.4, 'two'], [3.5, 3.9, 'after']] }));
  const cut = { segs: [{ file: 'take.mp4', in: 1, out: 3, speed: 0.5 }] }, env = process.env;
  process.env = { ...env, STUDIO_CLOUD: '' };
  try { RT.apply(cut, build, PY); } finally { process.env = env; }
  const s = cut.segs[0], words = JSON.parse(readFileSync(join(build, 'words.json'), 'utf8'));
  assert.match(s.file, /^retimed\/[0-9a-f]{12}\.mp4$/); assert.equal(s.in, 0); assert.ok(Math.abs(s.out - 95 / 24) < 0.001, 'out ' + s.out);
  assert.deepEqual(s.retimed, { file: 'take.mp4', in: 1, out: 3, speed: 0.5 });
  assert.deepEqual(words[s.file.split('/').pop()], [[0.4, 1.2, 'one'], [2, 2.8, 'two']], 'the piece\'s words, twice as slow, from its own start');
  const first = s.file; s.speed = 2;
  process.env = { ...env, STUDIO_CLOUD: '' };
  try { RT.apply(cut, build, PY); } finally { process.env = env; }
  assert.notEqual(cut.segs[0].file, first); assert.deepEqual(cut.segs[0].retimed, { file: 'take.mp4', in: 1, out: 3, speed: 2 }, 'redone from the original');
});

test('captions drafted before the retime never pass for captions drafted after it', () => {
  const RT = createRequire(import.meta.url)('../kit/retime.cjs');
  const declared = { segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'b.mp4', in: 1, out: 3, speed: 0.5 }] };
  const retimed = { segs: [declared.segs[0], { file: 'retimed/x.mp4', in: 0, out: 3.9583, speed: 0.5, retimed: { file: 'b.mp4', in: 1, out: 3, speed: 0.5 } }] };
  assert.match(String(RT.drift(retimed, { speedMap: RT.speedMap(declared) })), /^segment 1:/, 'autocaption --force before the first --rebuild: stop');
  assert.equal(RT.drift(retimed, { speedMap: RT.speedMap(retimed) }), null, 'drafted after the retime: pass');
});

test('a retime that fails keeps the segment at its own speed with a note; a speed out of range stays loud; nothing half made is reused; any frame rate is read at 24', { skip: !(hasPy && hasFfmpeg) && 'needs Python and ffmpeg' }, () => {
  const RT = createRequire(import.meta.url)('../kit/retime.cjs'), build = mkdtempSync(join(tmpdir(), 'retime-fail-'));
  writeFileSync(join(build, 'broken.mp4'), 'not a video');
  const cut = { segs: [{ file: 'broken.mp4', in: 0, out: 2, speed: 0.5 }] }, env = process.env;
  process.env = { ...env, STUDIO_CLOUD: '' };
  let notes; try { notes = RT.apply(cut, build, PY); } finally { process.env = env; }
  assert.deepEqual(cut.segs[0], { file: 'broken.mp4', in: 0, out: 2, speed: 0.5 }, 'the segment as it was');
  assert.match(notes.join(' '), /segment 0 stays at its own speed this time/);
  assert.deepEqual(readdirSync(join(build, 'retimed')).filter(f => !f.includes('.tmp.')), [], 'no clip that looks finished');
  assert.throws(() => RT.apply({ segs: [{ file: 'broken.mp4', in: 0, out: 2, speed: 9 }] }, build, PY), /speed 9 is outside 0\.25 to 4/);
  const t30 = join(build, 'take30.mp4'), out = join(build, 'out30.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=160x284:r=30:d=4', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', t30]);
  const r = spawnSync(PY, [join(KIT, 'retime.py'), t30, '1.0', '3.0', '0.5', out], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: '' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(+execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', '-select_streams', 'v:0', out], { encoding: 'utf8' }).trim(), 95, 'a 30 fps take: the same 95 frames as at 24');
});
