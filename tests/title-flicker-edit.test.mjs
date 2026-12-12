// A title from set_word_edits takes flicker: true (kit/word-edits.cjs), and the renderer's rule stays the one place that decides: only the
// first and the last title of the video flicker (kit/rules.cjs resolveTitles). A draft from a reference turns the job's flicker off
// (kit/look.cjs keep: titleFlicker false); the title's own flicker still wins. Pheme 12-11, board row 975f27bf item 13: Will wants ad take
// 1's first and last big words to flicker, and Studio had no way to switch it on.
// Run: node --test tests/title-flicker-edit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import WE from '../kit/word-edits.cjs';
import R from '../kit/rules.cjs';

const words = 'nobody told you this works when you never asked anyone'.split(' ').map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.3 }));
const edits = (...titles) => ({ ...WE.EMPTY(), titles });
const drafted = e => { const caps = { flips: [], titleEntrance: 'none', titleFlicker: false }; WE.applyCaptions(caps, WE.validate(e).edits, words); return R.resolveTitles(caps, { segs: [] }); };

test('flicker is a title field: true or false, and nothing else', () => {
  assert.deepEqual(WE.validate(edits({ say: 'nobody', flicker: true })).errs, []);
  assert.deepEqual(WE.validate(edits({ say: 'nobody', flicker: false })).errs, []);
  assert.match(WE.validate(edits({ say: 'nobody', flicker: 'yes' })).errs.join(' '), /titles\[0\]: flicker is true or false/);
  assert.match(WE.validate({ ...WE.EMPTY(), graphics: [{ say: 'nobody', graphic: 'app-label', flicker: true }] }).errs.join(' '), /unknown key "flicker"/, 'on a title only');
});

test('the first and the last title flicker when asked, over a reference look that turned the job\'s flicker off', () => {
  const t = drafted(edits({ say: 'nobody', flicker: true }, { say: 'works', flicker: true }, { say: 'anyone', flicker: true }));
  assert.deepEqual(t.map(x => x.flicker), [true, false, true], 'a title in the middle never flickers: the renderer\'s rule');
});

test('without it nothing changes: the job\'s setting decides', () => {
  assert.deepEqual(drafted(edits({ say: 'nobody' }, { say: 'anyone' })).map(x => x.flicker), [false, false]);
  assert.deepEqual(drafted(edits({ say: 'nobody', flicker: true }, { say: 'anyone' })).map(x => x.flicker), [true, false], 'one title asked, one not');
});

// Pheme 12-11, take 1 final: every title was a pile build (an authored plan), and "flicker": true on the first and the last drew nothing.
// The rule left free builds (cluster, arc, pile, ring, card) out of the flicker; that is the default, and a title asked for wins over it
test('a title asked to flicker does even as a free build; a free build not asked keeps the default, off', () => {
  const T = R.TITLE_MODE, flip = (start, text, o = {}) => ({ start, end: start + 1, mode: T, text, build: 'pile', ...o });
  const caps = { authoredPlan: true, flips: [flip(0.2, 'If you run a', { flicker: true }), flip(3, 'side of AI'), flip(26.75, 'never knew existed', { flicker: true })] };
  assert.deepEqual(R.resolveTitles(caps, { segs: [] }).map(x => x.flicker), [true, false, true]);
  assert.deepEqual(R.resolveTitles({ ...caps, flips: caps.flips.map(({ flicker, ...f }) => f), authoredPlan: false }, { segs: [] }).map(x => x.flicker), [false, false, false], 'free builds by default: no flicker');
});
