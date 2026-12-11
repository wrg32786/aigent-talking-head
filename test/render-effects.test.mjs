// Presenter effects for the render (kit/studio/render-effects.mjs): an effect pinned to a word (set_word_edits effects) in
// an ungated Studio comes back as the effects pass plan with the same shape as Studio's own plan (core.mjs fxPlan), so the
// render route can read fx.unplaced. Pheme 12-11: studio_run render answered "Cannot read properties of undefined (reading
// 'length')" after the render had started (server.mjs builds its 202 reply from fx.unplaced). Row 41e05ea7.
// Run: node --test test/render-effects.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../kit/studio/core.mjs';
import { renderEffects } from '../kit/studio/render-effects.mjs';

test('an effect pinned to a word, ungated: the plan carries unplaced and skipped like fxPlan', t => {
  const jobs = join(ROOT, 'jobs'), made = !existsSync(jobs), job = `render-fx-${process.pid}`, dir = join(jobs, job), build = join(dir, 'build');
  mkdirSync(build, { recursive: true });
  t.after(() => { rmSync(dir, { recursive: true, force: true }); if (made && !readdirSync(jobs).length) rmSync(jobs, { recursive: true, force: true }); });
  const fx = JSON.parse(readFileSync(join(ROOT, 'effects', 'catalog.json'), 'utf8')).effects[0].name;
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 4 }] }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': [[0.5, 0.9, 'hello'], [1.0, 1.4, 'there']] }));
  writeFileSync(join(dir, 'word-edits.json'), JSON.stringify({ effects: [{ say: 'hello', effect: fx, seconds: 1 }] }));
  const was = process.env.STUDIO_MODE; delete process.env.STUDIO_MODE; t.after(() => { if (was !== undefined) process.env.STUDIO_MODE = was; });
  const r = renderEffects({ job }, { effects: [] }, true, () => ({}));
  assert.equal(r.pinned.length, 1, JSON.stringify(r.pinned));
  assert.deepEqual(r.fx.plan.effects, r.pinned);
  assert.deepEqual([r.fx.unplaced, r.fx.skipped], [[], []]);
  assert.equal(renderEffects({ job }, { effects: [] }, false, () => ({})).fx, null, 'no renderer: no plan');
});
