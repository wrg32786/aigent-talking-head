// Words behind the presenter are cut along the presenter on the final picture, whatever an effect did to the camera (kit/fx-mask.cjs, kit/fx_mask.py and
// the --moves report of effects/fx_runner.py). On an ad draft a push put the hat 233 px above the mask made before it, so words lay on the hat.
// A drawn presenter in one colour stands in for a person: where that colour is after the effects is where the cut-out has to be.
// Needs Python with numpy, OpenCV and Pillow (effects/.venv) and ffmpeg. Run: node --test test/fx-mask.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), FM = createRequire(import.meta.url)('../kit/fx-mask.cjs');
const venv = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PY = process.env.FX_PYTHON || (existsSync(venv) ? venv : process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')), env = { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' };
const skip = spawnSync(PY, ['-c', 'import numpy, cv2, PIL'], { env }).status === 0 ? false : `${PY} has no numpy, OpenCV or Pillow`;

const PYLIB = `
import json, subprocess, sys
import cv2, numpy as np
W, H, N = 540, 960, 48
def put(f, frames, pix, *enc):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', pix, '-s', f'{W}x{H}', '-r', '24', '-i', '-', *enc, f], stdin=subprocess.PIPE)
    for x in frames: p.stdin.write(x.tobytes())
    p.stdin.close(); assert p.wait() == 0
def get(f, pix='rgb24', w=W, h=H):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', pix, '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.uint8).reshape((-1, h, w, 3) if pix == 'rgb24' else (-1, h, w))
green = lambda x: (x[..., 1].astype(int) - np.maximum(x[..., 0], x[..., 2]) > 45)
def person(i):   # a head, a cap with a brim and shoulders, swaying
    m = np.zeros((H, W), np.uint8); x = int(270 + 40 * np.sin(i / 7))
    cv2.ellipse(m, (x, 360), (70, 95), 0, 0, 360, 255, -1); cv2.rectangle(m, (x - 78, 250), (x + 110, 300), 255, -1); cv2.ellipse(m, (x, 760), (200, 280), 0, 180, 360, 255, -1); cv2.rectangle(m, (x - 200, 760), (x + 200, H), 255, -1)
    return m
`;
const MAKE = PYLIB + `
rng = np.random.default_rng(1); room = cv2.GaussianBlur(rng.integers(40, 150, (H, W), np.uint8), (0, 0), 3); pat = rng.integers(150, 255, (H // 12, W // 12), np.uint8); pat = cv2.resize(pat, (W, H), interpolation=cv2.INTER_NEAREST)
ms = [person(i) for i in range(N)]
def pic(i):
    f = np.stack([room] * 3, -1); m = ms[i] > 0; f[m] = np.stack([pat * 0, pat, pat * 0], -1)[m]; return f
put('base.mp4', [pic(i) for i in range(N)], 'rgb24', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709,setsar=1', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-g', '12', '-keyint_min', '12', '-sc_threshold', '0'); put('mask.mkv', ms, 'gray', '-c:v', 'ffv1')
put('person.mkv', [np.dstack([pic(i)[..., ::-1], ms[i]]) for i in range(N)], 'bgra', '-c:v', 'ffv1')
`;
// the runner itself, with the presenter's place given instead of a tracking model
const RUN = PYLIB + `
root, plan, out, moves = sys.argv[1:5]; sys.path.insert(0, root + '/effects'); import fx_runner
g = fx_runner.load({'effects': []})
class Tracker:
    n = -1; prev = None
    def __init__(self, *a): pass
    def __call__(self, rgb, ms): i = int(round(ms / 1000 * 24)); return cv2.resize(person(i), (rgb.shape[1], rgb.shape[0])), ((270 + 40 * np.sin(i / 7)) * rgb.shape[1] / W, 340 * rgb.shape[0] / H, 140 * rgb.shape[1] / W)
g['Tracker'] = Tracker; sys.argv = ['fx', '--plan', plan, '--names', '', '--moves', moves, '--width', sys.argv[5], 'base.mp4', out]; g['main']()
`;
// how far the edge of a cut-out lies from the presenter's own edge on the picture, in pixels of a 1080 wide one: the worst frame's 95th percentile
const EDGE = PYLIB + `
a, p = get(sys.argv[1], 'gray'), get(sys.argv[2]); out = []
assert len(a) == len(p) == N, (len(a), len(p))
for x, y in zip(a > 127, p):
    t = cv2.morphologyEx(green(y).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)); e = [cv2.morphologyEx(v.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) for v in (x, t)]
    for v in e: v[:3] = v[-3:] = 0; v[:, :3] = v[:, -3:] = 0
    d = cv2.distanceTransform(1 - e[1], cv2.DIST_L2, 5)[e[0] > 0]; out.append(float(np.percentile(d, 95)) * 2 if len(d) else 0)
print(json.dumps(out))
`;
const py = (code, args, cwd) => { const r = spawnSync(PY, ['-c', code, ...args], { cwd, env, encoding: 'utf8', timeout: 180000 }); assert.equal(r.status, 0, (r.stderr || '').slice(-1500)); assert.doesNotMatch(r.stderr, /no longer matches upstream/); return r.stdout.trim(); };
const draw = (build, effects, width = '540') => { const fx = join(build, 'fx'); mkdirSync(fx, { recursive: true }); writeFileSync(join(fx, 'plan.json'), JSON.stringify({ effects }));
  const said = py(RUN, [ROOT, 'fx/plan.json', 'fx/base-fx.mp4', 'fx/moves.json', width], build); return { said, moves: join(fx, 'moves.json'), before: join(build, 'base.mp4'), after: join(fx, 'base-fx.mp4') }; };
const build0 = t => { const d = mkdtempSync(join(tmpdir(), 'fx-mask-')); t.after(() => rmSync(d, { recursive: true, force: true })); py(MAKE, [], d); return d; };

test('the cut-out stays on the presenter through a push, a slide, a shake, a frozen frame, and two moves at once', { skip }, t => {
  const build = build0(t), edit = { mask: { file: 'mask.mkv', model: 'best' } };
  for (const [name, effects, moves, how = /the whole picture, because the effects cover most/] of [
    ['a push', [{ fx: 'slow-push', start: 0.25, end: 1.75 }], true],
    ['a slide', [{ fx: 'split-headline', start: 0.25, end: 1.75, text: 'one|two', pill: 'x' }], true],
    ['a shake', [{ fx: 'reject-stamp', start: 0.25, end: 1.75, text: 'NO', y: 0.02 }], true],
    ['a frozen frame', [{ fx: 'pause-point', start: 0.25, end: 1.75, text: 'x', label_x: 0.1 }], true],
    ['two at once', [{ fx: 'lean-in', start: 0.25, end: 1.75 }, { fx: 'slow-push', start: 0.5, end: 1.5 }], true],
    ['a short push, drawn in a piece of the picture (effects/fx_windows.py)', [{ fx: 'slow-push', start: 0.75, end: 1.25 }], true, /drawing 24 of 48 frames/],
    ['only a grade', [{ fx: 'moody', start: 0.25, end: 1.75, grade: 'cool' }], false]]) {
    const f = draw(build, effects), r = FM.follow({ build, edit, ...f, python: PY });
    assert.match(f.said, how, name); assert.equal(r.moved > 0, moves, `${name}: ${r.moved} frames moved`); assert.deepEqual(r.off, [], name);
    if (!moves) { assert.deepEqual(r.env, {}, name); continue; }
    const worst = file => Math.max(...JSON.parse(py(EDGE, [file, f.after], build)));
    const now = worst(JSON.parse(r.env.FX_MASKS).mask), was = worst('mask.mkv');
    t.diagnostic(`${name}: ${r.moved} frames, off by ${now.toFixed(1)} px (${was.toFixed(1)} px with the mask from before)`);
    assert.ok(now <= 8, `${name}: the cut-out is ${now} px off`); assert.ok(was > now + 4, `${name}: this effect moves nobody, so it proves nothing (${was} px)`);
  }
});

test('a report that is wrong is told, and a missing one stops the effects render', { skip }, t => {
  const build = build0(t), edit = { mask: 'mask.mkv' }, f = draw(build, [{ fx: 'slow-push', start: 0.25, end: 1.75 }]), mv = JSON.parse(readFileSync(f.moves, 'utf8'));
  for (const r of Object.values(mv.frames)) r[6] += 12; // 12 px too low at 540 wide, 24 at 1080
  writeFileSync(f.moves, JSON.stringify(mv)); const off = FM.follow({ build, edit, ...f, python: PY }).off;
  assert.ok(off.length > 5, JSON.stringify(off)); assert.ok(off.every(([, px]) => Math.abs(px - 24) < 8), JSON.stringify(off));
  rmSync(f.moves); assert.throws(() => FM.follow({ build, edit, ...f, python: PY }), /did not say how it moved you/);
  assert.deepEqual(FM.follow({ build, edit: {}, ...f, python: PY }), { env: {}, moved: 0, off: [] }, 'nobody is cut out: nothing to say');
});

test('the render takes it, whole and in chunks, as a mask or as a person layer: no word lies on the presenter', { skip }, async t => {
  const build = build0(t), f = draw(build, [{ fx: 'slow-push', start: 0.25, end: 1.75 }], '1080'), RC = await import('../kit/cloud/render-chunks.mjs');
  mkdirSync(join(build, 'ovlt')); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:r=24,format=rgba', '-frames:v', '48', '-start_number', '0', join(build, 'ovlt', '%04d.png')]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-t', '3', '-c:v', 'libx264', '-c:a', 'pcm_s16le', join(build, 'src.mov')]);
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
  // white words all over, behind the presenter: what is white inside the presenter's own shape is a word on them
  const WHITE = PYLIB + `
a, p = get(sys.argv[1]), get('fx/base-fx.mp4'); n = min(len(a), len(p)); w = 0
for x, y in zip(a[:n], p[:n]):
    s = cv2.erode(cv2.morphologyEx(green(y).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)), np.ones((9, 9), np.uint8)) > 0; w = max(w, float((x.min(-1) > 200)[s].mean()))
print(json.dumps([n, round(w, 4)]))`;
  for (const cut of [{ mask: 'mask.mkv' }, { mask: 'mask.mkv', person: 'person.mkv' }]) {
    const edit = { segs: [{ file: 'src.mov', in: 0, out: 2 }], tail: 0, titles: 'ovlt/%04d.png', glitch: false, sfx: {}, ...cut }, kind = cut.person ? 'person layer' : 'mask';
    writeFileSync(join(build, 'cut.json'), JSON.stringify(edit)); const follow = FM.follow({ build, edit, ...f, python: PY });
    const base = { ...process.env, BASE: 'fx/base-fx.mp4', STUDIO_CLOUD: 'off', NOSFX: '1', NOBED: '1' }, whole = (out, more) => { execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), out], { cwd: build, env: { ...base, ...more }, stdio: ['ignore', 'ignore', 'pipe'] }); return JSON.parse(py(WHITE, [out], build)); };
    const before = whole('before.mp4', {}), now = whole('now.mp4', follow.env); assert.equal(now[0], 48);
    await RC.render({ build, out: join(build, 'chunks.mp4'), env: { ...base, ...follow.env }, seconds: 1, min: 0, run: RC.localRun }); const chunks = JSON.parse(py(WHITE, ['chunks.mp4'], build));
    t.diagnostic(`${kind}: ${(before[1] * 100).toFixed(1)}% of the presenter under words before, ${(now[1] * 100).toFixed(2)}% now, ${(chunks[1] * 100).toFixed(2)}% in chunks`);
    assert.ok(before[1] > 0.05, `${kind}: the old mask would show it (${before[1]})`); assert.ok(now[1] < 0.002, `${kind}: ${now[1]}`); assert.ok(chunks[1] < 0.002, `${kind}, in chunks: ${chunks[1]}`);
  }
});
