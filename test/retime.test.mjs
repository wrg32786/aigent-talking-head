// kit/retime.py: one piece of a take at another speed (cut.json "speed"). Slow motion gets RIFE frames on the cloud GPU
// (kit/cloud/modal_rife.py) or, without it, frames blended here with a note; the sound plays at the new speed with its
// pitch kept from 0.5 to 2 and is silent outside that; picture and sound are exactly n frames long and stay in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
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
