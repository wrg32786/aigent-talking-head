// A placed clip can hold its last frame, so a card stays up longer than its clip runs. On an ad the review cards went as soon as their clips ended, because
// Studio never asked for more than the clip's own seconds (kit/studio/lane.mjs timing). Run: node --test test/hold-frame.test.mjs   (the frames need ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as LANE from '../kit/studio/lane.mjs';
import * as RC from '../kit/cloud/render-chunks.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), ff = spawnSync('ffmpeg', ['-version']).status === 0;
const beat = { n: 1, start: 1, end: 7, seconds: 6 }, clip = { id: 'c', kind: 'video', seconds: 1 }, at = slot => LANE.timing({ clip: 'c', offset: 0.5, ...slot }, beat, clip);

test('hold: the length asked for, or the rest of the spot; without it every slot has the times it had', () => {
  assert.deepEqual([at({ dur: 3 }).dur, at({}).dur, at({ dur: 0.6 }).dur], [1, 1, 0.6], 'no hold: never longer than the clip');
  assert.deepEqual([at({ dur: 3, hold: true }).dur, at({ hold: true }).dur, at({ dur: 20, hold: true }).dur, at({ dur: 0.6, hold: true }).dur], [3, 5.5, 5.5, 0.6], 'hold: up to the end of the spot');
  assert.equal(LANE.timing({ clip: 'c', hold: true }, beat, { ...clip, kind: 'image', seconds: null }).dur, 5.8, 'a picture stays for the spot too');
  const two = { slots: { 1: { clip: 'c', offset: 0.5, span: true, hold: true }, 2: { clip: 'c', offset: 1 } }, beats: [beat, { n: 2, start: 7, end: 12, seconds: 5 }] };
  assert.equal(LANE.timing(two.slots[1], beat, clip, two).dur, 6.5, 'with span, until the next clip comes in');
});

test('on the frames: the last frame of the clip stays, whole and in chunks', { skip: ff ? false : 'no ffmpeg' }, async t => {
  const b = mkdtempSync(join(tmpdir(), 'hold-')), run = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: b }); t.after(() => rmSync(b, { recursive: true, force: true }));
  run('-f', 'lavfi', '-i', 'color=c=navy:s=1080x1920:r=24:d=8', '-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-t', '8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', 'take.mov'); run('-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=24:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'card.mp4');
  const [ins] = LANE.inserts({ 1: { clip: 'c', place: 'full', offset: 0.5, dur: 3, hold: true } }, [beat], () => clip, () => 'card.mp4'); assert.equal(ins.dur, 3);
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mov', in: 0, out: 8 }], tail: 0, glitch: false, sfx: {}, inserts: [ins] })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
  const env = { ...process.env, BASE: 'take.mov', STUDIO_CLOUD: 'off', NOSFX: '1', NOBED: '1' }; execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'whole.mp4'], { cwd: b, env, stdio: ['ignore', 'ignore', 'pipe'] }); await RC.render({ build: b, out: join(b, 'chunks.mp4'), env, seconds: 3, min: 0, run: RC.localRun });
  for (const f of ['whole.mp4', 'chunks.mp4']) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(b, f), '-vf', 'scale=108:192', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 }), n = 108 * 192, off = (i, j) => { let d = 0; for (let k = 0; k < n; k++) d += Math.abs(raw[i * n + k] - raw[j * n + k]); return d / n; };
    const last = Math.round((ins.at + 1) * 24) - 1; t.diagnostic(`${f}: 1 s after the clip ended ${off(last, last + 24).toFixed(2)} levels off its last frame, the frame before it ${off(last, last - 1).toFixed(2)}`);
    for (const k of [1, 12, 24, 46]) assert.ok(off(last, last + k) < 1.2, `${f}: frame ${last + k} is the last frame of the clip (${off(last, last + k)})`);
    assert.ok(off(last, last - 12) > 10 * off(last, last + 24) + 1, 'the clip moved'); assert.ok(off(last, Math.round((ins.at + 3) * 24) + 2) > 20, 'and then it is gone');
  }
});
