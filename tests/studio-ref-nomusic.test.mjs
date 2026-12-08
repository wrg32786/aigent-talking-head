// A reference with no music means no music in the draft (real-user test, 2026-11-27: Music said "From your
// reference: no music" on Copy the look, and the draft still picked a track). Recreate and Copy the look both set
// No music; a track you picked yourself stays; a reference with music changes nothing on Copy the look.
// No Chrome, no network. Run: node tests/studio-ref-nomusic.test.mjs
process.env.STUDIO_MODE = 'gated'; // Legacy reference audio carry-over.
import assert from 'assert';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const TMP = mkdtempSync(join(tmpdir(), 'ref-nomusic-'));
process.env.STUDIO_DIR = TMP;
const C = await import('../kit/studio/core.mjs');
const withRef = (mode, ex, bed = 'auto') => { const s = C.defaultState(); s.job = 'no-music-test'; s.music.bed = bed; s.reference = { ...s.reference, status: 'ready', mode, extracted: ex }; C.setReferenceLook(s); return s; };
try {
  for (const ex of [{ music: { noBed: true } }, { plan: { noBed: true } }]) for (const mode of ['look', 'recreate']) {
    const s = withRef(mode, ex);
    assert.strictEqual(s.music.bed, 'none', `${mode}: the reference has no music, so the draft has none`);
    assert.ok(C.compose(s).args.includes('--no-bed'), `${mode}: the draft is made with no music`);
  }
  assert.strictEqual(withRef('look', { music: { noBed: true } }, 'vinyl-sunrise').music.bed, 'vinyl-sunrise', 'a track you picked stays');
  assert.strictEqual(withRef('recreate', { music: { noBed: true } }, 'vinyl-sunrise').music.bed, 'vinyl-sunrise', 'on Recreate too');
  assert.strictEqual(withRef('look', { music: { bed: 'lofi' } }).music.bed, 'auto', 'a reference with music leaves the choice alone');
  console.log('ok a reference with no music gives a draft with no music\nREF NO MUSIC PASS');
} finally { rmSync(TMP, { recursive: true, force: true }); }
