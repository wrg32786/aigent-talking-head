// The torn-paper cut (kit/torn-paper.cjs, wired as 'torn-paper' in kit/xfx.cjs): the old shot tears away from the top down along one fibrous edge made
// once, after the method of HyperFrames' torn-paper-rip (heygen-com/hyperframes, Apache-2.0; the maths is ours). The old tear was a few fixed waves with a
// hard white band and read as a glitch. Here: the same edge every time and on every frame, all of the old shot at the start, all of the new at the end,
// a slow give then a fast pull, and in the middle the old shot, a paper core and the new shot together.
// Run: node tests/torn-paper.test.mjs   (part of npm run check; the render part needs ffmpeg and is skipped without it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), TP = require('../kit/torn-paper.cjs'), XF = require('../kit/xfx.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const us = Array.from({ length: 97 }, (_, i) => i / 96);

t('the edge is made once: the same expression every time, from a fixed seed, and xfx.cjs hands out this one', () => {
  assert.strictEqual(TP.expr(), TP.expr()); assert.strictEqual(TP.SEED, 0x7a9e11cf);
  assert.strictEqual(XF.CUSTOM['torn-paper'](), TP.expr());
  assert.strictEqual(XF.CUSTOM['torn-paper']({ paper: '#112233' }), TP.expr({ paper: '#112233' }));
  assert.notStrictEqual(XF.CUSTOM['torn-paper']({ paper: '#112233' }), TP.expr(), 'the look\'s paper reaches the tear');
  assert.ok(!/\b(st|ld)\(/.test(TP.expr()), 'no st()/ld(): xfade evaluates the expression afresh for every pixel');
  assert.deepStrictEqual(us.map(u => TP.edge(u, 0.5)), us.map(u => TP.edge(u, 0.5)));
});

t('all the old shot at the start, all the new at the end; the edge only ever moves down, slow then fast', () => {
  const far = TP.LIMITS.core[1] / TP.LIMITS.frame + TP.LIMITS.shadow;
  for (const u of us) { assert.ok(TP.edge(u, 0) < -0.05, `u ${u}: the edge starts above the frame`); assert.ok(1 - TP.edge(u, 1) < -far, `u ${u}: the edge, its core and shadow end below the frame`); }
  for (const u of [0, 0.31, 0.77]) for (let k = 1; k <= 100; k++) assert.ok(TP.edge(u, k / 100) >= TP.edge(u, (k - 1) / 100), `u ${u} q ${k}`);
  assert.ok(TP.travel(TP.LIMITS.give) - TP.travel(0) < 0.15, 'the first fifth of the time gives only a little');
  assert.strictEqual(TP.travel(0), 0); assert.ok(Math.abs(TP.travel(1) - 1) < 1e-9);
});

t('the edge is torn, not a clean wave: it wanders across the frame and every slice of it has its own fibre and core', () => {
  const e = us.map(u => TP.edge(u, 0.5)), span = Math.max(...e) - Math.min(...e);
  assert.ok(span > 0.03 && span < 0.12, `the edge wanders ${span}`);
  const d = us.map(TP.depth); assert.ok(Math.min(...d) >= TP.LIMITS.core[0] / TP.LIMITS.frame - 1e-9 && Math.max(...d) <= TP.LIMITS.core[1] / TP.LIMITS.frame + 1e-9);
  assert.ok(new Set(d.map(x => x.toFixed(5))).size > 40, 'the paper core changes along the edge');
});

const ff = spawnSync('ffmpeg', ['-version']).status === 0;
if (!ff) console.log('skip the render: no ffmpeg');
else t('rendered with ffmpeg: the same frames twice; the first frame the old shot, the last the new, the middle the old, the paper and the new', () => {
  const W = 270, H = 480, args = ['-v', 'error', '-f', 'lavfi', '-i', `color=c=red:s=${W}x${H}:d=1.5:r=12`, '-f', 'lavfi', '-i', `color=c=blue:s=${W}x${H}:d=1.5:r=12`,
    '-filter_complex', `[0][1]xfade=transition=custom:duration=1:offset=0.25:expr='${TP.expr()}',format=gray`, '-f', 'rawvideo', '-'];
  const a = execFileSync('ffmpeg', args, { maxBuffer: 1 << 26 }), b = execFileSync('ffmpeg', args, { maxBuffer: 1 << 26 });
  assert.ok(a.equals(b), 'the same frames on a second render');
  const frames = []; for (let o = 0; o + W * H <= a.length; o += W * H) frames.push(a.subarray(o, o + W * H));
  const red = frames[0][0], blue = frames[frames.length - 1][0], near = (v, c) => Math.abs(v - c) < 6;
  assert.ok(Math.abs(red - blue) > 15, `red ${red} and blue ${blue} differ in gray`);
  // a frame where the tear has passed the top and not yet the bottom
  const mid = frames.find(f => near(f[W / 2], blue) && near(f[(H - 1) * W + W / 2], red)), has = c => mid.some(v => near(v, c));
  assert.ok(mid, 'a frame half torn');
  assert.ok(has(red) && has(blue), 'the middle shows the old shot and the new');
  assert.ok(mid.some(v => v > 200), 'and the paper core between them');
  // top rows are the new shot, bottom rows the old: the tear runs top down
  assert.ok(near(mid[W / 2], blue) && near(mid[(H - 1) * W + W / 2], red));
});
console.log(`${n} torn-paper tests passed`);
