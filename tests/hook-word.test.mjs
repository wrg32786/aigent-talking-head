// A big word from the first frame (lap5d item 3: the first title started on "content" at 0.7 s, so the first 0.7 s of the reel had only a small caption).
// Here on a bakery script: "Every morning we bake SOURDOUGH", the first title on "sourdough" at 0.9 s.
//   1. the first title starts at 0 and its first word stands landed on the first frame; the words after it come as they are said, its word times stay
//   2. left alone: a title the person locked, pinned or edited, hookWord: false, a first title past the hook, one already at 0, one with no word times, no titles;
//      a second run is no change
//   3. the caption pass still sees the word on the title (no second copy in a caption), and the judge does not call the hook word early
//   4. the real overlay draws it on frame 0 (needs Chrome: says so and skips without)
// Run: node tests/hook-word.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url), KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit'), work = mkdtempSync(join(tmpdir(), 'hook-word-'));
process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const WO = require('../kit/word-onset/index.cjs'), WC = require('../kit/word-cover.cjs'), R = require('../kit/rules.cjs');
const J = await import('../kit/studio/judge.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const bakery = () => ({ flips: [
  { start: 0.1, end: 0.85, mode: 0, text: 'Every morning we bake', words: [[0.1, 0.3, 'Every'], [0.3, 0.55, 'morning'], [0.55, 0.65, 'we'], [0.65, 0.85, 'bake']], fill: true },
  { start: 0.9, end: 2.4, mode: 7, text: 'SOURDOUGH|and RYE', phrase: true, build: 'line', key: 'SOURDOUGH', words: [[0.9, 1.4, 'SOURDOUGH'], [1.6, 1.8, 'and'], [1.8, 2.2, 'RYE']], each: [{ i: 0, n: 2, color: '#f2b04a' }] },
  { start: 3, end: 4, mode: 7, text: 'FRESH', phrase: true, words: [[3, 3.4, 'FRESH']] }] });

try {
  await t('the first title starts on the first frame, its first word landed there; the words after it come as they are said', () => {
    const c = bakery(), log = WO.hookFirst(c), f = c.flips[1];
    assert.match(log.join(), /"SOURDOUGH and RYE" is up from the first frame, not from 0\.9 s/);
    assert.strictEqual(f.start, 0); assert.strictEqual(f.flicker, false, 'no flicker on a word that is already there');
    assert.deepStrictEqual(f.words, bakery().flips[1].words, 'the words keep the times they are said');
    assert.deepStrictEqual(f.each, [{ i: 0, n: 1, color: '#f2b04a', delay: -1.2 }, { i: 1, n: 1, color: '#f2b04a' }], 'its style entry is split, so only the first word is pulled forward');
    assert.deepStrictEqual(WO.hookFirst(c), [], 'a second run changes nothing');
    assert.strictEqual(c.flips[2].start, 3, 'the next title stays');
  });
  await t('left alone: locked, pinned or edited by the person, hookWord: false, past the hook, already at 0, no titles', () => {
    for (const k of ['lock', 'pinned', 'cardEdit']) { const c = bakery(); c.flips[1][k] = true; assert.deepStrictEqual(WO.hookFirst(c), [], k); assert.strictEqual(c.flips[1].start, 0.9); }
    const off = { ...bakery(), hookWord: false }; assert.deepStrictEqual(WO.hookFirst(off), []);
    const late = bakery(); late.flips[1].start = 2.5; assert.deepStrictEqual(WO.hookFirst(late), [], 'a first title past the hook says the words of another line');
    const zero = bakery(); zero.flips[1].start = zero.flips[1].words[0][0] = 0.02; assert.deepStrictEqual(WO.hookFirst(zero), []);
    assert.deepStrictEqual(WO.hookFirst({ flips: bakery().flips.filter(f => f.mode === 0) }), []);
    const text = bakery(); delete text.flips[1].words; assert.deepStrictEqual(WO.hookFirst(text), [], 'no times for its words: all of them would come before they are said'); assert.strictEqual(text.flips[1].start, 0.9);
  });
  await t('the captions still see the word on the title, and the judge does not call the hook word early', () => {
    const c = bakery(); WO.hookFirst(c);
    assert.ok(WC.shows(c, c.flips[1], { start: 0.9, end: 1.4, word: 'sourdough' }), 'no second copy of SOURDOUGH in a caption');
    const said = [{ start: 0.9, end: 1.4, word: 'sourdough' }], shown = { fps: 24, frames: 100, on: [], words: [{ w: 'SOURDOUGH', a: 0, b: 58, full: [0, 58], px: 200, color: '#f2b04a', box: [0.2, 0.1, 0.6, 0.08], at: 0, mode: 7, kind: 'title' }] };
    const W = J.wordsOnScreen(said, shown), rows = J.check({ seconds: 4, hasText: true, m: { seconds: 4, onScreen: 1, newPerSecond: 1, withText: 1, longestEmpty: 0, bigHeight: 10, bigHold: 1, cuts: [] }, face: [], overlap: [], colors: null, cuts: [], words: W });
    assert.ok(W[0].off < -0.4, 'it is up before it is said');
    assert.ok(rows.find(r => r.id === 'word timing').ok, 'and that is the hook, on purpose');
    const later = { ...shown, words: [{ ...shown.words[0], a: 5, full: [5, 58] }] }, r2 = J.check({ seconds: 4, hasText: true, m: { seconds: 4, onScreen: 1, newPerSecond: 1, withText: 1, longestEmpty: 0, bigHeight: 10, bigHold: 1, cuts: [] }, face: [], overlap: [], colors: null, cuts: [], words: J.wordsOnScreen(said, later) });
    assert.strictEqual(r2.find(r => r.id === 'word timing').ok, false, 'a word that comes up early later on is still a flag');
  });
  await t('the overlay draws the big word on the first frame', () => {
    if (!CHROME) return skip('no Chrome for the overlay');
    const ink = c => { const d = join(work, c ? 'hook' : 'plain'); mkdirSync(d); if (c) WO.hookFirst(c);
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, ...(c || bakery()) }) + ';\n'); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [] }));
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '0'], { cwd: d, env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0' }, stdio: 'pipe' });
      const px = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'stills', 't0.00.png'), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 << 20 }); let on = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 200) on++; return on; };
    const before = ink(null), after = ink(bakery());
    assert.ok(after > 4000 && after > before * 3, `frame 0: ${after} drawn pixels with the hook, ${before} without`);
  });
  console.log(`\nhook word: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
