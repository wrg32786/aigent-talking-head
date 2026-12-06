// A caption keeps its own letters: a title's capitals do not leak into it (lap4d, 2026-12-05: "go, keep AWAY as is" quoted the brush word the titles draw in
// capitals, Studio took AWAY for a name the person writes in capitals, and "away" stood as AWAY in the caption "can run while you're away" too).
// A word in capitals that a title of the draft already shows is a quote of the screen, not a name (kit/studio/names.mjs of); the ask word they set
// (Comment FREEDOM) and a word in capitals no title shows (our brand NOVA) are still names.
// Run: node tests/caption-caps.test.mjs   (part of npm run check; needs nothing but Node)
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'caption-caps-')), JOB = `caption-caps-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), SN = await import('../kit/studio/names.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const build = join(ROOT, 'jobs', JOB, 'build'), msg = (id, text) => ({ id, role: 'user', from: 'ui', to: 'agent', text, at: new Date().toISOString() });
const said = 'so your shop can run while you\'re away . Want two weeks away too ? Comment FREEDOM'.split(' ').map((w, i) => [i * 0.3, i * 0.3 + 0.28, w]);

try {
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ titleRoles: { caps: ['hero', 'accent', 'sub'] }, flips: [{ mode: 0, start: 0, end: 2, text: 'so your shop can run while you\'re away.' }, { mode: 7, start: 2.4, end: 3.6, text: 'Want two weeks away too', key: 'two weeks' }, { mode: 7, start: 3.9, end: 4.5, text: 'Comment|FREEDOM', key: 'FREEDOM' }] }) + ';\n');
  const s = { ...C.defaultState(), job: JOB, chat: [msg(1, 'end on Comment FREEDOM'), msg(2, 'our brand is NOVA, keep it like that'), msg(3, 'go, keep AWAY as is')] };
  await t('lap4d: AWAY, quoted from the title on screen, is no name; FREEDOM and NOVA still are', () => assert.deepStrictEqual(SN.of(s).sort(), ['FREEDOM', 'NOVA']));
  await t('the caption keeps "away" in its own letters, and the ask word keeps its capitals', () => {
    const w = SN.cased(s, said).map(x => x[2]); assert.deepStrictEqual([w[7], w[12], w[16]], ['away', 'away', 'FREEDOM']);
  });
  await t('before any draft there is no title to quote, so a word in capitals is still learned', () => {
    rmSync(join(build, 'captions.js')); assert.deepStrictEqual(SN.of(s).sort(), ['AWAY', 'FREEDOM', 'NOVA']);
  });
  console.log(`\ncaption caps: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(join(ROOT, 'jobs', JOB), { recursive: true, force: true }); }
