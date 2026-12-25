// The fast cutout and the head-over-box layout (2026-12-03):
// - "fast" is the default person mask: birefnet-lite on every 7th frame, optical flow between (kit/mask.py PROFILES);
//   "best" is birefnet-portrait on every frame. Both are names --mask, MASK_MODEL and cut.json "maskModel" accept.
// - the memory check sizes the default by the lite weights, and "best" by the portrait weights
// - "frameStyle": "box" on a framed insert (kit/split.cjs): your picture in a square box with a blue outline and eight
//   handles, the cut-out person over all of it so the head spills past the box edge, nothing drawn on the person
// - with ffmpeg: a render where the head covers the outline, the outline and a handle are drawn, the room outside the
//   box is the backdrop
// - with the effects venv and the lite weights: a real fast mask runs BiRefNet on the keyframes only
import { left } from './fixtures/tools.cjs';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const SPL = require('../kit/split.cjs'), R = require('../kit/rules.cjs'), MC = require('../kit/memcheck.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok   ' + name); };
const hasFf = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

t('fast and best are mask names; fast is the default; the rest still work', () => {
  assert.strictEqual(R.maskSpec({ mask: 'mask.mkv', maskModel: 'fast' }).model, 'fast');
  assert.strictEqual(R.maskSpec({ mask: 'mask.mkv', maskModel: 'BEST' }).model, 'best');
  assert.strictEqual(R.maskSpec({ mask: 'mask.mkv', maskModel: 'birefnet' }).model, 'birefnet-portrait');
  assert.strictEqual(R.maskSpec({ mask: 'mask.mkv', maskModel: 'Video' }).model, 'video');
  assert.strictEqual(R.maskSpec({ mask: 'mask.mkv' }).model, null, 'nothing set: kit/mask.py picks (best on the cloud GPU, fast on a CPU)');
  assert.throws(() => R.maskSpec({ mask: 'mask.mkv', maskModel: 'rvm' }), /fast, best/);
  const py = readFileSync(join(ROOT, 'kit', 'mask.py'), 'utf8');
  assert.match(py, /DEFAULT_MODEL = CLOUD\.default_quality\(CLOUD_ON\)/, 'the default is chosen by whether the job runs on the cloud GPU');
  assert.match(py, /"fast": \("birefnet-lite", 7\)/, 'fast: lite on every 7th frame');
  assert.match(py, /"best": \("birefnet-portrait", 1\)/, 'best: portrait on every frame');
  assert.match(py, /"video": \(CLOUD\.VIDEO, 1\)/, 'video: every frame, from the cloud track');
});

// best is the default on the cloud GPU, fast on a CPU; a name always wins (2026-12-07, after "are we using the highest BiRefNet now we rent a GPU?")
t('with the cloud GPU on, nothing named means best; on a CPU it is fast; a name or maskModel always wins', () => {
  const CLOUD = require('../kit/cloud/index.cjs'), was = CLOUD.status, oc = process.env.STUDIO_CLOUD;
  try {
    process.env.STUDIO_CLOUD = 'off'; MC.forget();
    assert.strictEqual(MC.defaultModel(), 'fast'); assert.strictEqual(MC.check().model, 'fast'); assert.strictEqual(MC.preflight().model, 'fast');
    process.env.STUDIO_CLOUD = 'modal'; CLOUD.status = () => ({ on: true }); MC.forget();
    assert.strictEqual(MC.defaultModel(), 'best'); assert.strictEqual(MC.check().model, 'best'); assert.strictEqual(MC.preflight().model, 'best');
    assert.strictEqual(MC.check('fast').model, 'fast', 'a named fast stays fast on the cloud');
    assert.strictEqual(MC.check('birefnet-lite').model, 'birefnet-lite');
    CLOUD.status = () => ({ on: false }); MC.forget(); assert.strictEqual(MC.defaultModel(), 'fast', 'Modal not set up: fast, here');
  } finally { CLOUD.status = was; if (oc == null) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD = oc; MC.forget(); }
  // kit/mask.py: the default only becomes best for a working cloud; a request, MASK_MODEL or "maskModel" is never replaced; nothing is needed here for it
  const py = readFileSync(join(ROOT, 'kit', 'mask.py'), 'utf8');
  assert.match(py, /if CLOUD_ON and not requested:\s+# the default on the cloud GPU/, 'the default on the cloud needs no rembg or weights on this computer');
  assert.match(py, /getattr\(CLOUD\.prefetch, "failed", False\) and not requested and profile == "best" and not os\.environ\.get\("MASK_CLOUD_RETRIED"\)/, 'a failed cloud call turns only a defaulted best back into fast');
  assert.match(py, /os\.execve\(sys\.executable, \[sys\.executable\] \+ sys\.argv, \{\*\*os\.environ, "STUDIO_CLOUD": "off", "MASK_CLOUD_RETRIED": "1"\}\)/, 'it starts over with the cloud off: the plain fast default and its usual fallbacks');
  assert.match(py, /requested = a\.model or os\.environ\.get\("MASK_MODEL"\) or cut_model/, 'the three ways to ask');
});

t('the memory check sizes fast by the lite weights and best by the portrait weights', () => {
  assert.strictEqual(MC.DEFAULT_MODEL, 'fast');
  assert.strictEqual(MC.needGB('fast', 'cpu'), MC.needGB('birefnet-lite', 'cpu'));
  assert.strictEqual(MC.needGB('best', 'cpu'), MC.needGB('birefnet-portrait', 'cpu'));
  assert.ok(MC.needGB('fast', 'cpu') < MC.needGB('best', 'cpu'));
  const o = process.env.MEMCHECK_FREE_GB, oc = process.env.STUDIO_CLOUD; process.env.MEMCHECK_FREE_GB = '8.2'; process.env.STUDIO_CLOUD = 'off'; MC.forget();
  try { const c = MC.check(); assert.strictEqual(c.model, 'fast'); assert.strictEqual(c.ok, true, '8.2 GB is enough for the fast default'); assert.strictEqual(MC.check('best').ok, false); }
  finally { if (o == null) delete process.env.MEMCHECK_FREE_GB; else process.env.MEMCHECK_FREE_GB = o; if (oc == null) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD = oc; MC.forget(); }
});

t('lap3h: with the cloud on, the best cut-out runs on the cloud GPU and nobody is asked about this computer\'s memory; with it off they are', () => {
  const CLOUD = require('../kit/cloud/index.cjs'), was = CLOUD.status, o = process.env.MEMCHECK_FREE_GB, oc = process.env.STUDIO_CLOUD; process.env.MEMCHECK_FREE_GB = '7.9';
  try {
    process.env.STUDIO_CLOUD = 'modal'; CLOUD.status = () => ({ on: true }); MC.forget(); const c = MC.check('best');
    assert.deepStrictEqual([c.ok, c.provider, c.options.length, c.message], [true, 'cloud', 0, null]); assert.match(c.note, /runs on the cloud GPU, so it does not need this computer's memory \(here it would need about 8\.8 GB, and 7\.9 GB is free/);
    CLOUD.status = () => ({ on: false }); MC.forget(); assert.strictEqual(MC.check('best').ok, false, 'set up wrong: here, and asked');
    process.env.STUDIO_CLOUD = 'off'; CLOUD.status = () => { throw new Error('not asked when the cloud is off'); }; MC.forget(); assert.strictEqual(MC.check('best').provider, 'cpu');
  } finally { CLOUD.status = was; if (o == null) delete process.env.MEMCHECK_FREE_GB; else process.env.MEMCHECK_FREE_GB = o; if (oc == null) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD = oc; MC.forget(); }
});

t('head over box: square box, full-frame person band, head above the box edge, inside it without the mask', () => {
  const g = SPL.layout({ place: 'frame', frameStyle: 'box' }, { crown: 300, cx: 540 });
  assert.ok(g.box); assert.strictEqual(g.card.r, 0, 'a square box');
  assert.deepStrictEqual(g.card, { ...SPL.BOX.card });
  assert.deepStrictEqual(g.band, { y0: g.panel.y + g.panel.h, y1: 1920 }, 'the person is drawn from under the b-roll card down, so hands spill too');
  assert.ok(g.dx <= g.card.x && g.dx + g.sw >= g.card.x + g.card.w, 'your picture covers the box from side to side');
  assert.ok(g.dy + 300 * g.s < g.card.y, 'the head rises above the box');
  assert.ok(g.dx <= g.card.x && g.dx + g.sw >= g.card.x + g.card.w && g.dy <= g.card.y && g.dy + g.sh >= 1920, 'your picture fills the box');
  assert.ok(SPL.BOX.capY > g.panel.y + g.panel.h && SPL.BOX.capY < g.dy + 300 * g.s, 'captions sit between the card and the head');
  for (const frame of [{ y0: 285, h: 1350 }, { y0: 420, h: 1080 }]) {
    const f = SPL.layout({ place: 'frame', frameStyle: 'box' }, { crown: frame.y0 + 200, cx: 540 }, { frame });
    const head = f.dy + (frame.y0 + 200) * f.s;
    assert.ok(f.capY < head - 40, `${frame.h}: captions at ${f.capY} stay above the head at ${head}`);
    assert.ok(head < f.card.y && f.card.y + f.card.h <= frame.y0 + frame.h, `${frame.h}: the head breaks out, the box stays in the frame`);
  }
  const off = SPL.layout({ place: 'frame', frameStyle: 'box' }, { crown: 300, cx: 540 }, { mask: false });
  assert.strictEqual(off.band, null); assert.ok(off.dy + 300 * off.s > off.card.y, 'no mask: the head stays inside the box');
  const plain = SPL.layout({ place: 'frame' }, { crown: 300, cx: 540 });
  assert.ok(!plain.box && plain.card.r > 0, 'the framed cards are unchanged');
  const ex = SPL.chromeGeq(g);
  assert.strictEqual((ex.match(/max\(abs\(X-[\d.]+\),abs\(Y-[\d.]+\)\)/g) || []).length / 4, 8, 'eight handles');
  assert.ok(ex !== SPL.chromeGeq(plain));
});

if (hasFf) t('a head-over-box render: the head covers the outline, the outline and handles are drawn, the room stays out', () => {
  const b = mkdtempSync(join(tmpdir(), 'box-'));
  try {
    const ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'pipe' }), enc = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
    ff(['-f', 'lavfi', '-i', 'color=c=0xc04040:s=1080x1920:r=24:d=3', '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-shortest', ...enc, join(b, 'base.mp4')]);
    // the person: a column from 400 to 680, from row 200 down
    // a shoulder at the far left of the picture (rows 1000 to 1150), and a hand raised beside the head (rows 250 to 400)
    ff(['-f', 'lavfi', '-i', 'color=c=black:s=1080x1920:r=24:d=3,drawbox=x=400:y=200:w=280:h=1720:c=white:t=fill,drawbox=x=0:y=1000:w=60:h=150:c=white:t=fill,drawbox=x=700:y=250:w=60:h=150:c=white:t=fill,format=gray', '-c:v', 'ffv1', join(b, 'mask.mkv')]);
    ff(['-f', 'lavfi', '-i', 'color=c=0x30a050:s=1280x1000:r=24:d=3', ...enc, join(b, 'card.mp4')]);
    writeFileSync(join(b, 'facezone.json'), JSON.stringify({ fps: 8, zones: Array(24).fill([380, 420, 700, 800, 200]) }));
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'base.mp4', in: 0, out: 3 }], tail: 0, mask: 'mask.mkv',
      inserts: [{ file: 'card.mp4', at: 0.5, dur: 2, place: 'frame', frameStyle: 'box' }] }));
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: b, env: { ...process.env, NOBED: '1', NOSFX: '1', MASK_WARNED: '1' }, stdio: 'pipe' });
    const px = (x, y) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', '1.5', '-i', join(b, 'out.mp4'), '-frames:v', '1', '-vf', `format=rgb24,crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])].slice(0, 3);
    const g = SPL.layout({ place: 'frame', frameStyle: 'box' }, { crown: 200, cx: 540 }), c = g.card;
    const near = (p, q, tol = 40) => p.every((v, i) => Math.abs(v - q[i]) <= tol);
    // the picture is graded on the way in, so the person's colour is read inside the box
    const person = px(c.x + 60, c.y + 200), blue = [0x3d, 0x8b, 0xff];
    assert.ok(person[0] > person[1] + 50 && person[0] > person[2] + 50, 'the room inside the box is your (red) picture: ' + person);
    const mid = Math.round(g.dx + 540 * g.s);
    assert.ok(near(px(mid, c.y - 40), person), 'the head rises above the box: ' + px(mid, c.y - 40));
    assert.ok(near(px(mid, c.y - 1), person), 'and covers the outline: ' + px(mid, c.y - 1));
    assert.ok(near(px(c.x + 200, c.y - 1), blue, 60), 'the outline: ' + px(c.x + 200, c.y - 1));
    const h = px(c.x - 1, c.y + Math.round(c.h / 2) - 1); assert.ok(h.every(v => v > 200), 'a white handle on the side: ' + h);
    const hy = Math.round(g.dy + 1075 * g.s), hx = Math.round((g.dx + c.x) / 2) - 1;
    const sh = px(hx, hy); assert.ok(sh.every(v => v > 200), 'a shoulder cut by the picture edge does not spill past the box side: ' + sh);
    const ry = Math.round(g.dy + 320 * g.s), rx = Math.round(g.dx + 730 * g.s);
    assert.ok(ry < c.y && near(px(rx, ry), person), 'a hand raised over the top edge spills: ' + px(rx, ry));
    const bg = px(c.x + 60, c.y - 60); assert.ok(bg.every(v => v > 200), 'outside the box, beside the head, is the backdrop: ' + bg);
    const card = px(540, g.panel.y + 300); assert.ok(card[1] > card[0] + 40 && card[1] > card[2] + 40, 'the b-roll card up top: ' + card);
  } finally { rmSync(b, { recursive: true, force: true }); }
}); else console.log('skip a head-over-box render (needs ffmpeg)');

// a real fast mask: only with the effects venv, the lite weights (CI has neither; it takes about a minute on a CPU) and the memory it needs: on a
// full computer the system kills it, or something else
const PY = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const rembg = existsSync(PY) && spawnSync(PY, ['-c', 'import rembg, onnxruntime'], { cwd: ROOT }).status === 0;
const lite = !process.env.CI && rembg && spawnSync(PY, ['-c', 'import sys; sys.path.insert(0, "kit"); import mask_refine as R; sys.exit(0 if R.cached_weights("birefnet-lite") and R.avail_gb() > R.matte_need_gb("birefnet-lite") else 1)'], { cwd: ROOT }).status === 0;
if (!hasFf || !rembg) left('a real fast mask needs ffmpeg, and rembg with onnxruntime in effects/.venv (npm run effects:setup)');
else if (lite) t('a fast mask runs BiRefNet on the keyframes and fills the rest with flow', () => {
  const b = mkdtempSync(join(tmpdir(), 'fastmask-'));
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "color=c=0x808080:s=1080x1920:r=24:d=1[bg];color=c=0x203040:s=420x1100:r=24:d=1[box];[bg][box]overlay=x='300+96*t':y=500", '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(b, 'clip.mp4')]);
    execFileSync(PY, [join(ROOT, 'kit', 'mask.py'), 'clip.mp4', 'mask.mkv', '--model', 'fast', '--windows', '0-1', '--cache', '', '--no-download'], { cwd: b, stdio: 'pipe', env: { ...process.env, MASK_KEY_EVERY: '', MASK_FORCE: '1' } });
    const m = JSON.parse(readFileSync(join(b, 'mask.json'), 'utf8'));
    assert.strictEqual(m.quality, 'fast'); assert.strictEqual(m.key_every, 7); assert.strictEqual(m.model, 'birefnet-lite');
    assert.ok(m.birefnet_frames + m.flow_frames >= 20, 'every frame in the window was masked');
    assert.ok(m.birefnet_frames < m.masked_frames / 2, `BiRefNet ran on ${m.birefnet_frames} of ${m.masked_frames} frames`);
  } finally { rmSync(b, { recursive: true, force: true }); }
}); else console.log('skip a real fast mask (needs the birefnet-lite weights and the memory for them; off in CI)');
// the keyframe logic itself (kit/mask.py flush) with BiRefNet stubbed: a hard cut, the one-pass cap, no ghost
// (tests/test_fast_mask.py; needs a Python with numpy and OpenCV: the effects venv, or PYTHON)
const pyCv = [PY, process.env.PYTHON].filter(Boolean).find(p => spawnSync(p, ['-c', 'import numpy, cv2'], { stdio: 'ignore' }).status === 0);
if (hasFf && pyCv) t('fast keyframes with a stubbed BiRefNet: keys every 7th frame, one extra pass per gap at most, no ghost after a cut', () => {
  const r = spawnSync(pyCv, [join(ROOT, 'tests', 'test_fast_mask.py')], { cwd: ROOT, encoding: 'utf8', timeout: 300e3 });
  assert.strictEqual(r.status, 0, String(r.stderr).split('\n').slice(-15).join('\n')); if (/skipped=\d/.test(r.stderr)) left('no ffmpeg for tests/test_fast_mask.py');
}); else console.log('skip the stubbed keyframe test (needs ffmpeg and a Python with numpy and OpenCV)');
console.log(`\n${n} fast cutout tests passed`);
