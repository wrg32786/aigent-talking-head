// The quick render takes its place even while the Studio page's video holds the last one open (Windows: a rename over
// an open file fails with EPERM, a rename of it does not). The old one is moved aside, and removed on a later run.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync, openSync, closeSync, renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publish} from '../kit/studio/quick-render.mjs';

test('the new quick.mp4 replaces the old one while the old one is held open, and the aside goes on the next run', () => {
  const d = mkdtempSync(join(tmpdir(), 'quick-publish-')), out = join(d, 'quick.mp4'), part = out + '.part.mp4';
  writeFileSync(out, 'old'); writeFileSync(part, 'new');
  const held = openSync(out, 'r');   // the page's video element
  try {
    if (process.platform === 'win32') assert.throws(() => renameSync(part, out), {code: 'EPERM'}, 'a plain rename over the held file fails here');
    publish(part, out);
    assert.equal(readFileSync(out, 'utf8'), 'new');
    assert.equal(readdirSync(d).filter(f => f !== 'quick.mp4').length, process.platform === 'win32' ? 1 : 0, 'at most the old one, moved aside');
  } finally { closeSync(held); }
  writeFileSync(part, 'newer'); publish(part, out);
  assert.equal(readFileSync(out, 'utf8'), 'newer');
  assert.deepEqual(readdirSync(d), ['quick.mp4'], 'the aside is gone once nothing holds it');
  assert.throws(() => publish(join(d, 'none.part.mp4'), out), {code: 'ENOENT'}, 'any other failure still stops the render');
});
