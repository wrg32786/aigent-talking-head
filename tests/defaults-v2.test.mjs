// v2.0 defaults (SPEC 9.1): a new video starts on Cinematic with the B-roll brain on; a session saved by v1.32.0 keeps
// its own values (pack: null stays "No Look"); STUDIO_BRAIN=0 or Settings brain.on false turn the brain off; repo
// mode never has it.
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

process.env.STUDIO_MODE = 'gated';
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
  assert.deepStrictEqual(S.update({ brain: { on: false } }).errs, []); assert.strictEqual(S.brainOn(s, {STUDIO_MODE:"gated"}), false);
  assert.strictEqual(S.brainOn(s, { STUDIO_BRAIN: '1' }), true);
  S.update({ brain: { on: null } }); assert.strictEqual(S.brainOn(s, {STUDIO_MODE:"gated"}), true);
});
await ok('the Cinematic start is ours until you pick a Look (lookAuto)', () => {
  const s = C.defaultState(); assert.strictEqual(s.lookAuto, true);
  assert.deepStrictEqual(C.applyPatch(s, { pack: 'magazine' }).errs, []); assert.strictEqual(s.pack, 'magazine'); assert.ok(!s.lookAuto);
  const t = C.defaultState(); C.applyPatch(t, { pack: 'cinematic' }); assert.ok(!t.lookAuto, 'picking Cinematic yourself makes it yours');
});
await ok('a builder plan with no template keeps our Cinematic; a plan with a template, or after you chose No Look, does not', async () => {
  const VP = await import('../kit/studio/wizard/plan.mjs'), cat = C.catalog(), plan = VP.defaults('steady');
  const s = C.defaultState(); assert.deepStrictEqual(C.applyPatch(s, { videoPlan: plan }, cat).errs, []);
  assert.strictEqual(s.pack, 'cinematic'); assert.strictEqual(s.lookAuto, true);
  const t = C.defaultState(); assert.deepStrictEqual(C.applyPatch(t, { videoPlan: { ...plan, template: { kind: 'pack', name: 'magazine' } } }, cat).errs, []);
  assert.strictEqual(t.pack, 'magazine'); assert.ok(!t.lookAuto);
  const u = C.defaultState(); C.applyPatch(u, { pack: null }, cat); C.applyPatch(u, { videoPlan: plan }, cat); assert.strictEqual(u.pack, null, 'No Look is your choice');
});
await ok('cinematicNewOnly (kit/brain.json): on, a saved video with no Look keeps it; off, it gets Cinematic unless you chose No Look', async () => {
  const D = (await import('module')).createRequire(import.meta.url)('../kit/brain.json').decisions, old = { ...C.defaultState(), pack: null, lookAuto: undefined, job: 'old-video' };
  writeFileSync(C.statePath(), JSON.stringify(old)); assert.strictEqual(D.cinematicNewOnly, true); assert.strictEqual(C.load().pack, null);
  D.cinematicNewOnly = false;
  try { const s = C.load(); assert.strictEqual(s.pack, 'cinematic'); assert.strictEqual(s.lookAuto, true);
    writeFileSync(C.statePath(), JSON.stringify({ ...old, lookPicked: true })); assert.strictEqual(C.load().pack, null);
  } finally { D.cinematicNewOnly = true; }
});
await ok('the flag never leaks: a video saved before v2.0 on Cinematic is yours, and Keep my look keeps a Look you chose', () => {
  const { lookAuto, ...old } = { ...C.defaultState(), job: 'old-video' }; // v1.32.0 saved no lookAuto
  writeFileSync(C.statePath(), JSON.stringify(old)); assert.strictEqual(C.load().pack, 'cinematic'); assert.ok(!C.load().lookAuto, 'you chose it then');
  const mine = C.defaultState(); C.applyPatch(mine, { pack: 'cinematic' }); C.freshSession(mine, { job: 'next' }); assert.strictEqual(mine.pack, 'cinematic'); assert.ok(!mine.lookAuto, 'your Cinematic stays yours');
  const mag = C.defaultState(); C.applyPatch(mag, { pack: 'magazine' }); C.freshSession(mag, { job: 'next' }); assert.strictEqual(mag.pack, 'magazine'); assert.ok(!mag.lookAuto);
  const none = C.defaultState(); C.applyPatch(none, { pack: null }); C.freshSession(none, { job: 'next' }); assert.strictEqual(none.pack, null, 'No Look you chose is kept');
  const never = { ...old, pack: null }; C.freshSession(never, { job: 'next' }); assert.strictEqual(never.pack, 'cinematic'); assert.strictEqual(never.lookAuto, true, 'a new video after one that never chose a Look starts on Cinematic');
  const auto = C.defaultState(); C.freshSession(auto, { job: 'next' }); assert.strictEqual(auto.pack, 'cinematic'); assert.strictEqual(auto.lookAuto, true);
});
await ok('an ad stays Very tight: the trim the energy filled is not sent as your pacing, one you chose is', async () => {
  const { brainDefaults } = await import('../kit/studio/brain-defaults.mjs'), s = brainDefaults(C.defaultState());
  assert.strictEqual(s.pace.tighten, 0.45); assert.ok(C.compose(s).args.includes('--tighten'));
  s.output = { goal: 'ad' }; assert.ok(!C.compose(s).args.some(a => /tighten/.test(a)), 'the ad rule decides');
  C.applyPatch(s, { pace: { tighten: 0.8 } }); assert.strictEqual(C.compose(s).args[C.compose(s).args.indexOf('--tighten') + 1], '0.8');
});
await ok('a draft that copies a style (Recreate, Copy the look, a saved look) has no brain, so its pacing is the reference\'s', async () => {
  const { brainDefaults } = await import('../kit/studio/brain-defaults.mjs');
  for (const mode of ['recreate', 'look']) { const s = C.defaultState(); s.reference = { ...s.reference, mode, status: 'ready', out: 'teardown/x', extracted: {} };
    assert.strictEqual(S.brainOn(s, {STUDIO_MODE:"gated"}), false, mode); brainDefaults(s); assert.strictEqual(s.pace.tighten, null, mode); assert.ok(!C.compose(s).args.some(a => /^--(brain|tighten)$/.test(a)), mode); }
  const b = C.defaultState(); b.reference = { ...b.reference, mode: 'influence', status: 'ready', out: 'teardown/x', extracted: {} }; assert.ok(S.brainOn(b, {STUDIO_MODE:"gated"}), 'Borrow keeps the brain');
  assert.strictEqual(S.brainOn({ ...C.defaultState(), styleLook: 'mine' }, {}), false, 'a saved look');
});
await ok('New video with Keep my look: No Look you chose holds video after video, your picks get no Look added, and what the energy filled is not carried as yours', async () => {
  const { brainDefaults } = await import('../kit/studio/brain-defaults.mjs');
  const none = C.defaultState(); C.applyPatch(none, { pack: null }); C.freshSession(none, { job: 'two' }); C.freshSession(none, { job: 'three' }); assert.strictEqual(none.pack, null); assert.ok(!none.lookAuto);
  const { lookAuto, ...old } = C.defaultState(); old.pack = null; old.picks = { transition: { allow: ['glitch'], deny: [] } }; C.freshSession(old, { job: 'two' }); assert.strictEqual(old.pack, null, 'a look of picks from before v2.0 stays as it was');
  const s = brainDefaults(C.defaultState()); assert.strictEqual(s.pace.tighten, 0.45); C.freshSession(s, { job: 'two' }); assert.strictEqual(s.pace.tighten, null);
  C.applyPatch(s, { pace: { energy: 'punchy' } }); brainDefaults(s); assert.strictEqual(s.pace.tighten, 0.25, 'the new energy sets the trim');
  const mine = C.defaultState(); C.applyPatch(mine, { pace: { tighten: 0.8 } }); brainDefaults(mine); C.freshSession(mine, { job: 'two' }); assert.strictEqual(mine.pace.tighten, 0.8, 'your own pacing is kept');
});
await ok('what the energy filled is not a look you had: after a reference and back, a new energy still sets the trim', async () => {
  const { brainDefaults } = await import('../kit/studio/brain-defaults.mjs'), R = await import('../kit/studio/reference.mjs');
  const s = brainDefaults(C.defaultState()); assert.strictEqual(s.pace.tighten, 0.45);
  s.reference = { ...s.reference, mode: 'recreate', status: 'ready', out: 'teardown/x', extracted: {} }; R.syncRefLook(s); assert.ok(s.reference.lookFor, 'the reference look is in use');
  assert.ok(!(s.reference.prevLook && s.reference.prevLook.pace.tighten), 'the filled trim is not set aside as yours'); brainDefaults(s);
  s.reference.mode = 'off'; R.syncRefLook(s); assert.strictEqual(s.pace.tighten, null);
  C.applyPatch(s, { pace: { energy: 'punchy' } }); brainDefaults(s); assert.strictEqual(s.pace.tighten, 0.25);
  const mine = C.defaultState(); C.applyPatch(mine, { pace: { tighten: 0.8 } }); brainDefaults(mine); assert.strictEqual(R.clearLookPicks(mine).pace.tighten, 0.8, 'your own pacing is set aside');
});
await ok('a Look name we refuse leaves our Cinematic ours', () => {
  const s = C.defaultState(); assert.ok(C.applyPatch(s, { pack: 'nope' }).errs.length); assert.strictEqual(s.pack, 'cinematic'); assert.strictEqual(s.lookAuto, true);
});
await ok('a repo video set by a plan with no template is as before v2.0: no Cinematic added', async () => {
  const VP = await import('../kit/studio/wizard/plan.mjs'), plan = VP.defaults('steady'), s = C.defaultState();
  assert.deepStrictEqual(C.applyPatch(s, { videoPlan: { ...plan, content: { ...plan.content, repoFeature: true, repos: ['https://github.com/a/b'] } } }, C.catalog()).errs, []);
  assert.ok(!s.pack && !s.lookAuto); assert.ok(!C.compose(s).args.includes('--pack'));
});
await ok('repo mode never has the brain', () => {
  const s = { ...C.defaultState(), videoPlan: { content: { repoFeature: true, repos: ['https://github.com/a/b'] } } };
  assert.strictEqual(S.brainOn(s, { STUDIO_BRAIN: '1' }), false);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`defaults-v2: ${n} ok`);
