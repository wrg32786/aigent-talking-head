// A reference pasted before any video belongs to the first video: starting it must not wipe the reference or be
// blocked by the teardown that is still running. With a video open, a running teardown still blocks a switch.
// Run: node --test test/ref-first-video.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'ref-first-'));
const C = await import('../kit/studio/core.mjs');

const withRef = () => { const s = C.load(); s.reference = { ...(s.reference || {}), status: 'tearing', active: 'r1', url: 'https://www.instagram.com/reel/XYZ/', queue: [{ id: 'r1', url: 'https://www.instagram.com/reel/XYZ/', status: 'tearing' }] }; return s; };

test('the first video keeps a reference that is still being torn down', () => {
  const s = withRef();
  assert.equal(C.videoBusy(s), C.REF_BUSY);
  assert.equal(C.videoBusy(s, { refOk: true }), null);
  C.switchVideo(s, { name: 'first-vid' });
  assert.equal(s.job, 'first-vid');
  assert.equal(s.reference.queue.length, 1); assert.equal(s.reference.queue[0].id, 'r1'); assert.equal(s.reference.active, 'r1');
});

test('with a video open, a reference still reading blocks a switch', () => {
  const s = C.load(); s.job = 'open-vid'; s.reference = withRef().reference;
  assert.throws(() => C.switchVideo(s, { name: 'second-vid' }), /reference link is still downloading/);
});
