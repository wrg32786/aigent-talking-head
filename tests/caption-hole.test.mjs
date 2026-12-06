// A caption never reads with a hole (lap5d item 5: TEACH was lifted into its own big title, and the caption read "We this and more"). A word a title lifts stays
// out of a caption only at its edge, where the caption still reads; in its middle it goes back in. Here on other scripts:
//   1. a short caption joined to the next one across a lifted word takes the word back (a garden script: "We grow herbs and greens", GROW lifted)
//   2. a caption grouped round a title that came up before it keeps the lifted word in its middle (a bakery script: "every morning I bake bread")
//   3. at the edge the word stays out ("build our" before CONTENT); a word nobody lifted (hidden by the person) never comes back; nothing moves without a title
// Run: node tests/caption-hole.test.mjs
import assert from 'assert';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), CF = require('../kit/caption-flashes.cjs'), CB = require('../kit/caption-breaks.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const said = (text, from, step = 0.3) => text.split(' ').map((word, i) => ({ start: +(from + i * step).toFixed(2), end: +(from + i * step + 0.25).toFixed(2), word }));
const cap = (ws, o = {}) => ({ start: ws[0].start, end: ws[ws.length - 1].end, mode: 0, text: ws.map(w => w.word).join(' '), words: ws.map(w => [w.start, w.end, w.word]), fill: true, ...o });
const texts = caps => caps.flips.filter(f => f.mode === 0).sort((a, b) => a.start - b.start).map(f => f.text);

t('a short caption joined to the next one across a word a title lifted takes it back', () => {
  const h = said('We grow herbs and greens', 5, 0.15), title = { start: 5.17, end: 6.1, mode: 7, text: 'GROW', phrase: true, words: [[h[1].start, h[1].end, 'GROW']] };
  const caps = { flips: [cap([h[0]], { end: 5.17 }), title, cap(h.slice(2))] };
  CF.tidy(caps, 'classic', h);
  assert.deepStrictEqual(texts(caps), ['We grow herbs and greens'], 'not "We herbs and greens"');
});
t('a caption grouped round a title that came up before it keeps the lifted word in its middle', () => {
  const h = said('every morning I bake bread', 0.2), title = { start: 0, end: 1.6, mode: 7, text: 'MORNING', phrase: true, words: [[h[1].start, h[1].end, 'MORNING']] };
  const r = CB.regroup([cap(h), title], { style: 'classic', said: h, running: false });
  assert.deepStrictEqual(texts(r), ['every morning I bake bread'], 'not "every I bake bread"');
});
t('at its edge a lifted word stays out; a word nobody lifted never comes back; with no title nothing changes', () => {
  const h = said('they build our content', 1), title = { start: 1.85, end: 3, mode: 7, text: 'CONTENT', phrase: true, words: [[h[3].start, h[3].end, 'CONTENT']] };
  const r = CB.regroup([cap(h), title], { style: 'classic', said: h, running: false });
  assert.deepStrictEqual(texts(r), ['they build our'], 'the caption ends before the title says its word');
  const w = [[1, 1.2, 'we'], [1.6, 1.8, 'more']];
  assert.deepStrictEqual(CB.keepWhole(w, said('we hid more', 1, 0.3), () => false), w, 'a word left out for another reason stays out');
  assert.deepStrictEqual(CB.keepWhole(w, said('we hid more', 1, 0.3), CB.liftedBy([])), w);
  assert.deepStrictEqual(CB.keepWhole([[1, 1.2, 'we']], said('we hid', 1, 0.3), () => true), [[1, 1.2, 'we']], 'one word has no middle');
});
console.log(`\ncaption hole: ${n} tests passed`);
