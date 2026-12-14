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

test('two full clips that butt in the plan overlap by one frame, so no talking-head frame shows between them', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 1.62, dur: 0.9, in: 1.62, place: 'full' },
    { file: 'a.mp4', at: 2.52, dur: 0.72, in: 2.52, place: 'full' }
  ]);
  const end0 = +out[0].at + +out[0].dur, start1 = +out[1].at;
  assert.equal(IG.frameOf(end0), IG.frameOf(start1) + 1);
  assert.equal(+out[0].in, 1.62); // source in-points stay as written
});

test('one clip on two adjacent beats (8.53 s for 0.85, then 9.38 s for 0.63) overlaps by one frame', () => {
  const out = IG.snapInserts([{ file: 'drain.mp4', at: 8.53, dur: 0.85, place: 'full' }, { file: 'drain.mp4', at: 9.38, dur: 0.63, in: 0.85, place: 'full' }]);
  assert.equal(IG.frameOf(+out[0].at + +out[0].dur), IG.frameOf(+out[1].at) + 1, 'the first one runs one frame under the second');
});

test('the enable window covers each insert\'s frames and not the first frame of the next', () => {
  const a = IG.enableWindow(1.625, 0.875), b = IG.enableWindow(2.5, 0.75);
  const inOn = (on, t) => { const m = /between\(t,(-?[0-9.]+),(-?[0-9.]+)\)/.exec(on); return t >= +m[1] && t <= +m[2]; };
  assert.ok(inOn(a, 1.625) && inOn(a, 2.5 - 1 / 24));
  assert.ok(!inOn(a, 2.5) && inOn(b, 2.5));
});

test('a 2-frame hole between a full clip and a split is closed with no overlap', () => {
  const out = IG.snapInserts([
    { file: 'a.mp4', at: 10.21, dur: 1.59, place: 'full' },
    { file: 'b.mp4', at: 11.8, dur: 1.914, place: 'top' }
  ]);
  const end0 = +out[0].at + +out[0].dur;
  assert.equal(IG.frameOf(end0), IG.frameOf(+out[1].at));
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

  const speaker = Array.from({ length: 24 }, (_, i) => ({ t: i / 24, y: i === 10 ? 100 : 40 }));
  assert.equal(FC.spikesOf(speaker).length, 1, 'a lit speaker between dark cards');

  const pale = Array.from({ length: 24 }, (_, i) => ({ t: i / 24, y: (i >= 10 && i <= 12) ? 160 : 96 }));
  assert.equal(FC.spikesOf(pale).length, 0, 'a pale split panel is not a talking-head flash');

  const mid = FC.check('painted', { series: dip, inserts: [{ at: 10 / 24, dur: 0.5 }] });
  assert.equal(mid.ok, false);
  const far = FC.check('painted', { series: dip, inserts: [{ at: 0, dur: 0.2 }] });
  assert.equal(far.ok, true);
  assert.equal(far.notes.length, 1);
});

test('two adjacent full-screen clips assemble with no talking-head gap frames', () => {
  // the check CI job has no ffmpeg; smoke installs it and runs this file again
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) {
    console.log('skip two adjacent full-screen clips assemble (no ffmpeg)');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'th-flash-'));
  const ff = (args) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error((r.stderr || r.stdout || ('ffmpeg exit ' + r.status)).trim());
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

test('a closed hole holds the earlier clip\'s last planned frame, never plays on into its source (take 3A frame 361: a baked slide-out showed)', () => {
  const out = IG.snapInserts([{ file: 'a.mp4', at: 0.5, dur: 0.8, in: 0.25, place: 'top' }, { file: 'b.mp4', at: 1.5, dur: 0.6, place: 'top' }]);
  assert.equal(IG.frameOf(+out[0].at + +out[0].dur), IG.frameOf(1.5), 'the hole is closed');
  assert.equal(IG.frameOf(+out[0].playTo), IG.frameOf(0.25 + 0.8), 'the source still ends where it was planned');
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) { console.log('skip the held-frame render (no ffmpeg)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'th-hold-'));
  const ff = (args) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' }); if (r.status !== 0) throw new Error((r.stderr || r.stdout || ('ffmpeg exit ' + r.status)).trim()); };
  try {
    ff(['-f', 'lavfi', '-i', 'color=c=0x2a2a2a:s=1080x1920:r=24:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'head.mp4')]);
    // white for its planned 0.8 s, then black: what plays past the planned end shows as a dark frame
    ff(['-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:r=30:d=3', '-vf', "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='gte(t,0.8)'", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'outro.mp4')]);
    ff(['-f', 'lavfi', '-i', 'color=c=white:s=1080x1920:r=24:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'card.mp4')]);
    fs.writeFileSync(path.join(dir, 'cut.json'), JSON.stringify({
      segs: [{ file: 'head.mp4', in: 0, out: 3, fadeIn: 0, zoom: 1, punchX: 0.5, punchY: 0.5 }], tail: 0, punch: false, beatSync: false, vignette: false,
      inserts: [{ file: 'outro.mp4', at: 0.5, dur: 0.8, in: 0, place: 'full' }, { file: 'card.mp4', at: 1.5, dur: 0.6, in: 0, place: 'full' }]
    }));
    execFileSync(process.execPath, [path.join(__dirname, '..', 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
    const mid = FC.measure(path.join(dir, 'out.mp4')).filter(f => f.t >= 0.5 - 1e-6 && f.t <= 2.08 + 1e-6);
    assert.ok(mid.length >= 36, 'expected frames across both clips, got ' + mid.length);
    const dark = mid.filter(f => f.y < 140);
    assert.equal(dark.length, 0, 'the source played past its planned end at ' + dark.map(f => f.t.toFixed(3) + 's Y=' + f.y.toFixed(1)).join(', '));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

if (passed && !process.exitCode) console.log(passed + ' ok');
