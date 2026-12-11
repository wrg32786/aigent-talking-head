// Two effects/fx_runner.py patches drawn through the runner on a synthetic frame. led-sign: a "type" that is not a finite
// positive number keeps the 0.9 s timing and never stops the effects pass. pause-point: the arrow keeps the side it
// starts on for the whole pause, though the zoom carries the face across the label. Needs Python with numpy, OpenCV and
// Pillow (effects/.venv here); without them it says so and skips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const venv = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PY = process.env.PYTHON || (existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3');
const env = { ...process.env, PYTHONUTF8: '1' };

const PROBE = `
import json, random, sys
sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1])
import numpy as np, fx_runner
g = fx_runner.load({'effects': []})
def run(fx, o, t, e=None, face=None, fw=None, W=540, H=960):
    e = e or g['Fx']({'fx': fx, 'start': 0, 'end': 3, **o}, 30)
    c = g['Ctx'](); c.W, c.H, c.t, c.fps, c.lt, c.drop = W, H, t, 30, t, 0
    c.img, c.m = np.full((H, W, 3), 0.5, np.float32), np.zeros((H, W), np.float32)
    c.fx, c.fy, c.fw = W * 0.6 if face is None else face, H * 0.4, fw or min(W, H) * 0.18
    random.seed(1); g['EFFECTS'][fx][0](c, e); return c
lit = lambda o, t: int((run('led-sign', {'text': 'SPELLED OUT', **o}, t).img.max(axis=2) > 0.75).sum())
led = {}
for name, o in [('absent', {}), ('0', {'type': 0}), ('word', {'type': 'fast'}), ('null', {'type': None}), ('negative', {'type': -1}), ('nan', {'type': float('nan')}), ('inf', {'type': float('inf')}), ('0.4', {'type': 0.4})]:
    try: led[name] = [lit(o, 0.45), lit(o, 1.5)]
    except Exception as x: led[name] = type(x).__name__ + ': ' + str(x)
tips, orig = [], g['arrow_pts']
g['arrow_pts'] = lambda *a, **k: (tips.append(a[2]), orig(*a, **k))[1]
e = g['Fx']({'fx': 'pause-point', 'start': 0, 'end': 3, 'text': 'look'}, 30)
for i in range(30): run('pause-point', {}, i * 0.1, e=e, face=396, fw=100)
print(json.dumps({'led': led, 'tips': tips}))
`;

if (spawnSync(PY, ['-c', 'import numpy, cv2, PIL'], { env }).status !== 0) console.log(`skipped the fx_runner patch drawings: ${PY} has no numpy, OpenCV or Pillow`);
else {
  const r = spawnSync(PY, ['-c', PROBE, join(ROOT, 'effects')], { encoding: 'utf8', env, timeout: 120000 });
  const out = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()) : null;

  test('led-sign: a "type" that is not a finite positive number draws with the default timing', () => {
    assert.ok(out, r.stderr);
    const base = out.led.absent;
    assert.ok(Array.isArray(base) && base[1] > 0, `the spelled word lights at 1.5 s: ${JSON.stringify(base)}`);
    for (const k of ['0', 'word', 'null', 'negative', 'nan', 'inf']) assert.deepEqual(out.led[k], base, `"type" ${k}`);
    assert.ok(out.led['0.4'][0] > base[0], `"type": 0.4 still spells faster: ${JSON.stringify(out.led['0.4'])} against ${JSON.stringify(base)}`);
  });

  test('pause-point: the arrow keeps its side for the whole pause (width 540, face 396, face width 100, default label at 388.8)', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.tips.length, 30);
    const right = out.tips.map(x => x > 388.8);
    assert.deepEqual([...new Set(right)], [false], `every tip left of the label: ${out.tips.map(x => x.toFixed(0)).join(' ')}`);
  });
}
