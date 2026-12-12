// backdrop-word with fields.flicker: true (effects/fx_runner.py backdrop_letters; Will 12-11 via Pheme, take 1's BUSINESS): once the word has
// fully risen (its last letter settled, then the 0.6 s rise) it flickers as the presenter flicker does: gone, negative, gone, negative, one frame
// each, then back. Without it the word is drawn every frame. Drawn through the runner on a synthetic frame. Needs Python with numpy, OpenCV
// and Pillow (effects/.venv here); without them it says so and skips. Run: node --test tests/backdrop-flicker.test.mjs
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

// BUSINESS: 8 letters, 0.06 s apart, the last settles at 7 * 0.06 + 0.42 = 0.84 s, fully risen at 1.44 s; the frames at 30 a second from there
const PROBE = `
import json, random, sys
sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1])
import numpy as np, fx_runner
g = fx_runner.load({'effects': []})
def frame(o, t, e):
    W, H = 540, 960
    c = g['Ctx'](); c.W, c.H, c.t, c.fps, c.lt, c.drop = W, H, t, 30, t, 0
    c.img, c.m = np.full((H, W, 3), 0.5, np.float32), np.zeros((H, W), np.float32)
    c.fx, c.fy, c.fw = W * 0.6, H * 0.4, min(W, H) * 0.18
    random.seed(1); g['EFFECTS']['backdrop-word'][0](c, e)
    ink = np.abs(c.img - 0.5).max(axis=2) > 0.15
    return [int(ink.sum()), round(float(c.img[ink].mean()), 3) if ink.any() else None]
out = {}
for name, o in [('flicker', {'flicker': True}), ('plain', {})]:
    e = g['Fx']({'fx': 'backdrop-word', 'start': 0, 'end': 3, 'text': 'BUSINESS', **o}, 30)
    out[name] = [frame(o, 1.44 + (j + 0.5) / 30, e) for j in range(-1, 5)]
print(json.dumps(out))
`;

if (spawnSync(PY, ['-c', 'import numpy, cv2, PIL'], { env }).status !== 0) console.log(`skipped the backdrop-word flicker drawing: ${PY} has no numpy, OpenCV or Pillow`);
else test('backdrop-word flicker: drawn, gone, negative, gone, negative, back; without it, drawn on every frame', () => {
  const r = spawnSync(PY, ['-c', PROBE, join(ROOT, 'effects')], { encoding: 'utf8', env, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const { flicker, plain } = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.ok(plain.every(([n]) => n > 1000), `the plain word is drawn on every frame: ${JSON.stringify(plain)}`);
  const [before, g1, n1, g2, n2, back] = flicker, light = before[1];
  assert.ok(before[0] > 1000 && light > 0.6, `the frame before: the word as drawn: ${JSON.stringify(before)}`);
  assert.deepEqual([g1[0], g2[0]], [0, 0], 'frames 0 and 2: gone');
  for (const x of [n1, n2]) assert.ok(x[0] > 1000 && x[1] < 0.4, `frames 1 and 3: the word in negative, dark where it was light: ${JSON.stringify(x)}`);
  assert.ok(back[0] > 1000 && back[1] > 0.6, `frame 4: back as drawn: ${JSON.stringify(back)}`);
});

// the flicker counts toward three flashes a second (kit/spoken-fx.cjs flashes), at its first gone frame: start + 7 x 0.06 + 0.42 + 0.6 s. It is up
// to five opposing changes (Titus, PR 214 F1: gone, negative, gone, negative, back, with the word's fade or colour), so three flashes
test('a flickering backdrop word counts three flashes when it flickers, from the word edits or the effects pass plan, once; none when it ends first', async t => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  const FX = (await import('node:module')).createRequire(import.meta.url)('../kit/spoken-fx.cjs');
  const job = mkdtempSync(join(tmpdir(), 'backdrop-flicker-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  mkdirSync(join(job, 'build', 'fx'), { recursive: true });
  writeFileSync(join(job, 'build', 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 9 }] }));
  writeFileSync(join(job, 'build', 'words.json'), JSON.stringify({ 'take.mp4': [[0.5, 0.9, 'business'], [1, 1.4, 'is'], [6, 6.4, 'done']] }));
  const edits = seconds => writeFileSync(join(job, 'word-edits.json'), JSON.stringify({ effects: [{ say: 'business', effect: 'backdrop-word', fields: { text: 'BUSINESS', flicker: true }, seconds }] }));
  const plan = (...effects) => ({ effects }), pf = (start, id = 'presenter-flicker', len = 0.2) => ({ id, start, end: start + len });
  const words = p => FX.flashes(job, p).filter(x => /backdrop/.test(x.what)).map(x => [x.at, x.n]);
  edits(2);
  assert.deepEqual(words(plan(pf(5))), [[1.94, 3]], 'at 0.5 + 1.44 s, three flashes');
  assert.throws(() => FX.write(job, plan(pf(2.4))), /6 flashes within one second \(the BUSINESS backdrop-word flicker at 1\.94s \(3\), presenter-flicker at 2\.4s \(3\)\)/);
  assert.match(FX.tooManyFlashes(job, plan(pf(2.25, 'comic-hit', 0.6))) || '', /^4 flashes within one second/, 'with a single comic hit in the same second (seven changes)');
  assert.equal(FX.tooManyFlashes(job, plan(pf(3))), null, 'a second or more after the word flickers');
  edits(1); assert.deepEqual(words(plan(pf(5))), [], 'a word that ends before it has risen never flickers, so it is not counted');
  // the effects pass plan (a plan written for npm run fx, or the last pass): counted too, and once when the word edit is the same word
  writeFileSync(join(job, 'build', 'fx', 'plan.resolved.json'), JSON.stringify({ effects: [{ fx: 'backdrop-word', text: 'BUSINESS', flicker: true, start: 0.5, end: 2.5 }, { fx: 'backdrop-word', text: 'DONE', start: 6, end: 8 }] }));
  assert.deepEqual(words(plan(pf(5))), [[1.94, 3]], 'from the plan the effects pass drew');
  edits(2); assert.deepEqual(words(plan(pf(5))), [[1.94, 3]], 'the same word in both is counted once');
});
