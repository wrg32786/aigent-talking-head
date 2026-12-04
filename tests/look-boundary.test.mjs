// The renderers read style from one place, the resolved look (kit/look.cjs). This fails when one reads it anywhere else.
// Run: node tests/look-boundary.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { findChrome } from '../kit/chrome.mjs';
import * as LIVE from '../kit/studio/preview.mjs';
import { JOBS } from './fixtures/titles.mjs';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), LOOK = createRequire(import.meta.url)('../kit/look.cjs'), R = createRequire(import.meta.url)('../kit/rules.cjs');
const t = async (name, fn) => { await fn(); console.log('ok ' + name); };

// each renderer, and the names it gives the edit: a style setting read off one of these is not the resolved look
const RENDERERS = { 'assemble.cjs': ['C', 's', String.raw`segs\[[^\]]+\]`], 'xfx.cjs': [], 'autocaption.mjs': ['C', 's'], 'render.mjs': ['C', 'CAP', 'f'], 'overlay-files.mjs': ['C', 's'], 'overlay.html': ['CAP', 'LOCKOVER', String.raw`\(window\.LOCKOVER\|\|\{\}\)`] };
const KEYS = { C: LOOK.PICTURE, s: [...LOOK.SHOT, ...LOOK.INSERT], f: [], CAP: LOOK.WORDS, LOCKOVER: ['lockup', 'titleLayer'] };
// a file that keeps or decides a style: only kit/look.cjs opens those
const STORES = /\b(readFileSync|readCaptions|copyFileSync|require|import|from)\b[^;]*['"`/](cut\.json|captions\.js|theme\.js|look\.json|presets|packs|themes|preset\.cjs|packs\.cjs|reelmd\.cjs|stylelook\.cjs|lookplan\.cjs|ref-look\.cjs)\b|process\.env\.(THEME|FONTS)\b|window\.THEME\b|src="theme\.js"/;
function around(file, text) {
  const out = [];
  text.split('\n').forEach((l, i) => { const code = l.replace(/(^|\s)\/\/ .*$/, '');
    if (STORES.test(code)) out.push(`${file}:${i + 1} opens a style of its own: ${code.trim().slice(0, 120)}`);
    for (const o of RENDERERS[file]) { const keys = KEYS[o] || (/LOCKOVER/.test(o) ? KEYS.LOCKOVER : KEYS.s); if (!keys.length) continue; const m = new RegExp(String.raw`(?<![\w.$])${o}\.(${keys.join('|')})\b(?!\()`).exec(code); if (m) out.push(`${file}:${i + 1} reads ${m[0]} off the edit, not the look`); } });
  return out;
}

await t('no renderer reads a style setting from anywhere but the resolved look', () => {
  const found = Object.keys(RENDERERS).flatMap(f => around(f, readFileSync(join(KIT, f), 'utf8')));
  assert.deepStrictEqual(found, [], 'take it from kit/look.cjs open() instead (LOOK-PATH.md)\n' + found.join('\n'));
});

await t('the check finds one that does', () => {
  for (const [file, line] of [['assemble.cjs', "const G = C.grade === false ? 'null' : x;"], ['assemble.cjs', 'const d = +(s.transitionDur || 0.3);'], ['assemble.cjs', "const C = JSON.parse(fs.readFileSync('cut.json', 'utf8'));"], ['render.mjs', "const t = join(KIT, 'themes', (process.env.THEME || 'aigent') + '.js');"], ['overlay.html', "const CSTYLE=CAP.captionStyle||'kinetic';"], ['overlay.html', 'const TH=merge(DEF,window.THEME);'], ['autocaption.mjs', "const P = require('./preset.cjs');"]])
    assert.strictEqual(around(file, line).length > 0, true, `${file}: ${line}`);
});

await t('who decides: your picks, then what you said yes to, then the reference; our own style only with no reference', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ref-')), recipe = { file: join(dir, 'Reel.md'), card: { generator: { name: 'aigent-talking-head teardown' } }, brand: { colors: '#111111, #ed3d0d' }, style: { 'title-key-color': '#ffcc00', 'title-partner-color': '#ffffff', captions: 'hormozi' }, shots: [], titles: [], music: {} };
  const house = createRequire(import.meta.url)('../kit/preset.cjs').load('magazine'), yes = { reference: dir, colors: { key: '#00aa00', small: '#eeeeee' } }, ref = { look: null, recut: true };
  try {
    const own = LOOK.resolve({ house }), copy = LOOK.resolve({ house, recipe, reference: ref });
    assert.deepStrictEqual([own.from, own.theme, own.fonts, own.cards, own.fadeIn], ['house', 'magazine', 'playfair', 'auto', 0.25]);
    assert.deepStrictEqual([copy.from, copy.theme, copy.fonts, copy.cards, copy.captionStyle, copy.fadeIn, copy.hits, copy.sounds, copy.colors], ['reference', 'neutral', 'anton', 'off', 'hormozi', 0, null, false, { key: '#ffcc00', small: '#ffffff', accent: '#111111' }]);
    assert.deepStrictEqual(LOOK.resolve({ recipe, reference: ref }), copy, 'with a reference our own style changes nothing');
    assert.strictEqual(LOOK.resolve({ recipe, reference: ref, confirmed: yes }).colors.key, '#00aa00'); assert.strictEqual(LOOK.resolve({ recipe, reference: ref, confirmed: { ...yes, reference: 'teardown/another' } }).colors.key, '#ffcc00', 'a yes about another reference does not count');
    assert.deepStrictEqual(LOOK.resolve({ recipe, reference: ref, confirmed: yes, picks: { 'title-colors': ['#0000ff'], theme: 'magazine', style: 'pill' } }).colors, { key: '#0000ff', small: '#eeeeee' }, 'a third colour they did not pick stays out');
    assert.throws(() => { 'use strict'; copy.colors.key = '#000000'; }, TypeError);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

await t('what a renderer gets: a frozen look, and an edit with no style left in it', () => {
  const d = mkdtempSync(join(tmpdir(), 'look-')), all = keys => Object.fromEntries(keys.map(k => [k, 1]));
  try {
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ ...all(LOOK.PICTURE), hits: [[1, 2]], dropHits: [], bed: 'x', segs: [{ ...all(LOOK.SHOT), file: 'a', in: 0, out: 1 }], inserts: [{ ...all(LOOK.INSERT), file: 'b', at: 0 }] }));
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...all(LOOK.WORDS), theme: {}, lockup: {}, flips: [], faceTop: 1 }));
    const { look, cut, caps } = LOOK.open(d);
    assert.deepStrictEqual([Object.keys(cut).sort(), Object.keys(cut.segs[0]).sort(), Object.keys(cut.inserts[0]).sort(), Object.keys(caps).sort()], [['bed', 'inserts', 'segs'], ['file', 'in', 'look', 'out'], ['at', 'file', 'look'], ['faceTop', 'flips']]);
    for (const o of [look, look.shots, look.shots[0], look.words, look.words.theme.colors, cut.segs[0].look]) assert.throws(() => { 'use strict'; o.grade = 2; }, TypeError);
    assert.strictEqual(cut.segs[0].look, look.shots[0]);
    writeFileSync(join(d, 'theme.js'), 'window.THEME={'); assert.strictEqual(LOOK.open(d).look.words.theme.colors.accent, '#ffd400', 'a typo in theme.js draws in the neutral theme, as before');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ---------- titles ----------
await t('each title is decided in one place, kit/rules.cjs', () => { for (const job of JOBS) assert.deepStrictEqual(R.resolveTitles(job.caps, job.cut).map(x => [x.entrance, x.effect, x.exit, x.flicker, x.layer]), job.does, job.name); });
let chrome = null; try { chrome = findChrome(); } catch { console.log('skip: no Chrome to read the titles off the page'); }
if (chrome) await t('what each title does on screen: its entrance, effect, exit, flicker and layer', async () => {
  const br = await (await import('playwright-core')).chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  try {
    const pg = await br.newPage(); let job;
    await pg.route('**/*', r => { const name = new URL(r.request().url()).pathname.slice(1), js = body => r.fulfill({ contentType: 'text/javascript', body }), f = LIVE.file(LIVE.keyOf({}), name);
      return name === 'captions.js' ? js('window.CAPTIONS=' + JSON.stringify(job.caps) + ';') : name === 'look.js' ? js(LIVE.lookJs(job.caps, {}, job.cut)) : f ? r.fulfill({ contentType: f.type, body: f.body }) : r.fulfill({ status: 404 }); });
    for (job of JOBS) {
      await pg.goto('https://titles.local/overlay.html'); await pg.waitForFunction(() => window.__ready === true);
      assert.deepStrictEqual(await pg.evaluate(() => window.__titles.map(x => [x.entrance, x.effect, x.exit, x.flicker, x.layer])), job.does, job.name);
    }
  } finally { await br.close(); }
});
