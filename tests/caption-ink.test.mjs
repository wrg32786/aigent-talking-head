// Captions take the look (lap5d item 4: the second reel has small gold captions and the person picked the gold colors, but the captions stayed on the default
// white: a reference used to "borrow a few parts" handed its caption style to the draft and not its caption ink). Here a coffee shop's reel with amber captions:
//   1. the look Studio makes from a reference it borrows from (kit/studio/reference.mjs influencePack) carries its caption ink, when its captions are borrowed
//   2. a look (pack) with a caption ink gives the draft's captions that ink; in the title colors somebody picked it is the nearest of them, a white one stays white
//   3. it reaches captions.js and the look of the words, where the caption check reads every caption in the ink it is drawn in
// Run: node tests/caption-ink.test.mjs
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), work = mkdtempSync(join(tmpdir(), 'caption-ink-'));
process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const REF = await import('../kit/studio/reference.mjs'), K = require('../kit/packs.cjs'), LK = require('../kit/look.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
// what the breakdown of the coffee reel says (kit/studio/reference.mjs extract)
const ex = { name: 'coffee-pour', look: 'kinetic', captionStyle: 'classic', entrances: [], finishes: [], transitions: {}, effects: [], summary: { captions: { style: 'classic', color: '#D9A441' } } };

try {
  t('the look made from a reference it borrows from carries its caption ink, only when its captions are borrowed', () => {
    const pack = REF.influencePack(ex, 'coffee-video', null, REF.refParts({ mode: 'influence' }));
    assert.strictEqual(pack.style.captionColor, '#d9a441');
    assert.deepStrictEqual(K.validate(pack), [], 'a pack may hold a caption ink');
    assert.strictEqual(REF.influencePack(ex, 'coffee-video', null, { ...REF.refParts({ mode: 'influence' }), captions: false }).style.captionColor, undefined, 'captions not borrowed: no ink');
    assert.strictEqual(REF.influencePack({ ...ex, summary: {} }, 'coffee-video', null, null).style.captionColor, undefined, 'a reel with no caption color read gives none');
    assert.ok(K.validate({ ...pack, style: { ...pack.style, captionColor: 'amber' } }).some(e => /captionColor must be a #rrggbb color/.test(e)));
  });
  t('a look with a caption ink gives the captions that ink; in picked title colors, the nearest of them; white stays white', () => {
    const house = K.toPreset(REF.influencePack(ex, 'coffee-video', null, null));
    assert.strictEqual(LK.resolve({ house }).captions.captionColor, '#d9a441');
    assert.strictEqual(LK.resolve({ house, picks: { 'title-colors': ['#c99a3a', '#ffffff', '#e04040'] } }).captions.captionColor, '#c99a3a', 'the gold they picked, not a second gold');
    assert.strictEqual(LK.resolve({ house: { ...house, captionColor: '#ffffff' }, picks: { 'title-colors': ['#c99a3a', '#e04040'] } }).captions.captionColor, '#ffffff');
    assert.strictEqual(LK.resolve({ house, picks: { 'caption-color': '#112233' } }).captions.captionColor, '#112233', 'a color asked for wins');
    assert.strictEqual(LK.resolve({ house: K.toPreset({ ...REF.influencePack(ex, 'coffee-video', null, null), style: { captionStyle: 'classic' } }) }).captions.captionColor, undefined, 'no ink, no change');
  });
  t('the ink is in the look of the words, where every caption is read in the ink it is drawn in', () => {
    const b = join(work, 'build'); mkdirSync(b);
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', ...LK.resolve({ house: K.toPreset(REF.influencePack(ex, 'coffee-video', null, null)) }).captions, flips: [{ start: 0, end: 1, mode: 0, text: 'fresh pour', words: [[0, 0.4, 'fresh'], [0.4, 0.8, 'pour']] }] }) + ';\n');
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [] }));
    assert.strictEqual(LK.open(b).look.words.captionColor, '#d9a441');
  });
  console.log(`\ncaption ink: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
