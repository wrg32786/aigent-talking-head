// Matching a dense kinetic style: word piles and rings round the person, the hero word of a call to action, text all the time,
// soft overlays under the titles, glitch off, phone shaped pages, and the look at a draft before the person sees it.
// Run: node tests/dense-style.test.mjs   (parts need ffmpeg, Chrome and Python with OpenCV; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'dense-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks'); process.env.SCENES_DIR = join(work, 'scenes');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), MEM = await import('../kit/studio/memory.mjs'), RR = await import('../kit/studio/render-review.mjs'), WEB = await import('../kit/web-media.mjs');
const { findChrome } = await import('../kit/chrome.mjs'), { safeLookup } = await import('../kit/repo-broll.mjs');
const WE = require('../kit/word-edits.cjs'), R = require('../kit/rules.cjs'), PT = require('../kit/phrase-titles.cjs'), SCN = require('../kit/scenes.cjs'), USE = require('../kit/effect-use.cjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const JOB = `dense-${process.pid}`, FACE = [330, 470, 750, 960, 380]; // where the face is in the drawn tests
const say = (text, from = 0.2, step = 0.34) => text.split(' ').map((word, i) => ({ start: +(from + i * step).toFixed(2), end: +(from + i * step + 0.28).toFixed(2), word }));
const py = (code, ...a) => JSON.parse(execFileSync(PY, ['-c', `import sys,json,numpy as np\nfrom PIL import Image\n${code}`, ...a.map(String)], { encoding: 'utf8', cwd: KIT }));
// stills of a captions.js: stills-front/ and stills-titles/ (the layer under the person)
const stills = (name, caps, times, { cut = {}, env = {} } = {}) => {
  const d = join(work, name); mkdirSync(d); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ in: 0, out: 12 }], ...cut }));
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, faceTrack: { fps: 8, zones: Array(100).fill(FACE) }, ...caps }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '12', times.join()], { cwd: d, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, STILLS_LAYERS: '1', FRAMECHECK: '1', TEXTCHECK: '0', FACECHECK: '0', THEME: 'neutral', ...env } }); return d;
};
const png = (d, layer, at) => join(d, `stills-${layer}`, `t${at.toFixed(2)}.png`);
// where a color is drawn: [x0, y0, x1, y1] or null
const box = (f, hex) => (existsSync(f) ? py(`a=np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(int);c=[int(sys.argv[2][i:i+2],16) for i in (1,3,5)]
y,x=np.where((abs(a[...,:3]-c).sum(2)<30)&(a[...,3]>230));print(json.dumps([int(x.min()),int(y.min()),int(x.max()),int(y.max())] if len(x)>40 else None))`, f, hex) : null);
const ink = (f, [x0, y0, x1, y1], over = 160) => (existsSync(f) ? py(`a=np.asarray(Image.open(sys.argv[1]).convert('RGBA'))[...,3];x0,y0,x1,y1,v=map(int,sys.argv[2:7]);print(int((a[y0:y1,x0:x1]>v).sum()))`, f, x0, y0, x1, y1, over) : 0);
const face = FACE.slice(0, 4);

try {
  await t('words: each word of a title has its own time, place, size, angle, curve, font, color, layer and stay', () => {
    const words = say('stop selling your time and buy success'), one = { say: 'selling your time and buy success', words: [{ word: 'selling', place: 'left', size: 'medium', angle: 90, color: '#ff0000' }, { word: 'your time', place: [1.2, 0.1], curve: 40, font: 'kaushan-script', stay: 1 }, { word: 'success', place: 'chest', size: 260, layer: 'behind', delay: 0.4 }] };
    const v = WE.validate({ titles: [one] }); assert.deepStrictEqual(v.errs, []); const caps = { flips: [] }; WE.applyCaptions(caps, v.edits, words); const f = caps.flips[0];
    assert.deepStrictEqual([f.build, f.layer, f.each.slice(0, 3).map(e => [e.i, e.n])], ['pile', 'behind', [[0, 1], [1, 2], [5, 1]]]); assert.deepStrictEqual(f.each.filter(e => e.layer === 'behind').map(e => e.i), [5], 'only the word that was set behind');
    for (const [bad, why] of [[{ word: 'nope' }, /not in the title/], [{ word: 'selling', place: 'moon' }, /place is/], [{ word: 'selling', size: 9 }, /size is/], [{ word: 'selling', font: 'comic' }, /no font/], [{ word: 'selling', angle: 500 }, /angle/], [{ word: 'selling', glow: 1 }, /unknown key/]]) assert.match(WE.validate({ titles: [{ ...one, words: [bad] }] }).errs.join(), why);
    assert.match(WE.validate({ titles: [{ say: 'buy success', hero: 'money' }] }).errs.join(), /hero/);
    const kept = MEM.saveEffect({ name: 'Side and chest', what: 'the first word beside the head, the third on the chest', type: 'title', make: { title: { effect: ['titleBuild:pile'], hero: 3, words: [{ word: 1, place: 'left' }, { word: 3, place: 'chest', size: 'huge' }, { word: 9, place: 'low' }] } }, use: USE.useOf('titleBuild:pile') }), again = { flips: [] };
    WE.applyCaptions(again, { ...WE.EMPTY(), ...MEM.editsOf(kept, { say: 'selling your time' }) }, words); assert.deepStrictEqual([again.flips[0].key, again.flips[0].each.map(e => [e.i, e.place])], ['time', [[0, 'left'], [2, 'chest']]], 'saved with word numbers, it fits other words');
    const h = { flips: [] }; WE.applyCaptions(h, WE.validate({ titles: [{ say: 'buy success', hero: 'buy' }] }).edits, words); assert.deepStrictEqual([h.flips[0].key, h.flips[0].text], ['buy', 'and|buy|success'], 'a marked hero stands on its own line, and the word that would be left hanging comes along');
  });

  await t('a pile drawn: words where they were put, off the face, under and over the person, gone when they should be; the rest place themselves', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the pile test');
    const T = (start, text, o) => ({ start, end: start + 3, mode: 7, phrase: true, text, words: text.split(' ').map((w, i) => [start + i * 0.2, start + i * 0.2 + 0.1, w]), build: 'pile', ...o });
    const d = stills('pile', { flips: [T(0, 'left behind chest gone', { key: 'chest', layer: 'behind', each: [{ i: 0, n: 1, place: 'left', color: '#ff0000' }, { i: 1, n: 1, place: 'above', layer: 'behind', color: '#00ff00', size: 'big' }, { i: 2, n: 1, place: 'chest', layer: 'front', color: '#0000ff', size: 'huge' }, { i: 3, n: 1, place: 'right', layer: 'front', stay: 1, color: '#ff00ff' }] }), T(4, 'I grew from zero to ten thousand followers in three months', { key: 'followers', color: '#ffcc00' })] }, [0.9, 2.5, 3.5, 6.9]);
    const at = hex => box(png(d, 'front', 0.9), hex), L = at('#ff0000'), B = at('#0000ff'), A = box(png(d, 'titles', 0.9), '#00ff00');
    assert.ok(L && L[2] < face[0], `left of the face: ${L}`); assert.ok(B && B[1] > face[3], `on the chest: ${B}`); assert.ok(A && A[3] < face[1] + 60 && !at('#00ff00'), `behind the person, above the head: ${A}`);
    assert.ok(at('#ff00ff') && !box(png(d, 'front', 2.5), '#ff00ff') && box(png(d, 'front', 2.5), '#0000ff'), 'a word leaves after its own time, the others stay'); assert.strictEqual(ink(png(d, 'front', 3.5), [0, 0, 1080, 1920]), 0, 'they clear together');
    const many = png(d, 'front', 6.9), key = box(many, '#ffcc00'); assert.ok(ink(many, [0, 100, 1080, 440]) > 3000 && ink(many, [0, 980, 1080, 1620]) > 3000, 'above the head and on the chest at once'); assert.ok(key && key[3] - key[1] > 120, `the key word is big: ${key}`);
    // a title that follows the head moves as much as the head does, and single words of an ordinary title have their own look too
    const m = stills('follow', { faceTrack: { fps: 8, zones: Array.from({ length: 100 }, (_, i) => { const x = Math.max(0, Math.min(90, (i - 12) * 6)); return [FACE[0] + x, FACE[1], FACE[2] + x, FACE[3], FACE[4]]; }) }, flips: [T(0, 'here', { key: 'here', end: 5, follow: true, color: '#ff0000' }), { ...T(6, 'one red word', { key: 'word', end: 9 }), build: 'word', each: [{ i: 1, n: 1, color: '#ff0000', angle: 20 }] }] }, [1, 4.5, 8]), h0 = box(png(m, 'front', 1), '#ff0000'), h1 = box(png(m, 'front', 4.5), '#ff0000');
    assert.ok(h0 && h1 && Math.abs(h1[0] - h0[0] - 90) < 12, `it follows the head: ${h0} ${h1}`); assert.ok(box(png(m, 'front', 8), '#ff0000'), 'one word of an ordinary title in its own color');
    for (const x of [0.9, 2.5, 6.9]) assert.ok(ink(png(d, 'front', x), face) < 60, 'never on the face'); assert.deepStrictEqual(JSON.parse(readFileSync(join(d, 'framecheck.json'), 'utf8')).flatMap(x => x.face), []);
  });

  await t('a full card has no face under its words, so the check names none; a sticker on the face is named', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the card test');
    const T = (start, o) => ({ start, end: start + 3, mode: 7, phrase: true, text: 'we are back | at that moment', key: 'moment', words: 'we are back at that moment'.split(' ').map((w, i) => [start + i * 0.2, start + i * 0.2 + 0.15, w]), color: '#56f0f4', ...o });
    const d = stills('card-face', { flips: [T(0, { build: 'card', place: 'face' }), { start: 4, end: 7, mode: 9, text: 'FIRST', shape: 'starburst', spikes: 8, color: '#56f0f4', layer: 'front', authoredBox: true, x: 0.5, y: 0.37, size: 150 }] }, [0.5, 2, 6.5]), F = JSON.parse(readFileSync(join(d, 'framecheck.json'), 'utf8'));
    assert.deepStrictEqual(F.map(x => x.face.length), [0, 0, 1], JSON.stringify(F.map(x => [x.t, x.face]))); assert.ok(F[1].texts[0].px > 60, 'and the card is up');
  });

  await t('"Comment X": X is the big word in the accent color, and it stays 2 s fully in with nothing over it', () => {
    const ask = x => { const w = x.split(' '), i = R.ctaWord(w); return i < 0 ? null : w[i]; }; assert.deepStrictEqual(['Comment COD and I will send you the guide', 'comment the word success', 'DM me GUIDE', 'type AI in the comments', 'comment below if you agree', 'my comment got ten likes', 'just type code', 'send me a message'].map(ask), ['COD', 'success', 'GUIDE', 'AI', null, null, null, null]);
    const words = say('and that is it Comment SKOOL and I will send you the whole guide today', 4), x = words.find(w => w.word === 'SKOOL').start, T = (start, end, text, o) => ({ start, end, mode: 7, phrase: true, build: 'word', text, ...o });
    const caps = { flips: [T(1, 2, 'hello there'), T(words[4].start, words[7].end, 'Comment SKOOL and I', { color: '#123456', layer: 'behind' }), T(words[8].start, words[10].end, 'will send you'), { mode: 8, start: x + 0.6, end: x + 3.6, bg: 'navy' }, { mode: 26, start: 4, end: 9 }] }, cut = { segs: [{ in: 0, out: 12 }], tail: 0.3, inserts: [{ file: 'a.mp4', at: x + 0.5, dur: 1, card: true }, { file: 'b.mp4', at: 1, dur: 1 }] };
    const f = R.heroCta(caps, words); assert.deepStrictEqual([f.text, f.key, f.layer, f.color, f.ask], ['Comment|SKOOL|and I', 'SKOOL', 'front', undefined, x]); R.holdCta(caps, cut);
    assert.ok(f.end >= x + R.TITLE_ENTER + 2 - 1e-6, `up to ${f.end}`); for (const q of caps.flips.filter(q => q !== f && [7, 8, 36].includes(q.mode))) assert.ok(q.end <= f.start + 0.01 || q.start >= f.end - 1e-6, JSON.stringify(q)); assert.ok(cut.inserts[0].skip || cut.inserts[0].at >= f.end - 1e-6, 'a card with its own words waits'); assert.strictEqual(cut.inserts[1].at, 1);
    const end = { flips: [T(9, 10, 'Comment SKOOL')] }, c2 = { segs: [{ in: 0, out: 10 }], tail: 0.3 }; R.heroCta(end, say('Comment SKOOL', 9)); R.holdCta(end, c2); assert.ok(10 + c2.tail - end.flips[0].ask >= 2.44, 'the last frame runs on'); const tail = c2.tail; R.holdCta(end, c2); assert.strictEqual(c2.tail, tail);
    const none = { flips: [T(1, 2, 'hello there'), { mode: 0, start: words[4].start, end: words[5].end, text: 'Comment SKOOL' }] }; assert.strictEqual(R.heroCta(none, words).text, 'Comment|SKOOL', 'no title says it: one is made'); assert.ok(!none.flips.some(f => f.mode === 0), 'and the caption does not say it again'); assert.strictEqual(R.heroCta({ flips: [] }, words), null, 'a reel without titles gets none'); assert.strictEqual(PT.keyIndex(say('Comment SKOOL and everything else')), 1);
  });

  await t('a reference that is never without text: the last words stay up until the next ones, through a pause too', () => {
    const WC = require('../kit/word-cover.cjs'), T = (start, end, text) => ({ mode: 7, start, end, text }), caps = { full: true, runningCaptions: false, flips: [T(0, 1, 'one'), T(1.7, 2.5, 'two'), { mode: 0, start: 2.6, end: 3, text: 'not drawn' }, T(4.2, 5, 'three'), T(9, 10, 'four')] };
    WC.stay(caps); const up = caps.flips.filter(f => f.mode === 7).map(f => [f.start, f.end]); assert.deepStrictEqual(up, [[0, 1.68], [1.7, 4.18], [4.2, 5], [9, 10]], 'a pause of four seconds is a pause'); const was = JSON.stringify(caps); WC.stay(caps); assert.strictEqual(JSON.stringify(caps), was, 'twice is the same');
    caps.flips[1].start = 1.2; WC.stay(caps); assert.strictEqual(caps.flips[0].end, 1.18, 'and it follows when the next words move'); delete caps.full; WC.stay(caps); assert.deepStrictEqual(caps.flips.filter(f => f.mode === 7).map(f => f.end), [1, 2.5, 5, 10]);
  });

  await t('"Comment" over the word they write is at least a third as tall, also in the safe area of a Reel', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the ask');
    const X = require('../kit/exports.cjs'), f = { start: 0, end: 4, mode: 7, phrase: true, build: 'word', text: 'Comment|SUCCESS', key: 'SUCCESS', cta: true, ask: 0.3, words: [[0, 0.3, 'Comment'], [0.3, 0.8, 'SUCCESS']] };
    for (const [k, caps] of [['ask', {}], ['ask-reels', { exportFrame: X.frameOf('reels') }], ['ask-anton', { fonts: 'anton' }]]) { const d = stills(k, { ...caps, flips: [f] }, [2]), w = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words, a = w.find(x => x.w === 'Comment' || x.w === 'COMMENT'), b = w.find(x => x.w === 'SUCCESS'); assert.ok(a && b && a.px >= b.px / 3 && a.px < b.px && a.box[1] < b.box[1], `${k}: ${a && a.px} over ${b && b.px}`); }
  });

  await t('density: no stretch of talk without words when the style is dense, and no titles where the person wants none', () => {
    const words = say('I left my job in March. It took two years to build this thing and nobody believed in it. Then one video changed everything for us and we never looked back at all'), end = words.at(-1).end, T = { start: words[6].start, end: words[6].start + 2, mode: 7, phrase: true, text: 'It took two years', words: words.slice(6, 10).map(w => [w.start, w.end, w.word]) };
    const caps = { runningCaptions: false, flips: [{ ...T }, { mode: 0, start: 0, end, text: 'not drawn' }] }, log = []; WE.fillGaps(caps, words, log); const up = caps.flips.filter(f => f.mode === 7).sort((a, b) => a.start - b.start); let at = 0;
    for (const f of up) { assert.ok(f.start - at < 1.2, `nothing from ${at} to ${f.start}`); at = f.end; } assert.ok(at >= end && up.every((f, i) => !i || f.start >= up[i - 1].end - 1e-6)); assert.ok(up.filter(f => f.fill).every(f => f.build === 'pile' && f.words.every(w => w[0] >= f.start - 1e-6)) && /dense text/.test(log[0]));
    const one = JSON.stringify(caps); WE.fillGaps(caps, words); assert.strictEqual(JSON.stringify(caps), one, 'twice is the same'); assert.ok(!WE.fillGaps({ flips: [{ mode: 0, start: 0, end, text: 'drawn' }] }, words).length, 'captions that run fill it');
    const b = join(work, 'jobs', 'd', 'build'); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'a.mp4': words.map(w => [w.start, w.end, w.word]) })); WE.write(dirname(b), { density: 'dense' });
    const go = locks => { writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: end + 0.3 }], ...(locks ? { locks } : {}) })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [] }) + ';\n'); WE.applyToBuild(b); return R.readCaptions(join(b, 'captions.js')).flips.length; }; assert.ok(go() > 2); assert.strictEqual(go({ maxTitles: 0 }), 0); assert.strictEqual(go({ maxTitles: 2 }), 2);
    const ref = Array.from({ length: 8 }, (_, i) => ({ start: i * 2, end: i * 2 + 1.8, text: 'five words on the screen' })); assert.deepStrictEqual([PT.densityOf(ref, 16), PT.densityOf(ref.map(x => ({ ...x, text: 'two words' })), 16), PT.densityOf(ref.slice(0, 3), 16)], ['dense', 'filled', null]);
    assert.strictEqual(WE.merge({ ...WE.EMPTY(), density: 'dense' }, WE.EMPTY()).density, 'dense'); assert.ok(WE.validate({ density: 'lots' }).errs.length);
  });

  await t('a scene may hold its last frame: hold is true, as the tool says; a title holds for a number of seconds', () => {
    const errs = (kind, e) => WE.validate({ [kind]: [{ say: 'survived', ...e }] }).errs.join(), words = say('I survived it'), scene = hold => { const caps = { flips: [] }; WE.applyCaptions(caps, WE.validate({ graphics: [{ say: 'survived', graphic: 'drifting-light', ...hold }] }).edits, words); return caps.flips[0].hold; };
    assert.deepStrictEqual([scene({ hold: true }), scene({ hold: 1 }), scene({ hold: false }), scene({})], [true, true, false, undefined], 'an edit saved with a number keeps working');
    assert.strictEqual(errs('graphics', { graphic: 'drifting-light', hold: true }), ''); assert.match(errs('graphics', { graphic: 'drifting-light', hold: 'yes' }), /hold is true or false/); assert.match(errs('titles', { hold: true }), /hold is a number from 0.5 to 6/); assert.strictEqual(errs('titles', { hold: 2 }), '');
  });

  await t('rings: big heavy letters round the whole head, under the person, never on the face; they turn, and grow past the camera at the end', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the rings test');
    const f = { start: 0, end: 4, mode: 7, phrase: true, text: 'every single day', key: 'single', build: 'ring', rings: 2, color: '#00ff00' }; assert.deepStrictEqual([R.resolveTitles({ flips: [f] }, {})[0].layer, R.resolveTitles({ flips: [f], personMask: false }, {})[0].layer], ['behind', 'front']);
    const d = stills('ring', { flips: [f] }, [1, 2.5, 3.95]), L = png(d, 'titles', 1), b = box(L, '#00ff00'), head = face[2] - face[0]; assert.ok(b && b[2] - b[0] >= head * 1.6 && b[3] - b[1] >= head * 1.6, `the inner ring is ${b && [b[2] - b[0], b[3] - b[1]]}, the head ${head} wide`); assert.ok(ink(L, [0, 0, 1080, 1920]) > 90000, 'heavy letters: ' + ink(L, [0, 0, 1080, 1920]));
    assert.strictEqual(ink(L, face), 0, 'not on the face, also under the person'); assert.strictEqual(ink(png(d, 'front', 1), [0, 0, 1080, 1920]), 0, 'all of it under the person'); assert.notStrictEqual(readFileSync(L, 'base64'), readFileSync(png(d, 'titles', 2.5), 'base64'), 'it turns');
    const z = box(png(d, 'titles', 3.95), '#00ff00'); assert.ok(!z || z[0] < 20 || z[1] < 20, `out past the camera: ${z}`);
    const m = stills('ring-no-mask', { personMask: false, flips: [f] }, [1]); assert.ok(ink(png(m, 'titles', 1), [0, 0, 1080, 1920]) === 0 && ink(png(m, 'front', 1), face) === 0, 'no cut-out of you: nothing crosses your face');
  });

  await t('card: the words fill a card as tall as the frame, it snaps to a strip on black for the rest, and no letter is ever on another', () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the card test');
    const f = { start: 0, end: 3, mode: 7, phrase: true, text: 'kept growing|the whole time', key: 'growing', build: 'card', words: [[0, 0.25, 'kept'], [0.3, 0.7, 'growing'], [1.2, 1.3, 'the'], [1.35, 1.6, 'whole'], [1.65, 2, 'time']] };
    const d = stills('card', { fonts: 'anton', lockup: { heroColor: '#cfff00' }, flips: [f] }, [0.9, 2.4]), [tall, strip] = [0.9, 2.4].map(x => box(png(d, 'front', x), '#cfff00')), size = b => [b[2] - b[0], b[3] - b[1]];
    assert.ok(size(tall)[0] > 900 && size(tall)[1] > 1500, `a full card: ${size(tall)}`); assert.ok(size(strip)[0] > 900 && size(strip)[1] > 400 && size(strip)[1] < 620, `a strip: ${size(strip)}`); assert.ok(box(png(d, 'front', 2.4), '#000000')[3] > 1900, 'on black');
    assert.deepStrictEqual(JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags, [], 'on no frame, also while the letters stretch in');
  });

  await t('overlays: an iris on a word, a soft drifting light, and none of them ever hides a title; a scene can sit behind the person', () => {
    const E = WE.validate({ graphics: [{ say: 'two', graphic: 'iris' }, { say: 'five', graphic: 'drifting-light', layer: 'behind' }] }), caps = { flips: [] }, words = say('one two three four five six'); assert.deepStrictEqual(E.errs, []); WE.applyCaptions(caps, E.edits, words); const [iris, light] = caps.flips;
    assert.deepStrictEqual([iris.draw, iris.at, iris.start < iris.at, light.draw, light.layer, light.soft, light.end - light.start >= 4], ['iris', words[1].start, true, 'drifting-light', 'behind', true, true]); assert.deepStrictEqual(R.scenesBehind(caps).length, 1);
    const sc = o => ({ id: 'ref-x', name: 'Panel', kind: 'effect', html: '<div class="p"></div>', css: '.p{position:absolute;inset:0;background:#ff0000}', seconds: 1, box: { x: 0, y: 0, w: 1, h: 1 }, ...o }); assert.ok(SCN.isSoft(sc({ name: 'Warm light leak' })) && !SCN.isSoft(sc({})) && !SCN.isSoft(sc({ name: 'Highlight' })) && !SCN.isSoft(sc({ name: 'Light leak', soft: false })));
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the overlay test');
    const T = (start, o) => ({ start, end: start + 2, mode: 7, phrase: true, text: 'GOOD', key: 'GOOD', color: '#00ff00', ...o }), S = (start, s, layer) => ({ start, end: start + 2, ...SCN.asFlip(s, '', { layer }) });
    const d = stills('over', { flips: [{ ...iris, start: 0.6, at: 1, end: 1.9 }, T(0), { ...light, layer: 'front', start: 2, end: 6 }, T(2), S(6.2, sc({}), 'front'), T(6), S(8.2, sc({ id: 'ref-y' }), 'behind'), T(8, { layer: 'behind' }), S(10.2, sc({ id: 'ref-z', name: 'Sun glow' }), 'front')] }, [1, 1.7, 4, 7, 9, 11.2]), F = x => png(d, 'front', x), alpha = (f, x, y) => py(`print(int(Image.open(sys.argv[1]).convert('RGBA').getpixel((int(sys.argv[2]),int(sys.argv[3])))[3]))`, f, x, y);
    assert.ok(alpha(F(1), 40, 1800) > 240 && alpha(F(1), 540, 715) === 0 && box(F(1), '#00ff00'), 'closed round the face, the title on top'); assert.ok(alpha(F(1.7), 540, 1100) === 0 && alpha(F(1.7), 60, 900) === 0, 'and open after the word');
    const soft = py(`a=np.asarray(Image.open(sys.argv[1]).convert('RGBA'))[...,3].astype(int)[1000:1900];print(json.dumps([int(a.max()),int(abs(np.diff(a,axis=1)).max()),int((a>4).sum())]))`, F(4)); assert.ok(soft[0] > 8 && soft[0] < 100 && soft[1] <= 4 && soft[2] > 100000, `faint, with no edge: ${soft}`);
    assert.ok(box(F(7), '#00ff00') && box(F(7), '#ff0000'), 'a full frame overlay that comes later: the title draws over it'); const B = png(d, 'titles', 9); assert.ok(box(B, '#ff0000') && box(B, '#00ff00') && !box(F(9), '#ff0000'), 'behind the person, and under the title there too');
    assert.ok(alpha(F(11.2), 540, 1200) > 10 && alpha(F(11.2), 540, 1200) < 130, 'a light somebody made is drawn faint too');
  });

  await t('glitch off: no bars, no colour split and no copied band cuts, also when the reference shakes', () => {
    const clips = join(work, 'clips'), rec = join(work, 'ref.Reel.md'), w = say('one two three four', 0.2).map(x => [x.start, x.end, x.word]); mkdirSync(clips);
    writeFileSync(join(clips, 'clips.json'), JSON.stringify({ src: 'x', clips: [1, 2, 3].map(i => ({ id: `clip-00${i}`, file: `clips/clip-00${i}.mp4`, dur: 2, status: 'keep', text: 'x', words: w })) }));
    writeFileSync(rec, ['---', 'videomd: 1', 'name: r', 'description: r', 'source:', '  file: r.mp4', '  duration: 6', 'shots: 3', 'lang: en', 'x-reel: 1', '---', '', '# r', '', '## Style', '- glitch: off', '', '## Shots', '', '```videomd-timeline', '#01 0-2 | framing close-up', '#02 2-4 | framing close-up | transition slice', '#03 4-6 | framing close-up | transition flash | shake on', '```', ''].join('\n'));
    execFileSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', clips, '--jobs', join(work, 'gl'), '--name', 'g', '--no-mask', '--draft', '--force', '--recipe', rec], { cwd: work, stdio: 'pipe' });
    const b = join(work, 'gl', 'g', 'build'), cut = JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')); assert.ok(cut.glitch === false && cut.hits.length, 'glitch is off, and the reference shakes'); assert.deepStrictEqual([R.readCaptions(join(b, 'captions.js')).glitchAt, cut.segs.map(s => s.transition)], [[], [undefined, 'cut', 'flash']]);
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the rest of the glitch test');
    // a draft from before: its captions still list bars on every cut
    const segs = [{ in: 0, out: 2 }, { in: 0, out: 2 }, { in: 0, out: 2, transition: 'glitch' }, { in: 0, out: 2, transition: 'flash' }], bars = (name, c) => { const d = stills(name, { glitchAt: [2, 4, 6], flips: [] }, [2.04, 4.04, 6.04], { cut: { segs, ...c } }); return [2.04, 4.04, 6.04].map(x => ink(png(d, 'front', x), [0, 0, 1080, 1920], 20) > 500); };
    assert.deepStrictEqual([bars('gl-on', {}), bars('gl-off', { glitch: false, hits: [[2.08, 18]] })], [[true, true, false], [false, true, false]], 'only where the cut is a glitch');
    if (!FF) return skip('no ffmpeg for the shake test');
    const d = join(work, 'shake'); mkdirSync(d); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=24:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-shortest', '-vf', 'drawbox=120:0:30:480:white:fill', '-pix_fmt', 'yuv420p', join(d, 'a.mp4')]);
    const colour = glitch => { writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 2, fadeIn: 0 }], hits: [[1, 20]], vignette: false, ...glitch })); execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'o.mp4'], { cwd: d, stdio: 'pipe', env: { ...process.env, SAMPLE_SCALE: '270x480', SAMPLE_FAST: '1' } }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1.04', '-i', join(d, 'o.mp4'), '-frames:v', '1', join(d, 'f.png')]); return py(`a=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int);print(int((a.max(2)-a.min(2)).max()))`, join(d, 'f.png')); };
    const on = colour({}), off = colour({ glitch: false }); assert.ok(on > 60 && off < 25, `colour split on ${on}, off ${off}`);
  });

  await t('a web page as a phone shows it: 9:16, scrolled to the words that are meant, without the cookie box', async () => {
    if (!CHROME || !CV) return skip('no Chrome or no Python with OpenCV for the phone page test');
    const site = createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#fff}section{height:900px}h2{background:#00aa00;height:60px;margin:0}#c{position:fixed;bottom:0;left:0;right:0;height:240px;background:#111}</style><section>Top</section><section><h2>Pricing</h2></section><section></section><div id="c">We use cookies</div>')); await new Promise(ok => site.listen(0, '127.0.0.1', ok));
    const pub = '93.184.216.34', real = safeLookup(), lookup = (h, o, cb) => (h === pub ? cb(null, '127.0.0.1', 4) : real(h, o, cb)), url = `http://${pub}:${site.address().port}/`, f = join(work, 'p.jpg'), look = () => py(`im=Image.open(sys.argv[1]).convert('RGB');a=np.asarray(im).astype(int);g=np.where((abs(a-(0,170,0)).sum(2)<60).any(1))[0];print(json.dumps([im.size,int(g.min()) if len(g) else None,int(a[1800].mean())]))`, f);
    try {
      await WEB.snap(url, f, { phone: true, find: 'pricing', lookup }); const [size, y, foot] = look(); assert.deepStrictEqual(size, [1080, 1920]); assert.ok(y > 250 && y < 650 && foot > 240, `the words in the upper part, no box over the foot: ${y}, ${foot}`);
      await WEB.snap(url, f, { phone: 'frame', find: 'pricing', lookup }); assert.deepStrictEqual(look()[0], [1080, 1920]); await assert.rejects(WEB.snap(url, f, { phone: true, find: 'not on it', lookup }), /not on that page/); await assert.rejects(WEB.snap('http://127.0.0.1:1/', f, { phone: true, lookup }), /only public pages/);
    } finally { site.closeAllConnections(); site.close(); }
    let o; const io = { snap: async (u, out, x) => { o = x; writeFileSync(out, 'jpg'); return { final: u, title: 'T' }; }, vault: async () => 'br1' }; await WEB.capturePage({ url: 'acme.test', phone: true, find: 'Pricing', dir: join(work, 'pages') }, io); assert.deepStrictEqual([o.phone, o.find], [true, 'Pricing']);
  });

  await t('the look at a draft: flags what is off on its frames, and puts them next to the reference', async () => {
    const shot = (n, o) => ({ n, t: n, shows: { face: [], covered: null, texts: [{ text: 'big', px: 200 }], ...o } }), words = say('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen');
    const F = RR.frameFlags([shot(1, {}), shot(2, { texts: [] }), shot(3, { face: ['oops'] }), shot(4, { covered: 0.4 }), shot(5, { texts: [{ text: 'gone', px: 0, hidden: true }, { text: 'x', px: 40 }] })], words, { big: 0.1 }); assert.deepStrictEqual(F.map(f => [f.card, f.check]), [[2, 'no text'], [3, 'text on the face'], [4, 'title covered'], [5, 'title covered'], [5, 'text too small']]);
    assert.ok(!RR.frameFlags([shot(1, { covered: 0.5, texts: [{ text: 'r', px: 70, ring: true }] })], words, { big: 0.1 }).length, 'a ring is half behind on purpose'); assert.strictEqual(RR.bigOf([{ t0: 0, t1: 2, box: [0, 0, 1, 0.1] }, { t0: 0, t1: 2, box: [0, 0, 1, 0.02] }]), 0.1);
    // a page of small texts with a stamp over it, up for 0.2 s, is one moment of the reference and not a hundred (night test, 12-16: "in the reference it is 47.8%", on 14 cards)
    const page = Array.from({ length: 100 }, () => ({ t0: 3.8, t1: 4, box: [0, 0, 0.1, 0.01] })); assert.strictEqual(RR.bigOf([{ t0: 0, t1: 3.6, box: [0, 0, 1, 0.16] }, ...page, { t0: 3.8, t1: 4, box: [0, 0, 1, 0.48] }]), 0.16); assert.strictEqual(RR.bigOf([]), null);
    const tiny = RR.frameFlags([shot(1, { texts: [{ text: 'a', px: 96 }] }), shot(2, {}), shot(3, { texts: [{ text: 'b', px: 60 }] }), shot(6, { texts: [{ text: 'c', px: 100 }] })], words, { big: 0.16 }); assert.deepStrictEqual(tiny.map(f => [f.card, f.check, f.what]), [[1, 'text too small', 'on cards 1, 3 and 6 the biggest word is 3.1 to 5.2% of the frame tall, in the reference it is usually 16.0%']], 'said once');
    // notes that were not true (take 4, 12-16): a title gone in the middle of a whip, and no words while a logo or their own review card is the picture
    const gone = k => RR.frameFlags([{ ...shot(1, { face: ['oops'], texts: [{ text: 'gone', px: 0, hidden: true }] }), k }], words).map(f => f.check);
    assert.deepStrictEqual([gone('x0'), gone('m7'), gone(0)], [['text on the face'], ['text on the face'], ['no text', 'text on the face', 'title covered']], 'a still of a transition or a camera move is not where words are missed, and a word on a face still is');
    const up = { flips: [{ mode: 5, start: 1, end: 2, logo: 'a.svg', text: '' }, { mode: 39, start: 2, end: 3, scene: 'wordmark', html: '<b></b>' }, { mode: 39, start: 3, end: 4, scene: 'drifting-light', draw: 'drifting-light', soft: true }] }, clips = { segs: [{ in: 0, out: 12 }], inserts: [{ at: 4, dur: 1, own: true }, { at: 5, dur: 1 }, { at: 6, dur: 1, own: true, place: 'pip' }, { at: 7, dur: 1, own: true, skip: true }] }, shown = RR.pictured(up, clips);
    assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7].filter(i => RR.frameFlags([{ ...shot(i, { texts: [] }), t: i + 0.5 }], words.concat(say('and on it goes for a while more', 5.3)), { shown }).length), [3, 5, 6, 7], 'a light, a stock clip and a small picture still need the words');
    const talk = say('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen'), quiet = own => RR.findings({ runningCaptions: false, flips: [] }, { segs: [{ in: 0, out: 6 }], inserts: [{ at: 0, dur: 6, ...own }] }, talk).filter(f => f.check === 'no text').length; assert.deepStrictEqual([quiet({ own: true }), quiet({})], [0, 1], 'and the same over the whole timeline');
    if (!FF || !CHROME || !CV) return skip('no ffmpeg, Chrome or Python with OpenCV for the rest of the draft review test');
    const build = join(ROOT, 'jobs', JOB, 'build'), lines = ['I quit my job to film elk.', 'Nothing happened for two weeks.', 'Comment COD for the guide.'], ws = lines.flatMap((l, i) => say(l, i * 3 + 0.1, 0.3)); mkdirSync(join(build, 'storyboard'), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=24:d=10', '-pix_fmt', 'yuv420p', join(build, 'take.mp4')]); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': ws.map(w => [w.start, w.end, w.word]) })); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 9 }] }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [{ mode: 7, start: 0.1, end: 2, text: 'quit', key: 'quit', phrase: true, size: 60 }, { mode: 0, start: 3, end: 5, text: 'Nothing happened' }] }) + ';\n');
    writeFileSync(join(build, 'storyboard', 'cards.json'), JSON.stringify([0, 1, 2].map(i => ({ n: i + 1, start: i * 3, end: i * 3 + 2.6, cuts: [] })))); await assert.rejects(RR.reviewDraft({ job: JOB }), /previews/); execFileSync(process.execPath, [join(KIT, 'studio', 'board-preview.mjs'), build], { stdio: 'pipe' });
    const ref = join(work, 'ref'), item = { id: 1, out: ref, file: join(work, 'ref.mp4'), status: 'ready', title: 'The cod reel' }; mkdirSync(ref); writeFileSync(join(ref, 'Reel.md'), '# x\n'); const s = C.defaultState(); Object.assign(s, { job: JOB }); Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: [item], out: ref, file: item.file });
    FX.save(FX.target(s, 1), [{ id: 'a', kind: 'text', studio_effect: 'titleBuild:pile', status: 'has', description: 'a pile of words', times: [{ start: 0, end: 1 }] }]); const jpg = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=navy:s=360x640:d=1', '-frames:v', '1', '-f', 'mjpeg', '-']);
    MEM.put('references', MEM.slug(FX.target(s, 1).key), { title: 'The cod reel', frames: [{ file: 'frame-1.jpg', t: 1, moments: ['hook'], shows: ['BIG WORDS (huge, above the head)'] }] }, { 'frame-1.jpg': jpg, 'text.json': JSON.stringify([{ t0: 0, t1: 2.8, text: 'BIG', box: [0.1, 0.1, 0.8, 0.12] }, { t0: 2.9, t1: 8, text: 'WORDS', box: [0.1, 0.1, 0.8, 0.11] }]) });
    assert.ok(RR.draftNotSeen(s)); const r = await RR.reviewDraft(s), has = k => r.flags.some(f => f.check === k); assert.ok(has('no text') && has('text too small'), JSON.stringify(r.flags)); assert.ok(r.sheets[0].reference && existsSync(r.sheets[0].file) && /BIG WORDS/.test(JSON.stringify(r.sheets[0].side)), JSON.stringify(r.sheets)); assert.ok(!RR.draftNotSeen(s));
  });

  await t('everything new is in the effect catalog with how to use it, and in the skills', () => {
    const ids = ['titleStyle:hero-word', 'titleBuild:pile', 'titleBuild:ring', 'titleDensity:dense', 'graphic:drifting-light', 'graphic:iris', 'cutaway:phone-page'], known = new Set(FX.effectCatalog().map(x => x.id)), skill = ['SKILL.md', 'CHAT-FIRST.md', 'EFFECT-INVENTORY.md', 'SKILL-INDEX.md', 'chat-agent-prompt.md'].map(f => readFileSync(join(ROOT, 'skills', 'aigent-studio', f), 'utf8')).join('\n');
    for (const id of ids) { assert.ok(known.has(id), id); assert.deepStrictEqual(USE.useErrs(USE.useOf(id)), [], id); assert.ok(skill.includes(id), `${id} is in no skill`); } for (const x of ['studio_review_draft', 'capture_page', 'density']) assert.ok(skill.includes(x), x);
    const s = C.defaultState(); Object.assign(s.reference, { mode: 'look', queue: [], active: null }); assert.ok(FX.guide({ ids: ['graphic:iris'] })[0].use.example);
  });
  console.log(`\n${n} dense style tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); }
