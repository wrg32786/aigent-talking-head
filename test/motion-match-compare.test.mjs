// motion-match/compare: timing of the text, on the text's own box, in both directions of the auto-align offset (reanimate issue #9).
// Synthetic gray frames, no ffmpeg. Run: node --test test/motion-match-compare.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRegions, activity, runsOf, regionsFromFrames, LIMITS } from '../kit/motion-match/compare.mjs';

const W = 40, H = 72, FPS = 25, BOX = [25, 40, 50, 10]; // a word box, in percent of the frame
// a clip n frames long: the word ramps up over `ramp` frames from `at`, and ramps down from `out`. `noise` moves a block elsewhere
function clip(n, { at = null, out = null, ramp = 4, noise = false, shift = 0 } = {}) {
  const frames = [];
  for (let i = 0; i < n; i++) {
    const f = new Uint8Array(W * H), t = i - shift; let lvl = 0;
    if (at !== null && t >= at) lvl = Math.min(255, ((t - at + 1) / ramp) * 255);
    if (out !== null && t >= out) lvl = Math.max(0, 255 - ((t - out + 1) / ramp) * 255);
    for (let y = 29; y < 35; y++) for (let x = 11; x < 29; x++) f[y * W + x] = Math.round(lvl);
    if (noise) { const bx = (i * 3) % 20; for (let y = 2; y < 12; y++) for (let x = bx; x < bx + 8; x++) f[y * W + x] = 200; }
    frames.push(f);
  }
  return { w: W, h: H, fps: FPS, n, frames };
}
const REGION = [{ id: 't0', label: 'big white text', box: BOX, f0: 10, f1: 42 }];
const run = (cloneOpts, o = {}) => compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: clip(60, { at: 10, out: 40, ...cloneOpts }), regions: REGION, ...o });
const evIn = r => r.regions[0].events.find(e => e.kind === 'in');

test('the same motion passes with no offset and no error', () => {
  const r = run({}); assert.equal(r.ok, true); assert.equal(r.offset, 0); assert.equal(r.measured, 1);
  assert.deepEqual(evIn(r).errorS, { start: 0, end: 0, duration: 0 });
  assert.ok(r.regions[0].events.some(e => e.kind === 'out'), 'the exit is measured too');
});
test('issue 9: a render 3 frames LATE and 3 frames EARLY are the same size of error, with opposite signs', () => {
  const late = run({ shift: 3 }), early = run({ shift: -3 });
  assert.equal(late.offset, 3); assert.equal(early.offset, -3);
  assert.equal(evIn(late).errorS.start, 0.12); assert.equal(evIn(early).errorS.start, -0.12);
  assert.equal(evIn(late).errorS.end, 0.12); assert.equal(evIn(early).errorS.end, -0.12);
  assert.equal(late.ok, false); assert.equal(early.ok, false, 'early must fail like late: 0.12 s is over the 0.08 s limit');
  assert.equal(late.offsetS, 0.12); assert.equal(early.offsetS, -0.12);
});
test('under 80 ms passes on both sides, a hair over fails', () => {
  assert.equal(run({ shift: 2 }).ok, true); assert.equal(run({ shift: -2 }).ok, true); // 0.08 s
  assert.equal(run({ shift: 3 }).ok, false);
});
test('a fixed offset (a known latency) is believed: the error is what is left', () => {
  const r = run({ shift: -3 }, { offset: 0 }); assert.equal(r.offset, 0); assert.equal(evIn(r).errorS.start, -0.12); assert.equal(r.ok, false);
  const k = run({ shift: -3 }, { offset: -3 }); assert.equal(evIn(k).errorS.start, -0.12, 'a fixed offset is still counted in the error');
  assert.equal(run({ shift: -3 }, { align: false }).offset, 0);
});
test('a render with no text there fails, and says there is nothing in the clone', () => {
  const r = compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: clip(60), regions: REGION });
  assert.equal(r.ok, false); assert.equal(evIn(r).clone, null); assert.deepEqual(r.failed, ['t0']);
});
test('it scores the text box, not the whole frame: busy video elsewhere changes nothing', () => {
  const r = compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: clip(60, { at: 10, out: 40, noise: true }), regions: REGION });
  assert.equal(r.ok, true, 'a moving block outside the box is another face, not a miss');
  const px = compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: clip(60, { at: 10, out: 40, noise: true }), regions: REGION, mode: 'pixel' });
  assert.ok(px.frame && px.frame.mismatch > 0, 'pixel mode also reads the whole frame');
});
test('pixel mode fails on a look difference that motion mode lets go', () => {
  const dim = clip(60, { at: 10, out: 40 }); for (const f of dim.frames) for (let i = 0; i < f.length; i++) if (f[i] === 255) f[i] = 200; // the same move in another brightness
  const m = compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: dim, regions: REGION }), p = compareRegions({ ref: clip(60, { at: 10, out: 40 }), clone: dim, regions: REGION, mode: 'pixel' });
  assert.equal(m.ok, true); assert.equal(p.regions[0].mismatch > LIMITS.mismatch, true); assert.equal(p.ok, false);
});
test('a region where nothing moves in the reference is skipped, and nothing measured is null, not a pass', () => {
  const r = compareRegions({ ref: clip(40), clone: clip(40), regions: REGION }); assert.equal(r.ok, null); assert.match(r.regions[0].skipped, /nothing moves/);
});
test('different sizes are refused, a length mismatch is warned about', () => {
  const a = clip(60, { at: 10 }), b = clip(15, { at: 10 }); assert.ok(compareRegions({ ref: a, clone: b, regions: REGION }).warnings.some(w => /frames/.test(w)));
  assert.throws(() => compareRegions({ ref: a, clone: { ...a, w: 20 }, regions: REGION }), /same size/);
});
test('activity and runs: one quiet frame does not split a stretch, two do', () => {
  const act = [0, 0.5, 0.5, 0, 0.5, 0.5, 0, 0, 0.5];
  assert.deepEqual(runsOf(act, 0.1, 0, 8).map(r => [r.start, r.end]), [[1, 5], [8, 8]]);
  const c = clip(12, { at: 3, ramp: 4 }), a = activity(c.frames, W, H, { x0: 10, y0: 28, x1: 30, y1: 36 });
  assert.ok(a[3] > 0.5 && a[1] === 0);
});
test('regions come from frames.json: the biggest texts, in time order, in frames at our rate', () => {
  const F = { fps: 30, texts: [{ f0: 30, f1: 90, box: [10, 10, 60, 8], size: 'big', color: '#ffffff', place: 'above the head' }, { f0: 3, f1: 4, box: [10, 10, 60, 8], size: 'big' }, { f0: 100, f1: 130, box: [5, 5, 10, 2], size: 'small' }, { f0: 0, f1: 20, box: [30, 50, 40, 5], size: 'medium' }] };
  const r = regionsFromFrames(F, 25); assert.deepEqual(r.map(x => x.id), ['t3', 't0']); assert.equal(r[1].f0, 25); assert.equal(r[1].f1, 75);
});
