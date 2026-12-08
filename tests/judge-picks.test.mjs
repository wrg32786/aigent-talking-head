// The judge only asks for what the person picked, and sees every word that is on screen. In Loop 4 it kept asking for a film burn nobody picked, and said "I", "away too"
// and the words of a curved title were missing while they stood there (kit/studio/judge.mjs, kit/letter-runs.cjs).
// Run: node tests/judge-picks.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'picks-')); process.env.STUDIO_DIR = join(work, 'studio');
const J = await import('../kit/studio/judge.mjs'), RFX = await import('../kit/studio/ref-effects.mjs'), LR = require('../kit/letter-runs.cjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

try {
  await t('an effect they did not pick is never asked for, one they picked is', () => {
    const e = (type, studio_effect, times) => ({ kind: 'transition', type, studio_effect, times: Array.from({ length: times }, () => ({})) }), state = use => ({ reference: { effects: { for: 'none', use } } });
    assert.strictEqual(RFX.pickedCuts({ reference: {} }), null, 'nothing was picked yet: the reference itself counts'); const picked = RFX.pickedCuts(state([e('hard cut', 'transition:cut', 2), e('flash', 'transition:flash', 1), e('iris', 'graphic:iris', 1), { kind: 'text', studio_effect: 'titleStyle:hero-word', times: [{}] }])); assert.deepStrictEqual(picked, ['hard cut', 'hard cut', 'hard cut', 'flash']);
    assert.strictEqual(RFX.pickedCuts(state([{ kind: 'text', studio_effect: 'titleBuild:word', times: [{}] }])), null);
    const m = { onScreen: 1, newPerSecond: 1, withText: 0.5, longestEmpty: 3, bigHeight: null, cuts: [] }, cut = (at, transition = 'cut') => ({ at, transition, change: 30 }), check = (types, cuts) => J.check({ seconds: 10, words: [], m, cuts }, [{ lead: true, seconds: 10, m, cuts: [2, 4, 6, 8], types, scale: 1 }]).find(r => r.id === 'transitions'), cuts = [cut(2), cut(4), cut(6), cut(8)];
    assert.match(JSON.stringify(check(['hard cut', 'film burn'], cuts).at), /film-burn, ours never does/); assert.ok(check(RFX.pickedCuts(state([e('hard cut', 'transition:cut', 2)])), cuts).ok, 'no film burn was picked'); assert.match(JSON.stringify(check(picked, cuts).at), /uses flash, ours never does/); assert.ok(check(picked, [...cuts.slice(1), cut(1, 'flash')]).ok);
  });

  await t('between the pace of two references is the pace of both', () => {
    const m = { onScreen: 1, newPerSecond: 1, withText: 0.5, longestEmpty: 3, bigHeight: null, cuts: [] }, ref = (k, lead) => ({ lead, seconds: 10, m, cuts: Array.from({ length: k }, (_, i) => (i + 1) * 10 / (k + 1)), types: null, scale: 1 }), pace = (k, refs) => J.check({ seconds: 10, words: [], m, cuts: ref(k).cuts.map(at => ({ at, transition: 'cut', change: 30 })) }, refs).find(r => r.id === 'pace').ok;
    assert.deepStrictEqual([pace(5, [ref(3, true), ref(8)]), pace(5, [ref(3, true)]), pace(12, [ref(3, true), ref(8)])], [true, false, false]);
  });

  await t('letters drawn one by one are the words of their title; a letter drawn twice is one', () => {
    assert.deepStrictEqual([LR.lengths('justsettheDIRECTION', 'just set the DIRECTION'), LR.lengths('AWAYTOO', 'Want TWO WEEKS AWAY TOO'), LR.lengths('justsett', 'just set the direction'), LR.lengths('SUCCESS', 'Comment|SUCCESS')], [[4, 3, 3, 9], [4, 3], [4, 3, 1], [7]]);
    const got = [], R = LR.start((w, b) => got.push([w, Math.round(b.w)]), 'I am in'), at = (s, x) => R.letter(s, { x, y: 0, w: 10, h: 20, px: 20 }, 1, '#fff', {}); at('I', 0); at('I', 0.4); R.end(); at('a', 20); at('m', 31); at('i', 43); at('n', 54); R.end(); assert.deepStrictEqual(got, [['I', 10], ['am', 21], ['in', 21]]);
  });

  await t('a phrase that is up as a whole: the same small word in the next one is not taken for its own', () => {
    const say = (text, a) => text.split(' ').map((word, i) => ({ start: +(a + i * 0.3).toFixed(2), end: +(a + i * 0.3 + 0.25).toFixed(2), word })), said = [...say('Every night I check in', 1), ...say('in the Claude app with all of my agents', 2.7)];
    const cap = (text, a, b) => text.split(' ').map(w => ({ w, a: a * 24, b: b * 24, full: [a * 24, b * 24], px: 38, kind: 'caption', at: a })), W = J.wordsOnScreen(said, { fps: 24, frames: 200, words: [...cap('Every night I check in', 1, 2.6), ...cap('in the Claude app with all of my agents', 2.7, 5.8)] });
    assert.deepStrictEqual(W.filter(w => w.why || Math.abs(w.off) > 0.1).map(w => [w.word, w.why, w.off]), []);
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  if (chrome) await t('on the frames: "I" in a caption, a curved title and two words side by side are all there, and none is called missing', () => {
    const d = join(work, 'draw'), say = (text, from) => text.split(' ').map((w, i) => [+(from + i * 0.3).toFixed(2), +(from + i * 0.3 + 0.28).toFixed(2), w]), said = [...say('I was out', 0.2), ...say('just set the direction', 2), ...say('away too', 4)]; mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'karaoke', fonts: 'anton', titleEntrance: 'none', titleFlicker: false, flips: [{ start: 0.2, end: 1.6, mode: 0, text: 'I was out', words: say('I was out', 0.2) }, { start: 2, end: 3.8, mode: 7, text: 'just set the DIRECTION', key: 'DIRECTION', phrase: true, snap: false, build: 'arc', words: say('just set the DIRECTION', 2) },
      { start: 4, end: 5.5, mode: 7, text: 'AWAY TOO', phrase: true, snap: false, build: 'pile', words: say('AWAY TOO', 4), each: [{ i: 0, n: 1, size: 190, at: [0.3, 0.25] }, { i: 1, n: 1, size: 190, at: [0.7, 0.24], angle: -5 }] }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    const shown = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')), W = J.wordsOnScreen(said.map(([start, end, word]) => ({ start, end, word })), shown); assert.deepStrictEqual(W.filter(w => w.why).map(w => [w.word, w.why]), [], shown.words.map(w => w.w).join(' '));
  });
  console.log(`\njudge picks: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
