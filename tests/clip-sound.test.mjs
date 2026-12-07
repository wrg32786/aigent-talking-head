// clip.py keeps the sound of a cut on its picture. Three takes carry a 60 ms beep every half second, and the picture
// flashes white for as long as each beep of a clean take sounds: one clean take, one with two holes in its sound (320 ms
// and 60 ms of samples missing, the stamps keep the holes), one whose sound track starts 250 ms after the picture.
// clip.py cuts one clip of about 8 s from each (word times given, no Whisper). Each clip's sound is laid out by its
// stamps, then every beep must start within 10 ms of where the take says, and within 30 ms of its flash in the picture.
// What this catches: a level filter that stamps the end of a cut late (loudnorm, on a cut of 3 s or more); a count of
// stamps from the samples, which closes a real hole; a clock reset that drops a late start; a picture a frame off.
// Needs ffmpeg and Python, so the smoke run calls it and npm run check does not.
// Run: node tests/clip-sound.test.mjs
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'clip-sound-'));
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opt });
const ff = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args]);
const fail = m => { console.error('FAIL ' + m); rmSync(work, { recursive: true, force: true }); process.exit(1); };

const HOLES = [[4.8, 5.12], [6.3, 6.36]], LATE = 0.25, STEP = 0.5, BEEP = 0.06, FPS = 24;
const TAKES = {
  'clean.mkv': { words: 'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima mike november oscar papa quebec romeo sierra tango.' },
  'holes.mkv': { af: `aselect='not(${HOLES.map(([a, b]) => `between(t,${a},${b})`).join('+')})'`, holes: HOLES, words: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.' },
  'late.mkv': { af: `asetpts=PTS+${LATE}/TB`, late: LATE, words: 'red orange yellow green blue indigo violet brown black white grey pink teal gold silver bronze copper amber ivory olive.' },
};
// where the take says each beep starts, for the part of the take a cut covers
const beeps = (take, from, to) => Array.from({ length: 20 }, (_, k) => k * STEP + (take.late || 0))
  .filter(at => at >= from && at + BEEP <= to && !(take.holes || []).some(([a, b]) => at + BEEP > a && at < b + 0.03)).map(at => at - from);
// where each beep starts when the sound is laid out by its stamps: silence fills whatever the stamps leave open
const heard = file => {
  const raw = ff('-i', file, '-vn', '-af', 'aresample=48000:async=1:min_hard_comp=0.001:first_pts=0', '-ac', '1', '-f', 'f32le', '-');
  const x = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4)), top = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0), out = [];
  for (let i = 0, quiet = 4800; i < x.length; i++) { if (Math.abs(x[i]) > 0.25 * top) { if (quiet >= 4800) out.push(i / 48000); quiet = 0; } else quiet++; }
  return out;
};
// when each flash starts in the clip's picture, by the picture's own clock: its first stamp plus whole frames
const seen = file => {
  const start = parseFloat(run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', file]).toString()) || 0;
  const px = ff('-i', file, '-an', '-vf', `fps=${FPS},scale=4:4,format=gray`, '-f', 'rawvideo', '-'), out = [];
  for (let n = 0, dark = true; n < px.length / 16; n++) { const lit = px[n * 16 + 5] > 128; if (lit && dark) out.push(start + n / FPS); dark = !lit; }
  return out;
};
// how far the worst one is from its place, in ms (late is positive); one that is not there at all counts as a second off
const worst = (want, got) => want.map(w => got.reduce((b, g) => (Math.abs(g - w) < Math.abs(b) ? g - w : b), 1)).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0) * 1000;

for (const [name, t] of Object.entries(TAKES)) ff('-f', 'lavfi', '-i', `color=c=black:s=320x180:r=${FPS}:d=10,drawbox=color=white:t=fill:enable='lt(mod(t,${STEP}),${BEEP})'`,
  '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,${STEP}),${BEEP})':s=48000:d=10`, ...(t.af ? ['-af', t.af] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', name);
writeFileSync(join(work, 'words.json'), JSON.stringify(Object.fromEntries(Object.entries(TAKES).map(([name, t]) => [name, t.words.split(' ').map((w, i) => [0.02 + i * 0.4, 0.32 + i * 0.4, w, 0.9])]))));
run(process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3'), [join(ROOT, 'kit', 'clip.py'), ...Object.keys(TAKES), '--words', 'words.json', '--out', 'clips', '--min', '1', '--order', 'files', '--lead', '0.6']);  // a long lead, so each cut starts at the take's start
const clips = JSON.parse(readFileSync(join(work, 'clips', 'clips.json'), 'utf8')).clips;
if (clips.length !== 3 || clips.some(c => !(c.dur >= 3))) fail('expected one clip of 3 s or more from each take: ' + JSON.stringify(clips.map(c => [c.take, c.dur])));

for (const c of clips) {
  const take = TAKES[c.take], want = beeps(take, c.src_in, c.src_out), got = heard(join(work, c.file)), flashes = seen(join(work, c.file)), off = worst(want, got);
  // the take's fault must lie inside the cut, or the clip proves nothing about it
  if (take.late && !(c.src_in <= take.late - 0.1)) fail(`${c.take}: the cut starts at ${c.src_in} s, not before the sound track does (${take.late} s)`);
  if (take.holes && !(c.src_in < take.holes[0][0] - 1 && c.src_out > take.holes[1][1] + 1)) fail(`${c.take}: the holes are not inside the cut ${c.src_in} to ${c.src_out}`);
  if (want.length < 10 || got.length < want.length || flashes.length < 10) fail(`${c.take}: too little to measure in the cut ${c.src_in} to ${c.src_out}: ${want.length} beeps wanted, ${got.length} heard, ${flashes.length} flashes seen`);
  if (!(Math.abs(off) <= 10)) fail(`${c.take}: a beep starts ${off.toFixed(0)} ms from where the take says (cut ${c.src_in} to ${c.src_out})`);
  // against the picture itself: in the take, each beep starts with its flash (a late sound track: that much after it)
  const pic = worst(got.map(g => g - (take.late || 0)).filter(f => f > 0.05 && f < c.dur - 0.2), flashes);  // a flash cut off at either end is left out
  if (!(Math.abs(pic) <= 30)) fail(`${c.take}: a beep is ${pic.toFixed(0)} ms from its flash in the picture (cut ${c.src_in} to ${c.src_out})`);
  console.log(`ok   ${c.take}: ${want.length} beeps, the worst ${off.toFixed(1)} ms from its place and ${pic.toFixed(1)} ms from its flash`);
}
// the control: the same cut of the clean take with loudnorm alone must put a beep late, or these takes cannot show a stamp jump
const c0 = clips.find(c => c.take === 'clean.mkv'), want0 = beeps(TAKES['clean.mkv'], c0.src_in, c0.src_out);
ff('-ss', c0.src_in.toFixed(3), '-t', c0.dur.toFixed(3), '-i', 'clean.mkv', '-vn', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'aac', '-b:a', '192k', 'control.m4a');
const got0 = heard(join(work, 'control.m4a')), late = worst(want0, got0);
if (got0.length < want0.length || !(late >= 5 && late <= 200)) fail(`the control shows no stamp jump (${got0.length} beeps heard of ${want0.length}, the worst ${late.toFixed(1)} ms): the cut is ${c0.dur} s, pick words that give a length off a full 100 ms`);
console.log(`ok   control: loudnorm alone puts a beep ${late.toFixed(0)} ms late on the same cut`);
rmSync(work, { recursive: true, force: true });
