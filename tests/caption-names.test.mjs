// Captions in one case (lap5e item 4: the captions put every word in capitals but the names of the word list, "IN The AIgent Academy"). Here a pottery
// studio's reel with names of its own: "The Clay Collective", "iPhone", and a word the glossary keeps as written ("claude.ai"):
//   1. under a caption style that sets the captions in capitals, the names in them are in capitals too: the list's spelling sets the letters, the style
//      the case; the name check takes them
//   2. under a style that writes them as said, the name keeps its spelling, the rest is as said; nothing changes
//   3. on the frame: KARAOKE CAPTIONS ALL IN CAPITALS, classic ones as said with the name as written; no name flag either way
// Run: node tests/caption-names.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), KIT = join(import.meta.dirname, '..', 'kit'), work = mkdtempSync(join(tmpdir(), 'caption-names-'));
const NAMES = require('../kit/names.cjs'), CASE = require('../kit/caption-case.cjs'), R = require('../kit/rules.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const at = (text, t0) => text.split(' ').map((w, i) => [+(t0 + i * 0.3).toFixed(2), +(t0 + i * 0.3 + 0.25).toFixed(2), w]);
const LINES = [['shot on my iphone at the clay collective', 0.2], ['then I asked claude.ai for a name', 3.2]];
// a draft's folder: captions.js as the draft writes it, the names of the video beside the build
const job = (style, more = {}) => {
  const d = join(work, style + Math.random().toString(36).slice(2, 6)), b = join(d, 'build'); mkdirSync(b, { recursive: true });
  writeFileSync(join(d, 'names.json'), JSON.stringify({ names: ['The Clay Collective', 'iPhone'] }));
  writeFileSync(join(b, 'cut.json'), '{"segs":[]}');
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: style, captionPosition: 'bottom', captionColor: '#f3c45d', fonts: 'anton', keepCase: ['claude.ai'], titleEntrance: 'none', titleFlicker: false, ...more,
    flips: LINES.map(([text, t0]) => ({ start: t0, end: t0 + 2.6, mode: 0, text, words: at(text, t0) })) }) + ';\n');
  return b;
};
const flips = b => R.readCaptions(join(b, 'captions.js')).flips;

try {
  await t('under a caps caption style the names in a caption are in capitals too, the glossary\'s own words as well', () => {
    for (const style of ['karaoke', 'hormozi']) {
      const b = job(style); NAMES.into(b);
      assert.deepStrictEqual([...flips(b)[0].keep].sort(), ['Clay', 'Collective', 'The', 'iPhone'], 'the names pass marks them as written');
      assert.deepStrictEqual(CASE.into(b), [`captions: the names in 2 captions in capitals too, as the ${style} captions are`]);
      const [a, c] = flips(b);
      assert.deepStrictEqual([[...a.upper].sort(), a.keep, a.text], [['Clay', 'Collective', 'The', 'iPhone'], undefined, 'shot on my iPhone at The Clay Collective'], 'the list sets the letters');
      assert.deepStrictEqual(c.upper, ['claude.ai']);
      assert.deepStrictEqual(CASE.into(b), [], 'once is enough');
    }
    assert.ok(CASE.capitals({ captionStyle: 'one-word' }) && !CASE.capitals({ captionStyle: 'one-word', captionCase: 'as-said' }) && CASE.capitals({ captionStyle: 'kinetic', fonts: 'druk' }) && !CASE.capitals({ captionStyle: 'kinetic', fonts: 'anton' }));
  });
  await t('under a style that writes captions as said, the name keeps its spelling and nothing else changes', () => {
    for (const style of ['classic', 'pill']) {
      const b = job(style); NAMES.into(b); const before = JSON.stringify(flips(b));
      assert.deepStrictEqual(CASE.into(b), []); assert.strictEqual(JSON.stringify(flips(b)), before);
      assert.deepStrictEqual([flips(b)[0].text, [...flips(b)[0].keep].sort()], ['shot on my iPhone at The Clay Collective', ['Clay', 'Collective', 'The', 'iPhone']]);
    }
    const ow = job('one-word', { captionCase: 'as-said' }); NAMES.into(ow); assert.deepStrictEqual(CASE.into(ow), [], 'one word, as said');
  });
  assert.ok(/\.\.\.NAMES\.into\(build\), \.\.\.CCASE\.into\(build\)/.test(readFileSync(join(KIT, 'reel.cjs'), 'utf8')) && readFileSync(join(KIT, 'reel.cjs'), 'utf8').match(/\.\.\.CCASE\.into\(build\)/g).length === 2, 'every draft and every render, right after the names');
  let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; }
  if (!chrome) console.log('note: no Chrome to draw frames with: the drawn captions are not checked');
  else await t('on the frame: karaoke captions all in capitals with the names, classic ones as said with the names as written; no name flag', () => {
    const drawn = style => { const b = job(style); NAMES.into(b); CASE.into(b);
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6'], { cwd: b, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
      const flags = existsSync(join(b, 'textflags.json')) ? JSON.parse(readFileSync(join(b, 'textflags.json'), 'utf8')) : [];
      return { words: JSON.parse(readFileSync(join(b, 'shown.json'), 'utf8')).words.filter(w => w.kind !== 'title').map(w => w.w), names: [].concat(flags.flags || flags).filter(f => f && f.check === 'name') }; };
    const k = drawn('karaoke'), c = drawn('classic');
    for (const w of ['SHOT', 'IPHONE', 'THE', 'CLAY', 'COLLECTIVE', 'CLAUDE.AI']) assert.ok(k.words.includes(w), `karaoke draws ${w}: ${k.words.join(' ')}`);
    assert.ok(!k.words.some(w => /\p{Ll}/u.test(w)), 'no word of a karaoke caption in small letters: ' + k.words.join(' '));
    for (const w of ['shot', 'iPhone', 'The', 'Clay', 'Collective', 'claude.ai']) assert.ok(c.words.includes(w), `classic draws ${w}: ${c.words.join(' ')}`);
    assert.deepStrictEqual([k.names, c.names], [[], []], 'the name check takes both');
  });
  console.log(`\ncaption names: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
