// hyperframes_cutout: the person in a clip as a see-through .webm beside it, for words behind the head. In the $9 VSL v5 the words were cut
// with shapes traced by hand (one x edge per 5 px row), which cannot follow a cap brim; Will saw the rough edge. The matte here is kit/mask.py
// at the clip's own size (MASK_SIZE; it was 1080x1920 always, so a 16:9 take came out squeezed into a 9:16 mask).
// Needs ffmpeg with libvpx-vp9 (mask.py at the clip size: test/mask-size.test.mjs). Run: node --test test/hyperframes-cutout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cutout } from '../kit/hyperframes/engine.mjs';
import { cutouts, tools } from '../kit/hyperframes/tools.mjs';

const vp9 = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout?.includes('libvpx-vp9');
const skip = vp9 ? false : 'this needs ffmpeg with libvpx-vp9';
const dir = mkdtempSync(join(tmpdir(), 'cutout-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

// a composition with a one-second 320x180 clip at 25 fps (25 frames)
function comp(name) {
  const root = join(dir, name); mkdirSync(join(root, 'card', 'assets'), { recursive: true });
  writeFileSync(join(root, 'card', 'index.html'), '<div id="root" data-composition-id="card" data-start="0" data-duration="1" data-width="320" data-height="180"><video class="clip" data-start="0" data-duration="1" src="assets/p1.mp4"></video></div>');
  ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'card', 'assets', 'p1.mp4'));
  return root;
}
// a stand-in for the cloud matte: a half see-through red person layer of `frames` frames
const modal = () => ({ name: 'modal', why: 'Studio uses Modal' });
const standIn = (frames = 25) => async (src, tmp) => ff('-f', 'lavfi', '-i', `color=c=red:s=320x180:r=25:d=${frames / 25}`, '-vf', 'format=bgra,colorchannelmixer=aa=0.5', '-c:v', 'ffv1', join(tmp, 'person.mkv'));

test('the cutout lands beside the clip, its size, rate and frame count, with real alpha', { skip }, async () => {
  const root = comp('ok'), got = await cutout(root, 'card', 'assets/p1.mp4', { pick: modal, matte: standIn() });
  assert.deepEqual([got.file, got.frames, got.fps, got.w, got.h], ['assets/p1-cutout.webm', 25, 25, 320, 180]);
  assert.match(got.use, /assets\/p1-cutout\.webm[\s\S]*Never trace/);
  const means = [...String(spawnSync('ffmpeg', ['-v', 'info', '-c:v', 'libvpx-vp9', '-i', join(root, 'card', got.file), '-vf', 'alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'], { encoding: 'utf8' }).stderr).matchAll(/YAVG=([\d.]+)/g)].map(m => +m[1]);
  assert.equal(means.length, 25);
  assert.ok(means.every(y => y > 100 && y < 160), `the alpha is the half see-through of the matte, not opaque or empty: ${means.slice(0, 3)}`);
  assert.deepEqual(readdirSync(root).filter(f => f.startsWith('.cutout-')), [], 'the temp folder is gone');
});

test('a cutout that does not match the clip is refused and nothing is saved', { skip }, async () => {
  const root = comp('short');
  await assert.rejects(cutout(root, 'card', 'assets/p1.mp4', { pick: modal, matte: standIn(20) }), /20 frames[\s\S]*25 frames[\s\S]*Nothing was saved/);
  assert.equal(existsSync(join(root, 'card', 'assets', 'p1-cutout.webm')), false);
});

test('only a video in the composition\'s assets, and only best or video', { skip }, async () => {
  const root = comp('names');
  for (const clip of ['../p1.mp4', 'p1.mp4', 'assets/../index.html', 'assets/p1.png', 'assets/p1-cutout.webm']) await assert.rejects(cutout(root, 'card', clip, { pick: modal, matte: standIn() }), /clip: a video/, clip);
  await assert.rejects(cutout(root, 'card', 'assets/gone.mp4', { pick: modal, matte: standIn() }), /No assets\/gone\.mp4/);
  await assert.rejects(cutout(root, 'card', 'assets/p1.mp4', { pick: modal, quality: 'fast', matte: standIn() }), /quality: best or video/);
  await assert.rejects(cutout(root, 'nope', 'assets/p1.mp4', { pick: modal, matte: standIn() }), /No HyperFrames composition/);
});


test('with no cloud it refuses before any work: BiRefNet on the CPU here is about 25 s a frame', { skip }, async () => {
  const root = comp('nocloud'); let ran = false;
  await assert.rejects(cutout(root, 'card', 'assets/p1.mp4', { pick: () => ({ name: 'local', why: 'Cloud processing is switched off' }), matte: async () => { ran = true; } }), /cloud GPU[\s\S]*switched off[\s\S]*did not start/);
  assert.equal(ran, false, 'the matte never started');
});

test('frames the cloud did not matte are named in the result', { skip }, async () => {
  const root = comp('partly'), part = async (src, tmp) => { await standIn()(src, tmp); writeFileSync(join(tmp, 'mask.json'), JSON.stringify({ cloud: { matted: 10, cached: 5 } })); };
  const got = await cutout(root, 'card', 'assets/p1.mp4', { pick: modal, matte: part });
  assert.match(got.warning, /^10 frames were matted on this computer/);
  assert.equal((await cutout(comp('whole'), 'card', 'assets/p1.mp4', { pick: modal, matte: async (src, tmp) => { await standIn()(src, tmp); writeFileSync(join(tmp, 'mask.json'), JSON.stringify({ cloud: { matted: 25, cached: 0 } })); } })).warning, undefined);
});

// several clips in one call (the VSL run cut one clip a call, each a 7 to 9 minute wait), and a time estimate from cutouts timed here
function two(name) {
  const root = comp(name);
  ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'card', 'assets', 'p2.mp4'));
  return root;
}
const times = root => JSON.parse(readFileSync(join(root, 'cutout-times.json'), 'utf8'));

test('several clips in one call, one after another, each timed for the next estimate', { skip }, async () => {
  const root = two('many'), got = await cutouts(root, 'card', ['assets/p1.mp4', 'assets/p2.mp4'], { pick: modal, matte: standIn() });
  assert.deepEqual(got.cutouts.map(c => c.file), ['assets/p1-cutout.webm', 'assets/p2-cutout.webm']);
  assert.ok(got.cutouts.every(c => c.took_s >= 0) && got.took_s >= 0);
  assert.deepEqual(times(root).map(t => [t.quality, t.frames]), [['best', 25], ['best', 25]]);
});

test('a bad clip among several is refused before any matte runs', { skip }, async () => {
  const root = two('bad'); let ran = 0;
  await assert.rejects(cutouts(root, 'card', ['assets/p1.mp4', 'assets/gone.mp4'], { pick: modal, matte: async (...a) => { ran++; return standIn()(...a); } }), /No assets\/gone\.mp4/);
  await assert.rejects(cutouts(root, 'card', ['assets/p1.mp4', '../x.mp4'], { pick: modal, matte: standIn() }), /clip: a video/);
  await assert.rejects(cutouts(root, 'card', [], { pick: modal, matte: standIn() }), /clips: 1 to 8/);
  await assert.rejects(cutouts(root, 'card', ['assets/p1.mp4', 'assets/p1.mp4'], { pick: modal, matte: standIn() }), /clips: assets\/p1\.mp4 twice/);
  await assert.rejects(cutouts(root, 'card', ['assets/p1.mp4'], { pick: () => ({ name: 'local', why: 'off' }), matte: standIn() }), /cloud GPU/);
  assert.equal(ran, 0, 'the matte never started');
});

test('one clip that fails does not lose the others: each says how it went', { skip }, async () => {
  const root = two('partial'), matte = async (src, tmp) => standIn(src.endsWith('p2.mp4') ? 20 : 25)(src, tmp);
  const got = await cutouts(root, 'card', ['assets/p1.mp4', 'assets/p2.mp4'], { pick: modal, matte });
  assert.equal(got.cutouts[0].file, 'assets/p1-cutout.webm');
  assert.deepEqual(Object.keys(got.cutouts[1]), ['clip', 'error']);
  assert.match(got.cutouts[1].error, /20 frames[\s\S]*Nothing was saved/);
  assert.ok(existsSync(join(root, 'card', 'assets', 'p1-cutout.webm')));
  await assert.rejects(cutouts(root, 'card', ['assets/p2.mp4'], { pick: modal, matte }), /20 frames/, 'when every clip fails, the call fails');
});

test('estimate: true says how long before anything runs, from the cutouts timed for this video', { skip }, async () => {
  const root = two('guess'); let ran = 0; const matte = async () => { ran++; };
  const none = await cutouts(root, 'card', ['assets/p1.mp4', 'assets/p2.mp4'], { estimate: true, pick: () => ({ name: 'local', why: 'off' }), matte });
  assert.deepEqual(none.cutouts.map(c => [c.clip, c.frames, c.estimate_s]), [['assets/p1.mp4', 25, 40], ['assets/p2.mp4', 25, 40]], '1.6 s a frame when nothing was timed here');
  assert.equal(none.estimate_s, 80);
  assert.match(none.basis, /no cutout timed for this video yet/);
  writeFileSync(join(root, 'cutout-times.json'), JSON.stringify([{ quality: 'best', frames: 100, seconds: 40 }, { quality: 'best', frames: 300, seconds: 120 }, { quality: 'video', frames: 100, seconds: 10 }]));
  const best = await cutouts(root, 'card', ['assets/p1.mp4'], { estimate: true, pick: modal, matte });
  assert.deepEqual([best.estimate_s, best.basis], [10, '2 best cutouts timed for this video: 400 frames in 160 s, 0.4 s a frame']);
  assert.equal((await cutouts(root, 'card', ['assets/p1.mp4'], { estimate: true, quality: 'video', pick: modal, matte })).estimate_s, 3);
  assert.equal(best.warning, undefined, 'a short call has no warning');
  writeFileSync(join(root, 'cutout-times.json'), JSON.stringify([{ quality: 'best', frames: 25, seconds: 1501 }]));
  const long = await cutouts(root, 'card', ['assets/p1.mp4', 'assets/p2.mp4'], { estimate: true, pick: modal, matte });
  assert.equal(long.estimate_s, 3002);
  assert.match(long.warning, /^About 50 minutes in one call[\s\S]*stop waiting[\s\S]*tool_timeout_sec[\s\S]*split the clips over more calls/);
  assert.equal(ran, 0, 'an estimate runs nothing');
});

test('the tool takes clip or clips, and estimate', { skip }, async () => {
  const root = two('tool'), tool = tools({ root: () => root }).find(t => t.name === 'hyperframes_cutout');
  assert.equal((await tool.direct({ name: 'card', clips: ['assets/p1.mp4', 'assets/p2.mp4'], estimate: true })).estimate_s, 80);
  await assert.rejects(tool.direct({ name: 'card', clip: 'assets/p1.mp4', clips: ['assets/p2.mp4'] }), /clip or clips, not both/);
  await assert.rejects(tool.direct({ name: 'card' }), /clip or clips/);
  assert.equal(tool.inputSchema.properties.clips.maxItems, 8);
});
