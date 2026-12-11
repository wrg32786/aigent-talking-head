// Stock footage keys (kit/studio/stock-key.mjs): a warning when none is set, a setup walkthrough,
// and never a key value in anything we return. No network.
// Run: node tests/stock-key.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const TMP = mkdtempSync(join(tmpdir(), 'stock-key-'));
process.env.STUDIO_DIR = join(TMP, 'state');
delete process.env.PEXELS_API_KEY;
delete process.env.PIXABAY_API_KEY;
const SK = await import('../kit/studio/stock-key.mjs');
const SU = await import('../kit/setup.mjs');

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

t('with no key, warning and setup are set and name Pexels, 720p, Connectors, Connect and Test', () => {
  const ntc = SK.notice({ keyOf: () => null });
  assert.deepStrictEqual(ntc.set, []);
  assert.match(ntc.warning, /720p/);
  assert.match(ntc.warning, /pexels\.com\/api/);
  assert.match(ntc.warning, /Connectors at the top of the chat page/);
  assert.match(ntc.warning, /press Connect, then Test/);
  assert.doesNotMatch(ntc.warning + ntc.setup, /API keys and providers|Test key|Settings/);
  assert.match(ntc.warning, /Do not paste the key in chat/);
  assert.match(ntc.setup, /Pixabay is optional/);
  assert.ok(!SK.hasStock({ keyOf: () => null }));
});

t('a Pexels or Pixabay key, even via keyOf, clears the warning; the value never appears', () => {
  const secret = 'pxl-SECRET-value-that-must-not-leak';
  for (const id of ['pexels', 'pixabay']) {
    const deps = { keyOf: name => name === id ? secret : null };
    const ntc = SK.notice(deps);
    assert.deepStrictEqual(ntc.set, [id], id);
    assert.strictEqual(ntc.warning, null, id);
    assert.strictEqual(ntc.setup, null, id);
    const blob = JSON.stringify(ntc) + SK.WARNING + SK.SETUP + JSON.stringify(SK.check(deps));
    assert.ok(!blob.includes(secret), 'leaked through ' + id);
  }
});

t('the setup check is a feature the user does, ready when a stock key is set', () => {
  const missing = SK.check({ keyOf: () => null });
  assert.strictEqual(missing.id, 'stock');
  assert.strictEqual(missing.need, 'feature');
  assert.strictEqual(missing.status, 'missing');
  assert.strictEqual(missing.user, true);
  assert.strictEqual(missing.fix, SK.SETUP);
  assert.strictEqual(SU.tellUser(missing), SK.SETUP);
  assert.ok(!/run /.test(SU.tellUser(missing)));
  const ready = SK.check({ keyOf: () => 'k' });
  assert.strictEqual(ready.status, 'ready');
  assert.strictEqual(ready.fix, null);
  assert.strictEqual(ready.user, false);
  assert.ok(!JSON.stringify(ready).includes('"k"'));
});

t('warning and setup never contain an em dash, and never echo a key from the env', () => {
  process.env.PEXELS_API_KEY = 'env-SECRET-must-not-leak';
  try {
    const ntc = SK.notice({ env: process.env });
    assert.deepStrictEqual(ntc.set, ['pexels']);
    assert.strictEqual(ntc.warning, null);
    assert.ok(!JSON.stringify(ntc).includes('env-SECRET-must-not-leak'));
  } finally { delete process.env.PEXELS_API_KEY; }
  assert.ok(!/[–—]/.test(SK.WARNING + SK.SETUP));
});

t('a keys.json file counts, and its value is never returned', () => {
  mkdirSync(process.env.STUDIO_DIR, { recursive: true });
  writeFileSync(join(process.env.STUDIO_DIR, 'keys.json'), JSON.stringify({ pexels: 'file-SECRET-must-not-leak' }));
  const ntc = SK.notice({ env: { STUDIO_DIR: process.env.STUDIO_DIR } });
  assert.deepStrictEqual(ntc.set, ['pexels']);
  assert.ok(!JSON.stringify(ntc).includes('file-SECRET-must-not-leak'));
});

t('the agent is sent to the Connectors button on the chat page, with More, Connectors only as the classic page route', () => {
  const src = readFileSync(new URL('../kit/mcp.mjs', import.meta.url), 'utf8');
  const more = (src.match(/More, Connectors/g) || []).length, classic = (src.match(/on the classic page, More, Connectors/g) || []).length;
  assert.ok(more > 0 && more === classic, `More, Connectors ${more} times, ${classic} of them as the classic page route`);
  assert.ok((src.match(/Connectors button at the top of the chat page/g) || []).length >= more);
});

rmSync(TMP, { recursive: true, force: true });
console.log(n + ' stock-key tests ok');
