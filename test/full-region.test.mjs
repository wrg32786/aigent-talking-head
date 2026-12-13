// A wide clip on a full spot came in as its middle, with no way to pick the part (take 2, 12-12). fill_slot region
// [x0, y0, x1, y1] (shares of the clip) is kept on the slot and the insert, and kit/assemble.cjs fills the frame from inside it.
// Run: node --test test/full-region.test.mjs (needs ffmpeg; skips without it, and kit/smoke.mjs runs it where ffmpeg is)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FF = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

test('a full spot shows the part of a wide clip its region names, edge to edge', { skip: !FF && 'no ffmpeg on this machine' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'th-region-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    const tone = ['-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:a', 'aac'];
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=540x960:r=24:d=2', ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'head.mp4')]);
    // a 16:9 clip: the left half red, the right half blue. Its middle, cropped to 9:16, is half of each
    ff(['-f', 'lavfi', '-i', 'color=c=blue:s=640x360:r=24:d=2', '-vf', 'drawbox=x=0:y=0:w=320:h=360:color=red:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'wide.mp4')]);
    const edges = region => {
      writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 2 }], inserts: [{ file: 'wide.mp4', at: 0.5, dur: 1, place: 'full', ...(region ? { region } : {}) }], tail: 0, punch: false, beatSync: false, vignette: false }));
      execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
      // the left and right edge of the frame at 1 s, in the middle of the insert: which colour is there
      return [20, 1048].map(x => { const px = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'out.mp4'), '-vf', `select=eq(n\\,24),crop=12:400:${x}:760,format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
        let r = 0, b = 0; for (let i = 0; i < px.length; i += 3) { r += px[i]; b += px[i + 2]; } return r > 2 * b ? 'red' : b > 2 * r ? 'blue' : 'mixed'; });
    };
    assert.deepEqual(edges(null), ['red', 'blue'], 'with no region the frame is the middle: half of each');
    assert.deepEqual(edges([0, 0, 0.5, 1]), ['red', 'red'], 'the left half, edge to edge');
    assert.deepEqual(edges([0.5, 0, 1, 1]), ['blue', 'blue'], 'the right half, edge to edge');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fill_slot sends region and says what it does on a full spot; the slot API keeps it', () => {
  const src = f => readFileSync(join(ROOT, f), 'utf8');
  const mcp = src('kit/mcp.mjs'), api = src('kit/studio/broll-api.mjs'), lane = src('kit/studio/lane.mjs');
  assert.match(mcp, /region: a\.region, clear: a\.clear/); assert.match(mcp, /region: \{ type: 'array'.{0,80}description: 'the part of a video shown on a full spot/);
  assert.match(api, /const rg = o\.region \?\? \(prev\.clip === clipId \? prev\.region : null\)/); assert.match(lane, /\.\.\.\(sl\.region \? \{ region: sl\.region \} : \{\}\)/);
});
