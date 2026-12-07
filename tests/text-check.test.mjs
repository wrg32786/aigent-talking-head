// The text check (kit/text-check.cjs): what the owner circled in the Loop 3 reel is caught by itself, and Studio's own placing has none of it.
// Each case is drawn by the real overlay (kit/render.mjs, the one the storyboard, the quick preview and the render use).
// Run: node tests/text-check.test.mjs   (needs Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), require = createRequire(import.meta.url), X = require('../kit/exports.cjs'), WE = require('../kit/word-edits.cjs'), TC = require('../kit/text-check.cjs');
const { findChrome } = await import('../kit/chrome.mjs'), F = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'loop3-frames.json'), 'utf8')).frames;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const CHROME = (() => { try { return existsSync(findChrome()); } catch { return false; } })();

const base = { captionStyle: 'one-word', runningCaptions: false, fonts: 'anton', lockup: { heroColor: '#d1fc00', partnerColor: '#ffffff' }, titleEntrance: 'none', titleFlicker: false };
// one look at a captions.js: the flags, and the layout behind them
function look(flips, { face = null, said = '', secs = 2, caps = {} } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'textcheck-'));
  try {
    const w = said.split(' ').filter(Boolean), step = 0.6 / Math.max(1, w.length), words = w.map((x, i) => [+(i * step).toFixed(3), +((i + 1) * step).toFixed(3), x]);
    for (const f of flips) if (f.mode === 7 && !f.words && f.text === said) f.words = words.map(x => [...x]);
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...base, ...(face ? { faceTrack: { fps: 8, zones: Array(Math.ceil(secs * 8) + 1).fill(face) } } : {}), ...caps, flips }) + ';\n');
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: secs }], tail: 0 })); writeFileSync(join(d, 'words.json'), JSON.stringify({ 'a.mp4': words }));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(secs)], { cwd: d, stdio: 'pipe', env: { ...process.env, SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    const read = f => JSON.parse(readFileSync(join(d, f), 'utf8')); return { ...read('textflags.json'), layout: read('layout.json'), shown: read('shown.json') };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
// as he saw it: every word where it was, with nothing moved out of its way. asked: the same words placed by Studio
const frame = (id, o) => { const f = structuredClone(F[id]); return o && o.asked ? look(f.flips.map(x => (x.each ? { ...x, each: f.asked } : x)), { face: f.face, said: f.said, ...o }) : look(f.flips, { face: f.face, said: f.said, caps: { layout: false } }); };
const has = (r, check, ...words) => r.flags.find(f => f.check === check && words.every(w => f.words.join(' ').toLowerCase().includes(w.toLowerCase())));
const say = r => JSON.stringify(r.flags.map(f => `${f.at} ${f.check}: ${f.what}`), null, 1);

if (!CHROME) { console.log('skipped: no Chrome to draw the overlay with'); process.exit(0); }

// ---------- the owner's four frames ----------
t('KEPT GROWING: letters drawn on other letters inside one card, and stretched', () => {
  const r = frame('kept-growing'), a = has(r, 'letters on letters', 'KEPT', 'WHOLE'), b = has(r, 'stretched', 'KEPT');
  assert.ok(a && a.at < 0.2 && a.end > 0.4 && /nobody can read/.test(a.what) && a.fix, say(r)); assert.ok(b && /stretched tall/.test(b.what), say(r));
  assert.ok(!has(r, 'on the face'), 'a card that fills the frame covers no face');
});
t('RADIO over the caption line', () => { const r = frame('radio'), f = has(r, 'text on text', 'RADIO', 'weeks'); assert.ok(f && /the title "RADIO" sits on the small caption/.test(f.what), say(r)); });
t('SYSTEM OPERATING: the wrong order, aigent-os stretched, and the words on each other', () => {
  const r = frame('system-operating'), o = has(r, 'word order', 'SYSTEM', 'OPERATING'), s = has(r, 'stretched', 'aigent-os');
  assert.ok(o && /it reads "SYSTEM OPERATING", and "OPERATING SYSTEM" is what is said/.test(o.what), say(r)); assert.ok(s && /3\.\d times off/.test(s.what), say(r)); assert.ok(has(r, 'text on text', 'SYSTEM', 'aigent-os'), say(r));
});
t('DUNES: "in the" under the word it comes before', () => { const r = frame('dunes'); assert.ok(has(r, 'word order', 'DUNES', 'the'), say(r)); assert.ok(!has(r, 'text on text'), say(r)); });

// ---------- the same words, placed by Studio ----------
t('what the agent had asked for, placed by Studio: nothing is on anything, and it reads as it is said', () => {
  for (const id of ['radio', 'dunes']) for (const ex of [null, 'reels']) { const r = frame(id, { asked: true, caps: ex ? { exportFrame: X.frameOf(ex) } : {} }); assert.deepStrictEqual(r.flags, [], `${id} ${ex || ''} ${say(r)}`); }
  const f = structuredClone(F['system-operating']), r = look([{ ...f.flips[1], each: f.asked }], { face: f.face, said: f.said, caps: { exportFrame: X.frameOf('reels') } }); assert.deepStrictEqual(r.flags, [], say(r));
  const w = Object.fromEntries(r.shown.words.map(x => [x.w, x.box])); assert.ok(w.SYSTEM[1] > w.OPERATING[1] || w.SYSTEM[0] > w.OPERATING[0] + w.OPERATING[2] * 0.8, 'OPERATING before SYSTEM');
});

// ---------- the other checks ----------
t('text on the face, text cut off by the frame, and what is fine', () => {
  const T = (text, lock, o = {}) => ({ mode: 7, start: 0, end: 2, text, phrase: true, build: 'word', lock, ...o }), face = [380, 640, 700, 1000, 560];
  // locked on the face. Where the person cannot be cut out it stays in front of the face, and that is said. Where they can, the head goes in front of it
  // (kit/head-front.cjs), and what is said is that the head hides too much of it
  const on = look([T('SUCCESS', { at: [0.5, 0.43], width: 0.6 })], { face, caps: { personMask: false } }); assert.ok(has(on, 'on the face', 'SUCCESS') && /locked there/.test(on.flags[0].what), say(on));
  const under = look([T('SUCCESS', { at: [0.5, 0.43], width: 0.6 })], { face }); assert.ok(under.flags.length === 1 && has(under, 'head', 'success') && /the head hides \d+ percent of the title|behind the face from the eyes down/.test(under.flags[0].what) && /locked/.test(under.flags[0].fix), say(under));
  const off = look([T('SUCCESS', { at: [0.95, 0.2], width: 0.5 })], { face }); assert.ok(has(off, 'cut off', 'SUCCESS'), say(off));
  const fine = look([T('SUCCESS', { at: [0.5, 0.2], width: 0.8 })], { face }); assert.deepStrictEqual(fine.flags, [], say(fine));
});
t('four words that touch for one frame are no mistake, for a fifth of a second they are', () => {
  const w = (x, i) => ({ el: 't', kind: 'title', w: x, box: { x: 100 + i * 20, y: 100, w: 200, h: 80, px: 80 }, alpha: 1, color: '#fff', st: 1, font: 'f', from: 0, to: 2 }), run = frames => { const T = TC.start({ fps: 24 }); for (let f = 0; f < 24; f++) T.frame(f, f / 24, f < frames ? ['a', 'b', 'c', 'd'].map(w) : [], null); return T.end().map(x => x.check); };
  assert.deepStrictEqual([run(1), run(5)], [[], ['letters on letters']]);
});

t('a script word over a bold one is no mistake, two words of one color on each other are', () => {
  const css = 'div{position:absolute;left:0;right:0;top:200px;text-align:center;font:900 260px Arial;color:#f2b632}i{position:absolute;left:0;right:0;top:330px;text-align:center;font:italic 700 150px Georgia,serif;color:#e8462a}', page = (a, b, c = css) => ({ mode: 39, start: 0, end: 2, scene: 'ref-x', html: `<div>${a}</div><i>${b}</i>`, css: c, seconds: 2, x: 0, y: 0, w: 1, h: 1, layer: 'front' });
  const good = look([page('GOOD', 'affordable')]); assert.deepStrictEqual(good.flags, [], say(good));
  const bad = look([page('GOOD', 'affordable', css.replace('#e8462a', '#f2b632'))]); assert.ok(has(bad, 'letters on letters', 'GOOD'), say(bad));
});

t('a brush title as its reel has it: the small line sits on the foot of the bold word, and stands clear of one in its own color', () => {
  const look2 = sub => look([{ mode: 7, start: 0, end: 2, phrase: true, text: 'Good|affordable|microphone', key: 'Good', stack: 'italic-over' }], { caps: { fontRoles: { hero: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'], pair: { key: '#ffc141', over: '#ed4729', sub } } } });
  const good = look2('#ffffff'); assert.deepStrictEqual(good.flags, [], say(good)); const same = look2('#ffc141'); assert.deepStrictEqual(same.flags, [], say(same));
});

// ---------- locks ----------
t('a locked title keeps its place and its size, whatever is there; the others go round it', () => {
  const lock = { at: [0.5, 0.2], width: 0.7 }, card = { mode: 39, start: 0, end: 2, scene: 'ref-c', html: '<b>{{text}}</b>', css: 'b{font:700 40px Arial;color:#fff}', seconds: 2, x: 0.2, y: 0.19, w: 0.6, h: 0.04, layer: 'front', text: 'a small line of words' };
  for (const ex of [null, 'reels', 'tiktok']) {
    const r = look([{ mode: 7, start: 0, end: 2, text: 'COD', phrase: true, build: 'word', lock }, card], { face: [380, 640, 700, 1000, 560], caps: ex ? { exportFrame: X.frameOf(ex) } : {} }), e = r.layout.elements.find(x => x.text === 'COD'), b = e.final;
    assert.ok(Math.abs((b.x0 + b.x1) / 2 - 540) < 14 && Math.abs((b.y0 + b.y1) / 2 - 384) < 14 && Math.abs(b.x1 - b.x0 - 756) < 24, `${ex}: ${JSON.stringify(b)}`); assert.ok(!has(r, 'text on text'), `${ex}: ${say(r)}`);
  }
});
t('locks are checked, and reach the title', () => {
  const ok = WE.validate({ titles: [{ say: 'cod', lock: { at: [0.5, 0.2], width: 0.8 }, words: [{ word: 'cod', at: [0.5, 0.3] }] }] }); assert.deepStrictEqual(ok.errs, []);
  for (const lock of [true, {}, { at: [2, 0] }, { width: 3 }, { x: 1 }]) assert.ok(WE.validate({ titles: [{ say: 'cod', lock }] }).errs.some(e => /lock is/.test(e)), JSON.stringify(lock));
  const caps = { runningCaptions: false, flips: [] }; WE.applyCaptions(caps, WE.validate({ titles: [{ say: 'fly fishing cod', lock: { at: [0.5, 0.2] }, words: [{ word: 'cod', at: [0.5, 0.3] }] }] }).edits, [['fly', 0], ['fishing', 0.3], ['cod', 0.6]].map(([word, start]) => ({ word, start, end: start + 0.3 })));
  assert.deepStrictEqual([caps.flips[0].lock, caps.flips[0].build, caps.flips[0].each], [{ at: [0.5, 0.2] }, 'pile', [{ i: 2, n: 1, at: [0.5, 0.3] }]]);
});
console.log(`\n${n} text check tests passed`);
