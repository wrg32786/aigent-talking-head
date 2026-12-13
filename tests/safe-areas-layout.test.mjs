// The layout pass keeps everything clear of the app's bars and buttons (Will, 2026-12-04: titles and logos kept landing
// under Instagram's like and comment buttons). Each case is a small captions.js drawn by the real overlay
// (kit/overlay.html through kit/render.mjs) with the frame kit/safe-areas writes into it ("safeFrame"):
// - a wide title low in the frame and a sticker at the right edge end left of the button column, a logo bug comes out
//   of the top bar, each with action "safe-area"; a card that fills the frame is left edge to edge; a caption that was
//   inside is not touched; the drawn boxes agree, and the gate passes
// - the same reel with no frame is the old behavior: nothing moves, and the gate says what is under the buttons
// - when everything is already inside, nothing moves and the frames are the same pixels with and without the frame
// - a 9:16 --export leaves no less room than the app and has its button column; a 4:5 one keeps its own frame
// - the opening title also stays inside the grid crop; a later title does not have to
// - a sticker that starts partly off the frame is measured whole and moved in; what the pass cannot fix (a title locked in the
//   buttons) fails the gate in one plain sentence
// Run: node tests/safe-areas-layout.test.mjs   (needs Chrome; part of npm run check)
import assert from 'assert';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, statSync } from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { findChrome } from '../kit/chrome.mjs';
const require = createRequire(import.meta.url), KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit');
const SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs');
let chrome = ''; try { chrome = findChrome(); } catch {}
if (!chrome) { console.log('skip the layout pass in Chrome (needs Chrome or Chromium; set CHROME_PATH)'); console.log('SAFE AREA LAYOUT PASS (0 tests, 1 skipped)'); process.exit(0); }

const dirs = [];
// draw one captions.js: at = the moments to measure (layout.json and boxes.json, no frames), or stills = frames to keep
function draw(caps, dur, { at = null, stills = null } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'safe-layout-')); dirs.push(d);
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(dur), ...(stills ? [stills.join(',')] : [])], { cwd: d, env: { ...process.env, THEME: 'aigent', ...(at ? { BOXES_AT: at.join(',') } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const L = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8'));
  return { d, L, el: text => L.elements.find(e => e.text === text), boxes: at ? JSON.parse(readFileSync(join(d, 'boxes.json'), 'utf8')) : null };
}
const BASE = { captionStyle: 'kinetic', fonts: 'theme', titleLayer: 'front' };
const same = (a, b) => ['x0', 'x1', 'y0', 'y1'].every(k => Math.abs(a[k] - b[k]) < 0.01);
const inside = (b, r, d = 1) => b.x0 >= r.x0 - d && b.x1 <= r.x1 + d && b.y0 >= r.y0 - d && b.y1 <= r.y1 + d;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

try {
  // a wide title low in the frame, a stat sticker at the right edge of the lower half, a logo bug in its corner (the
  // top bar), a type card that owns the frame, and a short caption in the usual place
  const flips = [
    { start: 0.2, end: 2.4, text: 'THE LONGEST BIG TITLE EVER', mode: 7, y: 1180 },
    { start: 2.6, end: 4.4, text: '42%', sub: 'more reach', mode: 13, x: 0.76, y: 0.62 },   // x is its middle: all of it is in the frame, its right end at the edge
    { start: 2.6, end: 4.4, text: 'AIGENT', mode: 26 },
    { start: 4.6, end: 6.4, text: 'BIG CARD', mode: 8 },
    { start: 6.6, end: 8.4, text: 'short one', mode: 0, words: [[6.6, 7.2, 'short'], [7.2, 8.3, 'one']] }];
  const R = SA.rect('instagram-reel'), COL = R.column;
  const after = draw({ ...BASE, flips, safeFrame: SA.frame() }, 9, { at: [1.5, 3.6, 5.5, 7.5] });
  const before = draw({ ...BASE, flips }, 9, { at: [1.5] });

  t('with no frame nothing moves, and the gate says what is under the buttons (the old behavior)', () => {
    const L = before.L; assert.strictEqual(L.export, null); assert.strictEqual(L.safe.preset, undefined);
    assert.ok(L.elements.every(e => e.action === 'none' && same(e.box, e.final)), JSON.stringify(L.elements.map(e => [e.text, e.action])));
    const title = before.el('THE LONGEST BIG TITLE EVER').box, stat = before.el('42%').box, logo = before.el('AIGENT').box;
    assert.ok(title.x1 > COL.x0 && title.y1 > COL.y0, 'the title reaches into the button column: ' + JSON.stringify(title));
    assert.ok(SA.check(title).edges.some(e => e.edge === 'column') && SA.check(stat).edges.some(e => e.edge === 'column') && SA.check(logo).edges.some(e => e.edge === 'top'));
    const r = SA.checkBuild(before.d); assert.strictEqual(r.ok, false); assert.strictEqual(r.laidOut, false);
    assert.deepStrictEqual(r.fails.map(f => f.what).sort(), ['graphic "42%"', 'graphic "AIGENT"', 'opening title "THE LONGEST BIG TITLE EVER"']);
    assert.match(r.fails.find(f => /42%/.test(f.what)).plain, /^This graphic runs \d+ px into the like and comment buttons on Instagram Reels\. Move it left\.$/);
    assert.match(r.fails.find(f => /AIGENT/.test(f.what)).plain, /^This graphic runs \d+ px into the top bar on Instagram Reels\. Move it down/);
  });

  t('with the frame the title and the sticker end left of the button column, the logo leaves the top bar', () => {
    const L = after.L;
    assert.strictEqual(L.export, null, 'a safe frame is not an export');
    assert.deepStrictEqual(L.safe, { x0: R.x0, x1: R.x1, y0: R.y0, y1: R.y1, preset: 'instagram-reel', column: { width: 200, fromY: 960 }, gridCrop: SA.gridCrop('instagram-reel'), moved: L.safe.moved });
    const title = after.el('THE LONGEST BIG TITLE EVER'), stat = after.el('42%'), logo = after.el('AIGENT');
    for (const e of [title, stat, logo]) { assert.match(e.action, /safe-area/, `${e.text}: ${e.action}`); assert.ok(inside(e.final, R), `${e.text} is outside the safe rect: ${JSON.stringify(e.final)}`); assert.ok(same(e.box, before.el(e.text).box), 'the raw box is what it was'); }
    assert.ok(title.final.x1 <= COL.x0 + 1 && title.final.y1 > COL.y0, 'the title ends left of the column: ' + JSON.stringify(title.final));
    assert.ok(stat.final.x1 <= COL.x0 + 1 && same({ ...stat.final, x0: 0, x1: 0 }, { ...stat.box, x0: 0, x1: 0 }), 'the sticker moved left and nowhere else: ' + JSON.stringify(stat.final));
    assert.ok(title.move.s >= 0.6 && title.move.s <= 1 && stat.move.s === 1, 'never smaller than 60%');
    assert.ok(logo.final.y0 >= R.y0 - 1 && logo.final.x1 <= R.x1 + 1, JSON.stringify(logo.final));
    // the report says what moved, from where to where
    assert.deepStrictEqual(L.safe.moved.map(m => m.text).sort(), ['42%', 'AIGENT', 'THE LONGEST BIG TITLE EVER']);
    for (const m of L.safe.moved) { assert.ok(!SA.check(m.from, { preset: L.safe.preset }).ok && SA.check(m.to, { preset: L.safe.preset, tol: 2 }).ok, JSON.stringify(m)); }
  });

  t('a card that fills the frame stays edge to edge, and a caption that was inside is not touched', () => {
    const card = after.el('BIG CARD'), cap = after.el('short one');
    assert.strictEqual(card.takeover, true); assert.strictEqual(card.action, 'none'); assert.deepStrictEqual(card.final, { x0: 0, y0: 0, x1: 1080, y1: 1920 });
    assert.strictEqual(cap.action, 'none'); assert.ok(same(cap.final, cap.box) && same(cap.box, before.el('short one').box) && inside(cap.box, R));
  });

  t('where things are really drawn agrees, and the gate passes', () => {
    const drawn = after.boxes.flatMap(m => m.boxes.map(b => ({ ...b, t: m.t })));
    assert.ok(drawn.length >= 5, 'every element was measured: ' + drawn.length);
    for (const b of drawn) { if (b.takeover) continue; const c = SA.check(b.box, { tol: 6 }); assert.ok(c.ok, `${b.text} at ${b.t} s: ${c.plain} ${JSON.stringify(b.box)}`); }
    const r = SA.checkBuild(after.d);
    assert.deepStrictEqual([r.ok, r.measured, r.laidOut, r.fails], [true, true, true, []]); assert.strictEqual(r.plain, 'Every title, caption, logo and card is clear of the bars and buttons of Instagram Reels.');
  });

  t('when everything is already inside nothing moves, and the frames are the same pixels', () => {
    const inFlips = [{ start: 0.2, end: 2.4, text: 'Hello there', mode: 7, y: 600 }, { start: 2.6, end: 4.4, text: '42%', sub: 'more reach', mode: 13, x: 0.3, y: 0.4 }, { start: 4.6, end: 6.4, text: 'short one', mode: 0, words: [[4.6, 5.2, 'short'], [5.2, 6.3, 'one']] }];
    const times = [0.3, 1.5, 3.5, 5.5], a = draw({ ...BASE, flips: inFlips }, 7, { stills: times }), b = draw({ ...BASE, flips: inFlips, safeFrame: SA.frame() }, 7, { stills: times });
    assert.ok(b.L.elements.length === 3 && b.L.elements.every(e => e.action === 'none' && same(e.box, e.final) && inside(e.box, R, 0)), JSON.stringify(b.L.elements.map(e => [e.text, e.action, e.box])));
    // what moved goes first in the message: the check keeps only the first lines of a failure, and CI's run cut the diff (row 25fc660f)
    // The two draws are two Chrome processes. The ink measure (kit/overlay.html boxNow) reads a box on a quarter-scale grid, one
    // cell = 4 px, where alpha is over 56, and Chrome draws a soft shadow a shade differently from one run to the next (the frames
    // below allow for it too). The 42% sticker's right edge is the tail of its glow: alpha 57 on its last counted cell, 55 on the
    // next (measured 12-11, row 0c6cf59f), so a shade moved x1 560 <-> 564 on CI, either draw first. A box or final may differ
    // by that one cell; every other key must be the same
    const CELL = 4, near = (p, q) => ['x0', 'y0', 'x1', 'y1'].every(c => Math.abs(p[c] - q[c]) <= CELL);
    const differs = (key, p, q) => ((key === 'box' || key === 'final') && p && q ? !near(p, q) : JSON.stringify(p) !== JSON.stringify(q));
    const ci = { x0: 84, y0: 644, x1: 560, y1: 1016 }; // CI's pair passes; two cells, or any other key, does not
    assert.ok(!differs('box', ci, { ...ci, x1: 564 }) && differs('box', ci, { ...ci, x1: 568 }) && differs('action', 'none', 'safe-area'), 'the comparison allows one measure cell and nothing else');
    const moved = [...(b.L.elements.length !== a.L.elements.length ? [`elements ${a.L.elements.length} -> ${b.L.elements.length}`] : []), ...a.L.elements.flatMap((e, k) => { const f = b.L.elements[k] || {}; return [...new Set([...Object.keys(e), ...Object.keys(f)])].filter(key => differs(key, e[key], f[key])).map(key => `${e.text} ${key}: ${JSON.stringify(e[key])} -> ${JSON.stringify(f[key])}`); })];
    assert.deepStrictEqual(moved, [], 'the layout report is the same with and without the frame' + (moved.length ? ': ' + moved.slice(0, 4).join('; ') : '')); assert.deepStrictEqual(b.L.safe.moved, []);
    const hasFf = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
    // The same PNG bytes, or (the encoder aside) the same pixels. Chrome now and then draws a soft shadow a shade
    // differently from one run to the next, with or without the frame (tests/framecap.e2e.mjs has the same rule): such
    // a frame must still be the same picture, SSIM 0.995 or more, and the test says how many were.
    const px = f => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
    // SSIM 0 on CI four times (row 8915673e) was no reading at all: no "All:" in ffmpeg's output. Say why when that happens
    const ssim = (fa, fb) => { const r = spawnSync('ffmpeg', ['-f', 'lavfi', '-i', 'color=gray:s=1080x1920', '-i', fa, '-i', fb, '-filter_complex', '[0]split[g1][g2];[g1][1]overlay[A];[g2][2]overlay[B];[A][B]ssim', '-frames:v', '1', '-f', 'null', '-'], { encoding: 'utf8' }), m = (r.stderr || '').match(/All:([\d.]+)/);
      return m ? { q: +m[1] } : { why: `no SSIM read (ffmpeg exit ${r.status}${r.error ? ', ' + r.error.message : ''}; sizes ${statSync(fa).size} and ${statSync(fb).size} bytes): ${(r.stderr || '').trim().split(/\r?\n/).slice(-3).join(' | ')}` }; };
    let close = 0, unread = 0;
    for (const s of times) { const f = `t${s.toFixed(2)}.png`, fa = join(a.d, 'stills', f), fb = join(b.d, 'stills', f), pa = readFileSync(fa), pb = readFileSync(fb);
      assert.ok(pa.length > 1000, `${f} was drawn`);
      if (pa.equals(pb) || (hasFf && px(fa).equals(px(fb)))) continue;
      // without ffmpeg a frame that is not the same bytes cannot be judged (CI's check job has none, row 8915673e): kit/smoke.mjs runs this file with it
      if (!hasFf) { unread++; continue; }
      const { q, why } = ssim(fa, fb); close++;
      assert.ok(q >= 0.995, `the frame at ${s} s changed though nothing was outside the safe area (${why || 'SSIM ' + q})`); }
    if (unread) console.log(`skip the frame compare of ${unread} of ${times.length} frames (not the same PNG bytes): no ffmpeg on this runner, smoke runs it`);
    if (close) console.log(`note: ${times.length - close - unread} of ${times.length} frames are the same pixels, ${close} the same picture within Chrome's own run to run difference`);
  });

  t('a 9:16 export leaves no less room than the app and has its button column; a 4:5 export keeps its own frame', () => {
    // Studio lays every video out for the Reels export: without this the app's safe area was never asked there (kit/safe-fit.cjs)
    const r = draw({ ...BASE, flips, exportFrame: X.frameOf('reels'), safeFrame: SA.frame() }, 9, { at: [1.5, 3.6, 5.5, 7.5] }), S = (({ column, ...m }) => m)(R);
    assert.strictEqual(r.L.export, 'reels'); assert.deepStrictEqual(r.L.safe, S, 'the app\'s margins: on every edge they are the larger ones');
    const title = r.el('THE LONGEST BIG TITLE EVER'), stat = r.el('42%');
    assert.ok(inside(title.final, S) && inside(stat.final, S) && title.final.x1 <= COL.x0 + 1 && stat.final.x1 <= COL.x0 + 1, 'inside the margins and left of the button column: ' + JSON.stringify([title.final, stat.final]));
    assert.deepStrictEqual([SA.checkBuild(r.d).ok, SA.checkBuild(r.d).export], [true, undefined], 'and the gate judges it like any other layout');
    const f = draw({ ...BASE, flips, exportFrame: X.frameOf('feed45'), safeFrame: SA.frame() }, 9, { at: [1.5] });
    assert.strictEqual(f.L.export, 'feed45'); assert.deepStrictEqual(f.L.safe, X.safeRect('feed45'), 'the post\'s own rect, with nothing of the app\'s frame in it');
    assert.deepStrictEqual([SA.checkBuild(f.d).ok, SA.checkBuild(f.d).export], [true, 'feed45'], 'the gate leaves it to npm run verify -- --export');
  });

  t('the opening title also stays inside the grid crop, a later title does not have to', () => {
    // TikTok's top margin is 160; with Instagram's grid crop on it (from y 240) the first title must clear 240
    const fr = { ...SA.frame('tiktok'), gridCrop: SA.gridCrop('instagram-reel') }, T = SA.rect('tiktok');
    const r = draw({ ...BASE, flips: [{ start: 0.2, end: 2.4, text: 'Top title here', mode: 7, y: 230 }, { start: 5, end: 7, text: 'Later top title', mode: 7, y: 230 }], safeFrame: fr }, 8, { at: [1.5] });
    const first = r.el('Top title here'), later = r.el('Later top title');
    assert.ok(first.box.y0 < 160 && later.box.y0 < 160, 'both start in the top bar: ' + JSON.stringify([first.box, later.box]));
    assert.match(first.action, /safe-area/); assert.ok(first.final.y0 >= 240 - 1 && inside(first.final, T), JSON.stringify(first.final));
    assert.match(later.action, /safe-area/); assert.ok(later.final.y0 >= 160 - 1 && later.final.y0 < 240 - 20 && inside(later.final, T), JSON.stringify(later.final));
  });

  t('a sticker that starts partly off the frame is measured whole and moved in all the way; what the pass cannot fix is a failure in plain words', () => {
    // it was measured by the part that showed, so the move brought the rest into the column. The scratch canvas has a margin round the frame now
    const r = draw({ ...BASE, flips: [{ start: 0.2, end: 3, text: '42%', sub: 'more reach', mode: 13, x: 0.82, y: 0.62 }], safeFrame: SA.frame() }, 4, { at: [2] });
    assert.ok(r.el('42%').box.x1 > 1080 && r.el('42%').final.x1 <= COL.x0 + 1, JSON.stringify(r.el('42%')));
    assert.ok(r.boxes[0].boxes.every(b => b.box.x1 <= COL.x0 + 2), 'where it is really drawn: ' + JSON.stringify(r.boxes)); assert.strictEqual(SA.checkBuild(r.d).ok, true);
    // a title they locked in place stays where they put it, in the buttons: the gate says so in one plain sentence
    const k = draw({ ...BASE, flips: [{ start: 0.2, end: 3, text: 'LOCKED HERE', mode: 7, lock: { at: [0.8, 0.8], width: 0.4 } }], safeFrame: SA.frame() }, 4, { at: [2] });
    const g = SA.checkBuild(k.d); assert.strictEqual(g.ok, false); assert.strictEqual(g.fails.length, 1);
    assert.match(g.plain, /^This opening title runs \d+ px into the like and comment buttons on Instagram Reels\. Move it up and left\. \(at 0\.2 s\)$/);
  });

  console.log(`SAFE AREA LAYOUT PASS (${n} tests)`);
} finally { if (!process.env.KEEP) for (const d of dirs) rmSync(d, { recursive: true, force: true }); }
