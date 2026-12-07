// The strict judge (kit/studio/judge.mjs), the quick render it looks at (kit/studio/quick-render.mjs) and the Effort switch.
// Run: node tests/judge.test.mjs   (the last part needs ffmpeg, Chrome and Python with OpenCV; it says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'judge-')); process.env.STUDIO_DIR = join(work, 'studio');
const J = await import('../kit/studio/judge.mjs'), C = await import('../kit/studio/core.mjs'), QR = await import('../kit/studio/quick-render.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
const require = createRequire(import.meta.url), LK = require('../kit/look.cjs'), R = require('../kit/rules.cjs'), PL = require('../kit/placing.cjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const JOB = `judge-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB);
const say = (text, from = 0, step = 0.4) => text.split(' ').map((word, i) => ({ start: +(from + i * step).toFixed(2), end: +(from + i * step + 0.3).toFixed(2), word }));
// a word as shown.json has it: from, to (seconds), and its size
const W = (w, a, b, o = {}) => ({ w, a: Math.round(a * 24), b: Math.round(b * 24), full: [Math.round(a * 24) + 2, Math.round(b * 24)], px: 70, color: '#ffffff', box: [0.2, 0.4, 0.3, 0.05], at: 0, mode: 7, kind: 'title', ...o }), shown = words => ({ fps: 24, frames: 400, words, on: [] });
const rowOf = (rows, id) => rows.find(r => r.id === id);

try {
  await t('every word: on screen when it is said, late, covered, never drawn, or gone before it is all there', () => {
    const s = say('one two three four fifteen dollars um'), sh = shown([W('one', 0, 1), W('TWO', 0.8, 1.6), W('thr', 0.8, 1.2, { full: null }), W('four', 1.2, 2), W('$15', 1.6, 3)]);
    const w = J.wordsOnScreen(s, sh, [0.3, 0.3, 0.3, 0, 0.3]); assert.deepStrictEqual(w.map(x => [x.word, x.why || 'there']), [['one', 'there'], ['two', 'there'], ['three', 'cut off'], ['four', 'covered'], ['fifteen', 'there'], ['dollars', 'there']], 'um is no word, and $15 says fifteen dollars');
    assert.ok(Math.abs(w[1].off - 0.4) < 0.02, `two is late: ${w[1].off}`); assert.strictEqual(J.wordsOnScreen(s, sh)[3].why, undefined, 'with no frames to look at, drawn is there'); assert.deepStrictEqual(J.wordsOnScreen(s, sh, [0.3, 0.3, 0.3, 0, 0.3], [{ start: 1, end: 1.5 }]).map(x => x.word), ['one', 'two', 'three', 'fifteen', 'dollars'], 'an effect fills the frame there');
    // a phrase that comes up at once is timed by its first word
    const phrase = say('we grew so fast'), together = shown(phrase.map(w => W(w.word, 0, 2)));
    assert.ok(J.wordsOnScreen(phrase, together).every(w => w.off === 0));
    const timed = [{mode: 7, start: 0, phrase: true, words: phrase.map(w => [w.start, w.end, w.word])}];
    assert.deepEqual(J.wordsOnScreen(phrase, together, null, [], timed).map(w => w.off), [0, -.4, -.8, -1.2]);
  });

  await t('cuts: matched in order with how far off each is, missed and extra ones; colors as the eye sees them', () => {
    assert.deepStrictEqual(J.alignCuts([1, 2.1, 5], [1.1, 2, 3.5]), { pairs: [[1, 1.1], [2.1, 2]], missed: [3.5], extra: [5] }); assert.deepStrictEqual(J.alignCuts([], [1]), { pairs: [], missed: [1], extra: [] });
    assert.ok(J.colorDistance('#ffffff', '#fefefe') < 2 && J.colorDistance('#cffc00', '#ffffff') > 40);
    const m = J.measures({ frames: 48, fps: 24, seconds: 2, texts: [{ f0: 0, f1: 23, size: 'big', box: [0, 0, 50, 9] }, { f0: 0, f1: 11, size: 'small', box: [0, 0, 9, 2] }], events: [{ type: 'cut', t: 1 }, { type: 'word on', t: 0 }] }); assert.deepStrictEqual([m.onScreen, m.newPerSecond, m.longestEmpty, m.bigHeight, m.cuts], [0.75, 1, 1, 9, [1]]);
  });

  const M = o => ({ seconds: 10, onScreen: 2, newPerSecond: 3, withText: 0.9, longestEmpty: 0.5, bigHeight: 10, bigHold: 0.8, cuts: [], ...o }), ref = o => ({ ref: 'a', lead: true, seconds: 10, m: M(), wordsPerSecond: 3, cuts: [2, 4, 6, 8], types: ['hard cut', 'hard cut', 'flash', 'hard cut'], scale: 1, ...o });
  const cut = (at, transition = 'cut', o = {}) => ({ at, transition, change: 30, black: false, stray: false, ...o });
  const good = () => { const s = say('we found elk and comment COD', 0, 1.2); return { seconds: 9.5, hasText: true, m: M(), face: [], overlap: [], colors: null, cuts: [cut(2), cut(4), cut(6, 'flash'), cut(8)], words: J.wordsOnScreen(s, shown(s.map((w, i) => W(w.word, w.start, i === 5 ? 9.5 : w.start + 1.3, { at: i, px: i === 5 ? 200 : 70 })))) }; };
  await t('a video like its reference passes; each thing that is off is a flag with numbers, times and what to do', () => {
    const ok = J.check(good(), [ref()]); assert.deepStrictEqual(ok.filter(r => r.ok === false).map(r => [r.id, r.at]), [], 'nothing to say');
    const bad = (change, o = {}) => J.check({ ...good(), ...change }, [ref(o)]), flag = (rows, id) => { const r = rowOf(rows, id); assert.ok(r && r.ok === false, `${id} should be flagged: ${JSON.stringify(r)}`); assert.ok(r.ours && r.fix, id); return r; };
    const g = good(), ask = { ...g.words[5], hold: 1, px: 30 }, r = flag(bad({ words: [...g.words.slice(0, 5), ask] }), 'key words'); assert.ok(/stands there 1 s and needs 2/.test(JSON.stringify(r.at)) && /30 px tall/.test(JSON.stringify(r.at)), JSON.stringify(r.at));
    const gone = flag(bad({ words: g.words.map((w, i) => (i === 1 || i === 2 ? { ...w, why: 'covered' } : w)) }), 'missing words'); assert.ok(/found/.test(gone.at[0].what) && gone.at[0].at === 1.2 && /covered by something/.test(gone.at[0].what), JSON.stringify(gone));
    assert.ok(/after it is said/.test(flag(bad({ words: g.words.map((w, i) => (i === 2 ? { ...w, off: 0.6 } : w)) }), 'word timing').at[0].what)); flag(bad({ m: M({ newPerSecond: 1.2, onScreen: 0.8 }) }), 'text density'); flag(bad({ m: M({ bigHeight: 5 }) }), 'title size'); flag(bad({ face: [{ start: 1, text: 'oops' }] }), 'text on the face');
    flag(bad({ cuts: [cut(5)] }), 'pace'); flag(bad({ cuts: [cut(2), cut(4, 'glitch-slice'), cut(6), cut(8)] }), 'transitions'); flag(bad({ cuts: [cut(2), cut(4, 'cut', { black: true }), cut(6, 'flash'), cut(8)] }), 'cuts look right');
    assert.ok(flag(bad({ words: g.words.slice(0, 2).concat(g.words.slice(2).map(w => ({ ...w, on: w.on + 0, why: 'not drawn' }))) }), 'no text').at.length); flag(bad({}, { same: true, cuts: [1, 2.5, 4.6, 7, 9] }), 'cuts like the reference');
    // a reference whose text is almost never off screen: half a second without a word is too long, on the frames themselves. One with gaps may have them
    const up = (a, z) => ({ fps: 24, up: Array.from({ length: 228 }, (_, f) => (f >= a && f < z ? 0 : 2)) }), hole = flag(bad({ on: up(60, 73) }), 'no text'); assert.deepStrictEqual([hole.at.map(x => [x.at, x.end]), /0\.4 s, as the text of the reference is almost never off/.test(hole.limit)], [[[2.5, 3.04]], true], JSON.stringify(hole)); assert.ok(rowOf(bad({ on: up(60, 69) }), 'no text').ok); assert.ok(rowOf(bad({ on: up(60, 73) }, { m: M({ withText: 0.6, longestEmpty: 1.5 }) }), 'no text').ok);
    assert.match(JSON.stringify(flag(bad({ words: g.words.map((w, i) => (i === 4 ? { ...w, px: 40 } : w)) }), 'key words').at), /is 40 px tall, and needs a third of 200/); flag(bad({ text: [{ at: 1, end: 2, what: 'PHONE sits on a caption', fix: 'move it' }] }), 'text you can read'); { const r = bad({ text: [{ check: 'blob', at: 1, end: 2, what: 'the letters of "GOOD" run into each other', fix: 'x' }] }); assert.ok(/run into each other/.test(flag(r, 'clean letters').at[0].what) && rowOf(r, 'text you can read').ok); }
    const c = { ...good(), colors: { key: '#ff0000', small: '#ffffff' } }; c.words = c.words.map(w => ({ ...w, real: '#00ff00' })); flag(J.check(c, [ref()]), 'colors'); assert.ok(!J.check(good(), []).some(r => r.id === 'pace'), 'with no reference there is nothing to compare with');
    const few = g.words.map((w, i) => (i ? { ...w, why: 'not drawn' } : w)); assert.strictEqual(rowOf(J.check({ ...good(), words: few, captions: false }, []), 'missing words').ok, true, 'they want no captions'); assert.strictEqual(rowOf(J.check({ ...good(), words: few }, []), 'missing words').ok, false); assert.deepStrictEqual([undefined, false].map(everyWord => rowOf(bad({ words: few, everyWord }), 'missing words').ok), [false, true], 'a draft that leaves words off as its reference does is right'); assert.ok(rowOf(bad({ cuts: [cut(2), cut(4, 'dip-black', { black: true }), cut(6, 'flash', { stray: true }), cut(8)] }), 'cuts look right').ok, 'a dip to black is black, and a flash is a blend');
  });

  await t('the label: a video with open flags says so, and a newer video has to be judged again', () => {
    mkdirSync(join(jd, 'review'), { recursive: true }); const s = { ...C.defaultState(), job: JOB }, reel = `jobs/${JOB}/reel-v1.mp4`; writeFileSync(join(ROOT, reel), 'x'); assert.strictEqual(J.inWords(J.labelOf(s, reel)), 'not checked yet');
    writeFileSync(join(jd, 'review', 'judge-reel-v1.json'), JSON.stringify({ at: new Date(Date.now() + 5000).toISOString(), open: 2, checks: [{ id: 'pace', ok: false }, { id: 'no text', ok: false }, { id: 'colors', ok: true }] })); assert.strictEqual(J.inWords(J.labelOf(s, reel)), '2 open flags: pace, no text'); assert.deepStrictEqual(Object.keys(J.labels(s, [reel, 'jobs/none.mp4'])), [reel]);
    for (const e = Date.now() + 30; Date.now() < e;); // two writes in one filesystem tick would read as one file to the label cache
    // the words of a timing flag go with the label, so the note in the chat names them (lap3: "some words come late" named none)
    writeFileSync(join(jd, 'review', 'judge-reel-v1.json'), JSON.stringify({ at: new Date(Date.now() + 6000).toISOString(), open: 1, checks: [{ id: 'word timing', ok: false, at: J.check({ seconds: 20, cuts: [], hasText: true, captions: true, text: [], words: [{ word: 'Comment', start: 13.17, end: 13.5, on: 13.5, off: 0.33, hold: 2, kind: 'title', px: 120 }] }).find(r => r.id === 'word timing').at }] }));
    assert.deepStrictEqual(J.labelOf(s, reel).timing, [{ word: 'Comment', off: 0.33 }]);
    const late = new Date(Date.now() + 60e3); utimesSync(join(ROOT, reel), late, late); assert.strictEqual(J.labelOf(s, reel), null); const f = J.forAgent({ video: 'a', kind: 'quick', verdict: 'fail', open: 1, checks: [{ id: 'pace', ok: false }, { id: 'colors', ok: true, ours: 'fine' }, { id: 'cuts like the reference', ok: null, ours: 'x' }], against: [] }); assert.ok(f.flags.length === 1 && f.passed.length === 1 && /fix them all in your next draft when they say go: one draft for each go/.test(f.next));
  });

  await t('effort: one switch for the cutout, the reading of references and the render; it stays for the next video', () => {
    const s = C.defaultState(); assert.strictEqual(C.effortOf(s).id, 'normal'); assert.deepStrictEqual(C.applyPatch(s, { effort: 'best' }).errs, []); assert.deepStrictEqual([C.effortOf(s).mask, C.effortOf(s).frames > 5], ['best', true]); assert.ok(/effort:/.test(C.applyPatch(s, { effort: 'turbo' }).errs.join()));
    C.freshSession(s, { job: 'next' }); assert.strictEqual(C.effortOf(s).id, 'best'); C.applyPatch(s, { effort: 'quick' }); assert.strictEqual(C.effortOf(s).mask, 'mediapipe');
  });

  await t('the quick render: the whole draft small, with its words, B-roll and sound, changing nothing; the judge finds what it does not show', async () => {
    const S = { segs: [{ in: 0, out: 4 }, { in: 0, out: 4 }, { in: 0, out: 2, transition: 'whip-pan' }, { in: 0, out: 5 }] }; assert.deepStrictEqual(QR.groupsOf(S).map(g => [g.t0, g.dur, g.frames, g.last]), [[0, 10, 240, false], [10, 5, 120, true]], 'never parted at a drawn cut');
    assert.deepStrictEqual(QR.behindOf({ titleLayer: 'front', flips: [{ mode: 7, start: 1, end: 2, text: 'a', layer: 'behind' }, { mode: 7, start: 2.2, end: 3, text: 'b', layer: 'behind' }, { mode: 7, start: 6, end: 7, text: 'c' }] }, {}, 10), [[0.9, 3.1]]);
    if (!FF || !CHROME || !CV) return skip('no ffmpeg, Chrome or Python with OpenCV for the quick render test');
    const b = join(jd, 'build'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]); mkdirSync(b, { recursive: true }); rmSync(join(jd, 'reel-v1.mp4')); rmSync(join(jd, 'review'), { recursive: true });
    ff('-f', 'lavfi', '-i', 'color=c=0x334455:s=270x480:r=24:d=6', '-f', 'lavfi', '-i', 'sine=f=300:d=6', '-shortest', '-pix_fmt', 'yuv420p', join(b, 'take.mp4')); ff('-f', 'lavfi', '-i', 'color=c=0x884400:s=270x480:r=24:d=3', '-pix_fmt', 'yuv420p', join(b, 'roll.mp4'));
    const words = say('we left the office', 0.2).concat(say('comment COD', 3.2)); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words.map(w => [w.start, w.end, w.word]) }));
    const title = (text, start, end, o) => ({ mode: 7, phrase: true, build: 'word', text, start, end, words: words.filter(w => text.toLowerCase().split(/[ |]/).includes(w.word.toLowerCase()) && w.start >= start - 0.1 && w.start < end).map(w => [w.start, w.end, w.word]), ...o });
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [title('we left', 0.2, 1, { key: 'left' }), title('the office', 1, words.find(w => w.word === 'office').start + 0.1, { key: 'office', layer: 'behind' }), title('comment COD', 3.2, 5.9, { key: 'COD' })] }) + ';\n');
    const cutJ = JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }, { file: 'take.mp4', in: 3, out: 6 }], tail: 0, inserts: [{ file: 'roll.mp4', at: 1, dur: 1.3 }], titles: 'ovlt/%04d.png', vignette: false }); writeFileSync(join(b, 'cut.json'), cutJ);
    QR.make(JOB); const v = QR.fileOf(JOB), probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,nb_frames', '-of', 'csv=p=0', v], { encoding: 'utf8' }).stdout; assert.ok(/video,540,960,14[45]/.test(probe) && /audio/.test(probe), probe); assert.strictEqual(readFileSync(join(b, 'cut.json'), 'utf8'), cutJ, 'the draft is as it was'); assert.ok(QR.isFresh(JOB));
    // what it was told of each title is what the render is told (with no effects set up, neither has a cutout to put a title behind)
    const g = {}; new Function('window', readFileSync(join(QR.dirOf(JOB), 'look.js'), 'utf8'))(g); assert.deepStrictEqual(g.LOOK.titles, LK.wordsOf({ ...R.readCaptions(join(b, 'captions.js')), ...(PL.ready() ? {} : { personMask: false }) }, JSON.parse(cutJ)).titles); assert.strictEqual(g.LOOK.titles.length, 3);
    const w = QR.watch(JOB, 2.5, 5); assert.deepStrictEqual(w.sheets.map(x => [x.from, x.to]), [[2.5, 4.5], [4.5, 5]]); assert.ok(w.sheets.every(x => existsSync(x.file)) && Array.isArray(w.text), 'every frame of a stretch, as sheets'); assert.throws(() => QR.watch(JOB, 50, 60), /nothing there/);
    const s = { ...C.defaultState(), job: JOB }; s.reference.mode = 'off'; const j = await J.judge(s, { on: 'quick' }), miss = rowOf(j.checks, 'missing words'); assert.ok(miss.ok === false && /office.*gone before it is all there/.test(JSON.stringify(miss.at)) && !/left|COD|\\"the\\"/.test(JSON.stringify(miss.at)), `the title leaves too early: ${JSON.stringify(miss)}`);
    assert.ok(rowOf(j.checks, 'word timing').ok, JSON.stringify(rowOf(j.checks, 'word timing'))); const ow = j.words.find(w => w.word === 'office'), elk = j.words.find(w => w.word === 'COD'); assert.ok(ow.why === 'cut off' && Math.abs(elk.off) < 0.2 && elk.hold >= 2, JSON.stringify([ow, elk])); assert.ok(J.labelOf(s, `jobs/${JOB}/build/quick/quick.mp4`).open >= 1); writeFileSync(join(b, 'cut.json'), cutJ.replace('"dur":1.3', '"dur":0.5')); assert.ok(!QR.isFresh(JOB), 'an edit makes it old');
  });
  console.log(`\n${n} judge tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); }
