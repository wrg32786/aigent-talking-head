// kit/near.py: things nearer than the person cover the titles too (cut.json "maskNear"), from Depth Anything 3 on the
// cloud GPU (kit/cloud/modal_depth.py, Apache-2.0 variants only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(ROOT + f, 'utf8');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const hasCv = spawnSync(PY, ['-c', 'import numpy, cv2'], { stdio: 'ignore' }).status === 0;

test('a thing nearer than the person joins the matte; the background and a frame with nobody stay as they were', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const r = spawnSync(PY, ['-c', `
import sys, json; sys.path.insert(0, ${JSON.stringify(ROOT + 'kit')})
import numpy as np
from near import combine
H, W = 200, 100
mask = np.zeros((H, W), np.uint8); mask[40:160, 30:70] = 255          # the person
depth = np.full((H, W), int(0.2 * 65535), np.uint16)                  # the wall, far
depth[40:160, 30:70] = int(0.5 * 65535)                               # the person
depth[100:140, 75:95] = int(0.8 * 65535)                              # a mic held out, nearer than the person
depth[10:30, 5:25] = int(0.55 * 65535)                                # a lamp just behind the person's plane plus margin
out, share = combine(mask, depth, 0.08)
none, s0 = combine(np.zeros((H, W), np.uint8), depth, 0.08)
small, _ = combine(mask, np.ascontiguousarray(depth[::4, ::4]), 0.08)   # the model's own size: a quarter, resized here
print(json.dumps([int(out[120, 85]), int(out[5, 5]), int(out[20, 15]), int(out[100, 50]), round(share, 3), int(none.max()), s0,
                  small.shape == mask.shape, int(small[120, 85]), int(small[180, 50])]))
`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [mic, wall, lamp, person, share, none, s0, sameShape, smallMic, smallWall] = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual([sameShape, smallMic, smallWall], [true, 255, 0], 'depth at a quarter of the size is resized to the mask: the mic covers, the wall does not');
  assert.equal(mic, 255, 'the mic covers the titles');
  assert.equal(wall, 0, 'the wall does not');
  assert.equal(lamp, 0, 'a thing within the margin of the person does not');
  assert.equal(person, 255, 'the person still does');
  assert.ok(share > 0.03 && share < 0.06, 'the added share is about the mic: ' + share);
  assert.deepEqual([none, s0], [0, 0], 'nobody in the frame: nothing to be nearer than, so nothing is added');
});

test('a near step that fails never stops the reel, and with no mask near.py says so and leaves', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const reel = read('kit/reel.cjs'), at = reel.indexOf('if (cut.maskNear)'), line = reel.slice(at, reel.indexOf('\n', at));
  const notes = [], fail = () => { throw new Error('Command failed: near.py'); };
  const run = new Function('cut', 'sh', 'fxPy', 'path', 'KIT', 'spec', 'win', 'build', 'console', line);
  assert.doesNotThrow(() => run({ maskNear: true }, fail, 'py', { join: (...p) => p.join('/') }, 'kit', {}, '1-2', 'b', { warn: m => notes.push(m), log() {} }), 'a failed near step is caught');
  assert.match(notes.join('\n'), /titles stay behind you only/);
  const dir = mkdtempSync(join(tmpdir(), 'near-nomask-')), src = join(dir, 'base.mp4');
  writeFileSync(src, 'not a video');
  const r = spawnSync(PY, [ROOT + 'kit/near.py', src, join(dir, 'mask.mkv'), '--windows', '0-1'], { encoding: 'utf8', env: { ...process.env, STUDIO_CLOUD: '' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /no person mask/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'mask-near.json'), 'utf8')).skipped, 'no mask');
});

test('the reel runs it after the mask when cut.json asks, and the depth app takes only Apache-2.0 weights', () => {
  const reel = read('kit/reel.cjs');
  assert.match(reel, /if \(cut\.maskNear\) \{ try \{ sh\(fxPy, \[path\.join\(KIT, 'near\.py'\)/);
  assert.ok(reel.indexOf("'near.py'") > reel.indexOf('else sh(fxPy, maskArgs, build)') && reel.indexOf("'near.py'") < reel.indexOf("'cover.py'"), 'after the mask, before the cover check');
  const app = read('kit/cloud/modal_depth.py'), models = app.slice(app.indexOf('MODELS = {'), app.indexOf('}', app.indexOf('MODELS = {')));
  assert.match(app, /APP_NAME = "aigent-studio-depth"/);
  for (const id of models.match(/"depth-anything\/[^"]+"/g)) assert.match(id, /DA3MONO-LARGE|DA3-BASE|DA3-SMALL|DA3METRIC-LARGE/, id + ' is an Apache-2.0 variant');
  assert.ok(!/"depth-anything\/DA3(?:-LARGE|-GIANT|NESTED)/.test(models), 'never a CC-BY-NC variant');
  assert.match(app, /snapshot_download\(o\["model"\], revision=MODELS\[o\["model"\]\]\)/, 'pinned revision');
  assert.ok(!/min_containers/.test(app) && /scaledown_window=15/.test(app));
  assert.match(read('kit/cloud/modal_bridge.py'), /own_fn\("modal_depth", "depth"\)/);
});
