// Render makes the reel from a video's HyperFrames cut (found while making a real ad, 12-19: Render's reel-v1 left out every
// HyperFrames graphic while the board showed the cut, so a learner downloading it would ship the bare draft). Tiny real renders
// stand in for the parts: red, then blue, each with a tone, so a joined reel says which part each second came from.
// Run: node --test test/cut-reel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as CR from '../kit/studio/cut-reel.mjs';

const FF = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'cut-reel-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// a job with two 320x180 compositions (2 s and 1.5 s) and a render of each unless told otherwise
function job(name, { renders = ['p1', 'p2'], rate2 = 10 } = {}) {
  const jd = join(dir, name), hf = join(jd, 'assets', 'hyperframes'); mkdirSync(join(hf, 'renders'), { recursive: true });
  for (const [c, s] of [['p1', 2], ['p2', 1.5]]) {
    mkdirSync(join(hf, c), { recursive: true });
    writeFileSync(join(hf, c, 'index.html'), `<div id="root" data-composition-id="${c}" data-start="0" data-duration="${s}" data-width="320" data-height="180"></div>`);
  }
  for (const [c, colour, s, r] of [['p1', 'red', 2, 10], ['p2', 'blue', 1.5, rate2]].filter(([c]) => renders.includes(c))) {
    const f = join(hf, 'renders', `${c}-a1b2c3d4.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=320x180:r=${r}:d=${s}`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${s}`,
      '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', f]);
    const later = Date.now() / 1000 + 60; utimesSync(f, later, later); // rendered after the composition was written
  }
  return { jd, hf };
}
const cutOf = (hf, parts) => writeFileSync(join(hf, 'cut.json'), JSON.stringify({ parts }));
const seconds = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
const colourAt = (f, t) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-vf', 'crop=2:2:iw/2:ih/2', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return b[0] > 150 && b[2] < 100 ? 'red' : b[2] > 150 && b[0] < 100 ? 'blue' : `rgb(${b[0]},${b[1]},${b[2]})`; };

test('no HyperFrames cut: Render renders the draft as before', () => {
  const jd = join(dir, 'plain'); mkdirSync(jd, { recursive: true });
  assert.equal(CR.plan(jd), null);
});

test('a cut whose parts all have a fresh render: Render makes the reel from it and says so', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('ready'); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const p = CR.plan(jd);
  assert.equal(p.refuse, undefined);
  assert.deepEqual(p.parts.map((x) => x.composition), ['p1', 'p2']);
  assert.match(p.note, /HyperFrames cut \(p1, p2\)/);
});

test('Render refuses a cut it cannot make: a part with no render, a part changed after its render, a gap', { skip: !FF && 'no ffmpeg' }, () => {
  const a = job('unrendered', { renders: ['p1'] }); cutOf(a.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.match(CR.plan(a.jd).refuse, /p2 has no render.*render p2 with hyperframes_render first/);
  const b = job('stale'); cutOf(b.hf, [{ composition: 'p1', at: 0 }]);
  const later = Date.now() / 1000 + 120; utimesSync(join(b.hf, 'p1', 'index.html'), later, later);
  assert.match(CR.plan(b.jd).refuse, /p1 changed after its last render/);
  const c = job('gap'); cutOf(c.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 3 }]);
  assert.match(CR.plan(c.jd).refuse, /no part from 2 to 3 s/);
  const d = job('late'); cutOf(d.hf, [{ composition: 'p1', at: 1 }]);
  assert.match(CR.plan(d.jd).refuse, /no part from 0 to 1 s/);
  assert.throws(() => CR.make(a.jd), /p2 has no render/);
  // parts that overlap are no cut at all (wide-cut.check refuses them, and the board shows the draft), so the reel never plays a second twice
  const e = job('overlap'); cutOf(e.hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 1 }]);
  assert.equal(CR.plan(e.jd), null);
});

test('the steps: the cut reel and the judge; the draft reel, its effects and the plan refix do not run', () => {
  const draft = [['kit/studio/broll-run.mjs', []], ['kit/reel.cjs', []], ['kit/fx.cjs', []], ['kit/spoken-fx.cjs', []], ['kit/studio/judge.mjs', ['--name', 'j', '--on', 'render']], ['kit/plan-fidelity/refix.mjs', []]];
  assert.deepEqual(CR.steps('j', draft), [['kit/studio/cut-reel.mjs', ['--name', 'j']], ['kit/studio/judge.mjs', ['--name', 'j', '--on', 'render']]]);
});

test('one part: the reel is its render, byte for byte, as the next reel-vN', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('one'); cutOf(hf, [{ composition: 'p1', at: 0 }]);
  writeFileSync(join(jd, 'reel-v1.mp4'), 'an earlier render');
  const out = CR.make(jd);
  assert.equal(out, join(jd, 'reel-v2.mp4'));
  assert.ok(readFileSync(out).equals(readFileSync(join(hf, 'renders', 'p1-a1b2c3d4.mp4'))));
});

test('two parts: joined in order without encoding again, picture and sound', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('two'); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  const out = CR.make(jd);
  assert.ok(Math.abs(seconds(out) - 3.5) < 0.15, `3.5 s, got ${seconds(out)}`);
  assert.equal(colourAt(out, 1), 'red');
  assert.equal(colourAt(out, 2.8), 'blue');
  assert.match(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out], { encoding: 'utf8' }), /audio/);
  assert.ok(!existsSync(join(jd, 'reel-v2.mp4')));
});

test('two parts encoded differently: refused, never a broken join', { skip: !FF && 'no ffmpeg' }, () => {
  const { jd, hf } = job('mismatch', { rate2: 25 }); cutOf(hf, [{ composition: 'p1', at: 0 }, { composition: 'p2', at: 2 }]);
  assert.throws(() => CR.make(jd), /p2's render is not encoded like p1's/);
  assert.ok(!existsSync(join(jd, 'reel-v1.mp4')));
});
