// The close-ups of a render, part B of its frame review: after every sheet of it is read (render-review.mjs readFrames), the frames where a
// fault hides between two tiles of a sheet, seen bigger. A tile 216 px wide hides a word box that jumps, a pill that stretches for one frame,
// a mask that slips off a word behind the person.
// In:  Studio's state and an output (a render, or a quick render), its fps, frame count and size in px; the files it was made with (shown.json,
//      cut.json, graphics.json, the effects of its pass), found by the output's own name.
// Out: list() the frames and why each one; plan() the pictures to read and their chunks; make() the pictures of a chunk, with ffmpeg in its
//      own process so Studio's server keeps answering.
// What is listed: the first and last 3 frames of the reel; of every word of a caption, title or graphic as it was drawn, and of every effect,
// the first and last 3 frames and the frame after (a word that stays a frame too long, or jumps as it goes); 2 frames each side of every cut
// and of the start and end of every camera move (lean-in, slow-push, a push or punch-in, a B-roll zoom); every frame where a word behind the
// person is up during a camera move. How it is shown (Titus, 12-11): the edge of a word as a crop of its box at full size, with a margin;
// every other frame whole, 540 wide. On ad take 1 that is 124 pictures, about 165k tokens against 21.5k for the sheets, so a quick render the
// agent makes for itself (a draft) gets the sheets only.
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { basename, dirname, join, resolve } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import { moves as cameraMoves } from './camera-review.mjs';
import { ahead } from './as-rendered.mjs';
import { selectOf } from './board-preview.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), LK = require('../look.cjs'), run = promisify(execFile);
const read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const EDGE = 3, SIDE = 2, WHOLE = 540, TALL = 1536, CROPS = 8, BUDGET = 5000;

// the files this output was made with, found by its own name (Studio's record of it), never by which render is newest: a quick render's
// beside it; a render's in its reel-vN.build snapshot, with the words where the judge reads them (judge.mjs subject: an -fx- reel's words
// were drawn again by its pass, into the live draft, before it was written)
const mtime = f => { try { return statSync(f).mtimeMs; } catch { return 0; } };
function filesOf(s, out) {
  const job = join(C.ROOT, 'jobs', s.job), abs = resolve(C.ROOT, out), live = join(job, 'build');
  if (basename(out) === 'quick.mp4') return { quick: true, words: dirname(abs), dir: dirname(abs), live, job };
  const snap = join(job, `reel-v${(basename(out).match(/-v(\d+)\.mp4$/) || [])[1]}.build`), kept = existsSync(join(snap, 'cut.json')), again = /-fx-v\d+\.mp4$/.test(out) && mtime(join(live, 'shown.json')) < mtime(abs);
  return { quick: false, words: !again && kept ? snap : live, dir: kept ? snap : live, live, job };
}
// a word's box as shares of the frame, [x0, y0, x1, y1], cut to the frame (W x H px); null when there is none to crop (missing, not numbers,
// under 2 px either way once cut to the frame, off it), and then the frame is shown whole: a frame is never left out for its box
const boxOf = (w, W, H) => {
  const b = w.box; if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return null;
  const x0 = Math.max(0, b[0]), y0 = Math.max(0, b[1]), x1 = Math.min(1, b[0] + b[2]), y1 = Math.min(1, b[1] + b[3]); return (x1 - x0) * W >= 2 && (y1 - y0) * H >= 2 ? [String(w.kind || 'text'), [x0, y0, x1, y1]] : null;
};
// [{ frame, why, whole, boxes: { caption | title | graphic: [x0, y0, x1, y1] as shares of the frame } }] in frame order. With no cut kept
// (cut.json gone) the reel's ends, its words and its effects are still listed. A video Studio keeps no record of at all (neither its words
// nor its cut: every render and quick render writes both) was not made by a render, and lists nothing
export function list(s, out, fps, frames, W = 1080, H = 1920) {
  const v = filesOf(s, out), cut = read(join(v.dir, 'cut.json')), shown = read(join(v.words, 'shown.json')), at = new Map(), F = t => Math.round(+t * fps);
  if (!cut && !shown) return [];
  const add = (f, why, box) => {
    if (!(f >= 0 && f < frames)) return; const x = at.get(f) || { frame: f, why: [], whole: false, boxes: {} }; at.set(f, x); if (!x.why.includes(why)) x.why.push(why);
    if (!box) { x.whole = true; return; } const [k, b] = box, u = x.boxes[k] || b; x.boxes[k] = [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])];
  };
  // drawn on frames a to b - 1
  const span = (a, b, what, box) => { for (let f = a; f < Math.min(b, a + EDGE); f++) add(f, `${what} comes on`, box); for (let f = Math.max(a, b - EDGE); f < b; f++) add(f, `${what} goes`, box); add(b, `${what} should be gone`, box); };
  const side = (c, what) => { for (let f = c - SIDE; f < c + SIDE; f++) add(f, what); }; // c: the first frame after it
  for (let f = 0; f < EDGE; f++) { add(f, 'the reel starts'); add(frames - 1 - f, 'the reel ends'); }
  const words = ((shown || {}).words || []).filter(w => w && Number.isFinite(+w.a) && Number.isFinite(+w.b)).map(w => ({ ...w, a: Math.round(+w.a), b: Math.round(+w.b), what: `${w.kind || 'text'} "${String(w.w).slice(0, 40)}"`, box: boxOf(w, W, H) }));
  for (const w of words) span(w.a, w.b, w.what, w.box);
  for (const g of read(join(v.dir, 'graphics.json')) || []) if (g && !g.text) span(F(g.start), F(g.end), 'a graphic with no words');
  // the effects drawn into it: a quick render draws the last pass's, a render only has them in its -fx- version (kit/fx.cjs)
  const effects = (v.quick ? ahead(v.live).effects : /-fx-v\d+\.mp4$/.test(out) ? (read(join(v.dir, 'fx.json')) || read(join(v.job, 'fx.json')) || {}).effects : null) || [];
  for (const e of effects) span(F(e.start), F(e.end), `effect ${e.fx}`);
  if (cut) {
    for (const x of R.timeline(cut).segs.slice(1)) side(F(x.start), 'cut');
    for (const x of (cut.inserts || []).filter(x => x && !x.skip)) { side(F(x.at), 'B-roll comes in'); side(F(+x.at + +x.dur), 'B-roll goes'); }
    let look; try { look = LK.open(v.dir).look; } catch { look = { shots: (cut.segs || []).map(() => ({})), inserts: (cut.inserts || []).map(() => ({})) }; }
    for (const m of cameraMoves(cut, look, effects)) {
      const a = F(m.times[0]), b = F(m.times[m.times.length - 1]); side(a, `${m.label} starts`); side(b + 1, `${m.label} ends`);
      for (const w of words.filter(w => w.behind)) for (let f = Math.max(a, w.a); f <= Math.min(b, w.b - 1); f++) add(f, `${w.what} behind the person during ${m.label}`);
    }
  }
  return [...at.values()].sort((p, q) => p.frame - q.frame);
}

// what a picture costs the agent to read, as the model counts it: resized to 1568 px on its long side and 1.15 megapixels at most
export const tokens = (w, h) => { const k = Math.min(1, 1568 / Math.max(w, h), Math.sqrt(1.15e6 / (w * h))); return Math.ceil((w * k) * (h * k) / 750); };
const even = n => n - (n % 2), size = n => Math.max(2, even(n)); // the picture is 4:2:0, so every crop is an even number of pixels
// the pictures, from list() and the output's size: whole frames two side by side, WHOLE px wide; a word edge as the crop of its box at full
// size with a margin, stacked up to TALL px. Each picture has its chunk: pictures in frame order, a chunk at most BUDGET tokens.
// Returns { pictures: [{ kind, frames, chunk, tokens, width? , crops? }], why: { frame: [why] }, chunks, tokens }
export function plan(l, W, H) {
  const pictures = [], whole = l.filter(x => x.whole).map(x => x.frame), w = Math.min(WHOLE, W), h = size(Math.round(H * w / W));
  for (let i = 0; i < whole.length; i += 2) { const fr = whole.slice(i, i + 2); pictures.push({ kind: 'whole', frames: fr, width: w, tokens: tokens(w * fr.length, h) }); }
  // a crop: the box with a margin, wider at the sides, where a pill or a label round the word shows when it stretches. Captions, titles and
  // graphics each fill their own pictures, so a narrow crop is not padded out to a wide one
  const cur = {};
  for (const x of l) for (const [kind, b] of Object.entries(x.boxes)) {
    const m = Math.max(Math.round(24 * H / 1920), Math.round(0.3 * (b[3] - b[1]) * H)), mx = Math.max(m, Math.round(0.25 * (b[2] - b[0]) * W)), c = { frame: x.frame, kind, x: even(Math.max(0, Math.round(b[0] * W) - mx)), y: even(Math.max(0, Math.round(b[1] * H) - m)) };
    c.w = size(Math.min(W, Math.round(b[2] * W) + mx) - c.x); c.h = size(Math.min(H, Math.round(b[3] * H) + m) - c.y);
    let p = cur[kind]; if (!p || p.h + c.h > TALL || p.crops.length >= CROPS) pictures.push(p = cur[kind] = { kind: 'crop', frames: [], crops: [], w: 0, h: 0 });
    p.crops.push(c); p.frames.push(c.frame); p.w = Math.max(p.w, c.w); p.h += c.h;
  }
  for (const p of pictures) if (p.kind === 'crop') p.tokens = tokens(p.w, p.h);
  pictures.sort((a, b) => a.frames[0] - b.frames[0] || (a.kind === 'whole' ? -1 : 1));
  let chunk = -1, sum = Infinity; for (const p of pictures) { if (sum + p.tokens > BUDGET) { chunk++; sum = 0; } p.chunk = chunk; sum += p.tokens; }
  return { pictures, why: Object.fromEntries(l.map(x => [x.frame, x.why])), chunks: chunk + 1, tokens: pictures.reduce((n, p) => n + p.tokens, 0) };
}

// the pictures, each to its file (made again only when it is gone): the frames they need cut once, then each picture put together.
// The frame number is drawn on each frame and crop; the font by its bare name from kit/fonts, so no path is ever quoted into a filter
export async function make(video, pics, files) {
  const need = pics.filter((_, i) => !existsSync(files[i])); if (!need.length) return;
  const frames = [...new Set(need.flatMap(p => p.frames))].sort((a, b) => a - b), tmp = mkdtempSync(join(dirname(files[0]), 'close-')), fonts = join(C.ROOT, 'kit', 'fonts');
  try {
    await run('ffmpeg', ['-v', 'error', '-y', '-i', resolve(video), '-vf', selectOf(frames), '-fps_mode', 'passthrough', '-q:v', '2', join(tmp, '%d.jpg')]);
    const at = f => join(tmp, `${frames.indexOf(f) + 1}.jpg`), num = f => `drawtext=fontfile=JetBrainsMono-VF.ttf:text='${f}':x=8:y=8:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.7`;
    for (const [i, p] of pics.entries()) {
      if (existsSync(files[i])) continue;
      const of = p.kind === 'whole' ? p.frames : p.crops.map(c => c.frame), parts = p.kind === 'whole' ? p.frames.map((f, k) => `[${k}]scale=${p.width}:-2,${num(f)}[v${k}]`) : p.crops.map((c, k) => `[${k}]crop=${c.w}:${c.h}:${c.x}:${c.y},${num(c.frame)},pad=${p.w}:ih:0:0[v${k}]`);
      const graph = `${parts.join(';')};${parts.length > 1 ? `${parts.map((_, k) => `[v${k}]`).join('')}${p.kind === 'whole' ? 'hstack' : 'vstack'}=inputs=${parts.length}` : '[v0]null'}[o]`;
      await run('ffmpeg', ['-v', 'error', '-y', ...of.flatMap(f => ['-i', at(f)]), '-filter_complex', graph, '-map', '[o]', '-frames:v', '1', '-q:v', '2', files[i]], { cwd: fonts });
      if (!existsSync(files[i])) throw new Error('ffmpeg made no picture');
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
