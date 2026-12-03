// The side by side (kit/motion/render.mjs compare): full-frame beats show the full frame, not the panel's backdrop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapsOf } from '../kit/motion/render.mjs';
test('gaps between the panel inserts are the full-frame beats', () => {
  assert.deepEqual(gapsOf([{ at: 0, dur: 42.48 }, { at: 43.53, dur: 4.93 }], 48.46), [[42.48, 43.53]]);
  assert.deepEqual(gapsOf([{ at: 43.53, dur: 4.93 }, { at: 0, dur: 42.48 }], null), [[42.48, 43.53]]);
  assert.deepEqual(gapsOf([{ at: 1, dur: 2 }], 5), [[0, 1], [3, 5]]);
  assert.deepEqual(gapsOf([], 5), []);
});
