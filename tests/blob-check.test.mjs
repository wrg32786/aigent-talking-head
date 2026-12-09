// The blob check (kit/blob-check.cjs): letters that ran together are caught before anyone sees the storyboard, clean ones never are. And a reel whose frames show
// no outline gives a draft without one (kit/text-ink.cjs).
// Run: node tests/blob-check.test.mjs   (needs Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'blob-')); process.env.STUDIO_DIR = join(work, 'studio');
const LK = require('../kit/look.cjs'), RM = require('../kit/reelmd.cjs'), V = require('../kit/videomd2reel.cjs'), SB = await import('../kit/studio/sb-ready.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
try { findChrome(); } catch { console.log('skipped: no Chrome to draw letters with'); process.exit(0); }
const br = await (await import('playwright-core')).chromium.launch({ executablePath: findChrome() });
let folder = 0; // a captions.js, drawn by the real overlay (kit/render.mjs): its flags, and the folder
const draw = (caps, secs = 2) => { const d = join(work, 'd' + ++folder); execFileSync('mkdir', ['-p', d]); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ titleEntrance: 'none', titleFlicker: false, ...caps }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), String(secs)], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); return { d, flags: JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags }; };

try {
  await t('a made-up bold, a thick outline, letters pushed together and a font too heavy for small words fail; a clean gold title and a brush word pass', async () => {
    writeFileSync(join(work, 'blank.html'), '<!doctype html>'); const p = await br.newPage(); await p.goto(pathToFileURL(join(work, 'blank.html')).href); await p.addScriptTag({ path: join(KIT, 'blob-check.cjs') });
    const got = await p.evaluate(async F => {
      for (const [f, u] of Object.entries(F)) { const x = new FontFace(f, `url("${u}")`, { weight: '400' }); document.fonts.add(x); await x.load(); }
      const soft = ['rgba(0,0,0,.35)', 22, 0, 4, 'none'], line = w => [w, '#000000', 'transparent', 0, 0, 0, 'none'];
      const look = (s, font, { ls = 0, color = '#ffc141', under = [] } = {}) => { const m = BlobCheck.measure({ color, d: [{ s, font, ls: ls + 'px', al: 'left', bl: 'alphabetic', m: [1, 0, 0, 1, 40, 300], x: 0, y: 0, ink: [...under, [0, color, ...soft]] }] }); return [BlobCheck.wrong(m), m]; };
      return { bold: look('AFFORDABLE', '700 150px Protest'), outline: look('GOOD GEAR', '220px Anton', { under: [line(22)] }), tight: look('EXPENSIVE', '220px Anton', { ls: -18 }), tiny: look('Good gear', '20px Anton'),
        gold: look('GOOD GEAR', '220px Anton'), brush: look('AFFORDABLE', 'italic 150px Protest', { color: '#ed4729' }), small: look('this is the', '62px Anton', { color: '#ffffff' }), thin: look('GOOD GEAR', '220px Anton', { under: [line(4)] }) };
    }, { Anton: pathToFileURL(join(KIT, 'fonts', 'Anton-Regular.ttf')).href, Protest: pathToFileURL(join(KIT, 'fonts', 'ProtestRevolution-Regular.ttf')).href }); await p.close();
    assert.deepStrictEqual(Object.fromEntries(Object.entries(got).map(([k, [why]]) => [k, why])), { bold: 'fat', outline: 'open', tight: 'joined', tiny: 'room', gold: null, brush: null, small: null, thin: null }, JSON.stringify(got));
    // one thin letter alone is a stem a dozen pixels wide, where one pixel of rounding is over the limit: in Loop 4c the "I" of "I spent" kept card 1 from being ready
    const B = createRequire(import.meta.url)('../kit/blob-check.cjs'); assert.deepStrictEqual([B.wrong({ fat: 1.2, n: 1, px: 52, open: 1, joined: 0, room: 1, thin: 0 }), B.wrong({ fat: 1.2, n: 1, px: 150, open: 1, joined: 0, room: 1, thin: 0 }), B.wrong({ fat: 1.2, n: 5, px: 52, open: 1, joined: 0, room: 1, thin: 0 }), B.wrong({ fat: 1.2, px: 52, open: 1, joined: 0, room: 1, thin: 0 })], [null, 'fat', 'fat', 'fat']);
  });

  await t('every title and caption Studio draws is clean, and no bold is made up on its page', async () => {
    const flips = [{ start: 0, end: 1, mode: 7, phrase: true, text: 'GOOD|AFFORDABLE|MICROPHONE', key: 'GOOD', stack: 'italic-over' }, { start: 1, end: 2, mode: 7, text: 'never buy expensive gear', hero: 'expensive' }, ...['kinetic', 'hormozi', 'one-word', 'pill', 'oneword'].map((style, i) => ({ start: 2 + i, end: 3 + i, mode: 0, style, text: 'you can read this' }))];
    const { d, flags } = draw({ fontRoles: { hero: 'anton', accent: 'protest-revolution-bold', sub: 'anton' }, flips }, 7); assert.deepStrictEqual(flags.filter(f => f.check === 'blob'), []);
    const p = await br.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true);
    const ink = await p.evaluate(() => [400, 900].map(w => { const k = document.querySelector('canvas').getContext('2d'); k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, 1080, 400); k.shadowColor = 'transparent'; k.letterSpacing = '0px'; k.textAlign = 'left'; k.textBaseline = 'alphabetic'; k.fillStyle = '#fff'; k.font = `${w} 200px Anton`; k.fillText('GOOD', 20, 300); return k.getImageData(0, 0, 1080, 400).data.reduce((a, v, i) => a + (i % 4 === 3 ? v : 0), 0); }));
    assert.ok(ink[0] > 1e6 && ink[0] === ink[1], `a heavier weight of a font that has one weight is the same letters: ${ink}`); await p.close();
  });

  process.env.STUDIO_MODE = 'gated'; // Unreadable text vetoes legacy sign-off.
  await t("a scene of the agent's is checked too, and a card with a blob is not ready before it is fixed", () => {
    const scene = (start, css, text = 'GOOD GEAR') => ({ start, end: start + 1, mode: 39, scene: 'ref-x' + start, html: `<div>${text}</div>`, css: `div{position:absolute;left:0;right:0;top:300px;text-align:center;font:900 170px Arial;color:#f2b632;${css}}`, seconds: 1, x: 0, y: 0, w: 1, h: 1, layer: 'front' });
    const { flags } = draw({ flips: [scene(0, 'text-shadow:0 4px 18px rgba(0,0,0,.35)'), scene(1, '-webkit-text-stroke:22px #000;paint-order:stroke fill'), scene(2, '-webkit-text-stroke:8px #f2b632'), scene(3, 'letter-spacing:-22px')] }, 4);
    assert.deepStrictEqual(flags.map(f => [f.check, Math.floor(f.at), f.words.join(' ')]), [['blob', 1, 'GOOD GEAR'], ['blob', 2, 'GOOD GEAR'], ['blob', 3, 'GOOD GEAR']], JSON.stringify(flags)); assert.match(flags[0].what, /fills their holes/); assert.match(flags[1].what, /thicker than their font/); assert.match(flags[2].what, /run into each other/); assert.ok(flags.every(f => f.fix));
    const card = { n: 1, start: 0, end: 4, said: 'x', problems: flags }; SB.setReady(work, 'j', card, true); const s = SB.status(work, 'j', [card])[0]; assert.ok(!s.ready && /fills their holes/.test(s.why), JSON.stringify(s)); assert.match(SB.gateMessage(SB.summary(work, 'j', [card])), /3 places have letters that ran together\. Card 1, 0:01\.0: what is round/);
    assert.ok(SB.status(work, 'j', [{ ...card, problems: [] }])[0].ready, 'and it is, once they are gone');
  });

  delete process.env.STUDIO_MODE;
  await t('words that grow in a scene are as sharp as words of that size', async () => {
    const { sceneFrames } = await import('../kit/studio/broll-make.mjs'), SC = require('../kit/scenes.cjs'), css = { own: 'font:900 200px Arial', grown: 'font:900 40px Arial;will-change:transform;animation:g .4s forwards}@keyframes g{from{transform:scale(1)}to{transform:scale(5)}' };
    const p = await br.newPage(), soft = {}, jobs = Object.entries(css).map(([k, c]) => ({ k, page: SC.page({ html: '<div>GOOD</div>', css: `body{display:grid;place-items:center;color:#fff}div{${c}}` }, ''), w: 1080, h: 400, seconds: 0.5, dir: join(work, k) })), F = await sceneFrames(jobs);
    for (const [i, j] of jobs.entries()) soft[j.k] = await p.evaluate(async u => { const im = new Image(); im.src = u; await im.decode(); const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 400 }).getContext('2d'); c.drawImage(im, 0, 0); return c.getImageData(0, 0, 1080, 400).data.reduce((n, v, q) => n + (q % 4 === 3 && v > 15 && v < 240), 0); }, 'data:image/png;base64,' + readFileSync(F[i].pop()).toString('base64'));
    await p.close(); assert.ok(soft.own > 500 && soft.grown < soft.own * 1.1, `soft edges: ${JSON.stringify(soft)}`);
  });

  await t('a reference with no outlines: no text of the draft has one. One that shows them: a thin one on its titles', async () => {
    const b = { source: { file: 'ref.mp4', duration: 6 }, shots: [{ start: 0, end: 6 }], packaging: { text_cues: [{ text: 'GOOD GEAR', t0: 0, t1: 2, bbox: [0.1, 0.1, 0.8, 0.1], kind: 'title' }] }, speech: { words: [] } }, roles = outline => ({ titles: [], look: { key: '#ffcc00', small: '#ffffff', outline }, mask: false });
    const recipe = outline => { const f = join(work, `Reel-${outline}.md`); writeFileSync(f, V.convert(b, { title_roles: roles(outline) }, { name: 'ref' }).md); return RM.load(f); };
    const strokes = async outline => {
      const look = LK.resolve({ recipe: recipe(outline), reference: { look: null, recut: true } }), flips = [{ start: 0, end: 1, mode: 7, text: 'never buy expensive gear', hero: 'expensive', partner: true }, { start: 1, end: 2, mode: 7, phrase: true, text: 'GOOD|AFFORDABLE|MICROPHONE', key: 'GOOD', stack: 'italic-over' }, ...['kinetic', 'hormozi', 'karaoke', 'one-word', 'oneword', 'classic'].map((style, i) => ({ start: 2 + i, end: 3 + i, mode: 0, style, text: 'you can read this' }))];
      const { d } = draw({ fonts: 'anton', ...look.captions, ...look.titleLook, flips }, 1), p = await br.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true);
      const r = await p.evaluate(() => { const own = CanvasRenderingContext2D.prototype.strokeText, at = {}; for (let t = 0.1; t < 8; t += 0.2) { CanvasRenderingContext2D.prototype.strokeText = function (...a) { if (this.globalCompositeOperation === 'source-over') (at[t < 2 ? 'titles' : 'captions'] ||= []).push(this.lineWidth / 2); return own.apply(this, a); }; window.seek(t, 'all'); } return at; }); await p.close(); return r;
    };
    assert.deepStrictEqual(await strokes('none'), {}, 'no outline at all'); assert.deepStrictEqual(await strokes(null), {}, 'nor when nothing was read');
    const on = await strokes('thin'); assert.ok(on.titles.length && on.titles.every(w => w >= 1 && w <= 3) && !on.captions, JSON.stringify(on));
  });
  console.log(`\n${n} blob check tests passed`);
} finally { await br.close(); rmSync(work, { recursive: true, force: true }); }
