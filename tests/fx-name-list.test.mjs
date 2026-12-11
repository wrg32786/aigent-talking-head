// The running list of effect names (effects/fx_runner.py name_list), drawn through the runner on a synthetic frame:
// nothing without name-list.json, the file found up to three folders above the plan, a row per named effect in start
// order, nothing before the first row, faded out under a "hide" effect, and a lit row as solid as the card (the gold fill
// once replaced the card's pixels with a see-through hole). Needs Python with numpy, OpenCV and Pillow (effects/.venv
// here); without them it says so and skips.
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
import json, os, shutil, sys, tempfile
sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1])
import numpy as np, fx_runner
g = fx_runner.load({'effects': []}); load, draw = g['_name_list_load'], g['_name_list_draw']
class F:   # a plan entry as the effects pass sees it
    def __init__(s, name, start, end): s.name, s.start, s.end = name, start, end
fxs = [F('glitch', 5.0, 6.0), F('zoom-punch', 1.0, 2.0), F('led-sign', 3.0, 4.0)]
root = tempfile.mkdtemp(); plan = os.path.join(root, 'build', 'fx', 'fx.json'); os.makedirs(os.path.dirname(plan))
out = {'absent': load(plan, fxs)}
json.dump({'names': {'zoom-punch': 'ZOOM PUNCH', 'glitch': 'GLITCH'}, 'hide': ['led-sign']}, open(os.path.join(root, 'name-list.json'), 'w', encoding='utf-8'))
nl = load(plan, fxs); out['rows'] = nl and nl['rows']
def frame(bg, t, act=()):
    c = g['Ctx'](); c.W, c.H = 1080, 1920; c.img = np.full((1920, 1080, 3), bg, np.float32); draw(c, t, list(act), nl); return c.img
out['before'] = float(np.abs(frame(0.5, 0.5) - 0.5).max())
out['shown'] = float(np.abs(frame(0.5, 1.5) - 0.5).max())
out['hidden'] = float(np.abs(frame(0.5, 3.5, [fxs[2]]) - 0.5).max())
# the panel's top left is at (0.022, 0.245) of 1080x1920, u = 1: the lit row 0 fills x 8..332, y 56..100; the card's head above it
x0, y0 = int(1080 * 0.022), int(1920 * 0.245); b, w = frame(0.0, 1.5), frame(1.0, 1.5)
see = lambda x, y: float(np.abs(w[y0 + y, x0 + x] - b[y0 + y, x0 + x]).max())   # how much of the frame shows through
out['lit'], out['card'] = see(327, 78), see(170, 8)
shutil.rmtree(root)
print(json.dumps(out))
`;

if (spawnSync(PY, ['-c', 'import numpy, cv2, PIL'], { env }).status !== 0) console.log(`skipped the name list drawings: ${PY} has no numpy, OpenCV or Pillow`);
else {
  const r = spawnSync(PY, ['-c', PROBE, join(ROOT, 'effects')], { encoding: 'utf8', env, timeout: 120000 });
  const out = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()) : null;

  test('no name-list.json: nothing; with one two folders above the plan: a row per named effect in start order', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.absent, null);
    assert.deepEqual(out.rows, [[1, 2, 'ZOOM PUNCH'], [5, 6, 'GLITCH']]);
  });

  test('nothing before the first row, the panel after it, gone under a hide effect', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.before, 0);
    assert.ok(out.shown > 0.2, `the panel is drawn at 1.5 s: ${out.shown}`);
    assert.equal(out.hidden, 0);
  });

  test('the lit row is as solid as the card, no see-through hole', () => {
    assert.ok(out, r.stderr);
    assert.ok(out.card > 0 && out.card < 0.15, `the card lets a little through: ${out.card}`);
    assert.ok(Math.abs(out.lit - out.card) < 0.02, `lit row ${out.lit} against card ${out.card}`);
  });
}
