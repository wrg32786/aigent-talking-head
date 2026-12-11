// The quick render takes its place even while the Studio page's video holds the last one open (Windows: a rename over
// an open file fails with EPERM, a rename of it does not). The old one is moved aside, and removed on a later run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs, {mkdtempSync, writeFileSync, readFileSync, readdirSync, openSync, closeSync, renameSync, rmSync} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publish} from '../kit/studio/quick-render.mjs';

const LOCKS = ['EPERM', 'EBUSY', 'EACCES'];
const folder = t => { const d = mkdtempSync(join(tmpdir(), 'quick-publish-')); t.after(() => rmSync(d, {recursive: true, force: true})); return d; };

test('the new quick.mp4 replaces the old one while the old one is held open, and the aside goes on the next run', t => {
  const d = folder(t), out = join(d, 'quick.mp4'), part = out + '.part.mp4';
  writeFileSync(out, 'old'); writeFileSync(part, 'new'); writeFileSync(join(d, 'quick.old-backup.mp4'), 'mine');
  const held = openSync(out, 'r');   // the page's video element
  try {
    if (process.platform === 'win32') assert.throws(() => renameSync(part, out), e => LOCKS.includes(e.code), 'a plain rename over the held file fails here');
    publish(part, out);
    assert.equal(readFileSync(out, 'utf8'), 'new');
    assert.equal(readdirSync(d).filter(f => !['quick.mp4', 'quick.old-backup.mp4'].includes(f)).length, process.platform === 'win32' ? 1 : 0, 'at most the old one, moved aside');
  } finally { closeSync(held); }
  writeFileSync(part, 'newer'); publish(part, out);
  assert.equal(readFileSync(out, 'utf8'), 'newer');
  assert.deepEqual(readdirSync(d).sort(), ['quick.mp4', 'quick.old-backup.mp4'], 'the aside is gone once nothing holds it; a file named by hand stays');
  assert.throws(() => publish(join(d, 'none.part.mp4'), out), {code: 'ENOENT'}, 'any other failure still stops the render');
});

// a scanner holding the finished part: every rename of it is refused, here on every platform
function partHeld(part, run) {
  const real = fs.renameSync; let n = 0;
  fs.renameSync = (a, b) => { if (a === part) throw Object.assign(new Error(`held ${++n}`), {code: 'EBUSY'}); return real(a, b); };
  syncBuiltinESMExports();
  try { return run(); } finally { fs.renameSync = real; syncBuiltinESMExports(); }
}

test('when the finished part is held too, the old quick.mp4 goes back, the part stays, and the first refusal is the error', t => {
  const d = folder(t), out = join(d, 'quick.mp4'), part = out + '.part.mp4';
  writeFileSync(out, 'old'); writeFileSync(part, 'new');
  partHeld(part, () => assert.throws(() => publish(part, out), {code: 'EBUSY', message: 'held 1'}));
  assert.equal(readFileSync(out, 'utf8'), 'old', 'the old preview is still playable');
  assert.equal(readFileSync(part, 'utf8'), 'new', 'the finished one is kept');
  assert.deepEqual(readdirSync(d).sort(), ['quick.mp4', 'quick.mp4.part.mp4'], 'no aside left behind');
});

test('a first render with the part held reports the lock, not a missing old file', t => {
  const d = folder(t), out = join(d, 'quick.mp4'), part = out + '.part.mp4';
  writeFileSync(part, 'new');
  partHeld(part, () => assert.throws(() => publish(part, out), {code: 'EBUSY', message: 'held 1'}));
  assert.deepEqual(readdirSync(d), ['quick.mp4.part.mp4']);
});
