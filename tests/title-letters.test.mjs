// Every letter of a title can be read: a capital I is never drawn as a block ("AIgent" in a brush face on a storyboard, loop 3),
// and a letter a font does not have comes from another font, which the agent is told in plain words.
// Run: node tests/title-letters.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { lacking, oddLetters, oneFace, spareFor } from '../kit/fonts.mjs';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), R = createRequire(import.meta.url)('../kit/rules.cjs'), FACES = R.fontFaces(), IDS = Object.keys(FACES).filter(id => !/^local\//.test(FACES[id].file)); // the ones we ship: a font somebody fetched (kit/fonts/local) may lack a letter, and then it comes from the nearest font
const d = mkdtempSync(join(tmpdir(), 'letters-')); process.env.STUDIO_DIR = join(d, 'studio');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
try {
  await t('every font we ship has the letters of an English title', () => {
    const want = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('') + '’‘“”–…';
    for (const id of IDS) assert.deepStrictEqual(lacking(oneFace(id), want), [], id);
  });
  await t('a letter a font lacks comes from the nearest font that has it, and an emoji is no letter', () => {
    const k = oneFace('knewave'); assert.deepStrictEqual(lacking(k, 'Łódź 🦌'), ['Ł', 'ź']); assert.strictEqual(spareFor(k, 'AIgent Academy'), null);
    const s = spareFor(k, 'Łódź'); assert.deepStrictEqual([s.name, s.has], ['Caveat Brush', 'Łź'], 'another brush'); assert.strictEqual(spareFor(k, '漢字'), null, 'none of ours has it');
    const bad = join(d, 'bad.ttf'); writeFileSync(bad, Buffer.from([0, 1, 0, 0, 0, 9, 1])); assert.deepStrictEqual(lacking({ url: pathToFileURL(bad).href }, 'AI'), [], 'a damaged file never stops a render');
  });
  await t('the agent is told in plain words', async () => {
    const face = { ...oneFace('knewave'), text: 'Łódź漢', spare: spareFor(oneFace('knewave'), 'Łódź漢') }, say = oddLetters([{ start: 1, end: 3, text: 'Łódź trip', faces: [face] }]);
    assert.deepStrictEqual(say.map(x => x.what), ['the title "Łódź trip": the font Knewave has no Ł or ź, so Caveat Brush fills in. Choose another font for those words if it does not fit', 'the title "Łódź trip": no font Studio has can write 漢, so it can show as an empty box. Write it another way']);
    const { frameFlags } = await import('../kit/studio/render-review.mjs'), f = frameFlags([{ n: 2, t: 1.5, shows: { texts: [], letters: say.map(x => x.what) } }], []);
    assert.deepStrictEqual(f.map(x => [x.card, x.check]), [[2, 'letters missing from the font'], [2, 'letters missing from the font']], 'on the list of what to fix in a draft');
  });

  await t('the serifs on an I are the person\'s switch: Studio sends it to the draft and the render, and the reel flag sets it in captions.js', async () => {
    const C = await import('../kit/studio/core.mjs'), s = { ...C.defaultState(), job: 'serif-test' };
    assert.deepStrictEqual(C.serifArgs(s), [], 'never set: nothing is sent, the build keeps what it has');
    assert.deepStrictEqual(C.applyPatch(s, { serifI: 'on' }).errs, []); assert.ok(C.compose(s).args.join(' ').includes('--serif-i on'), 'the draft');
    C.applyPatch(s, { serifI: 'off' }); assert.deepStrictEqual(C.serifArgs(s), ['--serif-i', 'off'], 'turned off after the draft');
    assert.ok(readFileSync(join(KIT, 'studio', 'server.mjs'), 'utf8').includes('C.serifArgs(s)'), 'the render sends it too'); assert.ok(C.applyPatch(s, { serifI: 'yes' }).errs.length);
    const LK = createRequire(import.meta.url)('../kit/look.cjs'), b = join(d, 'flag'); mkdirSync(b); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    LK.serifInto(b, 'on'); assert.strictEqual(R.readCaptions(join(b, 'captions.js')).serifI, true);
    LK.serifInto(b, 'off'); assert.ok(!('serifI' in R.readCaptions(join(b, 'captions.js'))), 'off takes the key out'); assert.throws(() => LK.serifInto(b, 'maybe'));
  });

  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: no block over an I, a lone I stays plain on a curve, half a word is never in another font', async () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn letters'); return 'skip'; }
    const T = (start, text, key, o) => ({ start, end: start + 2, mode: 7, phrase: true, snap: false, text, key, build: 'word', place: 'above', ...o }), over = { stack: 'italic-over' };
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ serifI: true, fonts: 'anton', keepCase: ['AIgent'], fontRoles: { hero: 'oswald', accent: 'knewave', small: 'inter-tight' }, flips: [
      T(0, 'Academy AIgent', 'Academy', over), T(2, 'trip Łódź', 'trip', over), /* the brush word is said after the bold one (kit/brush-title.cjs rows) */ T(4, 'Mike and I go', 'go', { build: 'arc' }), T(6, 'Mike and O go', 'go', { build: 'arc' }), T(8, 'our AI is go', 'go', { build: 'arc' }),
      T(10, 'AIgent', 'AIgent', {})] }) + ';\n');
    const log = execFileSync(process.execPath, [join(KIT, 'render.mjs'), '12', '1,3'], { cwd: d, encoding: 'utf8', env: { ...process.env, THEME: 'neutral', FRAMECHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    assert.ok(log.includes('titles'), log); assert.deepStrictEqual(JSON.parse(readFileSync(join(d, 'framecheck.json'), 'utf8')).map(f => f.letters.length), [0, 1], 'only the title that lacks a letter');
    const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: chrome });
    try {
      const p = await b.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
      // every font, so all of them can be asked (a title has two and an accent)
      await p.evaluate(l => Promise.all(l.map(async f => { const x = new FontFace(f.family, `url("${f.url}")`, { weight: f.vf ? '100 900' : String(f.weight), style: f.style }); document.fonts.add(x); await x.load(); Object.assign(x, f.as || {}); })), IDS.map(oneFace));
      // the two short serifs go on an I that is a plain bar, and on no other
      const serifs = await p.evaluate(l => l.map(f => window.__serifI('AIgent', f)), IDS.map(id => `${FACES[id].style || 'normal'} ${FACES[id].weight} 76px "${FACES[id].family}"`)), plain = IDS.filter(id => ['condensed', 'heavy sans', 'sans', 'wide'].includes(FACES[id].kind) || id === 'fredoka' || id === 'plus-jakarta-italic');
      assert.deepStrictEqual(IDS.filter((_, i) => serifs[i].some(Boolean)), plain); assert.ok(serifs.every(s => s[0] === s[1]), 'drawn whole or letter by letter');
      // fleet 1: a mono face whose I has slab serifs of its own (Red Hat Mono, the redhat pair's small face) drew a block over the I of "AIgent", and a script I is a loop
      // (Mr Dafoe). The I is measured, not named: its ink fills under 0.85 of its box, so no bars
      const own = await p.evaluate(async f => { const x = new FontFace('Red Hat Mono', `url("${f}")`, { weight: '100 900' }); document.fonts.add(x); await x.load(); return [window.__serifI('AIgent', '500 76px "Red Hat Mono"'), window.__serifI('AIgent', '400 76px "Mr Dafoe"')]; }, pathToFileURL(join(KIT, 'fonts', 'RedHatMono-VF.ttf')).href);
      assert.deepStrictEqual(own, [[0, 0], [0, 0]], 'no bars on an I that has serifs or a loop of its own');
      const rects = await p.evaluate(ts => ts.map(at => { const P = CanvasRenderingContext2D.prototype, f = P.fillRect; let k = 0; P.fillRect = function (...a) { k++; return f.apply(this, a); }; window.seek(at); P.fillRect = f; return k; }), [5.8, 7.8, 9.8]);
      assert.strictEqual(rects[0], rects[1], 'the I of "Mike and I" has no serifs'); assert.strictEqual(rects[2], rects[1] + 2, 'the one of "AI" has');
      const faces = await p.evaluate(() => window.__titleFaces().map(x => x.faces.filter(f => f.family === 'Knewave').map(f => f.text).join(''))); assert.deepStrictEqual(faces.slice(0, 2).map(x => [...new Set(x)].join('')), ['AIgent', 'Łódź']);
      const font = await p.evaluate(() => { const l = [], P = CanvasRenderingContext2D.prototype, f = P.fillText; P.fillText = function (s, ...a) { if (/Łódź/.test(s)) l.push(this.font); return f.call(this, s, ...a); }; window.seek(3.5); P.fillText = f; return l; });
      assert.ok(font.length && font.every(x => /px "Knewave Spare Caveat Brush"/.test(x)), font.join());
    } finally { await b.close(); }
  });
  await t('the serifs on a capital I are off unless the reel asks (fleet 28: "the I in AIgent is fine as the font prints it")', async () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn letters'); return 'skip'; }
    const q = join(d, 'plain-i'), T = (start, text) => ({ start, end: start + 2, mode: 7, phrase: true, snap: false, text, key: 'go', build: 'arc' }); mkdirSync(q);
    writeFileSync(join(q, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(q, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fonts: 'anton', fontRoles: { hero: 'oswald', accent: 'knewave', small: 'inter-tight' }, flips: [T(0, 'our AI is go'), T(2, 'our AO is go')] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1'], { cwd: q, encoding: 'utf8', env: { ...process.env, THEME: 'neutral' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: chrome });
    try {
      const p = await b.newPage(); await p.goto(pathToFileURL(join(q, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
      const sans = `${FACES['inter-tight'].weight} 76px "${FACES['inter-tight'].family}"`;
      assert.deepStrictEqual(await p.evaluate(f => window.__serifI('AIgent', f), sans), [0, 0], 'a plain bar I in a sans face stays as the font draws it');
      const rects = await p.evaluate(ts => ts.map(at => { const P = CanvasRenderingContext2D.prototype, f = P.fillRect; let k = 0; P.fillRect = function (...a) { k++; return f.apply(this, a); }; window.seek(at); P.fillRect = f; return k; }), [1.8, 3.8]);
      assert.strictEqual(rects[0], rects[1], 'the I of "AI" gets nothing added');
    } finally { await b.close(); }
  });
  await t('a word in a borrowed font is as tall as the words round it', () => {
    if (!chrome) { console.log('skip: no Chrome for the borrowed letters'); return 'skip'; }
    const q = join(d, 'lent'), T = (start, text) => ({ start, end: start + 2, mode: 7, phrase: true, snap: false, text, key: text, build: 'word' }); mkdirSync(q); writeFileSync(join(q, 'cut.json'), '{"segs":[{"in":0,"out":4}]}');
    writeFileSync(join(q, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, fonts: 'anton', titleEntrance: 'none', titleFlicker: false, flips: [T(0, 'HOH'), T(2, 'ЖОЖ')] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4'], { cwd: q, stdio: 'pipe', env: { ...process.env, SHOWN: 'only', THEME: 'neutral' } }); const [a, b] = JSON.parse(readFileSync(join(q, 'shown.json'), 'utf8')).words.map(w => w.box[3]); assert.ok(Math.abs(a / b - 1) < 0.12, `${a} and ${b}`);
  });
  console.log(`\n${n} title letter tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
