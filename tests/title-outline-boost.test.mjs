// Outlines round titles and captions, and the help for hard-to-read words.
// - no outline by itself: one is drawn only when the look has it (captionOutline, titleOutline), thin, never round a brush
//   word, and then there is no shadow (kit/text-ink.cjs, in the real overlay through kit/render.mjs)
// - Studio: "Make hard-to-read words easier to read" is on until you turn it off, which sends --no-boost
// - npm run reel --no-boost also clears the moments an earlier build marked (captions.js "boost")
// Run: node tests/title-outline-boost.test.mjs   (the drawn part needs Chrome and ffmpeg; part of npm run check)
import assert from 'assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const TMP = mkdtempSync(join(tmpdir(), 'outline-boost-test-'));
process.env.STUDIO_DIR = join(TMP, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const cat = C.catalog();
const hasFf = !process.env.CI && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
let chrome = null; try { chrome = (await import('../kit/chrome.mjs')).findChrome(); } catch {}

const noBoost = s => C.compose(s).args.includes('--no-boost');

try {
  t('the workflow sets the boost default until the person chooses', () => {
    const prior = process.env.STUDIO_MODE;
    try {
      for (const [mode,on] of [['ai-first',false],['gated',true]]) {
        process.env.STUDIO_MODE = mode;
        const s = C.defaultState();
        assert.equal(s.boost,null);
        assert.deepStrictEqual(C.boostOf(s),{on,by:'default'});
        assert.equal(noBoost(s),!on);
      }
    } finally { if (prior === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = prior; }
  });
  t('your choice: off sends --no-boost, on takes it away again, anything else is refused', () => {
    const s = C.defaultState();
    assert.deepStrictEqual(C.applyPatch(s, { boost: 'off' }, cat).errs, []); assert.deepStrictEqual(C.boostOf(s), { on: false, by: 'you' }); assert.ok(noBoost(s));
    assert.deepStrictEqual(C.applyPatch(s, { boost: 'on' }, cat).errs, []); assert.ok(!noBoost(s));
    assert.ok(C.applyPatch(s, { boost: 'loud' }, cat).errs.length === 1); assert.strictEqual(s.boost, 'on');
    assert.deepStrictEqual(C.applyPatch(s, { boost: null }, cat).errs, []); assert.strictEqual(s.boost, null);
  });
  t('the choice is part of the look a new video can keep', () => { assert.ok(C.LOOK_KEYS.includes('boost')); });
  t('the page has one plain switch for it on Text and graphics, and the agent tool takes the same field', () => {
    const jsx = ['Style.jsx', 'AllOptions.jsx'].map(f => readFileSync(join(KIT, 'studio', 'web', 'src', f), 'utf8')).join('\n'); // the layer tiles live in AllOptions.jsx since the builder
    assert.ok(/cur === 'text'[^\n]*id="boost"[^\n]*label="Make hard-to-read words easier to read"/.test(jsx)); assert.ok(/patch\(\{ boost: on \? 'on' : 'off' \}\)/.test(jsx));
    assert.ok(/boost: \{ type: \['string', 'null'\]/.test(readFileSync(join(KIT, 'mcp.mjs'), 'utf8')));
  });
  t('npm run reel --no-boost clears the moments an earlier build marked (every render does: kit/boost-windows.cjs)', () => {
    const src = readFileSync(join(KIT, 'reel.cjs'), 'utf8'), i = src.indexOf("BW.clear(build, flag('no-boost'))"), j = src.indexOf("sh(process.execPath, [path.join(KIT, 'render.mjs'), LEN.toFixed(2)], build);");
    assert.ok(i > 0 && i < j, 'the marked moments are cleared before the words are drawn'); assert.ok(/delete caps\.boost/.test(readFileSync(join(KIT, 'boost-windows.cjs'), 'utf8')));
  });
  if (chrome && hasFf) t('no outline by itself; one the look has is thin, is the only thing round the letters, and leaves the brush word alone', () => {
    const flips = [{ start: 0, end: 2, text: 'GOOD|AFFORDABLE|MICROPHONE', key: 'GOOD', mode: 7, phrase: true, stack: 'italic-over' }, { start: 2, end: 4, text: 'you can read this easily', mode: 0 }, { start: 4, end: 6, text: 'you can read this', mode: 0, style: 'hormozi' }, { start: 6, end: 8, text: 'gear', mode: 0, style: 'one-word' }];
    const drawn = look => { const d = mkdtempSync(join(TMP, 'draw-'));
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fonts: 'anton', fontRoles: { accent: 'protest-revolution' }, titleEntrance: 'none', titleFlicker: false, ...look, flips }) + ';\n');
      execFileSync('node', [join(KIT, 'render.mjs'), '8', '1.5,3.5,5.5,7.5'], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });
      return [1.5, 3.5, 5.5, 7.5].map(x => { const still = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'stills', `t${x.toFixed(2)}.png`), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 << 20 });
        let dark = 0, soft = 0; for (let i = 0; i < still.length; i += 4) { const a = still[i + 3], v = Math.max(still[i], still[i + 1], still[i + 2]); if (a > 170 && v < 60) dark++; else if (a > 20 && a < 100 && v < 30) soft++; } return { dark, soft }; }); };
    const none = drawn({}), thin = drawn({ captionOutline: 'thin', titleOutline: 'thin' }), thick = drawn({ captionOutline: 'thick', titleOutline: 'thin' });
    none.forEach((x, i) => { assert.ok(x.dark < 60, `no outline by itself (moment ${i}: ${x.dark} dark pixels)`); assert.ok(x.soft > 3000, `a very soft shadow (moment ${i}: ${x.soft})`); });
    thin.forEach((x, i) => { assert.ok(x.dark > 1200, `the outline the look has (moment ${i}: ${x.dark})`); assert.ok(x.soft < none[i].soft * (i ? 0.2 : 0.9), `and no shadow with it (moment ${i}: ${x.soft} of ${none[i].soft})`); });
    assert.ok(thick[3].dark > thin[3].dark * 1.2 && thick[3].dark < thin[3].dark * 2.2, `a thick one is still thin: ${thick[3].dark} against ${thin[3].dark}`);
    // the width: one percent of the size, and never over 3 or 4 pixels, so the holes of the letters stay open
    const INK = createRequire(import.meta.url)('../kit/text-ink.cjs'); assert.deepStrictEqual([['none', 300], [undefined, 300], ['thin', 60], ['thin', 200], ['thin', 900], ['thick', 200], ['thick', 900]].map(a => INK.outline(...a)), [0, 0, 1, 2, 3, 3, 4]);
    const asked = [], c = { font: '90px "Rock Salt"', strokeText: (...a) => asked.push(a), fillText() {} }; INK.hands.add('Rock Salt'); INK.text(c, 'thin', 90, 'never', 0, 0); assert.strictEqual(asked.length, 0, 'a brush has none'); c.font = '90px Anton'; INK.text(c, 'thin', 90, 'never', 0, 0); assert.strictEqual(asked.length, 1);
  }); else console.log('skip the drawn words (needs Chrome and ffmpeg)');
} finally { rmSync(TMP, { recursive: true, force: true }); }
console.log(`\n${n} outline and readability tests passed`);
