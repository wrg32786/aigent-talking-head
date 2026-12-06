// One font pair per video (fleet 6, brief26 E3): with several pairs picked in Studio, every title and the captions after it took the next
// pair, so the look changed section by section. A new pick now replaces the one before, the draft carries one pair, and the cycle of pairs
// (window.FONTSETS, kit/overlay.html CYC) only comes when a look asks for it (the one-word look's own three). No server, no Chrome.
// Run: node tests/one-font-pair.test.mjs
import assert from 'assert';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const d = mkdtempSync(join(tmpdir(), 'one-pair-')); process.env.STUDIO_DIR = join(d, 'studio');
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok ' + name); };
try {
  const C = await import('../kit/studio/core.mjs'), OF = await import('../kit/overlay-files.mjs'), cat = C.catalog();
  const fontsArg = s => { const a = C.compose(s).args, i = a.indexOf('--fonts'); return i < 0 ? null : a[i + 1]; };
  await ok('a second font pick replaces the first: the draft carries one pair', () => {
    const s = { ...C.defaultState(), job: 'pair-test' };
    assert.deepStrictEqual(C.applyPatch(s, { picks: { 'font:modern': 'allow' } }, cat).errs, []); assert.strictEqual(fontsArg(s), 'modern');
    C.applyPatch(s, { picks: { 'font:elegant': 'allow' } }, cat); assert.deepStrictEqual(s.picks.font.allow, ['elegant']); assert.strictEqual(fontsArg(s), 'elegant');
    C.applyPatch(s, { picks: { 'font:druk': 'deny' } }, cat); assert.deepStrictEqual(s.picks.font.deny, ['druk'], 'forbidding one stays possible');
  });
  await ok('a video saved with several pairs still drafts in one, the newest', () => {
    const s = { ...C.defaultState(), job: 'pair-old', picks: { font: { allow: ['modern', 'elegant', 'editorial'], deny: [] } } };
    assert.strictEqual(fontsArg(s), 'editorial');
  });
  await ok('the cycle of pairs (FONTSETS) is written only when a look asks for several', () => {
    assert.ok(!/FONTSETS/.test(OF.fontsDoc('modern').text), 'one pair: no cycle');
    assert.ok(/window\.FONTSETS=/.test(OF.fontsDoc('instrument,literata,bricolage').text), 'the one-word look names three: they cycle');
  });
  console.log(`\n${n} one font pair tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
