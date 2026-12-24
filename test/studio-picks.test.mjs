// The title fonts and colours an agent offers in the chat of the new Studio page (kit/studio/web/src/studio/picks.js, Picks.jsx),
// with no Chrome: only the newest question can be answered, dark letters stand on a light ground, and only the person's own
// click chooses.
// Run: node --test test/studio-picks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveOf, PAGE, fontPick, colorPick, colorsOf, groundOf, fromSaid, faceOf } from '../kit/studio/web/src/studio/picks.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const gold = { n: 1, name: 'Gold and white', key: '#f3c45d', small: '#ffffff', sub: '#ffffff', from: 'a reel', fills: { '#f3c45d': ['#fff0c0', '#c08020'] } };
const black = { n: 1, name: 'Black and red', key: '#111111', small: '#111111', accent: '#c00010', from: 'your own video', fills: {} };

test('only the newest question can be answered, and its colours only while the server still asks that list', () => {
  const chat = [{ id: 1, fonts: {}, palettes: [gold] }, { id: 2, text: 'hello' }, { id: 3, palettes: [black] }];
  assert.deepStrictEqual(liveOf(chat, { palettes: { list: [black] } }), { fonts: 1, colors: 3 });
  assert.deepStrictEqual(liveOf(chat, { palettes: { list: [gold] } }), { fonts: 1, colors: null }, 'number 1 is another palette there now');
  assert.deepStrictEqual(liveOf(chat, {}), { fonts: 1, colors: null });
  assert.deepStrictEqual(liveOf(chat.slice(0, 2), { palettes: { list: [gold] } }), { fonts: 1, colors: 1 });
  assert.deepStrictEqual(liveOf(null, null), { fonts: null, colors: null });
  assert.deepStrictEqual(liveOf([{ id: 4, palettes: [] }], { palettes: { list: [] } }), { fonts: null, colors: null });
});

test('a palette: each word in its colours, a run down the letters kept, the one in use marked', () => {
  const p = colorsOf(gold, { name: 'Gold and white', key: '#f3c45d' });
  assert.deepStrictEqual(p.words, { hero: ['#fff0c0', '#c08020'], accent: ['#ffffff'], small: ['#ffffff'] });
  assert.strictEqual(p.on, true);
  assert.strictEqual(colorsOf(gold, { name: 'Your own', key: '#f3c45d' }).on, false);
  assert.strictEqual(colorsOf(gold, undefined).on, false);
});

test('under a palette: in use or not, and where its colours are from', () => {
  assert.deepStrictEqual([{ on: true, from: 'your apron' }, { on: false, from: 'the tiles' }, { on: true, from: '' }, { on: false, from: '' }].map(fromSaid), ['In use, from your apron', 'From the tiles', 'In use', '']);
});

test('the words stand on what shows them: dark letters on light, light letters on dark', () => {
  assert.strictEqual(groundOf([['#ffffff'], ['#f3c45d']]), 'rgb(24, 24, 24)');
  assert.strictEqual(groundOf([['#111111'], ['#c00010']]), 'rgb(225, 225, 225)');
  assert.strictEqual(groundOf([['#111111'], ['#ffffff']]), 'rgb(120, 120, 120)');
});

test('the answer is the person\u2019s own click, sent as the page\u2019s', () => {
  assert.deepStrictEqual([fontPick('duo'), colorPick(2)], [{ route: '/api/color-pick', body: { fonts: 'duo' } }, { route: '/api/color-pick', body: { pick: 2 } }]);
  assert.deepStrictEqual(PAGE, { 'x-studio-page': '1' });
  const src = read('Picks.jsx'), pick = src.slice(src.indexOf('const pick = async'));
  assert.match(pick, /^const pick = async \(e, key, p\) => \{\r?\n\s+if \(!e\.isTrusted \|\| busy\) return;/);
  assert.ok(pick.indexOf('!e.isTrusted') < pick.indexOf('call(p.route, p.body, PAGE)'), 'the check comes before the request');
});

test('a font face: its file, its size, and the slant its file lacks', () => {
  assert.strictEqual(faceOf(null), null);
  const a = faceOf({ file: 'AlumniSans-VF.ttf', weight: 850, size: 140 });
  assert.deepStrictEqual([a.family, a.file, a.size, a.load, a.css], ['ST AlumniSans-VF.ttf 140', 'kit/fonts/AlumniSans-VF.ttf', 140, { weight: '100 900', style: 'normal' }, { fontWeight: 850, fontStyle: 'normal' }]);
  assert.strictEqual(faceOf({ file: 'Anton-Regular.ttf', weight: 400, lean: 10 }).css.fontStyle, 'italic');
});
