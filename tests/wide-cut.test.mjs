// A video cut in HyperFrames: the agent names its parts (hyperframes_cut), and the storyboard draws each card from the newest
// render of the part playing then, in the cut's own frame (Will, 12-17 15:58 PT: "The studio storyboard did not show me at all what
// the 16:9 cut did"). Two tiny renders stand in, one red and one blue, so a picture says which part it came from.
// Run: node --test tests/wide-cut.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as WC from '../kit/studio/wide-cut.mjs';

const FF = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'wide-cut-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// a job with two 320x180 compositions (2 s and 1.5 s) and, unless told otherwise, a render of each: red, then blue
function job(name, { renders = true, frame2 = [320, 180] } = {}) {
  const jd = join(dir, name), hf = join(jd, 'assets', 'hyperframes'); mkdirSync(join(hf, 'renders'), { recursive: true }); mkdirSync(join(jd, 'build'), { recursive: true });
  for (const [c, s, [w, h]] of [['p1', 2, [320, 180]], ['p2', 1.5, frame2]]) {
    mkdirSync(join(hf, c), { recursive: true });
    writeFileSync(join(hf, c, 'index.html'), `<div id="root" data-composition-id="${c}" data-start="0" data-duration="${s}" data-width="${w}" data-height="${h}"><div class="clip" data-start="0" data-duration="9"></div></div>`);
  }
  if (renders) for (const [c, colour, s] of [['p1', 'red', 2], ['p2', 'blue', 1.5]]) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=320x180:r=10:d=${s}`, '-pix_fmt', 'yuv420p', join(hf, 'renders', `${c}-a1b2c3d4.mp4`)]);
    const old = Date.now() / 1000 + 60; utimesSync(join(hf, 'renders', `${c}-a1b2c3d4.mp4`), old, old); // rendered after the composition was written
  }
  return { jd, hf, build: join(jd, 'build') };
}
const cutOf = (hf, parts) => writeFileSync(join(hf, 'cut.json'), JSON.stringify({ parts }));
// the middle pixel of a jpg, read by ffmpeg as raw RGB
const middle = (f) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'crop=2:2:iw/2:ih/2', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return [b[0], b[1], b[2]]; };
const size = (f) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

test('the parts: in order, one frame, compositions that exist; each second of the video maps to its part', { skip: !FF && 'no ffmpeg' }, () => {
  const { hf } = job('parts');
  const parts = WC.check(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.deepEqual(parts.map((p) => [p.composition, p.at, p.end, p.w, p.h]), [['p1', 0, 2, 320, 180], ['p2', 2, 3.5, 320, 180]]);
  assert.throws(() => WC.check(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 1 }]), /before the part before it ends/);
  assert.throws(() => WC.check(hf, [{ composition: 'nope', at: 0 }]), /No HyperFrames composition called "nope"/);
  assert.throws(() => WC.check(hf, [{ composition: '../p1', at: 0 }]), /not a composition name/);
  assert.throws(() => WC.check(job('frames', { renders: false, frame2: [180, 320] }).hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]), /the cut is 320x180/);
  cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const cut = WC.read(join(hf, '..', '..'));
  assert.deepEqual([cut.w, cut.h, cut.parts.map((p) => [p.render && p.render.endsWith(`${p.composition}-a1b2c3d4.mp4`), p.stale])], [320, 180, [[true, false], [true, false]]]);
  assert.deepEqual([0, 1.99, 2, 3.4, 3.5].map((t) => WC.partAt(cut, t) && [WC.partAt(cut, t).part.composition, WC.partAt(cut, t).t]), [['p1', 0], ['p1', 1.99], ['p2', 0], ['p2', 1.4], null]);
  writeFileSync(join(hf, 'p2', 'index.html'), readFileSync(join(hf, 'p2', 'index.html'), 'utf8')); const later = Date.now() / 1000 + 120; utimesSync(join(hf, 'p2', 'index.html'), later, later);
  assert.deepEqual(WC.read(join(hf, '..', '..')).parts.map((p) => p.stale), [false, true], 'a part written after its render is stale');
  assert.equal(WC.read(job('none', { renders: false }).jd), null, 'no cut.json: no wide cut');
});

test('the board draws each card from the render playing then, half the cut\'s frame, and says when a part is newer than its render', { skip: !FF && 'no ffmpeg' }, async () => {
  const BP = await import('../kit/studio/board-preview.mjs');
  const { hf, build } = job('board'), before = BP.sigOf(build);
  cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.notEqual(BP.sigOf(build), before, 'the cut and its renders are in the board\'s signature');
  const cards = [{ n: 1, start: 0, end: 1 }, { n: 2, start: 1, end: 3.2 }, { n: 3, start: 3.2, end: 4.4 }];
  assert.equal(BP.makeWide(build, cards), true);
  const pv = JSON.parse(readFileSync(join(build, 'storyboard', 'previews.json'), 'utf8')), red = ([r, g, b]) => r > 200 && g < 60 && b < 60, blue = ([r, g, b]) => b > 200 && r < 60 && g < 60;
  assert.equal(pv.sig, BP.sigOf(build)); assert.deepEqual(pv.wide.frame, [320, 180]);
  const at = (n, k) => pv.shots.find((s) => s.n === n && s.k === k);
  for (const s of pv.shots) { assert.ok(existsSync(s.file), s.file); assert.equal(size(s.file), '160,90'); }
  assert.ok(red(middle(at(1, 0).file)) && red(middle(at(1, 1).file)), 'card 1 is in p1');
  assert.ok(red(middle(at(2, 0).file)) && blue(middle(at(2, 1).file)), 'card 2 starts in p1 and is in p2 by its middle');
  assert.ok(blue(middle(at(3, 1).file)) && at(3, 1).part === 'p2', 'past the cut\'s end, the last part\'s last frame');
  assert.equal(pv.notes, undefined);
  const later = Date.now() / 1000 + 120; utimesSync(join(hf, 'p1', 'index.html'), later, later);
  assert.equal(BP.makeWide(build, cards), true);
  assert.deepEqual(JSON.parse(readFileSync(join(build, 'storyboard', 'previews.json'), 'utf8')).notes, ['p1 changed after its last render: its pictures here are that render.']);
  const bare = job('bare', { renders: false }); cutOf(bare.hf, [{ composition: 'p1', at: 0 }]);
  assert.equal(BP.makeWide(bare.build, cards), false, 'a part with no render yet: the draft\'s own pictures');
});

test('hyperframes_cut saves the parts and refuses a wrong one; no parts goes back to the draft\'s pictures', { skip: !FF && 'no ffmpeg' }, async () => {
  const { tools } = await import('../kit/hyperframes/tools.mjs');
  const { hf } = job('tool'), cut = tools({ root: () => hf }).find((t) => t.name === 'hyperframes_cut');
  assert.equal(cut.inputSchema.additionalProperties, false);
  const r = await cut.direct({ parts: [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }] });
  assert.deepEqual(r.frame, [320, 180]);
  assert.deepEqual(JSON.parse(readFileSync(join(hf, 'cut.json'), 'utf8')), { parts: [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }] });
  await assert.rejects(cut.direct({ parts: [{ composition: 'p2', at: 0 }, { composition: 'p1', at: 1 }] }), /before the part before it ends/);
  await cut.direct({ parts: [] }); assert.equal(existsSync(join(hf, 'cut.json')), false);
});
