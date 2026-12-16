// AI-first: a title the agent gave no place finds one by itself, over the head or tucked behind the crown, clear of the face; a title it placed stays where it was
// put. A word the title shows is not in the captions at the same moment, and a caption that moved down onto the chest is drawn in front of the person.
// Run: node --test test/authored-titles-place.test.mjs   (the page needs Chrome and ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../kit/chrome.mjs';

const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), W = require('../kit/word-edits.cjs'), AL = require('../kit/authored-layout.cjs'), TT = require('../kit/title-tower.cjs'), SA = require('../kit/safe-areas/index.cjs');
const chrome = (() => { try { return existsSync(findChrome()); } catch { return false; } })(), ff = spawnSync('ffmpeg', ['-version']).status === 0, FACE = [380, 600, 700, 900, 480]; // eyes, chin and the top of the cap, at 1080x1920
const SAID = 'the ones who got online early won and the ones who waited lost'.split(' ').map((word, i) => ({ word, start: +(0.5 + i * 0.3).toFixed(2), end: +(0.75 + i * 0.3).toFixed(2) }));
const phrase = (a, b) => ({ start: SAID[a].start, end: SAID[b].end + 0.05, mode: 0, text: SAID.slice(a, b + 1).map(w => w.word).join(' '), words: SAID.slice(a, b + 1).map(w => [w.start, w.end, w.word]) });
const make = (titles, face = FACE) => { const caps = { captionStyle: 'classic', captionPosition: 'top', titleEntrance: 'none', titleFlicker: false, titleLayer: 'auto', authoredPlan: true, safeFrame: SA.frame(), faceTrack: { fps: 8, size: [1080, 1920], zones: Array(50).fill(face) }, flips: [phrase(0, 4), phrase(5, 9), phrase(10, 12)] };
  W.applyCaptions(caps, { ...W.EMPTY(), titles }, SAID, [], true); return caps; };
const titleOf = caps => caps.flips.find(f => f.mode === 7), running = caps => caps.flips.filter(f => f.mode === 0);

test('a place is the agent\'s only when the agent gave one', () => {
  const t = more => titleOf(make([{ say: 'got online early won', text: 'got online early | won', hero: 'won', layer: 'behind', ...more }]));
  assert.equal(AL.placed(t({})), false); assert.equal(t({}).place, 'above', 'behind the person is over the head: at the height of the face the head hides the middle of the word');
  for (const more of [{ lock: { at: [0.5, 0.2] } }, { y: 300 }, { size: 180 }]) assert.equal(AL.placed(t(more)), true, JSON.stringify(more));
});

test('each word is on screen once: the caption keeps what comes before the title and after it', () => {
  assert.deepEqual(running(make([{ say: 'got online early won', text: 'got online early | won', hero: 'won' }])).map(f => [f.text, f.start]), [['the ones who', 0.5], ['and the ones', 2.6], ['who waited lost', 3.5]]);
  const own = make([{ say: 'waited lost', text: 'who waited | lost', hero: 'lost' }]); assert.equal(titleOf(own).words, undefined, 'the title says more than the words it sits on, so it has no word times'); assert.deepEqual(running(own).map(f => f.text).slice(-1), ['who']);
  // the same small word said again while that title is up is another word
  const twice = make([{ say: 'online early', text: 'online the early way', hero: 'early', seconds: 2.4 }]); assert.equal(titleOf(twice).words, undefined); assert.deepEqual(running(twice).map(f => f.text), ['the ones who got', 'won and the ones', 'who waited lost']);
});

const draw = (t, caps, at) => { const d = mkdtempSync(join(tmpdir(), 'place-')); t.after(() => rmSync(d, { recursive: true, force: true })); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '5', at], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0' } }); return { d, L: JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements }; };
// how much is drawn on a layer in the lower half of the picture
const inked = f => { if (!existsSync(f)) return 0; const d = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'crop=iw:ih/2:0:ih/2,format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }); let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; };

// off the head, or behind it
const clear = (x, face) => x.final.y1 <= face[4] + 4 || x.final.y0 >= face[3] || !!x.head;

test('on the page: the big word is clear of the face whichever layer it has, and a place the agent gave is kept', { skip: chrome && ff ? false : 'this needs Chrome and ffmpeg' }, t => {
  for (const layer of ['behind', 'front']) {
    const { d, L } = draw(t, make([{ say: 'got online early won', text: 'got online early | won', hero: 'won', layer, seconds: 2.4 }]), '3.1'), b = L.find(e => e.kind === 'title').final;
    assert.ok(b.y1 < FACE[1], `${layer}: the title ends at ${Math.round(b.y1)}, the eyes are at ${FACE[1]}`); assert.ok(b.y0 >= 100);
    // a little lower, and the foot of the word meets the cap: it goes behind it
    const cap = [380, 560, 700, 860, 470], low = draw(t, make([{ say: 'got online early won', text: 'got | online early | won', hero: 'won', layer, seconds: 2.4 }], cap), '3.1').L.find(e => e.kind === 'title'); t.diagnostic(`${layer}: ${Math.round(low.final.y0)} to ${Math.round(low.final.y1)}, ${low.action}, ${JSON.stringify(low.head || null)}`); assert.ok(clear(low, cap));
    const c = L.find(e => e.kind === 'caption' && /^and the ones/.test(e.text)); assert.ok(c.final.y0 > FACE[3], 'the caption makes room for the title');
    const front = inked(join(d, 'stills-front', 't3.10.png')), back = inked(join(d, 'stills-titles', 't3.10.png')); assert.ok(front > 500 && back === 0, `${layer}: the caption on the chest is in front of the person (${front} px in front, ${back} behind)`);
  }
  // a head high in the picture: three lines of it in front would stand on the head
  const high = [380, 500, 700, 800, 400], up = draw(t, make([{ say: 'got online early won', text: 'got | online early | won', hero: 'won', layer: 'front', seconds: 2.4 }], high), '3.1').L.find(e => e.kind === 'title');
  assert.ok(clear(up, high), `three lines from ${Math.round(up.final.y0)} to ${Math.round(up.final.y1)}, the head from ${high[4]} to ${high[3]}`);
  const { L } = draw(t, make([{ say: 'got online early won', text: 'got online early | won', hero: 'won', layer: 'front', lock: { at: [0.5, 0.4], width: 0.6 } }]), '2'), k = L.find(e => e.kind === 'title').final; assert.ok(Math.abs((k.y0 + k.y1) / 2 - 768) < 4, 'a locked title stays');
});

test('a title with no place of its own: the lines to the big word over the head, the big word big, what follows on the chest, and no caption against it', { skip: chrome && ff ? false : 'this needs Chrome and ffmpeg' }, t => {
  const one = (text, hero, layer, more = {}) => { const { L } = draw(t, make([{ say: 'got online early won', text, hero, layer, seconds: 2.4, ...more }]), '3.1'), x = L.find(e => e.kind === 'title'); return { box: x.final, cap: L.filter(e => e.kind === 'caption'), words: x.words || null }; };
  const three = one('got online | early | won it all', 'early', 'behind'), two = one('got online | early', 'early', 'behind'), front = one('got online | early', 'early', 'front');
  assert.ok(two.box.y1 - two.box.y0 > 200, `the block over the head is big: ${JSON.stringify(two.box)}`);
  assert.ok(Math.abs(three.box.y0 - two.box.y0) < 4, 'a third line does not make the rest smaller'); assert.ok(three.box.y1 > FACE[3] + 60, 'it is on the chest'); assert.ok(three.box.y1 < 1920 * 0.8);
  assert.ok(front.box.y1 <= FACE[4] + 2, 'a title in front stands on the head, never in front of it');
  for (const c of two.cap.filter(c => c.start < 3 && c.end > 1.4)) assert.ok(c.final.y0 > two.box.y1 + 60 || c.final.y1 < two.box.y0 - 60, `"${c.text}" reads as a line of the title at ${Math.round(c.final.y0)}`);
  // one word in another font is no place: the layout is the same
  const font = one('got online | early', 'early', 'behind', { words: [{ word: 'online', font: 'allura' }] }); assert.ok(Math.abs(font.box.y1 - two.box.y1) < 40, `${JSON.stringify(font.box)} against ${JSON.stringify(two.box)}`); // the block of before ended 88 px higher
  // many lines after it end inside the safe area, and read in order
  const many = one('got | online | early | won | and the | ones who | waited | lost it', 'got', 'behind', { say: 'got online early won' }); assert.ok(many.box.y1 <= 1920 - 430 + 2, `the last line ends at ${Math.round(many.box.y1)}`);
  // the face is lost while this title is up, and found later: it is not laid over a head nobody knows the place of, so it stays in the picture
  const lost = make([{ say: 'got online early won', text: 'got online | early', hero: 'early', layer: 'behind', seconds: 2.4 }]); lost.faceTrack.zones = lost.faceTrack.zones.map((z, i) => (i < 36 ? null : z)); const L = draw(t, lost, '3.1').L.find(e => e.kind === 'title').final; assert.ok(L.y0 >= 100, `it starts at ${Math.round(L.y0)}`);
  // an "above" of the agent's own is its place: the block as it was
  const its = one('got online | early | won it all', 'early', 'behind', { place: 'above' }); assert.ok(its.box.y1 < FACE[3], 'nothing of it goes on the chest');
});

test('the sizes: the small lines give way first, beside small words only the big word does, and many lines end above the foot of the safe area', () => {
  // letters as wide as 0.6 and as tall as 0.7 of their size
  const measure = (f, s, t, text) => ({ w: text.length * s * 0.6, asc: s * 0.7, desc: s * 0.2 }), S = { x0: 65, x1: 950, y0: 250, y1: 1490 };
  const lay = (lines, key, more = {}) => { const LT = lines.map((l, li) => l.split(' ').map(txt => ({ li, txt, key: txt === key, f: 'F', size: 100, track: 0, e: {} }))), ls = lines.map(() => ({})); TT.lay(LT, ls, { S, top: 250, right: 862, face: { x0: 380, x1: 700, y0: 600, y1: 900 }, crown: 560, behind: true, size: 0, measure, px: () => 0, ...more }); return { LT, ls }; };
  const size = (r, txt) => r.LT.flat().find(k => k.txt === txt).size, one = lay(['you feel', 'behind'], 'behind'), three = lay(['let me guess', 'you feel', 'behind'], 'behind');
  assert.ok(size(one, 'behind') > 200, `${size(one, 'behind')}`); assert.ok(size(three, 'feel') >= TT.LEAST && size(three, 'behind') >= size(three, 'feel') * 2); assert.ok(three.ls[0].top >= 250, 'the first line is in the safe area');
  const mixed = lay(['they even survived'], 'survived'); assert.ok(size(mixed, 'even') >= TT.LEAST, `"even" is ${Math.round(size(mixed, 'even'))} px, beside "survived" at ${Math.round(size(mixed, 'survived'))}`); assert.ok(mixed.ls[0].w <= 930);
  const many = lay(['so', 'one two', 'three four', 'five six', 'seven eight', 'nine ten', 'and more', 'and last'], 'so'), ends = many.ls.slice(1).map(l => l.y); assert.ok(many.ls[7].y + many.ls[7].desc <= S.y1); assert.deepEqual([...ends].sort((a, b) => a - b), ends, 'in order, top to bottom'); assert.ok(ends[0] > 900);
  const front = lay(['figure out', 'AI'], 'AI', { behind: false }); assert.ok(front.ls[1].y + front.ls[1].desc <= 560, 'a word in front stands on the head');
});
