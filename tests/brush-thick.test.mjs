// A thin brush face reads as heavy as the reels it is from (kit/brush-title.cjs thick, called by kit/overlay.html). Loop 4e: the red brush words KEPT, MISSED
// and AWAY were a dry brush (Protest Revolution) with strokes of 10 to 16 px, and the second reel's brush is thick and chunky, 19 to 23 px measured on that
// reel (kit/brush-check.cjs). The stroke here is measured the way brush-check measures it: twice the ink over the pixels on its edge.
// Run: node tests/brush-thick.test.mjs   (part of npm run check; needs Chrome, says so and skips without it)
import assert from 'assert';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), BT = require('../kit/brush-title.cjs'), work = mkdtempSync(join(tmpdir(), 'brush-thick-'));
const { findChrome } = await import('../kit/chrome.mjs'), F = await import('../kit/fonts.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

await t('how much heavier: the least edge that brings the measured stroke to the reels\' share of the cap, never more than a tenth of it, nothing for a heavy brush', () => {
  const cap = 130, want = BT.BOLD * cap, lin = s0 => L => s0 + 1.5 * L; // a stroke that grows by 1.5 px for each px of edge
  assert.ok(Math.abs(lin(10)(BT.weight(lin(10), cap)) - want) < 0.2, 'reaches the aim'); assert.strictEqual(BT.weight(lin(30), cap), 0, 'a heavy face stays'); assert.strictEqual(BT.weight(() => 5, cap), BT.MOST * cap, 'at most a tenth of the cap');
});
await t('the kit knows which faces are brushes: the dry brush and the heavy one, not the script or the bold', () => {
  assert.deepStrictEqual(['protest-revolution', 'knewave', 'mr-dafoe', 'anton'].map(id => !!F.oneFace(id).brush), [true, true, false, false]);
});
let chrome = null; try { chrome = findChrome(); } catch { console.log('skipped the drawing: no Chrome'); }
if (chrome) {
  const br = await (await import('playwright-core')).chromium.launch({ executablePath: chrome });
  try {
    const face = id => { const f = F.oneFace(id); return `@font-face{font-family:"${f.family}";src:url("${f.url}")}`; };
    writeFileSync(join(work, 'p.html'), `<!doctype html><style>${['protest-revolution', 'knewave', 'mr-dafoe'].map(face).join('')}</style><canvas id=c width=1080 height=420></canvas>`);
    const p = await br.newPage(); await p.goto(pathToFileURL(join(work, 'p.html')).href); await p.addScriptTag({ path: join(KIT, 'brush-title.cjs') });
    // each word at reel size, red on nothing: its stroke, how much each two letters next to each other share of their ink (each drawn alone where it stands), and
    // the colors of its ink
    const draw = (heavy, words) => p.evaluate(async ({ heavy, words }) => {
      for (const f of ['Protest Revolution', 'Knewave', 'Mr Dafoe']) await document.fonts.load(`190px "${f}"`);
      if (heavy && !window.__thick) { window.BrushTitle.thick(CanvasRenderingContext2D.prototype, ['Protest Revolution', 'Knewave']); window.__thick = true; }
      const k = document.getElementById('c').getContext('2d'), out = [];
      for (const [family, text] of words) {
        k.clearRect(0, 0, 1080, 420); k.font = `400 190px "${family}"`; k.fillStyle = '#e0301e'; k.shadowColor = 'rgba(0,0,0,.6)'; k.shadowBlur = 0; k.shadowOffsetX = 0; k.fillText(text, 60, 260); k.shadowColor = 'transparent';
        const a = k.getImageData(0, 0, 1080, 420).data, W = 1080, H = 420, ink = i => a[i * 4 + 3] > 128; let ni = 0, e = 0, off = 0;
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!ink(i)) continue; ni++; if (!ink(i - 1) || !ink(i + 1) || !ink(i - W) || !ink(i + W)) e++; if (Math.abs(a[i * 4] - 224) > 40 || a[i * 4 + 1] > 90 || a[i * 4 + 2] > 80) off++; }
        const alone = j => { k.clearRect(0, 0, 1080, 420); k.fillText(text[j], 60 + k.measureText(text.slice(0, j)).width, 260); return k.getImageData(0, 0, 1080, 420).data; }; let joined = 0;
        for (let j = 0; j + 1 < text.length; j++) { const A = alone(j), B = alone(j + 1); let na = 0, nb = 0, both = 0; for (let q = 3; q < A.length; q += 4) { const x = A[q] > 128, y = B[q] > 128; na += x; nb += y; both += x && y; } joined = Math.max(joined, both / Math.max(1, Math.min(na, nb))); }
        out.push({ family, text, stroke: e ? (2 * ni) / e : 0, joined, off: off / Math.max(1, ni) });
      }
      return out;
    }, { heavy, words });
    const WORDS = [['Protest Revolution', 'MISSED'], ['Protest Revolution', 'KEPT'], ['Protest Revolution', 'AWAY'], ['Knewave', 'MISSED'], ['Mr Dafoe', 'MISSED']];
    const thin = await draw(false, WORDS), heavy = await draw(true, WORDS);
    await t('Loop 4e: the dry brush words measured as drawn before, 10 to 16 px', () => { for (const w of thin.slice(0, 3)) assert.ok(w.stroke >= 7 && w.stroke < 16, `${w.text} ${w.stroke.toFixed(1)} px`); });
    await t('now its strokes are as heavy as the second reel\'s, 19 px or more, in the face\'s own shape, and its letters do not run together', () => {
      for (const [a, b] of thin.slice(0, 3).map((w, i) => [w, heavy[i]])) {
        assert.ok(b.stroke >= 19 && b.stroke <= 30, `${b.text}: ${a.stroke.toFixed(1)} px before, ${b.stroke.toFixed(1)} px now`);
        assert.ok(b.joined < 0.05, `${b.text}: two letters next to each other share ${(b.joined * 100).toFixed(1)} percent of their ink, they run together`);
      }
    });
    await t('no outline and no glow: every pixel of a heavier letter is in the word\'s own color', () => { for (const w of heavy.slice(0, 3)) assert.ok(w.off < 0.02, `${w.text}: ${(w.off * 100).toFixed(1)} percent of its ink in another color`); });
    await t('a brush that is heavy already and a script stay as they are', () => {
      assert.ok(Math.abs(heavy[3].stroke - thin[3].stroke) < 0.5, `Knewave ${thin[3].stroke.toFixed(1)} and ${heavy[3].stroke.toFixed(1)} px`); assert.strictEqual(heavy[4].stroke, thin[4].stroke, 'Mr Dafoe is no brush to thicken');
    });
    await t('it is wired in: the page makes the reel\'s brush faces heavier before the colors run down them', () => {
      const src = require('fs').readFileSync(join(KIT, 'overlay.html'), 'utf8'); assert.ok(src.indexOf('BrushTitle.thick(') > 0 && src.indexOf('BrushTitle.thick(') < src.indexOf('BrushTitle.runs('));
    });
  } finally { await br.close(); }
}
rmSync(work, { recursive: true, force: true });
console.log(`\nheavy brush words: ${n} tests passed`);
