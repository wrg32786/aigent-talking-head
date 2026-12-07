// Lip sync in the clip cutter (fleet 47). kit/clip.py cut each clip with a seek and fps=24, so a clip's first frame could sit at
// 0.041 s while its sound starts at 0, and kit/assemble.cjs (setpts=PTS-STARTPTS) then played the picture that much early. A
// take with a white flash and a click at one instant (30 and 29.97 fps, so the 24 fps grid falls between its frames) is cut
// the way clip.py cuts it (kit/clip_cut.py), from starts off the grid, and read the way assemble.cjs reads a clip (frame n at
// n/24, the sound from its first sample): the flash and the click agree within half a frame, and both streams start at 0. The
// level is one gain for the whole take, so a quiet line stays quieter than a loud one.
// Run: node tests/clip-sync.test.mjs   (needs ffmpeg and Python)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const PY = process.env.PYTHON || [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || 'python3';
const d = mkdtempSync(join(tmpdir(), 'clip-sync-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 28 });
// kit/clip_cut.py, as clip.py calls it
const py = code => JSON.parse(execFileSync(PY, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(KIT)}); import clip_cut as C\nprint(json.dumps(${code}))`], { encoding: 'utf8' }));
const cut = (src, s, len, out, gain) => { const [cmd, ...args] = py(`C.command(${JSON.stringify(src)}, ${s}, ${len}, "format=yuv420p", ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18"], ${JSON.stringify(out)}${gain == null ? '' : ', ' + gain})`); execFileSync(cmd, args); return out; };
const pcm = f => { const b = ff('-i', f, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'); return new Int16Array(b.buffer, b.byteOffset, b.length >> 1); };
const starts = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,start_time', '-of', 'json', f], { encoding: 'utf8' })).streams.map(s => [s.codec_type, +s.start_time]);
// as assemble.cjs plays a clip: the picture from its first frame on (frame n at n/24), the sound from its first sample
function flashAndClick(f) {
  const v = ff('-i', f, '-map', '0:v', '-vf', 'setpts=PTS-STARTPTS,scale=16:12,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'), frames = [];
  for (let i = 0; i + 192 <= v.length; i += 192) frames.push(v.subarray(i, i + 192).reduce((a, x) => a + x, 0) / 192);
  const x = pcm(f), jump = Array.from(x, (s, i) => (i ? Math.abs(s - x[i - 1]) : 0)), top = Math.max(...jump); // a click is a sudden jump, the tone under it is not
  return { flash: frames.findIndex(m => m > 128) / 24, click: jump.findIndex(j => j > top / 2) / 48000, frames: frames.length };
}
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  t('a clip cut off the 24 fps grid keeps its picture and its sound together, from the first frame', () => {
    for (const rate of ['30', '30000/1001']) {
      const src = join(d, `take-${rate.replace('/', '_')}.mp4`), at = `106/(${rate})`; // the flash and the click on frame 106 of the take
      ff('-f', 'lavfi', '-i', `color=black:s=160x120:r=${rate}:d=7,format=yuv420p,drawbox=c=white:t=fill:enable='between(n,106,108)'`,
        '-f', 'lavfi', '-i', `aevalsrc='0.05*sin(2*PI*220*t)+0.9*between(t,${at},${at}+0.001)':s=48000:d=7`, '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', src);
      for (const s of [2.9123, 2.9369, 2.9738, 3.0107]) { // the starts where the old cut was 38 to 59 ms off
        const out = cut(src, s, 2, join(d, `c-${rate.replace('/', '_')}-${s}.mp4`)), m = flashAndClick(out), off = (m.flash - m.click) * 1000;
        assert.ok(Math.abs(off) <= 21, `${rate} fps, cut at ${s} s: the picture is ${off.toFixed(1)} ms off its sound (flash ${m.flash.toFixed(4)} s, click ${m.click.toFixed(4)} s)`);
        assert.deepStrictEqual(starts(out).map(([k, v]) => [k, +v.toFixed(3)]), [['video', 0], ['audio', 0]], `${rate} fps, cut at ${s} s: both start at 0`);
        assert.strictEqual(m.frames, 48, `${rate} fps, cut at ${s} s: 2 s is 48 whole frames`);
      }
    }
  });
  t('a clip starts and ends on the 24 fps grid of its take, never closer to the words than cutpoints put it', () => {
    assert.deepStrictEqual(py('[C.grid(3.0107, 5.0107, 7), C.grid(3.0, 5.0, 7), C.grid(0, 6.99, 6.99), C.grid(1/24, 2/24, 7)]').map(r => r.map(x => Math.round(x * 24 * 1e6) / 1e6)),
      [[72, 121], [72, 120], [0, 168], [1, 2]], 'start down, end up, a whole take to the frame it ends in, and a time on the grid stays');
  });
  t('one gain for the whole take: its loudness to -16 LUFS under -1.5 dBTP, and a quiet line stays quieter than a loud one', () => {
    const src = join(d, 'levels.mp4'); // 3 s quiet, then 3 s six times louder
    ff('-f', 'lavfi', '-i', 'color=black:s=160x120:r=30:d=6,format=yuv420p', '-f', 'lavfi', '-i', "aevalsrc='(0.01+0.05*gte(t,3))*sin(2*PI*220*t)':s=48000:d=6", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', src);
    const g = py(`C.gain_db(${JSON.stringify(src)})`); assert.ok(g > 8 && g < 16, `a take near -28 LUFS gets about +12 dB, not ${g}`);
    assert.ok(py(`C.gain_db(${JSON.stringify(join(d, 'take-30.mp4'))})`) < 0, 'a click near full scale holds the gain under the true peak');
    assert.strictEqual(py('C.gain_db("/nonexistent.mp4")'), 0, 'nothing to measure: no change');
    const rms = f => { const x = pcm(f); return Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length); };
    const quiet = rms(cut(src, 0.5, 2, join(d, 'quiet.mp4'), g)), loud = rms(cut(src, 3.5, 2, join(d, 'loud.mp4'), g));
    assert.ok(loud / quiet > 4, `the loud line is ${(loud / quiet).toFixed(2)} times the quiet one (6 in the take); a level per clip makes them alike`);
  });
  console.log(`\n${n} clip sync tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
