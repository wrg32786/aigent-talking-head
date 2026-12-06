// Two looks of a lockup (fleet 45, 29; brief26 D7, C7): see-through on the bold word alone (Will: "I don't notice the slightly opaque text, only
// the big bold should have it"; the kit had neither), and a script whose capital I is a loop never sets a word with one ("AI" read "AQ" in
// Mr Dafoe, "Mike and I" read "and 9"): that partner line goes to the pair's other face. Drawn in Chrome; skips without it.
// Run: node tests/lockup-looks.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { findChrome } from '../kit/chrome.mjs';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), F = JSON.parse((await import('fs')).readFileSync(join(KIT, 'fonts', 'faces.json'), 'utf8')), FACES = F.faces || F;
let chrome = null; try { chrome = findChrome(); } catch { /* none */ }
const d = mkdtempSync(join(tmpdir(), 'lockup-looks-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const words = (a, s) => s.split(' ').map((w, i) => [+(a + i * 0.15).toFixed(2), +(a + i * 0.15 + 0.14).toFixed(2), w]);
const line = (a, s, hero) => ({ start: a, end: a + 2, mode: 0, text: s, words: words(a, s), hero });
try {
  await t('the script faces whose capital I is a loop say so (faces.json capitalI)', () => {
    assert.deepStrictEqual(Object.keys(FACES).filter(id => FACES[id].capitalI === 'loop').sort(), ['mr-dafoe', 'pinyon-script']);
  });
  await t('as drawn: heroAlpha blends the bold word only, the small words stay whole; a line with a capital I leaves a loop-I script', async () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn lockups'); return 'skip'; }
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', captionShadow: 'none', fonts: 'modern', fontRoles: { accent: 'mr-dafoe' },
      lockup: { partner: 'script', arrange: 'stack', heroAlpha: 0.85, heroColor: '#ff0000', partnerColor: '#00ff00', partnerTracking: 0, partnerUpper: false },
      flips: [line(0, 'build it with your SKOOL', [4]), line(3, 'Mike and I BUILD', [3]), line(6, 'just the two of US', [4])] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '9', '1.8'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' } });
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'stills', 't1.80.png'), '-vf', 'format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 25 });
    let red = 0, green = 0; for (let i = 0; i < raw.length; i += 4) { if (raw[i] > 200 && raw[i + 1] < 60) red = Math.max(red, raw[i + 3]); if (raw[i + 1] > 200 && raw[i] < 60) green = Math.max(green, raw[i + 3]); }
    assert.ok(Math.abs(red - 0.85 * 255) <= 4, `the bold word is drawn at 0.85 (alpha ${red})`); assert.strictEqual(green, 255, 'the small words are whole');
    const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: chrome });
    try {
      const p = await b.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
      const L = await p.evaluate(() => window.__lockups().map(x => ({ hero: x.hero, face: x.faces[1] })));
      assert.deepStrictEqual(L.map(x => x.face), ['Mr Dafoe', 'Archivo Black', 'Mr Dafoe'].map((f, i) => (i === 1 ? L[1].face : f)), JSON.stringify(L));
      assert.notStrictEqual(L[1].face, 'Mr Dafoe', '"Mike and I" is not set in a loop I'); assert.strictEqual(L[0].face, 'Mr Dafoe');
    } finally { await b.close(); }
  });
  console.log(`\n${n} lockup look tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
