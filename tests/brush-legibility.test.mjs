// A brush word reads like the reel it is taken from (kit/brush-title.cjs, kit/brush-check.cjs). In Loop 4d "IN THE / DUNES" lay over WEEKS in three thin
// words on two lines, 45 percent as wide as it, and "DOES A" ran out past JOB. In the reel (DgX1p06g24W, measured on its frames 2026-12-05) the brush line is one
// word, CREATION 101 percent as wide as CONTENT and AFFORDABLE 109 percent of GOOD, with strokes of 19 to 23 px in a 1080 frame.
// Run: node tests/brush-legibility.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'brush-legibility-'));
const BT = require('../kit/brush-title.cjs'), BC = require('../kit/brush-check.cjs'), R = require('../kit/rules.cjs'), J = await import('../kit/studio/judge.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const S = R.titleSizes(), words = s => s.split(' ');

try {
  await t('the brush line is one word, or two that fit, said after the gold word: Loop 4d gets DUNES, and the small words between are left out', () => {
    const dunes = BT.rows(words('I spent two weeks in the dunes'), 3, 3, () => true);
    assert.deepStrictEqual([dunes.rows, dunes.over, [...dunes.skip]], [[['I', 'spent', 'two'], ['weeks'], ['in', 'the', 'dunes']], 2, [4, 5]], 'three words are too many for one brush line: the key word only');
    const fit = BT.rows(words('a job for life'), 1, 1, () => true), not = BT.rows(words('a job for life'), 1, 1, () => false);
    assert.deepStrictEqual([fit.rows[fit.over], [...fit.skip], [...not.skip]], [['for', 'life'], [], [2]], 'FOR LIFE when it fits across JOB, else LIFE alone');
    // lap1: a brush word lies across the foot of the key word, so it is one said after it. Said before (OWNS A before JOB, YOU'RE before AWAY) it lay on the top
    assert.deepStrictEqual(['and each one owns a job', 'can run while you\'re away'].map(x => { const w = words(x), r = BT.rows(w, w.length - 1, w.length - 1); return [r.rows.length, r.over]; }), [[2, -1], [2, -1]], 'nothing after it: the words before stay small and none lies over it');
    // the two lockups of the reel stay as they are
    assert.deepStrictEqual([BT.rows(words('content creation'), 0, 0).rows, BT.rows(words('good affordable microphone'), 0, 0).rows], [[['content'], ['creation']], [['good'], ['affordable'], ['microphone']]]);
    assert.deepStrictEqual([...BT.rows(words('two weeks in Montana'), 1, 1, l => l.length < 2).skip], [2], 'a name after a small word: the name');
  });
  await t('a brush line stays inside the word under it, and a lone one is as tall as the reel has it', () => {
    const key = { tall: 140, wide: 400 }, long = { w: 600, asc: 84, desc: 2, cap: 80, caps: true }, short = { w: 260, asc: 84, desc: 2, cap: 80, caps: true };
    assert.ok((BT.fit(S, { ...key, over: long }).over * long.w) / 100 <= key.wide * 1.04 + 0.5, 'never wider than the key word, as DOES A was');
    const h = (BT.fit(S, { ...key, over: short }).over * 86) / 100; assert.ok(h > 0.75 * key.tall && h <= key.tall + 0.5, `a short brush word alone is about as tall as the capitals under it, like CREATION: ${h}`);
    assert.ok(BT.fits(S, { ...key, over: short }) && !BT.fits(S, { ...key, over: { ...long, w: 1400 } }));
  });
  await t('the gate: Loop 4d is flagged as narrow and as running out, the reel is not, and so are thin strokes and a brush word of the gold word\'s color', () => {
    const inFace = () => 0, w = (word, font, x, y, ww, h, o = {}) => ({ kind: 'title', stack: true, alpha: 1, el: '7@0.9#0', start: 0.9, w: word, font, color: font === 'Alumni Sans' ? '#f3c45d' : '#ec472c', box: { x, y, w: ww, h, px: h }, ...o });
    const run = (L, o = {}) => { const c = BC.start({ fps: 24, sizes: S, inFace, stroke: () => 24, accent: 'Protest Revolution', ...o }); for (let f = 0; f < 12; f++) c.frame(f, f / 24, L); return c.end().map(x => x.what); };
    // measured on the Loop 4d board (x2 for a 1080 frame): WEEKS 160 to 930, IN THE 370 to 718; JOB 200 to 594, DOES A 180 to 636
    assert.deepStrictEqual(run([w('WEEKS', 'Alumni Sans', 160, 370, 770, 200), w('IN', 'Protest Revolution', 370, 470, 120, 90), w('THE', 'Protest Revolution', 510, 470, 208, 90)]).filter(m => m.includes("as wide as")), ['the brush line "IN THE" is 45 percent as wide as "WEEKS", in the reels this style is from it is as wide as the word under it: it reads small and thin']);
    assert.deepStrictEqual(run([w('JOB', 'Alumni Sans', 200, 420, 394, 270), w('DOES', 'Protest Revolution', 180, 380, 330, 150), w('A', 'Protest Revolution', 540, 380, 96, 150)]).filter(m => m.includes("as wide as")), ['the brush line "DOES A" is 116 percent as wide as "JOB": it runs out past the word under it']);
    // A width and stroke that both pass can still leave an undersized emphasis word.
    const gold = w('SHELTER', 'Alumni Sans', 100, 200, 500, 200);
    const brush = h => w('NOW', 'Protest Revolution', 100, 350, 500, h);
    assert.match(run([gold, brush(146)]).join(), /73 percent of the cap height/);
    assert.deepEqual(run([gold, brush(160)]), []);
    const tallShort = w('NOW', 'Protest Revolution', 250, 350, 180, 160);
    assert.deepEqual(run([gold, tallShort]), [], 'a short word as tall as the capitals can be narrow');
    const detail = { ...tallShort, brushEmphasis: false };
    assert.match(run([gold, detail], { stroke: () => 8 }).join(), /8 px, below the 19 px/);
    // the reel: CREATION over CONTENT, AFFORDABLE across GOOD with MICROPHONE on its foot
    assert.deepStrictEqual(run([w('CONTENT', 'Alumni Sans', 134, 290, 822, 170), w('CREATION', 'Protest Revolution', 132, 410, 830, 172)]), []);
    assert.match(run([w('GOOD', 'Alumni Sans', 172, 240, 740, 280), w('AFFORDABLE', 'Protest Revolution', 136, 330, 808, 116, { brushEmphasis: false }), w('MICROPHONE', 'Alumni Sans', 340, 496, 400, 66)]).join(), /cap height/);
    assert.deepStrictEqual(run([w('CONTENT', 'Alumni Sans', 134, 290, 822, 170), w('CREATION', 'Protest Revolution', 132, 410, 830, 172)], { stroke: () => 14 }), ['the strokes of the brush word "CREATION" are 14 px, below the 21 px needed to read it at this size']);
    assert.deepStrictEqual(run([w('CONTENT', 'Alumni Sans', 134, 290, 822, 170), w('CREATION', 'Protest Revolution', 132, 410, 830, 172, { color: '#eebb55' })]), ['the brush word "CREATION" is nearly the color of "CONTENT" under it: it does not stand out']);
  });
  await t('a single obscured glyph fails the judge even if the rest of its line reads', () => {
    const base = {kind: 'title', el: 'title', start: 0, stack: true, alpha: 1, d: [], w: 'MAP',
      font: 'Bold', color: '#ddbb33', box: {x: 0, y: 0, w: 60, h: 40, px: 40}};
    const brush = {...base, w: 'out', font: 'Brush', color: '#ee4433', box: {...base.box, y: 20}};
    const run = covered => {
      const readInk = q => {
        const mask = new Uint8Array(60 * 40 * 4);
        for (let y = 0; y < 40; y++) for (let x = 0; x < 60; x++) {
          if (q === base ? x % 20 < 14 : x < 14 && y >= 40 - covered) mask[(y*60 + x)*4 + 3] = 255;
        }
        return mask;
      };
      const check = BC.start({readInk, accent: 'Brush', stroke: () => 15, flips: [{start: 0, overShare: .8}]});
      for (let f = 0; f < 12; f++) check.frame(f, f / 24, [base, brush]);
      return check.end();
    };
    assert.deepEqual(run(14), [], '35 percent visible overlap is allowed');
    assert.match(run(18)[0].what, /45 percent of a letter/);
  });
  await t('the judge: a small word the brush line leaves out is the title\'s, not a missing word', () => {
    const said = [['I', 0.25], ['spent', 0.34], ['two', 0.54], ['weeks', 0.82], ['in', 1.02], ['the', 1.19], ['dunes', 1.29]].map(([word, start]) => ({ word, start, end: start + 0.15 }));
    const shown = { fps: 24, frames: 72, words: ['I', 'spent', 'two', 'WEEKS', 'DUNES'].map((w, i) => ({ w, a: 6 + i * 4, b: 60, full: [6 + i * 4, 60], px: 80, kind: 'title', at: 0.25 })) };
    assert.deepStrictEqual(J.wordsOnScreen(said, shown).filter(w => w.why).map(w => w.word), ['in', 'the'], 'without the note they are missing');
    assert.deepStrictEqual(J.wordsOnScreen(said, { ...shown, left: [{ w: 'in', t: 1.02, a: 0.25, b: 2.5 }, { w: 'the', t: 1.19, a: 0.25, b: 2.5 }] }).filter(w => w.why), []);
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  // a title drawn by the render's own page, with the fonts and capitals of Loop 4d: where each word is, and the flags of the gate
  const draw = flip => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), ws = flip.text.split(/[ |]/).map((w, i) => [+(0.2 + i * 0.15).toFixed(2), +(0.33 + i * 0.15).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, flips: [{ start: 0.2, end: 2.6, mode: 7, phrase: true, snap: false, build: 'word', words: ws, stack: 'italic-over', place: 'above', ...flip }] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
    const j = f => JSON.parse(readFileSync(join(d, f), 'utf8')), sh = j('shown.json'), of = w => { const x = sh.words.find(q => q.w === w); return x && { x: x.box[0] * 1080, y: x.box[1] * 1920, w: x.box[2] * 1080, h: x.box[3] * 1920 }; };
    return { dir: d, of, on: sh.words.map(q => q.w), left: (sh.left || []).map(x => x.w), flags: j('textflags.json').flags.filter(f => f.check === 'brush').map(f => f.what) }; };
  if (chrome) await t('a brush spans the shorter bold line and only crosses the foot of each bold word', () => {
    for (const text of ['Take two steps away today', 'Take two|steps away today']) {
      const a = draw({text, key: 'two steps'}), brush = a.of('AWAY'), keys = [a.of('TWO'), a.of('STEPS')];
      const together = Math.abs(keys[0].y - keys[1].y) < 10;
      const width = together ? keys[1].x + keys[1].w - keys[0].x : Math.min(...keys.map(k => k.w));
      assert.ok(brush.w + 2 >= width, `brush width ${brush.w} below bold line width ${width}`);
      for (const k of keys) {
        const overlap = Math.max(0, Math.min(brush.y + brush.h, k.y + k.h) - Math.max(brush.y, k.y));
        assert.ok(overlap <= .35 * k.h + 1, `brush covers ${overlap / k.h} of the bold letters`);
      }
      if (together) assert.ok(brush.y < keys.at(-1).y + keys.at(-1).h, 'one bold row can carry an overlay');
      else assert.ok(brush.y > keys.at(-1).y + keys.at(-1).h, 'stacked bold rows give the brush a band below');
      assert.deepEqual(a.flags, []);
    }
  });
  if (chrome) await t('the emphasis capitals on the rendered canvas reach 80 percent of the bold line they cross', async () => {
    const { chromium } = await import('playwright-core');
    const { pathToFileURL } = await import('node:url');
    const a = draw({ text: 'Take|TWO STEPS|BACK|today', key: 'two steps' });
    const browser = await chromium.launch({ executablePath: findChrome() });
    try {
      const p = await browser.newPage();
      await p.goto(pathToFileURL(join(a.dir, 'overlay.html')).href);
      await p.waitForFunction(() => window.__ready === true);
      const cap = await p.evaluate(() => {
        const c = TITLES[0], ctx = document.createElement('canvas').getContext('2d');
        return Object.fromEntries(recAt(c, 1.8).map(q => {
          const d = q.d[0];
          ctx.font = d.font;
          return [q.w, ctx.measureText('H').actualBoundingBoxAscent * Math.hypot(d.m[2], d.m[3])];
        }));
      });
      assert.ok(cap.BACK >= .80 * cap.STEPS, JSON.stringify(cap));
      assert.deepEqual(a.flags, []);
    } finally { await browser.close(); }
  });
  if (chrome) await t('on the frames: DUNES alone across WEEKS, as wide as it and about as tall, IN THE left out for the judge, and nothing for the gate to flag', () => {
    for (const word of ['DUNES', 'WOODS']) {
      const a = draw({ text: 'I spent two weeks in the ' + word.toLowerCase(), key: 'weeks' }), W = a.of('WEEKS'), B = a.of(word);
      assert.ok(W && B && !a.on.includes('IN') && !a.on.includes('THE'), a.on.join(' ')); assert.deepStrictEqual(a.left, ['in', 'the']);
      assert.ok(B.w / W.w >= 0.75 && B.w / W.w <= 1.12, `${word} is ${Math.round((B.w / W.w) * 100)} percent as wide as WEEKS`); assert.deepStrictEqual(a.flags, []);
    }
    const b = draw({ text: 'a job for life', key: 'job' }), K = b.of('JOB'), O = b.of('FOR'), L = b.of('LIFE'), x0 = Math.min(O ? O.x : 1e9, L.x), x1 = Math.max(O ? O.x + O.w : 0, L.x + L.w);
    if (x1 - x0 > K.w * 1.12) assert.ok(L.y >= K.y + K.h - 1 && L.h >= .8 * K.h, 'a longer emphasis line clears the key and keeps its size'); assert.ok(L.y + L.h / 2 > K.y + K.h / 2, 'it lies on the foot of JOB'); assert.deepStrictEqual(b.flags, []);
  });
  if (chrome) await t('lap1: a word said before the gold word stays small above it and hides none of it (YOU\'RE lay over the top of AWAY)', () => {
    const a = draw({ text: 'can run while you\'re away', key: 'away' }), K = a.of('AWAY'), B = a.of('YOU\'RE') || a.of('you\'re');
    assert.ok(K && B, a.on.join(' ')); assert.ok(B.y + B.h <= K.y + K.h * 0.05, `it ends above AWAY: at ${Math.round(B.y + B.h)}, AWAY starts at ${Math.round(K.y)}`); assert.ok(B.h < K.h * 0.6, 'small'); assert.deepStrictEqual(a.flags, []);
  });
  if (chrome) await t('lap3f: a brush word is as big as they asked (ref2: 60 to 80 percent of the gold word), bigger or smaller than the look\'s own, and the check holds it to their share, not the look\'s', () => {
    const r = x => (x.of('AWAY') || x.of('away')).h / x.of('WEEKS').h;
    for (const want of [0.75, 0.45]) { const b = draw({ text: 'want two weeks away too', key: 'two weeks', overShare: want }); assert.ok(r(b) >= .73 && r(b) <= 1.08, `asked ${Math.round(want * 100)} percent: AWAY is ${Math.round(r(b) * 100)} percent as tall as WEEKS`); if (want > 0.6) assert.deepStrictEqual(b.flags, [], 'their share is no flag'); } // smaller than the look's own it may read thin, and the gate says so
  });
  console.log(`\nbrush legibility: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
