// kit/legibility.py says why when ffmpeg cannot read what it measures: on the clean-machine job (12-13) its frame read failed
// on both runners as a bare CalledProcessError, ffmpeg's own words captured and dropped, and the reel went on unchecked.
// Run: node --test tests/legibility-errors.test.mjs   (needs a Python with numpy and Pillow, and ffmpeg; says so without)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PY } from '../kit/logo-fetch.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ready = spawnSync(PY, ['-c', 'import numpy, PIL'], { stdio: 'ignore' }).status === 0 && spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

test('a reel ffmpeg cannot read: the check stops with ffmpeg\'s own error, not a bare CalledProcessError', { skip: !ready && 'needs a Python with numpy and Pillow, and ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'legibility-'));
  try {
    mkdirSync(join(dir, 'ovl')); writeFileSync(join(dir, 'reel.mp4'), 'not a video');
    const r = spawnSync(PY, [join(ROOT, 'kit', 'legibility.py'), dir, join(dir, 'reel.mp4')], { encoding: 'utf8' }), out = r.stdout + r.stderr;
    assert.notEqual(r.status, 0);
    assert.match(out, /Invalid data found when processing input/, 'ffmpeg\'s words: ' + out.slice(-400));
    assert.doesNotMatch(out, /Traceback/, 'a plain line, not a traceback');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
