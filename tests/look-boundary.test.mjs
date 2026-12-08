// The renderers read style from one place, the resolved look (kit/look.cjs). This fails when one reads it anywhere else.
// Run: node tests/look-boundary.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { findChrome } from '../kit/chrome.mjs';
import * as LIVE from '../kit/studio/preview.mjs';
import * as OF from '../kit/overlay-files.mjs';
import { JOBS } from './fixtures/titles.mjs';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), RECIPES = join(dirname(KIT), 'examples', 'recipes'), require = createRequire(import.meta.url), LOOK = require('../kit/look.cjs'), R = require('../kit/rules.cjs');
const t = async (name, fn) => { await fn(); console.log('ok ' + name); };

// each renderer, and the names it gives the edit: a style setting read off one of these is not the resolved look
const RENDERERS = { 'assemble.cjs': ['C', 's', String.raw`segs\[[^\]]+\]`], 'xfx.cjs': [], 'autocaption.mjs': ['C', 's'], 'render.mjs': ['C', 'CAP', 'f'], 'overlay-files.mjs': ['C', 's'], 'overlay.html': ['CAP', 'LOCKOVER', String.raw`\(window\.LOCKOVER\|\|\{\}\)`], 'studio/broll-make.mjs': [], 'fx.cjs': ['cut', 'caps'] };
const KEYS = { C: LOOK.PICTURE, cut: LOOK.PICTURE, caps: LOOK.WORDS, s: [...LOOK.SHOT, ...LOOK.INSERT], f: [], CAP: LOOK.WORDS, LOCKOVER: ['lockup', 'titleLayer'] };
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
  for (const [file, line] of [['assemble.cjs', "const G = C.grade === false ? 'null' : x;"], ['assemble.cjs', 'const d = +(s.transitionDur || 0.3);'], ['assemble.cjs', "const C = JSON.parse(fs.readFileSync('cut.json', 'utf8'));"], ['render.mjs', "const t = join(KIT, 'themes', (process.env.THEME || 'aigent') + '.js');"], ['overlay.html', "const CSTYLE=CAP.captionStyle||'kinetic';"], ['overlay.html', 'const TH=merge(DEF,window.THEME);'], ['autocaption.mjs', "const P = require('./preset.cjs');"], ['studio/broll-make.mjs', "const T = readFileSync(join(KIT, 'themes', 'aigent.js'), 'utf8');"], ['fx.cjs', "const cut = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8'));"], ['fx.cjs', 'const c = caps.captionColor;']])
    assert.strictEqual(around(file, line).length > 0, true, `${file}: ${line}`);
});

// the colors and fonts written in the code of a card. Black is a shadow, and code is in a monospace font
const COLORS = 'white|black|gr[ae]y|silver|red|maroon|crimson|orange|coral|gold|yellow|olive|lime|green|teal|cyan|aqua|blue|navy|indigo|violet|purple|magenta|fuchsia|pink|brown|beige|ivory';
const written = code => [...(code.match(new RegExp(String.raw`#(?!000)[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|(?:color|background|fill|stroke|border|outline|shadow)[\w-]*['"]?\s*[:=]\s*['"]?[^;}\x60'"]*?\b(?:${COLORS})\b`, 'gi')) || []), ...(code.match(/\bfont(?:-family)?:(?:\$\{[^}]*\}|[^;}`])+/g) || []).filter(f => !/\$\{P\.|look-|monospace$/.test(f))];
await t('a B-roll card has no color or font of its own', () => {
  assert.deepStrictEqual(written(readFileSync(join(KIT, 'studio', 'broll-make.mjs'), 'utf8').replace(/^\s*\/\/ .*$/gm, '')), ['#1a1d24'], 'a scene\'s tile in the menu is on dark; every other color is in the paint it is given (kit/look.cjs)');
  for (const css of ['.k{color:#ffcc33}', '.k{color:rgb(255,204,51)}', '.k{background:rgba(0, 0, 0, .5)}', '.k{color:hsl(48 100% 60%)}', '.k{color:gold}', '.k{border:1vmin solid white}', '<path fill="red"/>', 'h1{font-family:Anton}', '.k{font:900 9vmin Anton,sans-serif}', ".k{font:700 4vmin/1.2 'Archivo Black'}"]) assert.ok(written(css).length, css);
  assert.deepStrictEqual(written(".k{color:${P.fg};font-family:${P.font};box-shadow:0 1vmin 2vmin #0005;font:3vmin ui-monospace,monospace;font-size:4vmin;color:inherit}"), []);
});

await t('a card and an effect have the colors of the reference, or one you chose; a theme of ours is on neither', async () => {
  const d = mkdtempSync(join(tmpdir(), 'paint-')), plain = LOOK.paint(), of = look => { LOOK.writeTheme(d, look); return LOOK.paint(d); }, fx = [{ fx: 'scribble' }, { fx: 'scribble', color: '#123456' }, { fx: 'tap' }];
  try {
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fonts: 'druk', fontRoles: { hero: 'oswald' }, lockup: { accentColor: '#ed3d0d' }, flips: [] }));
    for (const theme of ['aigent', 'magazine', 'neutral']) assert.deepStrictEqual(of({ theme }), plain, theme); assert.deepStrictEqual(LOOK.effectsIn(plain, fx), { effects: fx });
    // the colors in a recipe are somebody's choice, but not when it is one of ours
    const RM = require('../kit/reelmd.cjs'), mine = join(d, 'mine.Reel.md'), made = file => { const recipe = RM.load(file); return of(LOOK.resolve({ recipe, house: { ...require('../kit/preset.cjs').load(recipe.brand.preset), ...RM.toPreset(recipe) } })); };
    for (const f of readdirSync(RECIPES)) assert.deepStrictEqual(made(join(RECIPES, f)), plain, `a reel from our ${f} has plain cards`);
    writeFileSync(mine, readFileSync(join(RECIPES, 'cinematic.Reel.md'))); assert.deepStrictEqual(made(mine).colors, ['#e0a458'], 'a recipe of your own has colors you chose');
    const own = of({ theme: 'aigent', accent: '#00aa88' }); assert.deepStrictEqual([own.colors, own.faces, own.cards.dark.accent, own.cards.dark.fg], [['#00aa88'], null, '#00aa88', plain.cards.dark.fg]);
    const ref = of({ theme: 'neutral', colors: { key: '#1b2a6b', small: '#fff3d6' } }); assert.deepStrictEqual([ref.colors, Object.values(ref.faces).map(f => f && f.file.split(/[\\/]/).pop()), ref.cards.dark.accent, ref.cards.dark.fg, ref.cards.light.accent, ref.cards.light.fg], [['#1b2a6b', '#ed3d0d', '#fff3d6'], ['Oswald-VF.ttf', 'HankenGrotesk-VF.ttf', null], '#ed3d0d', '#fff3d6', '#1b2a6b', '#111'], 'a color nobody can read on the card gives way to the next one');
    // a face can be one width of its file, or have small capitals that are drawn bigger
    const faces = R.fontFaces, MAKE = await import('../kit/studio/broll-make.mjs'); R.fontFaces = () => ({ ...faces(), oswald: { ...faces().oswald, width: 75, size: 120 } });
    try { const wide = LOOK.paint(d); assert.deepStrictEqual([wide.faces.hero.width, wide.faces.hero.size], [75, 120]); assert.match(MAKE.html({ kind: 'kinetic', words: ['Stop'] }, wide), /@font-face\{font-family:look-big;[^}]*font-stretch:75%;size-adjust:120%\}/); } finally { R.fontFaces = faces; }
    assert.deepStrictEqual(LOOK.effectsIn(ref, fx).effects.map(e => e.color), ['#ed3d0d', '#123456', '#1b2a6b'], 'the first that can be read there: on the picture, or under white words'); assert.deepStrictEqual([LOOK.inkOn('#ffcc33'), LOOK.inkOn('#1b2a6b'), LOOK.inkOn('#fff')], ['#111', '#fff', '#111']);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

await t('who decides: your picks, then what you said yes to, then the reference; our own style only with no reference', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ref-')), recipe = { file: join(dir, 'Reel.md'), card: { generator: { name: 'aigent-talking-head teardown' } }, brand: { colors: '#111111, #ed3d0d' }, style: { 'title-key-color': '#ffcc00', 'title-partner-color': '#ffffff', captions: 'hormozi' }, shots: [], titles: [], music: {} };
  const house = require('../kit/preset.cjs').load('magazine'), yes = { reference: dir, colors: { key: '#00aa00', small: '#eeeeee' } }, ref = { look: null, recut: true };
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
const does = x => [x.entrance, x.effect, x.exit, x.flicker, x.layer];
await t('each title is decided in one place, kit/rules.cjs, and the page is told', () => {
  for (const job of JOBS) assert.deepStrictEqual(R.resolveTitles(job.caps, job.cut).map(does), job.does, job.name);
  assert.deepStrictEqual(readFileSync(join(KIT, 'overlay.html'), 'utf8').match(/LOOK\.title(Entrance|Flicker|Effect|Exit|Layer)\b/g), null, 'the page does not work out any of it again');
});
await t('the live previews and the storyboard say of each title what the render draws', async () => { // the quick preview: tests/judge.test.mjs
  const root = mkdtempSync(join(tmpdir(), 'titles-')), dir = join(root, 'jobs', 'reel'), b = join(dir, 'build'), s = { job: 'reel' }; mkdirSync(b, { recursive: true }); process.env.STUDIO_DIR = join(root, 'studio');
  const SS = await import('../kit/studio/step-sample.mjs'), { storyboard } = await import('../kit/studio/storyboard.mjs'), CH = require('../kit/choices.cjs');
  const told = js => { const g = {}; new Function('window', js)(g); return g.LOOK.titles.map(does); };
  try {
    for (const { name, caps, cut, does: want } of JOBS) {
      writeFileSync(join(b, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(dir, 'choices.json'), JSON.stringify(CH.explain(b)));
      assert.deepStrictEqual(told(OF.lookDoc(LOOK.open(b).look.words)), want, `the render: ${name}`);
      assert.deepStrictEqual(told(LIVE.lookJs(caps, {}, cut)), want, `the live preview: ${name}`);
      let js; await SS.route({ ROOT: root, C: { load: () => s, draftIsCurrent: () => true } }, '/api/sample/overlay/look.js', 'GET', null, {}, { writeHead() {}, end(x) { js = x; } }); assert.deepStrictEqual(told(js), want, `your video so far: ${name}`);
      const cards = storyboard(root, s, null).cards.flatMap(c => c.titles); assert.deepStrictEqual(cards.map(x => [x.drawn.effect, x.drawn.layer]), want.map(x => [x[1], x[4]]), `the storyboard's cards: ${name}`); assert.ok(cards.every((x, i) => !x.entrance || x.entrance === want[i][0]), name);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
await t('choices.json (the Render page and explain) has the layer each title is drawn on, and applying it changes only what you edited', () => {
  const dir = mkdtempSync(join(tmpdir(), 'choices-')), b = join(dir, 'build'), CH = require('../kit/choices.cjs'); mkdirSync(b);
  const draft = caps => writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'), flips = () => R.readCaptions(join(b, 'captions.js')).flips;
  try {
    for (const { name, caps, cut, does: want } of JOBS) {
      writeFileSync(join(b, 'cut.json'), JSON.stringify(cut)); draft(caps); const now = CH.explain(b); assert.deepStrictEqual(now.titles.map(x => x.layer), want.map(x => x[4]), name);
      // nobody edited anything: not since a render found no cutout of you, and not in a file of an older kit, which had the setting in it
      const older = { titles: now.titles.map(({ drawn, ...x }, i) => ({ ...x, layer: caps.flips[i].layer || caps.titleLayer || 'front' })) };
      for (const [file, c] of [[now, caps], [now, { ...caps, personMask: false }], [older, caps]]) { draft(c); assert.deepStrictEqual([CH.apply(b, file), flips()], [[], caps.flips], name); }
      const layer = want[0][4] === 'front' ? 'behind' : 'front'; CH.apply(b, { titles: [{ ...now.titles[0], layer }] }); assert.strictEqual(flips()[0].layer, layer, 'what you edit is');
    }
    draft({ titleEntrance: 'slam', flips: [{ mode: 7, start: 1, end: 2, text: 'one' }] }); assert.strictEqual(CH.explain(b).titles[0].entranceWhy, 'every title comes in with slam', 'somebody set that, so the engine does not pick');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
await t('B-roll in a frame: its border and backdrop are in the colors of the reel, in the previews too, and what is set on the clip stays', async () => {
  const d = mkdtempSync(join(tmpdir(), 'frame-')), SPL = require('../kit/split.cjs'), { sampleCut } = await import('../kit/studio/step-sample.mjs'), clip = { file: 'a.mp4', at: 0, dur: 1, place: 'frame' }, dark = { frameBg: ['#000000', '#000000'] };
  const cut = { segs: [{ file: 'take.mp4', in: 0, out: 5 }], inserts: [clip, { ...clip, frameColor: '#123456', ...dark }, { ...clip, ...dark }] }, of = l => l.map(s => { const g = SPL.layout({ ...s }, null); return [g.color, g.bg[0], SPL.lightBg(s)]; });
  try {
    writeFileSync(join(d, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [], lockup: { accentColor: '#ed3d0d' } }));
    for (const [look, want] of [[{ theme: 'aigent' }, [['#3d8bff', '#f4ede3', true], ['#123456', '#000000', false], ['#3d8bff', '#000000', false]]], // ours with no reference
      [{ theme: 'neutral', colors: { key: '#ffcc00', small: '#ffffff' } }, [['#ed3d0d', '#f6f4ef', true], ['#123456', '#000000', false], ['#ffcc00', '#000000', false]]]]) { // its first color that shows on the backdrop
      LOOK.writeTheme(d, look); assert.deepStrictEqual([of(LOOK.open(d).cut.inserts), of(sampleCut(cut, [{ t0: 0, dur: 2 }], d).inserts)], [want, want]);
    }
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ ...cut, inserts: [{ ...clip, frameBg: [null] }] })); assert.deepStrictEqual(of(LOOK.open(d).cut.inserts), [['#ed3d0d', '#f4ede3', true]], 'a backdrop that is no color is left out, as before');
  } finally { rmSync(d, { recursive: true, force: true }); }
});
let chrome = null; try { chrome = findChrome(); } catch { console.log('skip: no Chrome to read the titles off the page'); }
if (chrome) await t('what each title does on screen: its entrance, effect, exit, flicker and layer', async () => {
  const br = await (await import('playwright-core')).chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  try {
    const pg = await br.newPage(); let job;
    await pg.route('**/*', r => { const name = new URL(r.request().url()).pathname.slice(1), js = body => r.fulfill({ contentType: 'text/javascript', body }), f = LIVE.file(LIVE.keyOf({}), name);
      return name === 'captions.js' ? js('window.CAPTIONS=' + JSON.stringify(job.caps) + ';') : name === 'look.js' ? js(LIVE.lookJs(job.caps, {}, job.cut)) : f ? r.fulfill({ contentType: f.type, body: f.body }) : r.fulfill({ status: 404 }); });
    for (job of JOBS) {
      await pg.goto('https://titles.local/overlay.html', { waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.__ready === true);
      assert.deepStrictEqual(await pg.evaluate(() => window.__titles.map(x => [x.entrance, x.effect, x.exit, x.flicker, x.layer])), job.does, job.name);
    }
  } finally { await br.close(); }
});
