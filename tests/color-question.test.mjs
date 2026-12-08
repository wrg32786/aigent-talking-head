// Colour options are shown (lap5e item 6, as in lap5d: the person asked to see colour options before anything was locked in, and the question went out as their
// title fonts alone, twice, with no swatches. A new video starts its references on "borrow a few parts"; only a copied reference had colours to show, a pick
// was refused there, and the agent was told their colours were picked already). Here two reels of a florist, on "borrow a few parts":
//   1. the one question has the swatches with the fonts: a palette for each reel, and more built from them
//   2. a pick is taken there too, and the next draft has those title colours
//   3. until they pick, the agent is told the question asks them; once they have, that they are picked
// Run: node tests/color-question.test.mjs
process.env.STUDIO_MODE = 'gated'; // Legacy palette confirmation.
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'color-question-')); process.env.STUDIO_DIR = join(work, 'studio'); mkdirSync(process.env.STUDIO_DIR, { recursive: true });
const C = await import('../kit/studio/core.mjs'), PAL = await import('../kit/studio/palettes.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const reel = (id, name, colors, key) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), `---\nname: ${name}\n---\n# ${name}\n\n## Brand kit\n\n- colors: ${colors.join(', ')}\n\n## Style\n\n- title-key-color: ${key}\n- captions: kinetic\n`);
  return { id, title: name, out, file: join(out, 'none.mp4'), status: 'ready' }; };
const q = [reel(1, 'peony reel', ['#e86a92', '#1d1a22', '#f4ead2'], '#e86a92'), reel(2, 'moss reel', ['#6f8f3a', '#ffffff', '#c9732b'], '#6f8f3a')];
// a new video, as Studio starts it: its references borrowed from ("influence"), read and ready
const state = () => { const s = C.defaultState(); Object.assign(s, { job: 'florist' }); Object.assign(s.reference, { mode: 'influence', status: 'ready', active: 1, queue: q, out: q[0].out, file: q[0].file, extracted: { colors: [{ hex: '#e86a92', role: 'key words' }, { hex: '#f4ead2', role: 'small words' }] } }); return s; };
const fonts = { fonts: 'Alumni Sans + Protest Revolution', why: 'Heavy narrow letters stand still and a brush leans across them.', swaps: [] };

try {
  await t('a reference they borrow from: the question has the swatches with the fonts, a palette for each reel', () => {
    const s = state(), r = PAL.ask(s, { fonts });
    assert.ok(r.palettes.length >= 2, `swatches: ${JSON.stringify(r.palettes.map(p => p.name))}`);
    assert.deepStrictEqual(r.palettes.slice(0, 2).map(p => p.from), ['peony reel', 'moss reel']);
    assert.match(r.text, /^These are your title fonts\. Keep them or swap them, then pick your colors\./);
    assert.match(r.text, /Which colors for your titles\? Pick one, or tell me your own\./, 'the colors are asked, not the fonts again');
    assert.ok(s.reference.palettes && s.reference.palettes.list.length === r.palettes.length, 'kept for the answer');
  });
  await t('their pick is taken on a borrowed reference, and the next draft has those title colors', () => {
    const s = state(); PAL.ask(s, { fonts });
    const got = PAL.answer(s, { pick: 1, from: 'ui' });
    assert.strictEqual(got.key, '#e86a92');
    const a = C.compose(s).args, i = a.indexOf('--title-colors'); assert.ok(i >= 0 && a[i + 1].startsWith('#e86a92'), a.join(' '));
    const off = state(); off.reference.mode = 'off'; off.reference.colors = s.reference.colors; assert.strictEqual(C.titleColors(off.reference), null, 'a reference switched off lends none');
  });
  await t('the agent is told the question asks them until they have picked', () => {
    const src = readFileSync(join(ROOT, 'kit', 'mcp.mjs'), 'utf8');
    assert.match(src, /\(!Studio\.titleColors\(Studio\.load\(\)\.reference\) \? 'When every reference is matched, studio_color_pick asks the person one question/);
    const s = state(); assert.strictEqual(C.titleColors(s.reference), null, 'nothing picked yet: the question asks'); PAL.ask(s, { fonts }); PAL.answer(s, { pick: 2, from: 'ui' }); assert.ok(C.titleColors(s.reference), 'picked');
  });
  console.log(`\ncolor question: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
