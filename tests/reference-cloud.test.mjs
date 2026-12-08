// Check that independently decoded OCR ranges use the same first frame as a continuous read.
// In: a generated timestamp-varying clip. Out: exact frame-digest equality across two seams.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { python } from '../kit/cloud/local.mjs';

test('reference OCR segments retain the global sample clock', t => {
  const py = python(process.env);
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return t.skip('ffmpeg unavailable');
  if (spawnSync(py, ['-c', 'import cv2,numpy'], { stdio: 'ignore' }).status !== 0) return t.skip('OpenCV or NumPy unavailable');
  const dir = mkdtempSync(join(tmpdir(), 'reference-grid-'));
  try {
    const file = join(dir, 'clock.mkv');
    const video = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=128x224:r=12:d=3',
      '-c:v', 'ffv1', '-threads', '1', file]);
    assert.equal(video.status, 0);
    const script = `
import hashlib, sys
sys.path.insert(0, 'kit')
import ref_text
ref_text.SL.lines = lambda frame, confidence: [hashlib.sha256(frame).hexdigest()]
def samples(start, stop):
    return ref_text.sample_lines(sys.argv[1], 3, 180, start, stop)
whole = samples(0, 100)
assert len(whole) == 9
assert whole == samples(0, 2) + samples(2, 5) + samples(5, 100)
`;
    const check = spawnSync(py, ['-c', script, file], { encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('sharded OCR preserves a held line across the ownership boundary', t => {
  const py = python(process.env);
  if (spawnSync(py, ['-c', 'from rea_video import packaging; import cv2,numpy'], {stdio:'ignore'}).status !== 0)
    return t.skip('rea-video, OpenCV or NumPy unavailable');
  const script = `
import sys
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
sys.path.insert(0, 'kit/cloud')
from rea_stage import read_ocr
from rea_video import packaging, media
info = SimpleNamespace(duration=4, height=64, width=96, rotation=0)
frames = [np.full((64,96,3), value, dtype=np.uint8) for value in [0,0,60,60,60,60,60,90,90,90]]
recognize = lambda image: ([([[1,1],[25,1],[25,12],[1,12]], 'Word' + str(int(image[0,0,0])), 0.99)], None)
with (patch.object(media, 'video_info', return_value=info),
      patch.object(packaging, 'get_ocr', return_value=recognize),
      patch.object(packaging, 'iter_frames', side_effect=lambda *a, **kw: iter(frames))):
    whole, step = read_ocr('fixture')
    parts = [read_ocr('fixture', i, 3) for i in range(3)]
    assert whole and all(dt == step for _, dt in parts)
    assert whole == sorted((r for rows, _ in parts for r in rows), key=lambda row: row['t'])
`;
  const check = spawnSync(py, ['-c', script], {encoding:'utf8'});
  assert.equal(check.status, 0, check.stderr);
});
