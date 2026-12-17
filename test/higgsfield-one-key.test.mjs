// Higgsfield's console gives one credential, "key-id:key-secret" (their setup text: HF_CREDENTIALS for the JS client,
// HF_KEY for Python). Studio takes it whole: from those two env names, or pasted into the one box on the Keys page.
// The two env names Studio read before (HF_API_KEY_ID and HF_API_KEY_SECRET) still work and still come first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'hf-key-'));
process.env.STUDIO_DIR = dir;
for (const k of ['HF_API_KEY_ID', 'HF_API_KEY_SECRET', 'HF_CREDENTIALS', 'HF_KEY']) delete process.env[k];
const KEYS = await import('../kit/studio/keys.mjs');
test.after(() => rmSync(dir, { recursive: true, force: true }));

const hf = (env) => KEYS.status(env).find((p) => p.id === 'higgsfield');

test('one credential from either env name; the two-name form still wins', () => {
  assert.equal(KEYS.get('higgsfield', { HF_CREDENTIALS: 'kid:ksecret' }), 'kid:ksecret');
  assert.equal(KEYS.get('higgsfield', { HF_KEY: ' kid:ksecret ' }), 'kid:ksecret', 'a padded value is found and sent trimmed');
  assert.equal(KEYS.get('higgsfield', { HF_KEY: 'kid:ksecret\n' }), 'kid:ksecret', 'a trailing newline from a .env file never reaches the auth header');
  assert.equal(hf({ HF_KEY: 'kid:ksecret' }).from, 'env HF_KEY');
  assert.equal(KEYS.get('higgsfield', { HF_API_KEY_ID: 'a', HF_API_KEY_SECRET: 'b', HF_CREDENTIALS: 'kid:ksecret' }), 'a:b');
  assert.equal(hf({ HF_API_KEY_ID: 'a', HF_API_KEY_SECRET: 'b' }).from, 'env HF_API_KEY_ID and HF_API_KEY_SECRET');
});

test('an env value that is not key-id:key-secret is not taken', () => {
  for (const bad of ['only-an-id', 'a:b:c', 'a: b', ':b']) {
    assert.equal(KEYS.get('higgsfield', { HF_CREDENTIALS: bad }), null, bad);
    assert.equal(hf({ HF_CREDENTIALS: bad }).set, false, bad);
  }
});

test('the page sends the whole credential in one box, and it is saved as it is', () => {
  const saved = () => JSON.parse(readFileSync(KEYS.keysPath(), 'utf8')).higgsfield;
  KEYS.save('higgsfield', 'kid:ksecret');
  assert.equal(saved(), 'kid:ksecret');
  KEYS.save('higgsfield', { id: 'kid2:ksecret2', secret: '' });
  assert.equal(saved(), 'kid2:ksecret2', 'the whole key in the first box of an older page');
  KEYS.save('higgsfield', { id: 'kid3', secret: 'ksecret3' });
  assert.equal(saved(), 'kid3:ksecret3', 'two boxes still work');
  assert.throws(() => KEYS.save('higgsfield', 'only-an-id'), /Key ID and the Key secret/);
  assert.equal(hf({}).whole.join(), 'HF_CREDENTIALS,HF_KEY', 'the page learns to show one box');
  assert.equal(KEYS.status({}).find((p) => p.id === 'r2').whole, null, 'R2 keeps its two boxes');
});
