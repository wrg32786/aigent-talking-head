// clip.py keeps the sound of a cut on its picture. Four takes carry a 60 ms beep every half second, and the picture
// flashes white for as long as each beep of a clean take sounds: one clean take, one with a quiet hum under it (the part
// of a frame the picture adds before the cut must be silent), one with two holes in its sound (320 ms and 60 ms of samples
// missing, the stamps keep the holes), one whose sound track starts 250 ms after the picture.
// clip.py cuts one clip of about 8 s from each (word times given, no Whisper). Each clip's sound is laid out by its
// stamps, then every beep must start within 10 ms of where the take says, and within 30 ms of its flash in the picture.
// First the reel: three parts of the clean clip through kit/assemble.cjs, the second from the clip's last 2.9 s to its
// declared end, where every beep must stay on the reel's clock and within 10 ms of its flash in the reel's picture. Last the cutter's own rules on
// three small takes: no sound of a neighbour in the part of a frame the picture adds at either end of a cut, a whole take
// keeps its last sound and its frames, the level is read from the sound track the cut takes.
// What this catches: the old cut, whose clips had their last 2.9 s stamped late (75 ms on this take), so a piece of a reel
// from there played late; a count of stamps from the samples, which closes a real hole; a clock reset that drops a late
// start; a picture a frame off.
// What it does not catch: kit/assemble.cjs lays a piece's sound out by its samples, so a hole or a late start that a clip
// keeps in its stamps is closed again in the reel. Only clean pieces go through the reel here.
// Needs ffmpeg and Python, so the smoke run calls it and npm run check does not.
// Run: node tests/clip-sound.test.mjs
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'clip-sound-'));
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opt });
const ff = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args]);
process.on('exit', () => rmSync(work, { recursive: true, force: true }));  // the takes go, whatever ends the run
const fail = m => { console.error('FAIL ' + m); process.exit(1); };

const HOLES = [[4.8, 5.12], [6.3, 6.36]], LATE = 0.25, STEP = 0.5, BEEP = 0.06, FPS = 24;
const TAKES = {
  'clean.mkv': { words: 'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima mike november oscar papa quebec romeo sierra tango.' },
  'hum.mkv': { hum: 0.01, words: 'north south east west up down left right front back near far high low fast slow warm cold wet dry.' },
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
// a clip's sound as samples, and the loudest one between two times
const pcm = file => { const raw = ff('-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'); return new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4)); };
const loud = (x, a, b) => x.subarray(Math.round(a * 48000), Math.round(b * 48000)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
// how far the worst one is from its place, in ms (late is positive); one that is not there at all counts as a second off
const worst = (want, got) => want.map(w => got.reduce((b, g) => (Math.abs(g - w) < Math.abs(b) ? g - w : b), 1)).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0) * 1000;

for (const [name, t] of Object.entries(TAKES)) ff('-f', 'lavfi', '-i', `color=c=black:s=320x180:r=${FPS}:d=10,drawbox=color=white:t=fill:enable='lt(mod(t,${STEP}),${BEEP})'`,
  '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,${STEP}),${BEEP})+${t.hum || 0}*sin(2*PI*300*t)':s=48000:d=10`, ...(t.af ? ['-af', t.af] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', name);
writeFileSync(join(work, 'words.json'), JSON.stringify(Object.fromEntries(Object.entries(TAKES).map(([name, t]) => [name, t.words.split(' ').map((w, i) => [0.02 + i * 0.4, 0.32 + i * 0.4, w, 0.9])]))));
run(process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3'), [join(ROOT, 'kit', 'clip.py'), ...Object.keys(TAKES), '--words', 'words.json', '--out', 'clips', '--min', '1', '--order', 'files', '--lead', '0.6']);  // a long lead, so each cut starts at the take's start
const clips = JSON.parse(readFileSync(join(work, 'clips', 'clips.json'), 'utf8')).clips;
if (clips.map(c => c.take).sort().join() !== Object.keys(TAKES).sort().join() || clips.some(c => !(c.dur >= 3))) fail('expected one clip of 3 s or more from each take: ' + JSON.stringify(clips.map(c => [c.take, c.dur])));

// the reel: three pieces of the clean clip, each a part of it (in above 0, out below its end, as real cuts are), made by
// kit/assemble.cjs with its own picture at sample size. The second piece starts in the clip's last 2.9 s and runs to the
// clip's declared end, with a third piece joined on there: assemble.cjs cuts a piece's sound by its stamps, so a clip whose
// last seconds are stamped late plays that piece's sound late, and a clip with fewer frames than its length says puts the
// picture of the next piece off its sound
const c0 = clips.find(c => c.take === 'clean.mkv'), want0 = beeps(TAKES['clean.mkv'], c0.src_in, c0.src_out), reel = join(work, 'reel'), frame = t => Math.floor(t * FPS) / FPS;
const segs = [[0.5, 2.5], [frame(c0.dur - 2.5), c0.dur], [3, 5]].map(([i, o]) => ({ file: join(work, c0.file), in: i, out: o }));
mkdirSync(reel); writeFileSync(join(reel, 'cut.json'), JSON.stringify({ segs }));
run(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'reel.mp4'], { cwd: reel, env: { ...process.env, SAMPLE_SCALE: '64x114', NOSFX: '1', NOBED: '1' } });
const inReel = segs.flatMap((s, k) => want0.filter(w => w >= s.in && w + BEEP <= s.out).map(w => w - s.in + segs.slice(0, k).reduce((n, p) => n + p.out - p.in, 0))), rb = heard(join(reel, 'reel.mp4')), rf = seen(join(reel, 'reel.mp4'));
if (inReel.length < 10 || rb.length < inReel.length || rf.length < inReel.length) fail(`the reel: too little to measure: ${inReel.length} beeps wanted, ${rb.length} heard, ${rf.length} flashes seen`);
const onClock = worst(inReel, rb), onPicture = worst(rb, rf);
if (!(Math.abs(onClock) <= 10)) fail(`the reel: a beep starts ${onClock.toFixed(0)} ms from its place on the reel's clock`);
if (!(Math.abs(onPicture) <= 10)) fail(`the reel: a beep is ${Math.abs(onPicture).toFixed(0)} ms from its flash in the reel's picture`);
console.log(`ok   reel: three pieces of the clean clip, ${inReel.length} beeps, the worst ${onClock.toFixed(1)} ms from its place and ${onPicture.toFixed(1)} ms from its flash`);

for (const c of clips) {
  const take = TAKES[c.take], want = beeps(take, c.src_in, c.src_out), got = heard(join(work, c.file)), flashes = seen(join(work, c.file)), off = worst(want, got);
  // the take's fault must lie inside the cut, or the clip proves nothing about it
  if (take.late && !(c.src_in <= take.late - 0.1)) fail(`${c.take}: the cut starts at ${c.src_in} s, not before the sound track does (${take.late} s)`);
  if (take.holes && !(c.src_in < take.holes[0][0] - 1 && c.src_out > take.holes[1][1] + 1)) fail(`${c.take}: the holes are not inside the cut ${c.src_in} to ${c.src_out}`);
  if (want.length < 10 || got.length < want.length || flashes.length < 10) fail(`${c.take}: too little to measure in the cut ${c.src_in} to ${c.src_out}: ${want.length} beeps wanted, ${got.length} heard, ${flashes.length} flashes seen`);
  if (!(Math.abs(off) <= 10)) fail(`${c.take}: a beep starts ${off.toFixed(0)} ms from where the take says (cut ${c.src_in} to ${c.src_out})`);
  const back = (take.holes || []).find(([a, b]) => got.some(g => g + c.src_in > a - BEEP && g + c.src_in < b));
  if (back) fail(`${c.take}: a beep sounds in the hole at ${back[0]} s, where the take has no sound`);
  if (take.hum) {  // a quiet hum under the whole take: clip.py hands the cutter its cut's own times, so the part of a frame the picture adds before the cut is silent
    const x = pcm(join(work, c.file)), inside = loud(x, 0.3 - c.src_in, 0.45 - c.src_in), from = x.findIndex(v => Math.abs(v) > 0.5 * inside) / 48000;
    if (!(inside > 0.002) || !(from >= 0.005)) fail(`${c.take}: the hum sounds ${(from * 1000).toFixed(1)} ms into the clip, so the part of a frame before the cut is not silent (or the cut starts on a frame and this take shows nothing)`);
  }
  // against the picture itself: in the take, each beep starts with its flash (a late sound track: that much after it)
  const pic = worst(got.map(g => g - (take.late || 0)).filter(f => f > 0.05 && f < c.dur - 0.2), flashes);  // a flash cut off at either end is left out
  if (!(Math.abs(pic) <= 30)) fail(`${c.take}: a beep is ${pic.toFixed(0)} ms from its flash in the picture (cut ${c.src_in} to ${c.src_out})`);
  console.log(`ok   ${c.take}: ${want.length} beeps, the worst ${off.toFixed(1)} ms from its place and ${pic.toFixed(1)} ms from its flash`);
}

// the cutter's own rules (kit/clip_cut.py, asked through Python the way clip.py calls it), on three small takes
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3'), bad = [];
const ask = code => JSON.parse(run(PY, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit'))}); import clip_cut as C\nprint(json.dumps(${code}))`]).toString());
const make = (name, picture, sounds, ...map) => ff('-f', 'lavfi', '-i', picture, ...sounds.flatMap(s => ['-f', 'lavfi', '-i', s]), ...map, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', name);
// a clip whose sound keeps the times s to e of a take dur long, its picture on the frames around them
const cut = (src, s, e, dur, out) => { const [cmd, ...args] = ask(`(lambda g: C.command(${JSON.stringify(join(work, src))}, g[0], g[1] - g[0], "format=yuv420p", ["-c:v", "libx264", "-preset", "ultrafast"], ${JSON.stringify(join(work, out))}, 0.0, (${s}, ${e})))(C.grid(${s}, ${e}, ${dur}))`); run(cmd, args); return join(work, out); };
const frames = file => +run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).toString().trim();
// 1. a cut off the grid, from an odd frame of a 44.1 kHz take: its picture starts a frame early (frame 13, in the tail of the
//    beep at 0.5 s) and ends a frame late (in the beep at 2 s). Neither beep may sound outside 0.57 to 2.02 s
make('odd.mkv', `color=c=black:s=320x180:r=${FPS}:d=4,drawbox=color=white:t=fill:enable='lt(mod(t,${STEP}),${BEEP})'`, [`aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,${STEP}),${BEEP})':s=44100:d=4`]);
const odd = cut('odd.mkv', 0.57, 2.02, 4, 'odd.mp4'), x = pcm(odd), top = loud(x, 0, 1.5), t13 = 13 / FPS, ob = heard(odd);
if (frames(odd) !== 36) bad.push(`a cut of 0.57 to 2.02 s has ${frames(odd)} frames, not the 36 around it`);
if (!(top > 0.1) || loud(x, 0, 0.014) > 0.1 * top) bad.push('the beep before the cut sounds in the frame the picture starts early');
if (loud(x, 2.025 - t13, 2.04 - t13) > 0.1 * top) bad.push('the beep after the cut sounds in the frame the picture ends late');
if (ob.length !== 3 || !(Math.abs(worst([1, 1.5, 2].map(t => t - t13), ob)) <= 5)) bad.push(`the beeps of a cut from an odd frame at 44.1 kHz start at ${ob.map(t => (t + t13).toFixed(3)).join(', ')} s of the take, not at 1, 1.5 and 2`);
if (!(Math.abs(worst(ob, seen(odd))) <= 10)) bad.push('a beep of a cut from an odd frame is off its flash');
// 2. a take with 2 s of picture and 4.03 s of sound: the whole take keeps its last sound and every frame its length says; a
//    cut at a take's very end gets the take's last frame, never one past it
make('eof.mkv', `color=c=black:s=320x180:r=${FPS}:d=2`, ["aevalsrc='0.5*sin(2*PI*440*t)':s=48000:d=4.03"]);
const eof = cut('eof.mkv', 0, 4.03, 4.03, 'eof.mp4'), y = pcm(eof), last = y.findLastIndex(v => Math.abs(v) > 0.25) / 48000;
if (!(last >= 4.02)) bad.push(`a whole take of 4.03 s keeps its sound only to ${last.toFixed(3)} s`);
if (frames(eof) !== 97) bad.push(`a whole take of 4.03 s with 2 s of picture has ${frames(eof)} frames, not 97`);
const ends = ask('[C.grid(10, 10, 10), C.grid(10, 10.03, 10.03)]').map(r => r.map(v => Math.round(v * FPS))).join();
if (ends !== '239,240,240,241') bad.push(`cuts at the end of a 10 s and a 10.03 s take are frames ${ends}, not 239,240 and 240,241`);
// 3. two sound tracks, a quiet mono one first and a loud stereo one marked as the default: ffmpeg cuts the default one, and the
//    level is read from that one too
make('two.mkv', `color=c=black:s=320x180:r=${FPS}:d=3`, ["aevalsrc='0.01*sin(2*PI*440*t)':s=48000:d=3", "aevalsrc='0.5*sin(2*PI*440*t)|0.5*sin(2*PI*440*t)':s=48000:d=3"], '-map', '0:v', '-map', '1:a', '-map', '2:a', '-disposition:a:0', '0', '-disposition:a:1', 'default');
const gain = ask(`C.gain_db(${JSON.stringify(join(work, 'two.mkv'))})`), tracks = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=channels', '-of', 'csv=p=0', cut('two.mkv', 0, 2, 3, 'two.mp4')]).toString().trim();
if (tracks !== '2' || !(gain < 0)) bad.push(`the cut takes the track of ${tracks} channels and the gain read is ${gain} dB: a loud stereo track needs a gain under 0`);
if (bad.length) fail('the cutter: ' + bad.join('; '));
console.log('ok   cutter: no neighbour beep in a cut off the grid (odd frame, 44.1 kHz), a whole take keeps its last sound, the level is read from the track the cut takes');
