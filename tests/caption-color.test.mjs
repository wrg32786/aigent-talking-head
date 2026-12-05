// The captions of a draft have the color of the captions of the reel it copies (kit/caption-look.cjs). Loop 4c: a reel with small gold captions, and a draft
// with white ones, because the reel's caption color was taken for "the small words" of its titles and swapped for the white somebody picked for those.
// Run: node tests/caption-color.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'capcolor-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), LOOKS_DIR: join(work, 'looks') });
const CL = require('../kit/caption-look.cjs'), RL = require('../kit/ref-look.cjs'), SL = require('../kit/stylelook.cjs'), SLK = await import('../kit/studio/stylelooks.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// the second reel of Loop 4c: gold titles, small gold captions, a red brush word. And what they picked: "Gold, red-orange brush and white"
const GOLD = { 'title-key-color': '#f3c45d', 'caption-color': '#e8be5a' }, PICKED = ['#f3c45d', '#ffffff', '#ec472c'];
const reel = (name, style) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), `---\nname: ${name}\n---\n# ${name}\n\n## Brand kit\n\n- colors: #f3c45d, #201725, #ec472c\n\n## Style\n\n${Object.entries({ look: 'kinetic', captions: 'classic', 'caption-position': 'bottom', titles: 'on', ...style }).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\n## Titles\n\n\`\`\`reel-titles\n#01 0-2 | layer front | text GOOD\n\`\`\`\n`); return out; };

try {
  await t('captions with a hue are the captions\' own color; only white, grey or black ones are also the small words of a title', () => {
    assert.deepStrictEqual([CL.small(GOLD), CL.small({ 'caption-color': '#FFFFFF' }), CL.small({ 'caption-color': '#d8d8d8' }), CL.small({}), CL.small({ 'caption-color': 'gold' })], [null, '#ffffff', '#d8d8d8', null, null]);
    assert.deepStrictEqual(RL.ownColors(GOLD), ['#f3c45d', ''], 'the gold of the captions is not the small color of the titles');
    assert.deepStrictEqual([RL.ownColors({ ...GOLD, 'caption-color': '#ffffff' }), RL.ownColors({ ...GOLD, 'title-partner-color': '#e1ecdb' })], [['#f3c45d', '#ffffff'], ['#f3c45d', '#e1ecdb']]);
  });
  await t('the color of a draft\'s captions: the reel\'s own, in the colors somebody picked', () => {
    assert.strictEqual(CL.color(GOLD), '#e8be5a', 'nobody picked colors: as the reel has them'); assert.strictEqual(CL.color(GOLD, PICKED), '#f3c45d', 'gold captions under gold titles stay gold, in their gold');
    assert.strictEqual(CL.color(GOLD, ['#e03a2e', '#ffffff']), '#e03a2e', 'with red titles they follow the big words, as in the reel'); assert.strictEqual(CL.color({ 'caption-color': '#ffffff' }, PICKED), '#ffffff', 'white captions stay white');
    assert.deepStrictEqual([CL.color({}, PICKED), CL.color({ 'caption-color': 'none' }, PICKED)], [null, null], 'a reel with no caption color read has none to follow');
  });
  await t('Studio: the look saved for a draft has gold captions when they picked "gold, red brush and white", and never the white of the small words', () => {
    const colors = { key: PICKED[0], small: PICKED[1], accent: PICKED[2] }, read = name => JSON.parse(readFileSync(join(work, 'looks', name, 'look.json'), 'utf8'));
    const gold = read(SLK.saveFrom(reel('gold', GOLD), 'gold', { colors }).name); assert.deepStrictEqual([gold.style['caption-color'], gold.captions.color, gold.style['title-partner-color']], ['#f3c45d', '#f3c45d', '#ffffff']);
    const white = read(SLK.saveFrom(reel('white', { ...GOLD, 'caption-color': '#ffffff' }), 'white', { colors }).name); assert.deepStrictEqual([white.style['caption-color'], white.captions.color], ['#ffffff', '#ffffff']);
    const own = read(SLK.saveFrom(reel('own', GOLD), 'own', {}).name); assert.strictEqual(own.style['caption-color'], '#e8be5a', 'no colors picked yet: the reel\'s own');
    const red = read(SLK.saveFrom(reel('red', GOLD), 'red', { colors: { key: '#e03a2e', small: '#ffffff' } }).name); assert.deepStrictEqual([red.style['caption-color'], JSON.stringify(red).includes('#e8be5a')], ['#e03a2e', false], 'a color they left out does not come back as the captions');
  });
  console.log(`\ncaption color: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
