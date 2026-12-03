// Adjacent full-screen overlays must not leave a talking-head hole. Run with
// node tests/insert-gaps.test.cjs.
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const IG = require('../kit/insert-gaps.cjs');
const FC = require('../kit/flash_check.cjs');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok ' + name); }
  catch (e) { process.exitCode = 1; console.error('FAIL ' + name + ': ' + (e.stack || e)); }
}

test('off-grid times that butt in the plan overlap by a frame on the 24 fps grid', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 1.62, dur: 0.9, in: 1.62, place: 'full' },
    { file: 'a.mp4', at: 2.52, dur: 0.72, in: 2.52, place: 'full' }
  ]);
  const end0 = +out[0].at + +out[0].dur, start1 = +out[1].at;
  assert.ok(end0 > start1 + 1e-9, `expected overlap, end0=${end0} start1=${start1}`);
  assert.equal(IG.frameOf(end0) - IG.frameOf(start1), 1);
});

test('a 2-frame hole between a full clip and a split is closed', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 10.21, dur: 1.59, place: 'full' },
    { file: 'b.mp4', at: 11.8, dur: 1.914, place: 'top' }
  ]);
  const end0 = +out[0].at + +out[0].dur;
  assert.ok(end0 > +out[1].at + 1e-9);
});

test('keepGap leaves a planned hole', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 0, dur: 1, place: 'full' },
    { file: 'b.mp4', at: 1.12, dur: 1, place: 'full', keepGap: true }
  ]);
  const end0 = +out[0].at + +out[0].dur;
  assert.ok(end0 <= +out[1].at + 1e-9, 'keepGap should not extend the first clip');
});

test('a half-second gap is left alone', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 0, dur: 1, place: 'full' },
    { file: 'b.mp4', at: 1.5, dur: 1, place: 'full' }
  ]);
  const end0 = +out[0].at + +out[0].dur;
  assert.ok(+out[1].at - end0 > 0.4);
});

test('a pip insert is not treated as covering', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 0, dur: 1, place: 'full' },
    { file: 'b.mp4', at: 1.08, dur: 1, place: 'pip' }
  ]);
  const end0 = +out[0].at + +out[0].dur;
  assert.ok(Math.abs(end0 - 1) < 1e-9 || end0 <= 1 + 1 / 24 + 1e-9);
  // the full clip must not be extended to cover the pip
  assert.ok(end0 < +out[1].at + 1 / 24);
});

test('flash_check flags a 1-frame dip that recovers and ignores a hard cut', () => {
  const dip = Array.from({ length: 24 }, (_, i) => ({ t: i / 24, y: i === 10 ? 90 : 200 }));
  const dips = FC.spikesOf(dip);
  assert.equal(dips.length, 1);
  assert.equal(dips[0].width, 1);
  assert.ok(Math.abs(dips[0].t - 10 / 24) < 1e-6);

  const cut = Array.from({ length: 24 }, (_, i) => ({ t: i / 24, y: i >= 10 ? 90 : 200 }));
  assert.equal(FC.spikesOf(cut).length, 0);

  const two = Array.from({ length: 24 }, (_, i) => ({ t: i / 24, y: (i === 10 || i === 11) ? 95 : 210 }));
  assert.equal(FC.spikesOf(two).length, 1);
  assert.equal(FC.spikesOf(two)[0].width, 2);
});

test('two adjacent full-screen clips assemble with no talking-head gap frames', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'th-flash-'));
  const ff = (args) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'ffmpeg failed').trim());
  };
  try {
    ff(['-f', 'lavfi', '-i', 'color=c=0x2a2a2a:s=1080x1920:r=24:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'head.mp4')]);
    ff(['-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:r=24:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'card.mp4')]);
    fs.writeFileSync(path.join(dir, 'cut.json'), JSON.stringify({
      segs: [{ file: 'head.mp4', in: 0, out: 3, fadeIn: 0, zoom: 1, punchX: 0.5, punchY: 0.5 }],
      tail: 0, punch: false, beatSync: false, vignette: false,
      inserts: [
        { file: 'card.mp4', at: 0.5, dur: 1.02, in: 0, place: 'full' },
        { file: 'card.mp4', at: 1.52, dur: 0.8, in: 0, place: 'full' }
      ]
    }));
    execFileSync(process.execPath, [path.join(__dirname, '..', 'kit', 'assemble.cjs'), 'out.mp4'], {
      cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1' }, stdio: 'pipe'
    });
    const out = path.join(dir, 'out.mp4');
    assert.ok(fs.existsSync(out), 'assembler wrote out.mp4');
    const r = FC.check(out);
    const around = r.spikes.filter(s => s.t >= 0.4 && s.t <= 2.4);
    assert.equal(around.length, 0, 'spikes at join: ' + FC.report({ ...r, spikes: around, ok: !around.length }));

    // every frame from 0.50s through 2.28s should stay bright (the white cards), not the dark speaker
    const series = FC.measure(out);
    const mid = series.filter(f => f.t >= 0.5 - 1e-6 && f.t <= 2.28 + 1e-6);
    assert.ok(mid.length >= 40, 'expected frames across the two cards, got ' + mid.length);
    const dark = mid.filter(f => f.y < 140);
    assert.equal(dark.length, 0, 'dark gap frames at ' + dark.map(f => f.t.toFixed(3) + 's Y=' + f.y.toFixed(1)).join(', '));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

if (passed && !process.exitCode) console.log(passed + ' ok');
