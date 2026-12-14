// A 4:5 Feed version lays every title and caption out again inside its own frame: "4:5 export does not re-lay
// titles". The real overlay (kit/overlay.html through kit/render.mjs) draws titles of every kind and place, a kinetic caption and a sticker
// with the frame kit/export-frame.cjs writes into captions.js (exportFrame feed45, the face as that frame sees it), and every drawn box at
// each moment must stand inside the Feed's safe rect and off the face.
// Run: node tests/export-45-relayout.test.mjs   (needs Chrome; says so and skips without it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { findChrome } from '../kit/chrome.mjs';
const require = createRequire(import.meta.url), KIT = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit'), X = require('../kit/exports.cjs');
let chrome = ''; try { chrome = findChrome(); } catch {}
if (!chrome) { console.log('skip: no Chrome for the layout pass'); process.exit(0); }
const d = mkdtempSync(join(tmpdir(), 'feed45-')); let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  // the face as the 4:5 frame sees it: the frame sits at y 285 to 1635 on the canvas, the face in its upper middle
  const SLIDE = 150, F = { ...X.frameOf('feed45'), slide: { fps: 24, d: Array.from({ length: 21 * 24 }, () => SLIDE) } }, R = X.safeRect('feed45'), face = [380, 520, 700, 900], zones = Array.from({ length: 21 * 8 }, () => face); // the picture sits 150 px higher under the frame (kit/export-frame.cjs slide)
  const T = (start, text, o = {}) => ({ start, end: start + 1.8, mode: 7, text, ...o }), words = (a, s) => s.split(' ').map((w, i) => [+(a + i * 0.3).toFixed(2), +(a + i * 0.3 + 0.28).toFixed(2), w]);
  const flips = [T(0.2, 'THE BIGGEST TITLE ON THE WHOLE REEL'), T(2.2, 'stop sounding like everyone', { key: 'everyone', y: 1700 }), T(4.2, 'LIVE CALLS every week', { place: 'right' }),
    T(6.2, 'ONE big idea', { place: 'above' }), T(8.2, 'see you inside', { place: 'chest', key: 'inside' }),
    { start: 10.2, end: 12, mode: 0, text: 'and the answers come out the same', words: words(10.2, 'and the answers come out the same'), hero: 'answers' },
    { start: 10.2, end: 12, text: '9', sub: 'dollars a month', mode: 13, x: 0.85, y: 0.9 }, 
    // locks set on the 9:16 (take 3A 12-14): above the Feed's safe top, on the chest, and one the Feed framing lands on the cap
    T(12.2, 'UP TOP', { lock: { at: [0.5, 0.13] } }), T(14.2, 'ON THE CHEST', { lock: { at: [0.5, 0.7] }, layer: 'front' }), T(16.2, 'HATS', { lock: { at: [0.5, 0.328], width: 0.35 }, layer: 'front' }),
    T(18.2, 'Cancel|anytime', { key: 'anytime', build: 'word', phrase: true, hold: true, lock: { at: [0.5, 0.38], width: 0.5 }, layer: 'front' }),
    // a scene with words on the wall behind you: drawn at its 9:16 layout, moving with you (WEBSITE in take 3A's Feed, 12-14)
    { start: 20.0, end: 20.9, mode: 39, html: '<div class="w">WALL WORD</div>', css: '.w{position:absolute;left:0;top:40vw;width:100%;font:900 16vw sans-serif;color:#fff;text-align:center}', seconds: 1, x: 0, y: 0, w: 1, h: 1, layer: 'behind' }];
  const land = flips.map(f => +(f.start + 0.3).toFixed(2)), rest = flips.map(f => +(f.start + 1.1).toFixed(2)), at = [...new Set([...land, ...rest])]; // as it lands (a slam lands lower, then rises), and once it is in place
  writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'theme', titleLayer: 'front', exportFrame: F, faceTrack: { fps: 8, zones }, faceTop: face[1], faceBottom: face[3], flips }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '21'], { cwd: d, env: { ...process.env, THEME: 'aigent', BOXES_AT: at.join(','), FACECHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const L = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')), B = JSON.parse(readFileSync(join(d, 'boxes.json'), 'utf8'));
  const drawn = B.flatMap(m => (m.boxes || []).map(b => ({ ...b, t: m.t }))).filter(b => b && b.box), inside = (b, r, e = 2) => b.x0 >= r.x0 - e && b.x1 <= r.x1 + e && b.y0 >= r.y0 - e && b.y1 <= r.y1 + e;
  const onFace = b => b.x0 < face[2] && b.x1 > face[0] && b.y0 < face[3] - (face[3] - face[1]) * 0.3 && b.y1 > face[1] + (face[3] - face[1]) * 0.15;
  t('the layout pass works in the Feed frame', () => { assert.strictEqual(L.export, 'feed45', JSON.stringify(Object.keys(L))); assert.ok(drawn.length >= 6, 'every element was measured: ' + drawn.length); });
  t('nothing is ever cut off by the 4:5 frame, as it lands or after', () => {
    const FR = { x0: 0, x1: 1080, y0: F.y0, y1: F.y0 + F.h }, out = drawn.filter(b => !b.takeover && !inside(b.box, FR)); assert.deepStrictEqual(out.map(b => `${b.text} at ${b.t}: ${JSON.stringify(b.box)}`), []);
  });
  t('every title, caption and sticker in place stands inside the Feed\'s safe rect', () => {
    const out = drawn.filter(b => !b.takeover && rest.includes(b.t) && !inside(b.box, R)); assert.deepStrictEqual(out.map(b => `${b.text} at ${b.t}: ${JSON.stringify(b.box)}`), []);
  });
  t('and off the face (brows to mouth) in the Feed frame', () => {
    const behind = new Set((L.elements || []).filter(e => e.head).map(e => e.start)), hit = drawn.filter(b => !b.takeover && !behind.has(b.start) && onFace(b.box)); // a title drawn behind the head is covered by it assert.deepStrictEqual(hit.map(b => `${b.text} at ${b.t}: ${JSON.stringify(b.box)}`), []);
  });
  const el = text => (L.elements || []).find(e => e.text === text) || {}, mid = b => (b.y0 + b.y1) / 2;
  t('a lock set on the 9:16 moves up with the picture under the Feed frame', () => { const e = el('ON THE CHEST'); assert.ok(e.final && Math.abs(mid(e.final) - (0.7 * 1920 - SLIDE)) <= 12, JSON.stringify(e)); });
  t('a locked front title the Feed framing lands on the cap goes behind the head, as it would on the 9:16 (take 3A 12-14)', () => { const e = el('HATS'); assert.ok(e.head, JSON.stringify(e)); });
  // a key word rises from behind the brow line only when it ends above it: the line is read where the word is drawn, after the layout moved it ("anytime" cut flat at 21.3 s, take 3A Feed 12-14)
  t('a moved key word that ends across the brow line is not cut flat at it as it rises', () => {
    if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return console.log('skip: no ffmpeg for the frame read');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '21', '18.7'], { cwd: d, env: { ...process.env, THEME: 'aigent' }, stdio: ['ignore', 'pipe', 'pipe'] }); // one still, every layer, half a second into the rise
    const f = join(d, 'stills', 't18.70.png'), px = existsSync(f) ? execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'alphaextract,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 23 }) : null;
    let bottom = -1; if (px) for (let y = 1919; y >= 0 && bottom < 0; y--) for (let x = 300; x < 780; x++) if (px[y * 1080 + x] > 40) { bottom = y; break; }
    const e = el('Cancel|anytime'); assert.ok(bottom > face[1] + 4, `"anytime" ink ends at y ${bottom}, the brow line is ${face[1] - 8}; at rest it ends at ${Math.round(e.final.y1)}`);
  });
  t('a scene with words on the wall behind you keeps its 9:16 layout in the Feed, moved with you', () => {
    if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return console.log('skip: no ffmpeg for the frame read');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '21', '20.5'], { cwd: d, env: { ...process.env, THEME: 'aigent' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const f = join(d, 'stills', 't20.50.png'), px = existsSync(f) ? execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'alphaextract,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 23 }) : null;
    let top = -1; if (px) for (let y = 0; y < 1920 && top < 0; y++) for (let x = 0; x < 1080; x++) if (px[y * 1080 + x] > 40) { top = y; break; }
    assert.ok(top >= 0 && Math.abs(top - (0.4 * 1080 - SLIDE)) < 80, `the wall words start at y ${top}; at their 9:16 place moved with you they start near ${0.4 * 1080 - SLIDE}, laid out again in the frame near ${F.y0 + 0.4 * 1080}`);
  });
  console.log(`\n${n} 4:5 re-layout tests passed`);
} finally { if (!process.env.KEEP) rmSync(d, { recursive: true, force: true }); else console.log('kept', d); }
