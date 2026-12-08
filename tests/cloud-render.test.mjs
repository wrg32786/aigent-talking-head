// The final picture in time chunks (kit/cloud/render-chunks.mjs), here with no cloud. A synthetic reel (a moving test
// picture with a white flash on every click of its sound, a caption layer, a title layer behind a moving person mask,
// B-roll, two shake hits and a whoosh) is made whole by kit/assemble.cjs, and again in 3 chunks by the same makeChunk()
// the Modal containers run, joined the way the cloud path joins them. They must match frame for frame (PSNR and SSIM),
// with no repeated or dropped frame at a seam, the same sound with every click on its flash, and no gap or pop at a seam.
// Also: the plan keeps clear of B-roll and hits, a chunk's cut.json moves every time, assemble.cjs reads nothing of
// cut.json or of its environment that a chunk does not handle, and the hooks stay thin. No network, no footage of anyone.
// The same render on Modal: tests/cloud-render-live.mjs (opt-in, billed).
// Run: node tests/cloud-render.test.mjs   (npm run check runs it too; needs ffmpeg)
import assert from 'assert';
import test from 'node:test';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import * as RC from '../kit/cloud/render-chunks.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), FPS = 24;
// how close a chunked render must be to the whole one: both are x264 encodes of the same frames (the chunks start
// their own GOP), so the frames differ only by encoding: measured 45 to 60 dB, min 0.995 SSIM on this fixture
export const LIMITS = { psnrMin: 38, psnrMean: 44, ssimMin: 0.98, syncMs: 21, syncDiffMs: 1 };

// the synthetic reel: build/ with cut.json, the graded picture (base.mp4), the overlay frames and a person mask
export function fixture(dir, seconds = 9) {
  mkdirSync(join(dir, 'ovl'), { recursive: true }); mkdirSync(join(dir, 'ovlt'), { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir }), D = String(seconds + 1);
  const cut = { segs: [{ file: 'src.mov', in: 0, out: 4.4 }, { file: 'src.mov', in: 4.4, out: seconds }], tail: 0.3, glitch: false,
    hits: [[1.5, 24], [6.25, 14]], sfx: { whoosh: [8] }, overlay: 'ovl/%04d.png', titles: 'ovlt/%04d.png', mask: 'mask.mkv',
    inserts: [{ file: 'ins.mp4', at: 3.25, dur: 1.5, in: 0.2 }] };
  const frames = RC.lengthOf(cut).frames;
  // the sound: a quiet 220 Hz tone, and a 1 kHz click of 8 ms at every k + 0.5 s
  ff('-f', 'lavfi', '-i', 'color=c=gray:s=64x64:r=24', '-f', 'lavfi', '-i', "aevalsrc='0.2*sin(2*PI*220*t)+0.9*sin(2*PI*1000*t)*between(mod(t,1),0.5,0.508)':s=48000",
    '-t', D, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', 'src.mov');
  // the picture: moving, with a white frame at every click (frame 24k + 12)
  ff('-f', 'lavfi', '-i', `testsrc2=s=1080x1920:r=24:d=${D},drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(mod(n,24),12)'`, '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', 'base.mp4');
  // a caption layer and a title layer that move every frame, and a person that moves under the titles
  const layer = (box, x, y, out) => ff('-f', 'lavfi', '-i', `color=c=black@0:s=1080x1920:r=24,format=rgba[bg];color=c=${box}:s=420x160:r=24,format=rgba[b];[bg][b]overlay=x='${x}':y='${y}':format=auto,format=rgba`, '-frames:v', String(frames), '-start_number', '0', out);
  layer('white@0.9', '100+300*sin(2*PI*t/3)', '1500+40*sin(n)', 'ovl/%04d.png');
  layer('yellow@0.95', '330+200*cos(2*PI*t/4)', '600+30*cos(n/2)', 'ovlt/%04d.png');
  ff('-f', 'lavfi', '-i', `color=c=black:s=1080x1920:r=24:d=${D}[bg];color=c=white:s=480x1200:r=24:d=${D}[p];[bg][p]overlay=x='300+150*sin(2*PI*t/5)':y=500:shortest=1,format=gray`, '-t', D, '-c:v', 'ffv1', 'mask.mkv');
  ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:r=24:d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'ins.mp4');
  writeFileSync(join(dir, 'cut.json'), JSON.stringify(cut, null, 1));
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
  return cut;
}

// the picture as small grey frames, and the sound as 16-bit stereo samples
const gray = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=270:480:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 }), n = 270 * 480; return Array.from({ length: b.length / n }, (_, i) => b.subarray(i * n, (i + 1) * n)); };
const pcm = f => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-f', 's16le', '-ac', '2', '-ar', '48000', '-'], { maxBuffer: 1 << 30 }); return new Int16Array(b.buffer, b.byteOffset, b.length >> 1); };
const psnr = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s ? 10 * Math.log10(255 * 255 / (s / a.length)) : 99; };
// per frame PSNR and SSIM of the full picture, by ffmpeg
function metrics(a, b, dir) {
  execFileSync('ffmpeg', ['-v', 'error', '-i', a, '-i', b, '-lavfi', `[0:v][1:v]psnr=stats_file=${join(dir, 'psnr.log')};[0:v][1:v]ssim=stats_file=${join(dir, 'ssim.log')}`, '-f', 'null', '-']);
  const p = readFileSync(join(dir, 'psnr.log'), 'utf8').trim().split('\n').map(l => { const v = /psnr_avg:(\S+)/.exec(l)[1]; return v === 'inf' ? 99 : +v; });
  const s = readFileSync(join(dir, 'ssim.log'), 'utf8').trim().split('\n').map(l => +/All:(\S+)/.exec(l)[1]);
  return { p, s };
}
// when each white flash shows and when each click starts, and their offsets (seconds)
function sync(file) {
  const v = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }), a = pcm(file);
  const flashes = [...v].map((y, i) => [y, i]).filter(([y]) => y > 200).map(([, i]) => i / FPS), out = [];
  for (const t of flashes) {
    let peak = 0; const i0 = Math.round((t - 0.1) * 48000) * 2, i1 = Math.round((t + 0.1) * 48000) * 2;
    for (let i = i0; i < i1; i++) peak = Math.max(peak, Math.abs(a[i]));
    for (let i = i0; i < i1; i += 2) if (Math.abs(a[i]) > 0.6 * peak) { out.push({ flash: t, offset: i / 2 / 48000 - t }); break; }
  }
  return out;
}
// the sound at a seam: loud as the tone around it (no gap), and no step larger than the tone's own (no pop)
function seamSound(a, t) {
  const at = s => Math.round(s * 48000) * 2, rms = (x, y) => { let s = 0; for (let i = x; i < y; i += 2) s += a[i] * a[i]; return Math.sqrt(s / ((y - x) / 2)); };
  const step = (x, y) => { let m = 0; for (let i = x + 2; i < y; i += 2) m = Math.max(m, Math.abs(a[i] - a[i - 2])); return m; };
  return { gap: rms(at(t - 0.01), at(t + 0.01)) / rms(at(t - 0.2), at(t - 0.05)), pop: step(at(t - 0.01), at(t + 0.01)) / step(at(t - 0.2), at(t - 0.05)) };
}
// the whole check of a chunked render against the whole one; returns what it measured
export function compare(ref, test, chunks, dir) {
  const n = RC.frameCount(ref);
  assert.strictEqual(RC.frameCount(test), n, 'as many frames as the whole render');
  const { p, s } = metrics(test, ref, dir), mean = p.reduce((x, y) => x + y, 0) / p.length;
  assert.ok(Math.min(...p) >= LIMITS.psnrMin && mean >= LIMITS.psnrMean, `PSNR min ${Math.min(...p).toFixed(1)} dB, mean ${mean.toFixed(1)} dB`);
  assert.ok(Math.min(...s) >= LIMITS.ssimMin, `SSIM min ${Math.min(...s).toFixed(4)}`);
  // no frame repeated, dropped or moved, at a seam or anywhere: decoded in order, each frame is its own frame of the
  // whole render and not a neighbour (ffmpeg's psnr filter pairs frames by time, so it misses a picture that starts late)
  const G = gray(test), H = gray(ref), seams = chunks.slice(1).map(([a]) => a);
  assert.strictEqual(G.length, H.length, 'as many frames decoded');
  for (let i = 0; i < G.length; i++) {
    const own = psnr(G[i], H[i]), at = seams.find(f => Math.abs(i - f) <= 2);
    for (const j of [i - 1, i + 1].filter(j => j >= 0 && j < H.length)) assert.ok(own > psnr(G[i], H[j]) + 3, `frame ${i}${at != null ? ` by the seam at ${at}` : ''} is frame ${i} (${own.toFixed(1)} dB), not ${j} (${psnr(G[i], H[j]).toFixed(1)} dB)`);
  }
  // the sound: as long, and the clicks on their flashes as in the whole render
  const A = pcm(test), B = pcm(ref); assert.strictEqual(A.length, B.length, 'the sound is as long');
  const sa = sync(test), sb = sync(ref);
  assert.ok(sa.length >= 4 && sa.length === sb.length, `clicks heard on ${sa.length} flashes, ${sb.length} in the whole render`);
  sa.forEach((x, i) => { assert.ok(Math.abs(x.offset) * 1000 < LIMITS.syncMs, `click ${x.offset * 1000} ms off its flash at ${x.flash} s`); assert.ok(Math.abs(x.offset - sb[i].offset) * 1000 <= LIMITS.syncDiffMs, `click at ${x.flash} s moved against the whole render`); });
  const at = seams.map(f => ({ t: f / FPS, ...seamSound(A, f / FPS) }));
  for (const x of at) assert.ok(x.gap > 0.5 && x.pop < 1.5, `the sound at the seam at ${x.t} s: ${JSON.stringify(x)}`);
  let diff = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) diff++;
  return { frames: n, psnrMin: +Math.min(...p).toFixed(2), psnrMean: +mean.toFixed(2), ssimMin: +Math.min(...s).toFixed(4), seams: seams.length, offsetsMs: sa.map(x => +(x.offset * 1000).toFixed(2)), soundSamplesDiffering: diff, seamSound: at };
}

function planning() {
  // ---------- the plan and a chunk's cut.json, no ffmpeg ----------
  const cut = { segs: [{ file: 'a', in: 1, out: 11 }, { file: 'b', in: 0, out: 20, transition: 'crossfade' }], tail: 0.3, hits: [[10, 24], [12.345, 14], [21.1, 24]], dropHits: [[25.5, 10]],
    inserts: [{ file: 'x.mp4', at: 5.9, dur: 2 }, { file: 'y.mp4', at: 8.05, dur: 1 }, { file: 'z.mp4', at: 14, dur: 1, skip: true }], sfx: { whoosh: [10] }, bed: 'yeehaw', overlay: 'ovl/%04d.png' };
  const P = RC.plan(cut, { seconds: 6 });
  assert.strictEqual(P.frames, Math.round(30.3 * FPS)); assert.strictEqual(P.chunks[0][0], 0); assert.strictEqual(P.chunks[P.chunks.length - 1][1], P.frames);
  P.chunks.forEach(([a, b], k) => { assert.ok(b > a, 'no empty chunk'); if (k) { assert.strictEqual(P.chunks[k - 1][1], a, 'chunks meet'); assert.strictEqual(a % 6, 0, 'a chunk starts on a 1/4 s'); } });
  for (const [a] of P.chunks.slice(1)) {
    const t = a / FPS;
    assert.ok(!(t > 5.8 && t < 9.15), `no seam in B-roll or the 0.1 s hole between two clips (${t})`); // x and y are one span
    for (const [h] of [...cut.hits, ...cut.dropHits]) assert.ok(Math.abs(t - h) >= 0.25, `no seam within 0.25 s of the hit at ${h} (${t})`);
  }
  const [a, b] = P.chunks[1], c = RC.chunkCut(cut, a, b), t0 = a / FPS;
  assert.strictEqual(RC.lengthOf(c).frames, b - a, "a chunk's LEN gives exactly its frames");
  assert.ok(Math.abs(c.segs.reduce((n, s) => n + s.out, 0) - Math.min(b / FPS - t0, 30 - t0)) < 1e-6, 'the segments are cut to the range');
  assert.ok(c.inserts.every(s => s.at >= 0 && s.at + s.dur <= (b - a) / FPS + 1e-6) && !c.inserts.some(s => s.skip), 'B-roll moved into the chunk, and only what plays');
  assert.ok(c.hits.every(([h]) => h >= -2 && h < (b - a) / FPS) && c.hits.some(([h]) => h < 0) === cut.hits.some(([h]) => h >= t0 - 2 && h < t0), 'hits moved, with the ones just before it');
  assert.ok(!('sfx' in c) && !('bed' in c), 'no sound in a chunk');
  // the glitch windows assemble.cjs rounds to 1/100 s land on the same frames in every chunk
  for (const [x] of P.chunks.slice(1)) for (const [h] of [...cut.hits, ...cut.dropHits]) if (h >= x / FPS - 2) for (const e of [-0.04, 0.17]) assert.strictEqual(+(+(+(h - x / FPS).toFixed(6) + e).toFixed(2) + x / FPS).toFixed(4), +(+(h + e).toFixed(2)).toFixed(4), `glitch edge of ${h} in the chunk at ${x / FPS}`);
  assert.strictEqual(RC.movedWindows('1-2.5,10-12,30-31', 9.75, 20), '0.25-2.25');
  assert.ok(!/e-/.test(RC.movedWindows(`9.7500000000000001-12`, 9.75, 20)), 'no exponent in a moved window');
  assert.ok(RC.unfit(cut, ROOT, {}).includes('BASE'), 'no graded picture: made here');
  assert.ok(RC.unfit({ ...cut, frame: { h: 1350 } }, ROOT, { BASE: 'package.json' }).includes('4:5'), 'a 4:5 version is made here');
  assert.equal(RC.unfit(cut, ROOT, { BASE: 'package.json', SAMPLE_SCALE: '360x640' }, 0), null, 'a graded preview can use chunks');
  assert.strictEqual(RC.bill({ cpu: 4, gib: 4, idle: 15, down_bytes: 2 ** 30, chunks: [{ box: 'a', boot: 0, end: 45 }, { box: 'a', boot: 0, end: 50 }, { box: 'b', boot: 10, end: 40 }] }).containerS, 50 + 15 + 30 + 15);

  // ---------- assemble.cjs reads nothing a chunk does not handle; the hooks stay thin ----------
  const asm = readFileSync(join(KIT, 'assemble.cjs'), 'utf8'), known = new Set([...Object.values(RC.KEYS).flat(), 'bars']);
  for (const m of asm.matchAll(/\b(?:C|LOOK)\.(\w+)/g)) assert.ok(known.has(m[1]), `kit/assemble.cjs reads ${m[0]}: say in KEYS of kit/cloud/render-chunks.mjs what a chunk does with it`);
  const envs = new Set(Object.values(RC.ENV).flat());
  for (const m of asm.matchAll(/process\.env\.(\w+)/g)) assert.ok(envs.has(m[1]), `kit/assemble.cjs reads ${m[1]}: say in ENV of kit/cloud/render-chunks.mjs what a chunk does with it`);
  assert.strictEqual(asm.split('\n').filter(l => /renderChunks\(/.test(l)).length, 1, 'one dispatch before assembly');
  for (const f of ['render.mjs', 'reel.cjs', 'overlay.html']) assert.ok(!/render-chunks|renderChunks/.test(readFileSync(join(KIT, f), 'utf8')), `${f} knows nothing of the chunks`);

}
async function parity(t) {
  if (['ffmpeg', 'ffprobe'].some(bin => spawnSync(bin, ['-version'], { stdio: 'ignore' }).status !== 0)) return t.skip('ffmpeg and ffprobe are required');
  // ---------- a synthetic reel, whole and in chunks ----------
  const dir = mkdtempSync(join(tmpdir(), 'cloud-render-test-')), build = join(dir, 'build');
  try {
    const fx = fixture(build), env = { ...process.env, BASE: 'base.mp4', STUDIO_CLOUD: 'off' };
    for (const k of ['NOSFX', 'NOBED', 'REEL_EFFORT', 'OVL_OFF']) delete env[k];
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), join(dir, 'whole.mp4')], { cwd: build, env, stdio: 'pipe' });
    const plan = RC.plan(fx, { seconds: 3 });
    assert.strictEqual(plan.chunks.length, 3, 'three chunks');
    const r = await RC.render({ build, out: join(dir, 'chunked.mp4'), env, seconds: 3, min: 0, run: RC.localRun });
    assert.ok(r.ok, JSON.stringify(r));
    const got = compare(join(dir, 'whole.mp4'), join(dir, 'chunked.mp4'), plan.chunks, dir);
    assert.ok(JSON.parse(readFileSync(join(build, 'cloud-render.json'), 'utf8')).some(l => l.reel === 'chunked.mp4' && l.chunks === 3), 'the render is noted in build/cloud-render.json');
    console.log('note: ' + JSON.stringify(got));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('cloud render tests passed');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  test('cloud render planning and preview eligibility', planning);
  test('synthetic render parity', parity);
}
