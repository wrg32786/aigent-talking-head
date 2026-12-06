// Borrowed captions are the reference's captions, not its titles (lap5e item 2: the second reel has small gold captions in mixed case, low at the chest, phrase
// by phrase; its breakdown called them karaoke and its effect "small gold captions" was saved as captionStyle:karaoke, so the draft drew every caption in the
// titles' condensed face, in capitals, at the size of a title, and the agent passed it through). Here a coffee reel of our own making, read the same way:
//   1. the caption-sized text on its frames gives the captions: a band of small plain lines is classic, small, and its case is read off the lines in it
//   2. a caption effect borrowed from it, and its breakdown's own guess, take the style its frames show: karaoke becomes classic; a reel with no such band
//      keeps what it asked for
//   3. what Studio sends the draft, and what the draft draws: small captions in mixed case, never capitals at the size of a title
//   4. the second reel itself, where this computer has its breakdown
// Run: node tests/caption-borrow.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), KIT = join(import.meta.dirname, '..', 'kit'), work = mkdtempSync(join(tmpdir(), 'caption-borrow-'));
process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), RFX = await import('../kit/studio/ref-effects.mjs'), REF = await import('../kit/studio/reference.mjs'), { slugOf } = await import('../kit/studio/td-bank.mjs');
const CL = require('../kit/caption-look.cjs'), LK = require('../kit/look.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

// a breakdown of a coffee reel: small gold lines low on the frame for most of it, big caps titles above the head; its Reel.md guessed karaoke
const reel = (name, { caps = false, band = true } = {}) => {
  const d = join(work, name); mkdirSync(d);
  writeFileSync(join(d, 'Reel.md'), `---\nvideomd: 1\nname: ${name}\nsource:\n  file: pour.mp4\n  duration: 30\nx-reel: 1\n---\n\n# Teardown\n\n## Brand kit\n- theme: neutral\n- fonts: anton\n\n## Style\n- look: kinetic\n- captions: karaoke\n- caption-position: bottom\n- caption-color: #d9a441\n- font-match: guess\n- titles: on\n`);
  const lines = ['the beans come from one farm', 'We roast them every Monday', 'and you can taste the difference', 'Come by before ten'].map(x => (caps ? x.toUpperCase() : x));
  const small = band ? lines.map((x, i) => ({ f0: i * 160, f1: i * 160 + 140, box: [16, 78.9, 67, 2.2], size: 'small' })) : [];
  writeFileSync(join(d, 'frames.json'), JSON.stringify({ frames: 720, fps: 24, texts: [...small, { f0: 40, f1: 90, box: [20, 10, 60, 12], size: 'huge' }] }));
  writeFileSync(join(d, 'screen-text.json'), JSON.stringify({ ocr: true, texts: [...(band ? lines.map((x, i) => ({ text: x, t0: i * 6.7, t1: i * 6.7 + 5.8, size: 'small', color: '#d9a441', font: null, case: caps ? 'upper' : null, place: 'low in the frame', box: [0.16, 0.789, 0.67, 0.022] })) : []),
    { text: 'FRESH', t0: 1.7, t1: 3.7, size: 'huge', color: '#d9a441', font: 'condensed', case: 'upper', place: 'above the head', box: [0.2, 0.1, 0.6, 0.12] }] }));
  return d;
};

try {
  const gold = reel('coffee-gold'), loud = reel('coffee-loud', { band: false }), shout = reel('coffee-shout', { caps: true });
  await t('the caption-sized text on its frames gives the captions: classic, small, and the case of the lines in that band', () => {
    assert.deepStrictEqual(CL.lines(gold), { captions: 'classic', 'caption-at': '0.80', 'caption-size': 'small', 'caption-case': 'as-said' });
    assert.strictEqual(CL.lines(shout)['caption-case'], 'upper', 'lines written in capitals are read as capitals');
    assert.deepStrictEqual(CL.lines(loud), {}, 'no band of small lines: nothing measured');
  });
  await t('a caption style borrowed from it is the one its frames show; a reel with no such band keeps what it asked for', () => {
    assert.strictEqual(CL.borrowed(gold, 'karaoke'), 'classic');
    for (const s of ['hormozi', 'one-word', 'kinetic']) assert.strictEqual(CL.borrowed(gold, s), 'classic', s);
    assert.strictEqual(CL.borrowed(gold, 'pill'), 'pill', 'plain lines on a plate are plain lines');
    assert.strictEqual(CL.borrowed(loud, 'karaoke'), 'karaoke');
    assert.strictEqual(CL.borrowed(null, 'karaoke'), 'karaoke', 'no breakdown at hand: as it was saved');
    const ex = REF.extract(join(gold, 'Reel.md'));
    assert.strictEqual(ex.captionStyle, 'classic', 'the breakdown\'s guess gives way to its frames');
    assert.ok(ex.summary.suggestions.some(x => x.ref === 'captionStyle:classic') && !ex.summary.suggestions.some(x => x.ref === 'captionStyle:karaoke'), JSON.stringify(ex.summary.suggestions));
    assert.strictEqual(REF.extract(join(loud, 'Reel.md')).captionStyle, 'karaoke');
  });
  await t('picking its "small gold captions" switches on plain captions, and the draft is sent classic, small, as said', () => {
    const it = { id: 1, out: gold, file: 'pour.mp4', status: 'ready' }, key = slugOf('', `${basename(gold)}-pour.mp4`);
    writeFileSync(join(process.env.STUDIO_DIR, 'effects-library.json'), JSON.stringify({ [key]: { ref: key, savedAt: 1, effects: [
      { id: 'small-gold-captions', kind: 'text', status: 'has', studio_effect: 'captionStyle:karaoke', times: [{ start: 1, end: 28 }], description: 'Small clean gold sans captions, one or two lines, low at the chest, phrase by phrase' }] } }));
    const s = { ...C.defaultState(), reference: { mode: 'look', queue: [it], active: 1, out: gold, file: 'pour.mp4', status: 'ready' } };
    const r = RFX.choose(s, { use: [{ ref: key, id: 'small-gold-captions' }] }, { from: 'ui' });
    assert.deepStrictEqual(r.errs, [], r.errs.join());
    assert.deepStrictEqual((s.picks.captionStyle || {}).allow, ['classic'], JSON.stringify(s.picks));
    const a = C.compose(s).args, i = a.indexOf('--style'); assert.ok(i >= 0 && a[i + 1] === 'classic', a.join(' '));
    const w = LK.resolve({ picks: { style: 'classic' }, house: { look: 'kinetic', fonts: 'anton', captionStyle: 'classic', captionSize: 'small', captionCase: 'as-said', captionColor: '#d9a441' } });
    assert.deepStrictEqual([w.captionStyle, w.captions.captionSize, w.captions.captionCase], ['classic', 'small', 'as-said']);
  });
  let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; }
  if (!chrome) console.log('note: no Chrome to draw frames with: the drawn captions are not checked');
  else await t('on the frame: the borrowed captions are small and in mixed case; karaoke drew them as big capitals', () => {
    const draw = style => { const d = join(work, 'draw-' + style); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: style, captionPosition: 'bottom', captionColor: '#d9a441', captionSize: 'small', captionCase: 'as-said', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'tiktok-sans' }, titleRoles: { caps: ['hero'] }, titleEntrance: 'none', titleFlicker: false,
        flips: [{ start: 0.2, end: 2.6, mode: 0, text: 'We roast them every Monday', words: [[0.2, 0.5, 'We'], [0.5, 0.9, 'roast'], [0.9, 1.2, 'them'], [1.2, 1.6, 'every'], [1.6, 2.2, 'Monday']] }] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
      return JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.filter(x => x.kind !== 'title'); };
    const plain = draw('classic'), big = draw('karaoke'), size = l => Math.max(...l.map(x => x.px)); // px: the size of the letters as drawn
    assert.ok(plain.length >= 4 && plain.some(x => x.w === 'roast') && plain.some(x => x.w === 'Monday'), JSON.stringify(plain.map(x => x.w)));
    assert.ok(big.some(x => x.w === 'ROAST'), 'karaoke sets them in capitals: ' + JSON.stringify(big.map(x => x.w)));
    assert.ok(size(plain) <= size(big) * 0.7, `small: ${size(plain)} px against karaoke's ${size(big)} px`);
  });
  const REF2 = '/workspace/th-lap/teardown/studio-video-2026-12-06-r2';
  if (existsSync(join(REF2, 'frames.json'))) await t('the second reel of lap5e: small mixed-case gold captions, and its karaoke is classic', () => {
    assert.deepStrictEqual(CL.lines(REF2), { captions: 'classic', 'caption-at': '0.80', 'caption-size': 'small', 'caption-case': 'as-said' });
    assert.strictEqual(CL.borrowed(REF2, 'karaoke'), 'classic');
    assert.strictEqual(REF.extract(join(REF2, 'Reel.md')).captionStyle, 'classic');
  });
  else console.log('note: the breakdown of lap5e\'s second reel is not on this computer; the coffee reel stands in for it');
  console.log(`\ncaption borrow: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
