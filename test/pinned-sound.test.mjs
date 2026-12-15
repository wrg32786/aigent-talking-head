// A sound pinned to a moment plays at that moment: the render's beat sync moved it to the nearest music beat (an ad take's
// mouse click went from 23.24 to 23.127 s), so the storyboard showed and got approved a time the reel did not play.
// kit/word-edits.cjs applyCut, kit/beats.cjs applySync. Run: node --test test/pinned-sound.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const R = createRequire(import.meta.url), B = R('../kit/beats.cjs'), WE = R('../kit/word-edits.cjs');
const grid = { beats: [22.6859, 23.1271, 23.5915], onsets: [], drops: [], downbeats: [], tempo_bpm: 130 };
const CLICK = '33-ui-mouse-click', words = [{ word: 'click', start: 22.75, end: 23 }];
const draft = () => { const cut = { segs: [{ file: 'a.mp4', in: 0, out: 30 }], sfxHits: [{ id: '11-pop-sticker', t: 23.24, auto: true }] };
  WE.applyCut(cut, { ...WE.EMPTY(), sounds: [{ id: CLICK, at: 23.24 }, { id: CLICK, say: 'click' }] }, words, []); return cut; };
const clicks = cut => cut.sfxHits.filter(h => h.id === CLICK).map(h => h.t);

test('a sound at a set time or on a word keeps its time through the beat sync', () => {
  const cut = draft(); assert.deepEqual(clicks(cut), [23.24, 22.75], 'what the draft and the storyboard show');
  assert.deepEqual(clicks(B.applySync(cut, null, grid).cut), [23.24, 22.75], 'what the reel plays');
});

test('a sound nobody pinned still lands on the beat', () => {
  assert.equal(B.applySync(draft(), null, grid).cut.sfxHits.find(h => h.auto).t, 23.1271);
});
