// A music bed can start late in the reel (fleet 52): to land the track's first drum hit on a story cut, bedStart below 0 starts the track
// that many seconds into the reel (Will patched assemble.cjs with adelay). The beat grid moves by the same lead, or beat sync is off by it.
// kit/beats.cjs bedTrim() and shiftGrid(); kit/assemble.cjs and the beat grid use them. No Chrome.
// Run: node tests/bed-start.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), B = require('../kit/beats.cjs');
const d = mkdtempSync(join(tmpdir(), 'bed-start-')); let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  t('a start below 0 is a lead: the track is read from its start and comes in that late; 0 and later starts are as before', () => {
    assert.deepStrictEqual(B.bedTrim(-1.5, 20), { from: 0, to: 18.7, lead: 1.5 });
    assert.deepStrictEqual(B.bedTrim(0, 20), { from: 0, to: 20.2, lead: 0 }); assert.deepStrictEqual(B.bedTrim(3, 20), { from: 3, to: 23.2, lead: 0 }); assert.deepStrictEqual(B.bedTrim(undefined, 5), { from: 0, to: 5.2, lead: 0 });
  });
  t('the beat grid of a late bed moves by its lead, so beat sync lands on the beats you hear', () => {
    const g = { tempo_bpm: 120, beats: [0, 0.5, 1], onsets: [0.01], downbeats: [0], drops: [{ time: 0.8, intensity: 0.9 }], energy_curve: { hop_seconds: 0.5, values: [0.2, 0.4] } };
    const s = B.shiftGrid(g, 1.5); assert.deepStrictEqual([s.beats, s.onsets, s.downbeats, s.drops[0].time, s.energy_curve.values, s.lead], [[1.5, 2, 2.5], [1.51], [1.5], 2.3, [0, 0, 0, 0.2, 0.4], 1.5]);
    assert.strictEqual(B.shiftGrid(g, 0), g, 'no lead: the same grid'); assert.deepStrictEqual(B.shiftGrid({ ...g, downbeats: null }, 1).downbeats, null);
  });
  t('drawn by kit/assemble.cjs: a bed with bedStart -1 is heard 1 s into the reel', () => {
    const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: d });
    ff('-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', 'src.mov');
    ff('-f', 'lavfi', '-i', 'color=c=0x202020:s=1080x1920:r=24:d=3.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'base.mp4');
    ff('-f', 'lavfi', '-i', 'sine=f=440:sample_rate=48000:d=4', '-c:a', 'pcm_s16le', 'bed.wav'); // a tone from the track's first sample
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'src.mov', in: 0, out: 3 }], tail: 0.3, glitch: false, grade: false, vignette: false, punch: false, bed: join(d, 'bed.wav'), bedStart: -1, bedVol: 1, bedNoFade: true }));
    const env = { ...process.env, BASE: 'base.mp4', NOSFX: '1', STUDIO_CLOUD: 'off' };
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: d, env, stdio: 'pipe' });
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', join(d, 'out.mp4'), '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 }), at = i => Math.abs(pcm.readInt16LE(i * 2));
    const first = [...Array(pcm.length / 2).keys()].find(i => at(i) > 300) / 8000; assert.ok(Math.abs(first - 1) < 0.06, `the bed is first heard at ${first.toFixed(3)} s`);
  });
  console.log(`\n${n} bed start tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
