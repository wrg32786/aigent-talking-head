// A music drop shakes the picture only while someone is talking: a drop in the tail (the held last frame) or under the end
// card is on a still picture and gets no shake (take 2, 12-12: a drop shake landed on the still end card at 28.2 s).
// kit/beats.cjs planDropShakes and applySync. Run: node --test test/drop-shake-still.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const B = createRequire(import.meta.url)('../kit/beats.cjs');
// take 2's shape: speech ends at 26.34 s, then a 2.955 s tail; the end card runs 25.795 to 29.295 s
const cut = { segs: [{ file: 'a.mp4', in: 0, out: 13 }, { file: 'a.mp4', in: 14, out: 27.34 }], tail: 2.955 };
const card = { mode: 39, scene: 'ref-skool-join-end-card', endCard: true, start: 25.795, end: 29.295, x: 0, y: 0, w: 1, h: 1 };
const grid = { beats: [], onsets: [], drops: [{ time: 5, intensity: 0.96 }, { time: 26, intensity: 0.95 }, { time: 28.24, intensity: 0.95 }, { time: 29.23, intensity: 0.92 }] };

test('drops in the tail or under the end card get no shake; a drop over speech still does', () => {
  const at = B.planDropShakes(cut, grid, { captions: { flips: [card] } }).map(s => s.t);
  assert.deepEqual(at, [5], JSON.stringify(at));
  assert.deepEqual(B.planDropShakes(cut, grid).map(s => s.t), [5, 26], 'with no end card, only the tail is skipped');
});

test('applySync passes the captions on, so the end card is known when the shakes are planned', () => {
  const r = B.applySync(cut, { flips: [card] }, grid);
  assert.deepEqual((r.cut.dropHits || []).map(h => h[0]), [5]);
});
