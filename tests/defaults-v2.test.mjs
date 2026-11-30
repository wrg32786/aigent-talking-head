// v2.0 defaults (SPEC 9.1): a new video starts on Cinematic with the B-roll brain on; a session saved by v1.32.0 keeps
// its own values (pack: null stays "No Look"); STUDIO_BRAIN=0 or Settings brain.on false turn the brain off; repo
// mode never has it.
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const TMP = mkdtempSync(join(tmpdir(), 'defaults-v2-test-'));
process.env.STUDIO_DIR = join(TMP, 'state'); mkdirSync(process.env.STUDIO_DIR, { recursive: true }); delete process.env.STUDIO_BRAIN;
const C = await import('../kit/studio/core.mjs'), S = await import('../kit/studio/settings.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

await ok('a new video starts on Cinematic with the brain on', () => {
  const s = C.defaultState(); assert.strictEqual(s.pack, 'cinematic'); assert.ok(S.brainOn(s)); assert.ok(C.compose(s).args.includes('--brain'));
});
await ok('a session saved by v1.32.0 with No Look keeps it', () => {
  const old = { ...C.defaultState(), pack: null, rev: 7, job: 'old-video' };
  writeFileSync(C.statePath(), JSON.stringify(old)); const s = C.load(); assert.strictEqual(s.pack, null); assert.strictEqual(s.job, 'old-video');
});
await ok('STUDIO_BRAIN=0 and Settings brain.on false turn the brain off; STUDIO_BRAIN=1 wins over Settings', () => {
  const s = C.defaultState();
  assert.strictEqual(S.brainOn(s, { STUDIO_BRAIN: '0' }), false);
  assert.deepStrictEqual(S.update({ brain: { on: false } }).errs, []); assert.strictEqual(S.brainOn(s, {}), false);
  assert.strictEqual(S.brainOn(s, { STUDIO_BRAIN: '1' }), true);
  S.update({ brain: { on: null } }); assert.strictEqual(S.brainOn(s, {}), true);
});
await ok('the Cinematic start is ours until you pick a Look (lookAuto)', () => {
  const s = C.defaultState(); assert.strictEqual(s.lookAuto, true);
  assert.deepStrictEqual(C.applyPatch(s, { pack: 'magazine' }).errs, []); assert.strictEqual(s.pack, 'magazine'); assert.ok(!s.lookAuto);
  const t = C.defaultState(); C.applyPatch(t, { pack: 'cinematic' }); assert.ok(!t.lookAuto, 'picking Cinematic yourself makes it yours');
});
await ok('repo mode never has the brain', () => {
  const s = { ...C.defaultState(), videoPlan: { content: { repoFeature: true, repos: ['https://github.com/a/b'] } } };
  assert.strictEqual(S.brainOn(s, { STUDIO_BRAIN: '1' }), false);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`defaults-v2: ${n} ok`);
