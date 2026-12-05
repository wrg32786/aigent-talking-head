// motion-match: easing, the recipe timeline, the PNG writer. No ffmpeg. Run: node --test test/motion-match-modules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync, crc32 } from 'node:zlib';
import { fit, compareSeries, EASINGS } from '../kit/motion-match/easing.mjs';
import { fromFrames, validate, summary, fillRecipe, fillFromFiles } from '../kit/motion-match/timeline.mjs';
import { raster, drawText, fillRect, blit, encodePng } from '../kit/motion-match/png.mjs';

const sample = (fn, dur, step = 20, total = dur + 100) => { const s = []; for (let t = 0; t <= total; t += step) s.push([t, fn(Math.min(1, t / dur))]); return s; };

test('easing: it names the easing it was given, and its length', () => {
  const e = fit(sample(EASINGS.easeOutExpo, 600)); assert.equal(e.bestFits[0].name, 'easeOutExpo'); assert.equal(e.family, 'ease-out'); assert.ok(Math.abs(e.bestFits[0].durationMs - 600) <= 40);
  const l = fit(sample(EASINGS.linear, 500)); assert.equal(l.family, 'linear'); assert.match(l.verdict, /good fit/);
  const io = fit(sample(EASINGS.easeInOutCubic, 500)); assert.equal(io.family, 'ease-in-out');
  const i = fit(sample(EASINGS.easeInCubic, 500)); assert.equal(i.family, 'ease-in');
});
test('easing: delay, overshoot and a spring are found; flat and short series are said so', () => {
  const late = [[0, 0], [20, 0], [40, 0], [60, 0], ...sample(EASINGS.easeOutCubic, 300).map(([t, v]) => [t + 100, v])]; assert.ok(fit(late).delayMs >= 60 && fit(late).delayMs <= 140);
  const back = fit(sample(EASINGS.easeOutBack, 500)); assert.equal(back.family, 'spring'); assert.ok(back.overshootPct > 5); assert.match(back.verdict, /spring/);
  assert.equal(fit([[0, 1], [10, 1], [20, 1], [30, 1]]).family, 'none'); assert.equal(fit([[0, 0], [1, 1]]), null);
  assert.equal(fit(sample(EASINGS.linear, 400).map(([t, v]) => [t, 1 - v])).change, -1, 'a fall is a fit too (the exit of a word)');
});
test('easing: two series are compared at the same time since their trigger', () => {
  const a = sample(EASINGS.easeOutExpo, 500), same = compareSeries(a, a); assert.equal(same.maxAbsDiff, 0); assert.equal(same.sameFamily, true);
  const other = compareSeries(a, sample(EASINGS.linear, 500)); assert.ok(other.maxAbsDiff > 0.2); assert.equal(other.sameFamily, false);
});

const FPS = 25, BOX = [25, 40, 50, 10];
const F = { fps: FPS, frames: 60, texts: [{ f0: 10, f1: 40, box: BOX, size: 'big', color: '#ffffff', place: 'on the chest' }, { f0: 14, f1: 40, box: [25, 55, 50, 6], size: 'medium', color: '#cccccc', place: 'below' }] };
function decoded(n = 60, { at = 8, out = 40, ramp = 4 } = {}) { // the first word ramps in at `at` and out at `out`
  const w = 40, h = 72, frames = [];
  for (let i = 0; i < n; i++) { const f = new Uint8Array(w * h); let lvl = i >= at ? Math.min(255, ((i - at + 1) / ramp) * 255) : 0; if (i >= out) lvl = Math.max(0, 255 - ((i - out + 1) / ramp) * 255); for (let y = 29; y < 35; y++) for (let x = 11; x < 29; x++) f[y * w + x] = Math.round(lvl); frames.push(f); }
  return { w, h, fps: FPS, n, frames };
}
test('timeline: from frames.json alone, every move has a start and nothing is invented', () => {
  const rows = fromFrames(F); assert.equal(rows.length, 4); assert.deepEqual(validate(rows), []);
  assert.ok(rows.every(r => r.source === 'frames_log' && r.duration_ms === null && r.easing === null)); assert.deepEqual(summary(rows), { rows: 4, fitted: 0, startOnly: 4 });
  const first = rows.find(r => r.id === 't0.in'); assert.equal(first.start_ms, 400); assert.equal(first.role, 'hero'); assert.equal(rows.find(r => r.id === 't1.in').role, 'support');
  assert.equal(rows.find(r => r.id === 't1.in').stagger_ms, 160, 'the second word comes in 160 ms after the first, a build');
  assert.deepEqual(rows.map(r => r.start_ms), [...rows.map(r => r.start_ms)].sort((a, b) => a - b), 'in time order');
});
test('timeline: with the video frames the moves are measured and fitted', () => {
  const rows = fromFrames(F, { decoded: decoded() }), inn = rows.find(r => r.id === 't0.in'), out = rows.find(r => r.id === 't0.out');
  assert.equal(inn.source, 'easing_fit'); assert.ok(inn.duration_ms > 0 && typeof inn.easing === 'string'); assert.ok(inn.start_ms >= 250 && inn.start_ms <= 400, 'it starts at frame 8 (320 ms) or so, got ' + inn.start_ms);
  assert.equal(out.source, 'easing_fit'); assert.equal(out.from, 1); assert.equal(out.to, 0); assert.ok(out.start_ms >= 1500 && out.start_ms <= 1700, 'the exit starts at frame 40 (1600 ms) or so, got ' + out.start_ms);
  assert.deepEqual(validate(rows), []); assert.ok(summary(rows).fitted >= 2);
});
test('timeline: a "?" or a half-filled fitted row is not a valid timeline', () => {
  const ok = { id: 'a.in', element: 'a', property: 'ink', trigger: 'in', start_ms: 100, duration_ms: 200, easing: 'linear', source: 'easing_fit' };
  assert.deepEqual(validate([ok]), []); assert.equal(validate('x').length, 1);
  assert.match(validate([{ ...ok, easing: '?' }]).join(), /is "\?"/); assert.match(validate([{ ...ok, easing: null }]).join(), /fitted row needs/);
  assert.match(validate([{ ...ok, start_ms: 'soon' }]).join(), /start_ms/); assert.match(validate([{ ...ok, trigger: 'sideways' }]).join(), /trigger/); assert.match(validate([{ ...ok, source: 'guess' }]).join(), /source/);
  assert.deepEqual(validate([{ ...ok, source: 'frames_log', duration_ms: null, easing: null }]), [], 'a start-only row may have no duration');
});
test('timeline: a recipe gets the key and a note, and the files path writes it with path.join', () => {
  const rows = fromFrames(F), r = fillRecipe({ schema: 1, id: 'a/b', confidence: { level: 'measured' } }, rows);
  assert.equal(r.motion_timeline.length, 4); assert.equal(r.confidence.level, 'measured'); assert.match(r.confidence.motion_timeline, /start times only/); assert.equal(r.id, 'a/b');
  const dir = mkdtempSync(join(tmpdir(), 'mm-timeline-')); try {
    writeFileSync(join(dir, 'frames.json'), JSON.stringify(F)); writeFileSync(join(dir, 'x.recipe.json'), JSON.stringify({ schema: 1, id: 'a/b' }));
    const o = fillFromFiles({ frames: join(dir, 'frames.json'), recipe: join(dir, 'x.recipe.json') }); assert.deepEqual(o.errors, []); assert.equal(o.written, join(dir, 'x.recipe.json'));
    assert.equal(JSON.parse(readFileSync(join(dir, 'x.recipe.json'), 'utf8')).motion_timeline.length, 4);
    const only = fillFromFiles({ frames: join(dir, 'frames.json'), out: join(dir, 'rows.json') }); assert.equal(JSON.parse(readFileSync(only.written, 'utf8')).length, 4);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('png: a valid file, right size, every chunk checksum right, text and boxes land on the pixels', () => {
  const img = raster(30, 12, [10, 20, 30]); drawText(img, 1, 1, 'A1', [255, 255, 255], 1); fillRect(img, 20, 2, 5, 5, [255, 0, 0]); blit(img, raster(2, 2, [0, 255, 0]), 28, 10);
  const png = encodePng(img); assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let p = 8, idat = null, dims = null; while (p < png.length) { const len = png.readUInt32BE(p), type = png.toString('ascii', p + 4, p + 8), body = png.subarray(p + 8, p + 8 + len); if (typeof crc32 === 'function') assert.equal(png.readUInt32BE(p + 8 + len), crc32(png.subarray(p + 4, p + 8 + len)), type + ' crc'); if (type === 'IHDR') dims = [body.readUInt32BE(0), body.readUInt32BE(4), body[8], body[9]]; if (type === 'IDAT') idat = body; p += 12 + len; }
  assert.deepEqual(dims, [30, 12, 8, 2]); const raw = inflateSync(idat); assert.equal(raw.length, (30 * 3 + 1) * 12);
  const px = (x, y) => [...raw.subarray(y * 91 + 1 + x * 3, y * 91 + 1 + x * 3 + 3)];
  assert.deepEqual(px(22, 4), [255, 0, 0]); assert.deepEqual(px(29, 11), [0, 255, 0]); assert.deepEqual(px(0, 0), [10, 20, 30]); assert.deepEqual(px(3, 1), [255, 255, 255], 'the top bar of the A is white');
});
