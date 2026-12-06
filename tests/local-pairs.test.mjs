// A font pairing of your own is in Studio's menu and can be picked (fleet 13, brief26 E4): kit/fonts.mjs read kit/fonts/local/pairings.json, but the
// menu (kit/menu.mjs) and so Studio's picks listed only the shipped file, so the pick API refused a local pair ("no such effect"). The menu now
// lists the merged pairings, a local one said to be "yours". FONTS_LOCAL points the local folder elsewhere for this test. No server, no Chrome.
// Run: node tests/local-pairs.test.mjs
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const d = mkdtempSync(join(tmpdir(), 'local-pairs-')); process.env.STUDIO_DIR = join(d, 'studio'); process.env.FONTS_LOCAL = join(d, 'local'); mkdirSync(process.env.FONTS_LOCAL);
writeFileSync(join(process.env.FONTS_LOCAL, 'pairings.json'), JSON.stringify({ pairings: { 'two-doors': { about: 'Anton loud, a script quiet', display: { family: 'Anton', file: '../../../kit/fonts/Anton-Regular.ttf', weight: 400 }, secondary: { family: 'Inter Tight', file: '../../../kit/fonts/InterTight-VF.ttf', weight: 500 } } } }));
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok ' + name); };
try {
  const M = await import('../kit/menu.mjs'), F = await import('../kit/fonts.mjs');
  await ok('a pairing of your own is in the menu, said to be yours, next to ours', () => {
    const list = M.loadMenu().items.filter(i => i.kind === 'font');
    const mine = list.find(i => i.id === 'two-doors'); assert.ok(mine, list.map(i => i.id).join(', ')); assert.match(mine.label, /yours/);
    assert.ok(list.some(i => i.id === 'modern' && !/yours/.test(i.label)), 'ours are as they were');
    assert.ok(M.sourceCatalogIds().font.includes('two-doors')); assert.ok(F.listPairings()['two-doors']);
  });
  await ok('Studio takes it as a pick and drafts in it', async () => {
    const C = await import('../kit/studio/core.mjs'), s = { ...C.defaultState(), job: 'mine' };
    assert.deepStrictEqual(C.applyPatch(s, { picks: { 'font:two-doors': 'allow' } }).errs, []); const a = C.compose(s).args; assert.strictEqual(a[a.indexOf('--fonts') + 1], 'two-doors');
  });
  console.log(`\n${n} local pairing tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
