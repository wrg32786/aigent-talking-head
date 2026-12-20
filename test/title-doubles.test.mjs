// A title and the running captions that show the same words at the same time read twice on screen (found while making a real
// ad: 23 of them in one draft). kit/studio/title-doubles.mjs finds them with kit/word-cover.cjs's own call on which flip shows
// which word, the storyboard puts them on their card, and the new page's card says so (board.js doublesOf) and leaves the
// card out of "Looks good, sign all" (signoff.js).
// Run: node --test test/title-doubles.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as TD from '../kit/studio/title-doubles.mjs';
import { doublesOf } from '../kit/studio/web/src/studio/board.js';
import { signPlan } from '../kit/studio/web/src/studio/signoff.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SAID = [[0, 0.4, 'you'], [0.45, 0.8, 'feel'], [0.85, 1.3, 'behind.'], [1.6, 1.9, 'next'], [2.0, 2.4, 'one']];
// a job with one take, its words, and the flips of a draft
function draft(flips, extra = {}) {
  const job = mkdtempSync(join(tmpdir(), 'title-doubles-')), build = join(job, 'build'); mkdirSync(build);
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }] }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': SAID }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips, ...extra }) + ';\n');
  return { job, build };
}
const caption = (text, start, end, words) => ({ mode: 0, text, start, end, words });
const CAP = caption('you feel behind.', 0, 1.4, SAID.slice(0, 3)), NEXT = caption('next one', 1.5, 2.6, SAID.slice(3));

test('a title the running caption says again at the same time is found, once per title, with its words', () => {
  const { job, build } = draft([CAP, NEXT, { mode: 7, text: 'YOU FEEL BEHIND', start: 0, end: 1.4 }]);
  try {
    assert.deepStrictEqual(TD.doubles(build), [{ start: 0, end: 1.3, title: 'YOU FEEL BEHIND', words: 'you feel behind.' }]);
  } finally { rmSync(job, { recursive: true, force: true }); }
});

test('no double: a title with other words, a title at another time, or no running captions', () => {
  for (const [why, flips, extra] of [
    ['other words', [CAP, NEXT, { mode: 7, text: 'THREE SIGNS', start: 0, end: 1.4 }]],
    ['another time', [CAP, NEXT, { mode: 7, text: 'YOU FEEL BEHIND', start: 2.5, end: 3 }]],
    ['captions off', [CAP, NEXT, { mode: 7, text: 'YOU FEEL BEHIND', start: 0, end: 1.4 }], { runningCaptions: false }],
  ]) {
    const { job, build } = draft(flips, extra);
    try { assert.deepStrictEqual(TD.doubles(build), [], why); } finally { rmSync(job, { recursive: true, force: true }); }
  }
  assert.deepStrictEqual(TD.doubles(join(tmpdir(), 'no-such-build-here')), [], 'a build with no files has none, and does not throw');
});

test('the storyboard puts each double on the card it starts on, and every card gets the list', () => {
  const { job, build } = draft([CAP, NEXT, { mode: 7, text: 'next one', start: 1.5, end: 2.6 }]);
  try {
    const cards = TD.mark(build, [{ n: 1, start: 0, end: 1.5 }, { n: 2, start: 1.5, end: 3 }]);
    assert.deepStrictEqual(cards.map(c => c.doubles.map(d => d.words)), [[], ['next one']]);
  } finally { rmSync(job, { recursive: true, force: true }); }
  // kit/studio/storyboard.mjs calls it on every board, after the frames of each card are known
  assert.match(readFileSync(join(ROOT, 'kit', 'studio', 'storyboard.mjs'), 'utf8'), /import \* as TD from '\.\/title-doubles\.mjs';[\s\S]*\n  TD\.mark\(build, cards\);/);
});

test('the card says it in words, and sign all leaves that card for the person to look at', () => {
  const c = { n: 3, start: 8.5, end: 10, said: 'Sign two,', revision: 'r1', doubles: [{ start: 8.6, end: 9.4, title: 'SIGN TWO', words: 'Sign two,' }] };
  assert.deepStrictEqual(doublesOf(c).map(d => d.text), ['A title and the captions both show \u201cSign two,\u201d at 0:08.6.'], 'the same words in other case or punctuation name no title');
  assert.match(doublesOf({ doubles: [{ start: 1, title: 'GROW FASTER', words: 'grow' }] })[0].text, /\(title: \u201cGROW FASTER\u201d\)/);
  assert.deepStrictEqual(doublesOf({ n: 1 }), []);
  const b = { ready: true, cards: [c, { n: 4, start: 10, end: 12, revision: 'r1', doubles: [] }], signoff: { text: [] } };
  assert.deepStrictEqual(signPlan(b), { sign: [{ n: 4, revision: 'r1' }], skip: [{ n: 3, why: 'a title and the captions show the same words' }], ready: [] });
});
