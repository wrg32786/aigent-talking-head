// The final picture on rented CPUs (STUDIO_CLOUD=modal or auto). kit/assemble.cjs's last two passes over the graded
// picture (the title layer, the person mask, B-roll and the shake, then the caption layer) are cut into time chunks.
// Each chunk is a short reel of its own: the reel's cut.json with every output time moved by the chunk's start, and its
// range of the picture, the masks and the overlay frames. The same kit/assemble.cjs makes it on a Modal CPU container
// (kit/cloud/modal_app.py render_chunk). Here the chunks are joined with ffmpeg's concat demuxer and -c copy, and the
// sound, mixed once here on a black picture, goes on whole, so no seam has an audio join. Boundaries fall on 1/4 s, clear
// of B-roll and shake hits, so nothing that runs on its own clock is cut in two. Why and what it costs: README.md.
//   node kit/cloud/render-chunks.mjs <out.mp4>           in build/, for assemble.cjs: exit 0 written, 2 not for the cloud, 1 failed
//   node kit/cloud/render-chunks.mjs --chunk <spec.json>  one chunk (in the container; tests/cloud-render.test.mjs runs it here)
// In:  build/cut.json, captions.js, theme.js, facezone.json, BASE (the graded picture), the overlay frames and masks that
//      cut.json names, STUDIO_CLOUD, REEL_EFFORT, OVL_OFF; NOSFX, NOBED and BEDVOL reach only the sound, made here
// Out: <out.mp4> with the frames and the sound of a local render; one line per render in build/cloud-render.json
//      (chunks, seconds, container-seconds and the cost at Modal's list price)
import { spawn, execFileSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { cpus, tmpdir } from 'os';
import { basename, dirname, extname, join, relative, resolve } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url)), KIT = dirname(HERE), FPS = 24, STEP = 6; // 6 frames: 1/4 s
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
export const MIN_S = 20; // a shorter reel is made here: the upload and the containers' start cost more than they save
// Modal's list prices ($ per core-hour, per GiB-hour of memory, per GiB sent back), read with `modal billing rates`
export const PRICE = { cpu: 0.0473, gib: 0.008, egress: 0.04, read: '2026-12-05' };
// what kit/assemble.cjs reads of cut.json and of its environment, and what a chunk does with each
// (tests/cloud-render.test.mjs fails when assemble.cjs reads one that is not here)
export const KEYS = {
  moved: ['segs', 'tail', 'inserts', 'hits', 'dropHits'], // output times: moved by the chunk's start, kept to its range
  layers: ['overlay', 'titles', 'panels'], // frame folders: the chunk's frames, numbered from 0
  masks: ['mask', 'person', 'headMask'], // videos: the chunk's range
  sound: ['sfx', 'sfxHits', 'sfxVolume', 'sounds', 'bed', 'bedStart', 'bedVol', 'bedNoFade', 'bedFadeOut', 'bedDuckLead', 'bedDuckRatio', 'sfxCap', 'sfxClicks'], // made once, here
  here: ['frame'], // a 4:5 or 1:1 version is made here
  timeless: ['grade', 'vignette', 'finish', 'punch', 'glitch', 'refGlitch', 'maskModel'], // the same for every chunk
};
export const ENV = { pass: ['SAMPLE_FAST', 'SAMPLE_SCALE', 'SAMPLE_MUTE', 'REEL_EFFORT', 'SPLIT_NO_MASK', 'SPLIT_AS_MASKED', 'MASK_MODEL'], moved: ['OVL_OFF'], chunk: ['BASE', 'NOSFX', 'NOBED', 'MASK_WARNED', 'FX_MASKS'], sound: ['NOSFX', 'NOBED', 'BEDVOL', 'BEDNOFADE', 'FX_HITS'], never: ['BASEONLY', 'STUDIO_BASE_PIECES'] };

// the reel's length as kit/assemble.cjs counts it (to the millisecond) and its frames: ffmpeg's trim rounds LEN * 24
export function lengthOf(cut) {
  const len = +((cut.segs || []).reduce((a, s) => a + (s.out - s.in) + (s.pad || 0), 0) + (cut.tail ?? 0.3)).toFixed(3);
  return { len, frames: Math.round(len * FPS) };
}

// a time moved by a chunk's start
const moved = (t, t0) => +(t - t0).toFixed(6);
// the chunks, as [first frame, end frame): about `seconds` each, never inside B-roll (with the holes of a few frames
// between clips that assemble.cjs closes) or within 0.25 s of a shake hit, whose glitch looks for a cut beside it. They
// start on a 1/4 s: the face track's rows, and times a float moves exactly, with the glitch windows assemble.cjs rounds
// to 1/100 s rounding the same way (checked hit by hit, as that rounding can tip either way on a time like 12.345)
export function plan(cut, { seconds = 6, max = 20 } = {}) {
  const { len, frames } = lengthOf(cut), busy = [], spans = [], hits = ['hits', 'dropHits'].flatMap(k => (cut[k] || []).map(h => +h[0]));
  for (const s of (cut.inserts || []).filter(s => s && s.file && !s.skip).sort((p, q) => p.at - q.at)) {
    const l = spans[spans.length - 1], a = +s.at, b = a + +s.dur;
    if (l && a - l[1] < 0.3) l[1] = Math.max(l[1], b); else spans.push([a, b]);
  }
  busy.push(...spans.map(([a, b]) => [a - 0.1, b + 0.1]), ...hits.map(h => [h - 0.25, h + 0.25]));
  const r2 = x => +x.toFixed(2), same = (h, t0) => [-0.04, 0.17].every(e => Math.abs(r2(moved(h, t0) + e) + t0 - r2(h + e)) < 1e-6);
  const free = f => !busy.some(([a, b]) => f / FPS > a && f / FPS < b) && hits.every(h => h < f / FPS - 2 || same(h, f / FPS));
  const n = Math.max(1, Math.min(max, Math.round(frames / (seconds * FPS)))), size = frames / n, at = [0];
  for (let i = 1; i < n; i++) {
    const want = Math.round(i * size / STEP) * STEP;
    for (let d = 0; d <= size / 3; d += STEP) {
      const f = [want - d, want + d].find(x => x >= at[at.length - 1] + FPS && x <= frames - FPS && free(x));
      if (f != null) { at.push(f); break; }
    }
  }
  return { len, frames, chunks: at.map((a, i) => [a, at[i + 1] ?? frames]) };
}

// a chunk's own cut.json: the segments cut to its range (their seams and transitions where they were), B-roll that
// starts in it and the hits in it or up to 2 s before it (their shake runs on), all moved by its start; a length of
// exactly its frames; no sound
export function chunkCut(cut, a, b) {
  const t0 = a / FPS, t1 = b / FPS, c = { ...cut }, segs = [];
  let t = 0;
  for (const s of cut.segs || []) {
    const d = s.out - s.in + (s.pad || 0), x0 = Math.max(t, t0), x1 = Math.min(t + d, t1);
    if (x1 > x0 + 1e-9) segs.push({ ...s, in: 0, out: +(x1 - x0).toFixed(6), pad: 0 });
    t += d;
  }
  c.segs = segs; c.tail = +((b - a) / FPS - segs.reduce((n, s) => n + s.out, 0)).toFixed(6);
  c.inserts = (cut.inserts || []).filter(s => s && s.file && !s.skip && +s.at >= t0 - 1e-6 && +s.at < t1).map(s => ({ ...s, at: moved(+s.at, t0) }));
  for (const k of ['hits', 'dropHits']) if (Array.isArray(cut[k])) c[k] = cut[k].filter(h => +h[0] >= t0 - 2 && +h[0] < t1).map(([h, ...r]) => [moved(+h, t0), ...r]);
  for (const k of [...KEYS.sound, ...KEYS.here]) delete c[k];
  return c;
}

// OVL_OFF ("a-b,c-d", seconds of the reel) for a chunk: as many digits as the reel's own, so an edge on a frame stays on it
export const movedWindows = (spec, t0, t1) => String(spec || '').split(',').filter(Boolean).map(w => w.split('-').map(Number))
  .filter(([x, y]) => y > x && y > t0 && x < t1).map(([x, y]) => [x - t0, y - t0].map(v => (v < 1e-6 ? 0 : v)).join('-')).join(','); // never 1e-7: its minus would split

// a frame folder of cut.json, as kit/render.mjs writes it ("ovl/%04d.png"): its folder and the file of frame n
export const frameDir = p => { const m = /^(.*)[\\/]%0(\d)d\.png$/.exec(String(p || '')); return m && { dir: m[1], file: n => String(n).padStart(+m[2], '0') + '.png' }; };

// why this render is made here, or null
export function unfit(cut, build, env, min = MIN_S) {
  if (!env.BASE || !existsSync(resolve(build, env.BASE))) return 'there is no graded picture (BASE) to start from';
  if (ENV.never.some(k => env[k])) return 'the base grade runs before the picture chunks';
  if (KEYS.here.some(k => cut[k])) return 'a 4:5 or 1:1 version';
  if (KEYS.layers.some(k => cut[k] && !frameDir(cut[k]))) return 'a frame folder that is not named like ovl/%04d.png';
  const { len } = lengthOf(cut);
  return len < min ? `a ${len.toFixed(0)} s reel is quicker here (the cloud pays from ${min} s)` : null;
}

const ff = (args, cwd) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
export const frameCount = f => +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f]).toString().trim();
const link = (src, dst) => { mkdirSync(dirname(dst), { recursive: true }); try { symlinkSync(src, dst); } catch { copyFileSync(src, dst); } };

// one chunk (spec from stage(), plus root: the folder of the job's files, dir: where to make it). Its frames come in
// c<k>.tar; the picture and the masks are cut to its range here, losslessly; then kit/assemble.cjs makes it (the reel's
// sound is made once, at home)
export function makeChunk(S) {
  const dir = S.dir, at = n => join(S.root, n), t0 = String(S.a / FPS), n = String(S.b - S.a), t = Date.now(); // t0: a whole 1/4 s, written exactly
  mkdirSync(dir, { recursive: true });
  execFileSync('tar', ['-xf', relative(dir, at(S.tar))], { cwd: dir }); // a tar archive path is always relative: Git's GNU tar on Windows reads C:\ as a remote host
  ff(['-ss', t0, '-i', at(S.base), '-frames:v', n, '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', 'base.mkv'], dir);
  for (const [k, f] of Object.entries(S.masks)) ff(['-ss', t0, '-i', at(f), '-frames:v', n, '-c:v', 'ffv1', `${k}.mkv`], dir);
  const cutS = (Date.now() - t) / 1000;
  writeFileSync(join(dir, 'cut.json'), JSON.stringify({ ...S.cut, segs: S.cut.segs.map(s => ({ ...s, file: 'base.mkv' })), inserts: S.cut.inserts.map(s => ({ ...s, file: at(s.file) })) }));
  for (const f of ['captions.js', 'theme.js']) if (existsSync(at(f))) copyFileSync(at(f), join(dir, f));
  if (S.faces) writeFileSync(join(dir, 'facezone.json'), JSON.stringify(S.faces));
  const env = { ...process.env }; // what assemble.cjs reads comes from the spec alone
  for (const k of Object.values(ENV).flat()) delete env[k];
  Object.assign(env, S.env, { BASE: 'base.mkv', SAMPLE_MUTE: '1', NOSFX: '1', NOBED: '1', MASK_WARNED: '1', STUDIO_CLOUD: 'off' });
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'whole.mp4'], { cwd: dir, env, stdio: ['ignore', 'ignore', 'pipe'] });
  ff(['-i', 'whole.mp4', '-map', '0:v', '-c', 'copy', 'out.mp4'], dir);
  const got = frameCount(join(dir, 'out.mp4'));
  if (got !== S.b - S.a) throw new Error(`chunk ${S.k} has ${got} frames, not ${S.b - S.a}`);
  writeFileSync(join(dir, 'times.json'), JSON.stringify({ cut_s: cutS, assemble_s: (Date.now() - t) / 1000 - cutS }));
  return join(dir, 'out.mp4');
}

// the job folder the chunks are made from (here in the tests, on the render Volume in the cloud): the picture, the masks
// and B-roll as links, a tar of each chunk's frames, and one spec per chunk
export function stage(build, cut, env, chunks, job) {
  const B = resolve(build), upload = [], masks = {}, names = new Map(), put = (src, name) => { link(src, join(job, name)); upload.push(name); return name; };
  const base = put(resolve(B, env.BASE), 'base' + (extname(env.BASE) || '.mp4'));
  const R = createRequire(import.meta.url)('../rules.cjs'), spec = R.maskSpec(cut);
  for (const [k, f] of [['mask', spec.file], ['person', spec.person], ['headMask', cut.headMask]]) if (f && existsSync(resolve(B, f))) masks[k] = put(resolve(B, f), k + '.mkv');
  const layers = KEYS.layers.filter(k => !(env.SAMPLE_FAST && k === 'overlay')).map(k => [k, frameDir(cut[k])]).filter(([k, d]) => d && existsSync(resolve(B, d.dir)));
  for (const f of ['captions.js', 'theme.js']) if (existsSync(join(B, f))) put(join(B, f), f);
  let faces = null; try { faces = JSON.parse(readFileSync(join(B, 'facezone.json'), 'utf8')); } catch { /* no face track */ }
  const specs = chunks.map(([a, b], k) => {
    const c = chunkCut(cut, a, b), stg = join(job, 'stage', String(k));
    for (const key of [...KEYS.layers, ...KEYS.masks]) delete c[key];
    for (const [key, d] of layers) {
      c[key] = `${key}/%04d.png`;
      for (let j = 0; j < b - a; j++) { const src = resolve(B, d.dir, d.file(a + j)); if (existsSync(src)) link(src, join(stg, key, String(j).padStart(4, '0') + '.png')); }
    }
    for (const key of Object.keys(masks)) c[key] = key + '.mkv';
    c.inserts = c.inserts.map(s => { const src = resolve(B, s.file); if (!names.has(src)) names.set(src, put(src, `ins/${names.size}${extname(src)}`)); return { ...s, file: names.get(src) }; });
    mkdirSync(stg, { recursive: true });
    execFileSync('tar', ['-chf', `c${k}.tar`, '-C', stg, '.'], { cwd: job }); upload.push(`c${k}.tar`); // relative, in job: an absolute C:\ path failed every Windows render (12-13)
    const t0 = a / FPS, rows = faces && faces.fps ? Math.round(t0 * faces.fps) : 0;
    return { k, a, b, tar: `c${k}.tar`, base, masks, cut: c, faces: faces && { ...faces, zones: (faces.zones || []).slice(rows) },
      env: { ...Object.fromEntries(ENV.pass.filter(e => env[e]).map(e => [e, env[e]])), ...(env.OVL_OFF ? { OVL_OFF: movedWindows(env.OVL_OFF, t0, b / FPS) } : {}) } };
  });
  rmSync(join(job, 'stage'), { recursive: true, force: true });
  return { upload, chunks: specs };
}

// the sound of the reel, made once here the way Studio's quick preview makes it (kit/studio/quick-render.mjs): the same
// cut.json with its files where the build has them, on a small black picture; the same graph and encoder as a local render
function sound(build, cut, env, dir, len) {
  const B = resolve(build), abs = f => resolve(B, f), R = createRequire(import.meta.url)('../rules.cjs');
  const c = { ...cut, hits: [], inserts: [], segs: (cut.segs || []).map(s => ({ ...s, file: abs(s.file) })) };
  for (const k of [...KEYS.layers, ...KEYS.masks, ...KEYS.here, 'dropHits']) delete c[k];
  if (c.bed && !R.isBed(c.bed)) c.bed = abs(c.bed);
  if (c.sounds) c.sounds = Object.fromEntries(Object.entries(c.sounds).map(([k, s]) => [k, { ...s, file: abs(s.file) }]));
  mkdirSync(dir, { recursive: true });
  if (!Array.isArray(c.sfxHits) && existsSync(join(B, 'sfx-hits.json'))) copyFileSync(join(B, 'sfx-hits.json'), join(dir, 'sfx-hits.json'));
  writeFileSync(join(dir, 'cut.json'), JSON.stringify(c));
  ff(['-f', 'lavfi', '-i', `color=c=black:s=64x114:r=24:d=${(len + 1).toFixed(3)}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'black.mp4'], dir);
  const p = spawn(process.execPath, [join(KIT, 'assemble.cjs'), 'sound.mp4'], { cwd: dir, env: { ...env, BASE: 'black.mp4', SAMPLE_SCALE: '64x114', ...(env.FX_HITS ? { FX_HITS: abs(env.FX_HITS) } : {}) }, stdio: ['ignore', 'inherit', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err += d; });
  const done = new Promise((ok, no) => p.on('close', code => (code ? no(new Error('the sound did not mix: ' + err.trim().split('\n').slice(-3).join(' '))) : ok(join(dir, 'sound.mp4')))));
  return Object.assign(done, { stop: () => p.kill() });
}

// the chunks on Modal: kit/cloud/providers.py render <job> (kit/cloud/modal_bridge.py uploads, calls, brings them back)
export function cloudRun(job, len) {
  return new Promise((ok, no) => {
    const p = spawn(PY, [join(HERE, 'providers.py'), 'render', job], { env: { ...process.env, STUDIO_CLOUD_TIMEOUT: String(Math.round(240 + 4 * len)) }, stdio: ['ignore', 'pipe', 'inherit'] });
    let o = ''; p.stdout.on('data', d => { o += d; });
    p.on('close', () => {
      let head = {}; try { head = JSON.parse(o.trim().split('\n').pop() || '{}'); } catch { /* below */ }
      if (!head.ok) return no(new Error(head.error || 'the cloud did not answer'));
      try { ok(JSON.parse(readFileSync(join(job, 'result.json'), 'utf8'))); } catch (e) { no(e); }
    });
  });
}

// the chunks here, one after another (tests/cloud-render.test.mjs): the same makeChunk() the containers run
export async function localRun(job) {
  const { chunks } = JSON.parse(readFileSync(join(job, 'job.json'), 'utf8')), out = join(job, 'out'), per = [];
  mkdirSync(out, { recursive: true });
  for (const S of chunks) { const t = Date.now(); renameSync(makeChunk({ ...S, root: job, dir: join(job, 'w' + S.k) }), join(out, `${S.k}.mp4`)); per.push({ k: S.k, secs: (Date.now() - t) / 1000 }); }
  return { chunks: per, upload_s: 0, up_bytes: 0, down_bytes: 0 };
}

// the chunks side by side on this machine's own cores: a whole render that runs on one large cloud machine (kit/cloud/modal_whole.py)
export async function sideBySide(job, _len, at = Math.max(1, Math.floor(cpus().length / 3))) {
  const { chunks } = JSON.parse(readFileSync(join(job, 'job.json'), 'utf8')), out = join(job, 'out'), per = [], left = [...chunks];
  mkdirSync(out, { recursive: true });
  // a chunk an earlier pass of this render made from the same things is used again (kit/cloud/chunk-reuse.mjs)
  const U = process.env.STUDIO_CHUNKS ? await import('./chunk-reuse.mjs') : null, pk = U && U.packets(join(job, chunks[0].base)), keys = new Map();
  if (U) for (const S of chunks) { const t = Date.now(), k = U.key(job, S, pk); keys.set(S.k, k); if (U.take(k, join(out, `${S.k}.mp4`))) { left.splice(left.indexOf(S), 1); per.push({ k: S.k, secs: (Date.now() - t) / 1000 }); } }
  if (U && per.length) console.log(`cloud: ${per.length} of ${chunks.length} chunks are the ones of the pass before`);
  const one = S => new Promise((ok, no) => {
    const t = Date.now(), dir = join(job, 'w' + S.k), spec = join(job, `s${S.k}.json`); writeFileSync(spec, JSON.stringify({ ...S, root: job, dir }));
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--chunk', spec], { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', d => { e = (e + d).slice(-1500); });
    p.on('error', no); p.on('close', c => { if (c) return no(new Error(`chunk ${S.k}: ${e}`)); renameSync(join(dir, 'out.mp4'), join(out, `${S.k}.mp4`)); if (U) U.keep(keys.get(S.k), join(out, `${S.k}.mp4`)); per.push({ k: S.k, secs: (Date.now() - t) / 1000 }); ok(); });
  });
  await Promise.all(Array.from({ length: Math.min(at, left.length) }, async () => { while (left.length) await one(left.shift()); }));
  return { chunks: per, upload_s: 0, up_bytes: 0, down_bytes: 0 };
}

// what the containers cost at list price: each container from its start (or from this render's call, when it was still
// up from the last one) to its last chunk, plus its idle wait (scale-down), its cores and memory; and the chunks sent back
export function bill(r) {
  if (!r.cpu) return { containerS: 0, usd: 0 };
  const box = {};
  for (const c of r.chunks) { const s = Math.max(c.boot, c.called ?? c.boot), b = box[c.box] || (box[c.box] = { boot: s, end: c.end }); b.boot = Math.min(b.boot, s); b.end = Math.max(b.end, c.end); }
  const containerS = Object.values(box).reduce((s, b) => s + (b.end - b.boot) + r.idle, 0);
  return { containerS: Math.round(containerS), usd: +(containerS / 3600 * (r.cpu * PRICE.cpu + r.gib * PRICE.gib) + r.down_bytes / 2 ** 30 * PRICE.egress).toFixed(4) };
}

// the whole render: plan, stage, the chunks (run) while the sound is mixed here, then one file. Throws on any failure.
// seconds and min (the shortest reel that goes) are for the tests
export async function render({ build = '.', out, env = process.env, seconds, min, run = cloudRun }) {
  const B = resolve(build), cut = createRequire(import.meta.url)('../fx-mask.cjs').over(JSON.parse(readFileSync(join(B, 'cut.json'), 'utf8')), env), why = unfit(cut, B, env, min);
  if (why) return { skipped: why };
  const P = plan(cut, { seconds }), job = mkdtempSync(join(tmpdir(), 'studio-render-')), t = Date.now(), tmp = out + '.part'; // not an .mp4 a folder listing would show
  let audio = null;
  try {
    const st = stage(B, cut, env, P.chunks, job);
    writeFileSync(join(job, 'job.json'), JSON.stringify({ id: basename(job).replace(/[^a-z0-9-]/gi, '').toLowerCase(), ...st }));
    audio = env.SAMPLE_MUTE ? null : sound(B, cut, env, join(job, 'sound'), P.len);
    audio?.catch(() => {}); // awaited below; a failure of the chunks is the one to say first
    const r = await run(job, P.len), mix = await audio;
    const list = join(job, 'chunks.txt');
    // each chunk exactly as long as its frames, so the demuxer starts the next one on the next frame
    writeFileSync(list, 'ffconcat version 1.0\n' + P.chunks.map(([a, b], k) => `file '${join(job, 'out', `${k}.mp4`).replace(/'/g, "'\\''")}'\nduration ${(b - a) / FPS}\n`).join(''));
    ff(['-f', 'concat', '-safe', '0', '-i', list, ...(mix ? ['-i', mix, '-map', '0:v:0', '-map', '1:a:0'] : ['-map', '0:v:0']), '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', tmp]);
    const got = frameCount(tmp), start = +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', tmp]).toString().trim();
    if (got !== P.frames || Math.abs(start) > 1e-3) throw new Error(`the joined picture has ${got} frames from ${start} s, not ${P.frames} from 0`);
    renameSync(tmp, out);
    try { copyFileSync(join(job, 'sound', 'sound.sounds.json'), out.replace(/\.[^./\\]+$/, '') + '.sounds.json'); } catch { /* no record of the mix */ } // what went into the mix, beside the reel (kit/sound-rule.cjs)
    const { containerS, usd } = bill(r), wall = (Date.now() - t) / 1000, slow = Math.max(...r.chunks.map(c => c.secs));
    const line = { at: new Date().toISOString(), reel: basename(out), seconds: P.len, frames: P.frames, chunks: P.chunks.length, wall_s: +wall.toFixed(1), upload_s: r.upload_s, upload_mb: +(r.up_bytes / 2 ** 20).toFixed(1), slowest_chunk_s: r.backend ? null : slow, container_s: r.backend ? null : containerS, usd: r.backend ? null : usd, price: r.backend ? null : PRICE };
    note(B, line);
    return { ok: true, ...line };
  } finally { if (audio) audio.stop(); rmSync(tmp, { force: true }); rmSync(job, { recursive: true, force: true }); }
}

// build/cloud-render.json: one line per cloud render, kept with the reel's snapshot (kit/snapshots.cjs)
function note(B, line) {
  const f = join(B, 'cloud-render.json'); let all = []; try { all = JSON.parse(readFileSync(f, 'utf8')); } catch { /* first */ }
  writeFileSync(f, JSON.stringify([...all, line].slice(-50), null, 1) + '\n');
}

async function main() {
  const i = process.argv.indexOf('--chunk');
  if (i > 0) { makeChunk(JSON.parse(readFileSync(process.argv[i + 1], 'utf8'))); return 0; }
  const out = resolve(process.argv[2] || 'out.mp4'), backend = createRequire(import.meta.url)('./backend.cjs');
  const inside = !!process.env.STUDIO_INSIDE, choice = inside ? { name: 'this cloud machine' } : backend.pick('picture');
  if (choice.name === 'local') { console.log('Studio is rendering here. ' + choice.why); return 2; }
  const useStages = choice.name === 'remote' || backend.saved(process.env).backend || process.env.STUDIO_STAGES_APP || ENV.pass.some(k => k.startsWith('SAMPLE_') && process.env[k]);
  try {
    const run = inside ? sideBySide : useStages ? (await import('./picture.mjs')).picture : cloudRun;
    const r = await render({ out, run });
    if (r.skipped) { console.log(`cloud: the final picture is made here: ${r.skipped}`); return 2; }
    if (r.usd === null) console.log(`Studio finished ${r.chunks} picture chunks on ${choice.name} in ${r.wall_s} s.`);
    else console.log(`cloud: the final picture in ${r.chunks} chunks on ${choice.name}, ${r.wall_s} s (${r.upload_mb} MB up in ${r.upload_s} s, slowest chunk ${r.slowest_chunk_s} s), about $${r.usd.toFixed(3)} for ${r.container_s} container-seconds at list price`);
    return 0;
  } catch (e) {
    const why = String(e.message || e).split('\n')[0].slice(0, 300);
    console.warn(`cloud: the final picture did not come back (${why}); making it here`);
    try { note(resolve('.'), { at: new Date().toISOString(), reel: basename(out), failed: why }); } catch { /* the build may be read-only */ }
    return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().then(c => process.exit(c));
