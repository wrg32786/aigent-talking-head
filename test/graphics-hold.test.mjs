// A scene's hold is true or false: it ends on its last frame or not. Edits saved before that rule wrote a number from 0.5 to 6 (the titles' range),
// so those still load; any other number (hold: 100, hold: 0) is refused, since a scene has no seconds to hold for.
// No Chrome, no keys, no network. Run: node --test test/graphics-hold.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const WE = createRequire(import.meta.url)('../kit/word-edits.cjs');
const errs = (kind, e) => WE.validate({ [kind]: [{ say: 'survived', ...e }] }).errs.join();
const scene = hold => errs('graphics', { graphic: 'drifting-light', ...(hold === undefined ? {} : { hold }) });

test('a scene takes hold: true or false, or no hold', () => {
  for (const h of [true, false, undefined]) assert.equal(scene(h), '', `hold: ${h}`);
});

test('a scene saved with a number in the old range still loads', () => {
  for (const h of [0.5, 1, 6]) assert.equal(scene(h), '', `hold: ${h}`);
});

test('a scene refuses a number outside the old range, and anything else', () => {
  for (const h of [100, 0, -1, 6.5, 'yes', null]) assert.match(scene(h), /hold is true or false/, `hold: ${JSON.stringify(h)}`);
});

test('a title still holds for a number of seconds', () => {
  assert.equal(errs('titles', { hold: 2 }), '');
  assert.match(errs('titles', { hold: true }), /hold is a number from 0.5 to 6/);
});
