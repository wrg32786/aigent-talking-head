// A HyperFrames render lists its one-frame shots. In the $9 VSL a B-roll insert ended at 28.88 over a base cut at 28.895 (25 fps), so one frame
// of the outgoing presenter showed between the B-roll and the next shot, three times in the joined cut. Studio cannot see which edges are meant
// to meet, so it reads the render: two cuts one frame apart. Needs ffmpeg; no HyperFrames, no network. Run: node --test test/hyperframes-one-frame-shots.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clipEdges, oneFrameShots, render } from '../kit/hyperframes/engine.mjs';

const skip = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'this needs ffmpeg';
const dir = mkdtempSync(join(tmpdir(), 'one-frame-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// red for a second, then the middle color for `mid` frames, then green for a second, at 25 fps
function clip(name, mid) {
  const file = join(dir, name + '.mp4'), c = (color, d) => `color=${color}:s=320x180:r=25:d=${d}`;
  const parts = mid ? [c('red', 1), c('blue', mid / 25), c('green', 1)] : [c('red', 1), c('green', 1)];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', parts.map((p, i) => `${p}[v${i}]`).join(';') + ';' + parts.map((_, i) => `[v${i}]`).join('') + `concat=n=${parts.length}:v=1:a=0,format=yuv420p`, '-c:v', 'libx264', '-preset', 'ultrafast', '-r', '25', file]);
  return file;
}

test('a shot one frame long between two cuts is listed, with its frame and time', { skip }, async () => {
  assert.deepEqual(await oneFrameShots(clip('flash', 1)), [{ frame: 25, at: 1 }]);
});

test('with the composition\'s edges, only a one-frame shot on an edge counts', { skip }, async () => {
  const f = clip('edges', 1);
  assert.deepEqual(await oneFrameShots(f, [1]), [{ frame: 25, at: 1 }], 'an edge on the flash frame');
  assert.deepEqual(await oneFrameShots(f, [1.02]), [{ frame: 25, at: 1 }], 'an edge that lands on the frame after it');
  assert.deepEqual(await oneFrameShots(f, [0, 0.4, 2.04]), [], 'no edge there: a wipe or a title leaving, not a flash');
});

test('a sub-composition\'s clip edges count, moved by where it is mounted; a file outside the composition is not read', () => {
  const comp = join(dir, 'subs'); mkdirSync(join(comp, 'compositions'), { recursive: true });
  writeFileSync(join(comp, 'compositions', 'part.html'), '<template><div class="clip" data-start="0.2" data-duration="0.3"></div></template>');
  writeFileSync(join(dir, 'outside.html'), '<div class="clip" data-start="9" data-duration="1"></div>');
  const html = '<div data-start="0" data-duration="2"><div data-composition-src="compositions/part.html" data-start="0.5" data-duration="1"></div><div data-composition-src="../outside.html" data-start="0" data-duration="1"></div></div>';
  const edges = clipEdges(comp, html).map(t => +t.toFixed(3)).sort((a, b) => a - b);
  assert.deepEqual(edges, [0, 0, 0.5, 0.7, 1, 1, 1.5, 2], 'the part\'s clip at 0.2 to 0.5 lands at 0.7 to 1; nothing from outside.html (9, 10)');
  const odd = '<div data-composition-src="compositions" data-start="0.5"></div><div data-composition-src="compositions/gone.html" data-start="1"></div>';
  assert.deepEqual(clipEdges(comp, odd), [0.5, 1], 'a folder or a missing file adds no edges and throws nothing');
});

test('a two-frame shot and a plain cut are not', { skip }, async () => {
  assert.deepEqual(await oneFrameShots(clip('two', 2)), []);
  assert.deepEqual(await oneFrameShots(clip('plain', 0)), []);
});

test('a file it cannot read gives null, not a throw', async () => {
  const f = join(dir, 'not-video.mp4'); writeFileSync(f, 'not a video');
  assert.equal(await oneFrameShots(f), null);
});

test('render hands the agent the one-frame shots and what to do; a see-through render is not read', { skip }, async () => {
  const root = join(dir, 'root'), flash = clip('render-flash', 1);
  const page = (name, insert) => { mkdirSync(join(root, name), { recursive: true }); writeFileSync(join(root, name, 'index.html'), `<div id="root" data-composition-id="${name}" data-start="0" data-duration="2.04" data-width="320" data-height="180"><video class="clip" data-duration="0.6" data-start="${insert}" src="assets/b.mp4"></video></div>`); };
  page('card', 0.4); page('edge', 1.2); // an insert from 0.4 to 1 ends on the flash frame; one from 1.2 to 1.8 is nowhere near it
  const send = async (stage, choice, src, dst) => copyFileSync(flash, dst), pick = () => ({ name: 'modal' });
  const mp4 = await render(root, 'card', { format: 'mp4' }, { send, pick });
  assert.deepEqual(mp4.oneFrameShots, [{ frame: 25, at: 1 }]);
  assert.match(mp4.warning, /One-frame shot at 1 s \(frame 25\)[\s\S]*ceil\(t x fps\) \/ fps/);
  assert.equal((await render(root, 'edge', { format: 'mp4' }, { send, pick })).oneFrameShots, undefined, 'the edges come from the composition');
  const webm = await render(root, 'card', { format: 'webm' }, { send, pick });
  assert.equal(webm.oneFrameShots, undefined);
});
