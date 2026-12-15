// A whole render on one cloud machine puts its picture together up to three times, and the chunks that did not change are made once
// (kit/cloud/chunk-reuse.mjs). Run: node --test test/chunk-reuse.test.mjs   (needs ffmpeg; skips without)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as RC from '../kit/cloud/render-chunks.mjs';
import { packets, stretch, tarSum } from '../kit/cloud/chunk-reuse.mjs';
const skip = spawnSync('ffmpeg', ['-version']).status !== 0 && 'no ffmpeg here';
const d = skip ? null : mkdtempSync(join(tmpdir(), 'chunk-reuse-')), B = skip ? '' : join(d, 'build'); test.after(() => d && rmSync(d, { recursive: true, force: true }));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: B }), sums = f => execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, f), '-map', '0:v', '-f', 'framemd5', '-']).toString().split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').pop().trim());
const picture = (out, extra = '') => ff('-f', 'lavfi', '-i', `testsrc2=s=270x480:r=24:d=9${extra}`, '-c:v', 'libx264', '-crf', '20', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '24', '-keyint_min', '24', '-sc_threshold', '0', '-threads', '1', out);
const caps = more => writeFileSync(join(B, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [], ...more }) + ';\n');
const made = async (out, env) => { const was = process.env.STUDIO_CHUNKS; process.env.STUDIO_CHUNKS = env.STUDIO_CHUNKS || ''; const lines = [], log = console.log; console.log = l => lines.push(String(l));
  try { const r = await RC.render({ build: B, out: join(d, out), env: { ...process.env, SAMPLE_MUTE: '1', STUDIO_CLOUD: 'off', ...env }, seconds: 3, min: 0, run: RC.sideBySide }); assert.ok(r.ok, JSON.stringify(r)); } finally { console.log = log; process.env.STUDIO_CHUNKS = was ?? ''; }
  return +(/(\d+) of \d+ chunks are/.exec(lines.join('\n')) || [0, 0])[1]; };

test('the second and third pass make only the chunks that changed, and the picture is the one made with no reuse', { skip }, async () => {
  mkdirSync(join(B, 'ovl'), { recursive: true }); picture('base.mp4'); picture('base-fx.mp4', ",drawbox=x=40:y=40:w=80:h=80:color=red:t=fill:enable='between(n,200,206)'"); caps({});
  ff('-f', 'lavfi', '-i', "color=c=black@0:s=1080x1920:r=24:d=9,format=rgba,drawbox=x=100:y=1500:w=400:h=120:color=white@0.9:t=fill:replace=1", '-start_number', '0', 'ovl/%04d.png');
  writeFileSync(join(B, 'cut.json'), JSON.stringify({ segs: [{ file: 'base.mp4', in: 0, out: 9 }], tail: 0, punch: false, vignette: false, glitch: false, hits: [], inserts: [], overlay: 'ovl/%04d.png' }));
  const on = { BASE: 'base.mp4', STUDIO_CHUNKS: join(d, 'made') }, n = RC.plan(JSON.parse(readFileSync(join(B, 'cut.json'), 'utf8')), { seconds: 3 }).chunks.length; assert.equal(n, 3);
  assert.equal(await made('one.mp4', on), 0, 'the first pass has nothing to use'); assert.equal(readdirSync(join(d, 'made')).length, 3);
  // a moment in the first chunk is darkened: its text frames change, and captions.js says where
  ff('-i', 'ovl/0030.png', '-vf', 'drawbox=x=0:y=1400:w=1080:h=60:color=black@0.5:t=fill:replace=1', 'dark.png'); for (const k of ['0030', '0031']) copyFileSync(join(B, 'dark.png'), join(B, 'ovl', k + '.png')); caps({ boost: [[1.2, 1.3]] });
  assert.equal(await made('two.mp4', on), 2, 'only the chunk with the moment is made'); await made('two-fresh.mp4', { BASE: 'base.mp4' });
  assert.deepEqual(sums('two.mp4'), sums('two-fresh.mp4')); assert.notDeepEqual(sums('two.mp4'), sums('one.mp4'));
  // the effects' picture: other packets at frames 200 to 206 only
  assert.equal(await made('three.mp4', { ...on, BASE: 'base-fx.mp4' }), 2, 'only the chunk with the effect is made'); await made('three-fresh.mp4', { BASE: 'base-fx.mp4' });
  assert.deepEqual(sums('three.mp4'), sums('three-fresh.mp4')); assert.notDeepEqual(sums('three.mp4'), sums('two.mp4'));
  // anything the chunks read that changes everywhere makes them all again
  caps({ glitchAt: [1] }); assert.equal(await made('four.mp4', on), 0);
});

test('a stretch of the picture is its own packets, and a tar is its files, whatever the order', { skip }, () => {
  const a = packets(join(B, 'base.mp4')), b = packets(join(B, 'base-fx.mp4'));
  assert.equal(stretch(a, 0, 72), stretch(b, 0, 72)); assert.notEqual(stretch(a, 168, 216), stretch(b, 168, 216)); assert.notEqual(stretch(a, 0, 72), stretch(a, 72, 144));
  // cut at its keyframes and joined again with -c copy, as the effects' picture is (effects/fx_windows.py): the same picture, with headers in its packets
  ff('-i', 'base.mp4', '-map', '0:v', '-c', 'copy', '-f', 'segment', '-segment_frames', '72,144', '-reset_timestamps', '1', 'p%d.mp4'); writeFileSync(join(B, 'p.txt'), "ffconcat version 1.0\n" + [0, 1, 2].map(k => `file 'p${k}.mp4'\nduration 3\n`).join(''));
  ff('-f', 'concat', '-safe', '0', '-i', 'p.txt', '-c', 'copy', 'joined.mp4'); const j = packets(join(B, 'joined.mp4')); for (const [x, y] of [[0, 72], [72, 144], [144, 216]]) assert.equal(stretch(j, x, y), stretch(a, x, y), `frames ${x} to ${y} of the joined picture`);
  const t = join(d, 't'); mkdirSync(join(t, 'ovl'), { recursive: true }); writeFileSync(join(t, 'ovl', 'a'), 'one'); writeFileSync(join(t, 'ovl', 'b'), 'x'.repeat(700));
  const tar = (...f) => { execFileSync('tar', ['-cf', 't.tar', ...f], { cwd: t }); return tarSum(join(t, 't.tar')); };
  const s = tar('ovl/a', 'ovl/b'); assert.equal(tar('ovl/b', 'ovl/a'), s); writeFileSync(join(t, 'ovl', 'b'), 'x'.repeat(699) + 'y'); assert.notEqual(tar('ovl/a', 'ovl/b'), s);
});
