// motion-match/compare: does the render move the way the reference moves? Frame by frame, on the places where the text is.
// Motion-faithful by default (what moves, and when, within 80 ms; not what it looks like). Pixel-faithful on request.
// The idea, the 80 ms and 2 % limits and the activity curve come from reanimate's compare.ts (https://github.com/NiazMorshed2007/reanimate,
// MIT, Copyright (c) 2026 Niaz Morshed; see kit/motion-match/LICENSE-reanimate.txt). This is a Node rewrite with two changes:
//   - it scores each piece of text on its own box (from the reference's frames.json), not the whole frame, because a
//     remake has another face and another room and a whole-frame number would fail for the wrong reason;
//   - the auto-align offset counts in BOTH directions and is part of the error (reanimate's issue #9: a negative offset gave a
//     wrong timing error). A render that starts 3 frames early is 0.12 s early, whatever the alignment says.
//
//   LIMITS                                   timing 0.08 s, mismatch 0.02 (pixel mode), floors for "something moved"
//   activity(frames, w, h, rect, thr?, from?, to?)  -> number[]  share of the box's pixels that changed since the frame before
//   rectOf(box, w, h)                       -> { x0, y0, x1, y1 } pixels of a percent box, with a little room round it
//   runsOf(act, floor, from, to)             -> [{ start, end, peak }] stretches of motion (one quiet frame does not split one)
//   alignOffset(refActs, cloneActs, opts)    -> frames the render is shifted by (clone frame = ref frame * scale + offset)
//   regionsFromFrames(F, fps, opts?)         -> [{ id, label, box, f0, f1 }] from a reference's frames.json (kit/frames_log.py)
//   compareRegions({ ref, clone, regions, scale?, offset?, align?, mode?, limit? })
//        ref, clone: { w, h, fps, frames } as decodeGray gives them (same w and h). offset: a number to fix it, else found
//        -> { ok, mode, limits, fps, scale, offset, offsetS, measured, passed, regions[], failed[], warnings[] }   ok is null when nothing moved to measure
//   compareFiles(refFile, cloneFile, F, opts?)   decode both with kit/motion-match/frames.mjs, then compareRegions
import { decodeGray } from './frames.mjs';

export const LIMITS = { timing: 0.08, mismatch: 0.02, floor: 0.01, relFloor: 0.12, pixel: 24, maxShift: 15, minMove: 0.02, pad: 0.4 };
const r3 = x => +(+x).toFixed(3), clampI = (v, a, b) => Math.max(a, Math.min(b, v));

export const rectOf = (box, w, h) => { // box is [x, y, w, h] in percent; a little room round it, at least 2 px
  const px = Math.max(2, 0.15 * box[2] * w / 100), py = Math.max(2, 0.15 * box[3] * h / 100);
  return { x0: clampI(Math.floor(box[0] * w / 100 - px), 0, w - 1), y0: clampI(Math.floor(box[1] * h / 100 - py), 0, h - 1), x1: clampI(Math.ceil((box[0] + box[2]) * w / 100 + px), 1, w), y1: clampI(Math.ceil((box[1] + box[3]) * h / 100 + py), 1, h) };
};
const WHOLE = (w, h) => ({ x0: 0, y0: 0, x1: w, y1: h });

export function activity(frames, w, h, rect, thr = LIMITS.pixel, from = 0, to = frames.length - 1) {
  const out = new Array(frames.length).fill(0), area = Math.max(1, (rect.x1 - rect.x0) * (rect.y1 - rect.y0));
  for (let i = Math.max(1, from); i <= Math.min(frames.length - 1, to); i++) {
    const a = frames[i - 1], b = frames[i]; let n = 0;
    for (let y = rect.y0; y < rect.y1; y++) for (let x = rect.x0 + y * w, e = rect.x1 + y * w; x < e; x++) if (Math.abs(a[x] - b[x]) > thr) n++;
    out[i] = n / area;
  }
  return out;
}
const mismatchAt = (A, B, w, rect, thr) => { let n = 0; for (let y = rect.y0; y < rect.y1; y++) for (let x = rect.x0 + y * w, e = rect.x1 + y * w; x < e; x++) if (Math.abs(A[x] - B[x]) > thr) n++; return n / Math.max(1, (rect.x1 - rect.x0) * (rect.y1 - rect.y0)); };

export function runsOf(act, floor, from, to) {
  const out = []; let cur = null, quiet = 0;
  for (let i = Math.max(0, from); i <= Math.min(act.length - 1, to); i++) {
    if (act[i] > floor) { if (!cur) cur = { start: i, end: i, peak: i }; cur.end = i; quiet = 0; if (act[i] > act[cur.peak]) cur.peak = i; }
    else if (cur && ++quiet > 1) { out.push(cur); cur = null; quiet = 0; }
  }
  if (cur) out.push(cur); return out;
}
// the clone's activity at a reference frame i: frame i * scale + offset, blended between the two frames it falls between
const cloneAt = (act, i, scale, offset) => { const p = i * scale + offset, a = Math.floor(p), f = p - a; return (act[a] ?? 0) * (1 - f) + (act[a + 1] ?? 0) * f; };

export function alignOffset(refActs, cloneActs, { maxShift = LIMITS.maxShift, scale = 1, spans } = {}) {
  const cost = k => { let s = 0, n = 0; refActs.forEach((r, ri) => { const [lo, hi] = spans[ri]; for (let i = lo; i <= hi; i++) { s += Math.abs(r[i] - cloneAt(cloneActs[ri], i, scale, k)); n++; } }); return n ? s / n : 0; };
  const base = cost(0); let best = 0, bestC = base;
  for (let k = -maxShift; k <= maxShift; k++) { const c = cost(k); if (c < bestC - 1e-9 || (Math.abs(c - bestC) < 1e-9 && Math.abs(k) < Math.abs(best))) { best = k; bestC = c; } }
  return bestC < base * 0.95 ? best : 0; // a shift counts only when it clearly explains the curves better than none
}

export function regionsFromFrames(F, fps, { max = 12, sizes = ['big', 'medium'] } = {}) {
  const k = fps / (F.fps || fps), px = Math.max(1, k);
  return (F.texts || []).map((t, i) => ({ t, i })).filter(({ t }) => sizes.includes(t.size) && (t.f1 - t.f0 + 1) * k >= 3).sort((a, b) => b.t.box[2] * b.t.box[3] - a.t.box[2] * a.t.box[3]).slice(0, max)
    .sort((a, b) => a.t.f0 - b.t.f0).map(({ t, i }) => ({ id: 't' + i, label: `${t.size} ${t.color || ''} text ${t.place || ''}`.replace(/\s+/g, ' ').trim(), box: t.box, f0: Math.round(t.f0 * k), f1: Math.max(Math.round(t.f1 * k), Math.round(t.f0 * k) + Math.ceil(px)) }));
}

// the entrance is the stretch of motion that starts near f0, the exit the one that ends near f1
function eventsOf(act, f0, f1, pad) {
  const lo = Math.max(1, f0 - pad), hi = Math.min(act.length - 1, f1 + pad), peak = Math.max(0, ...act.slice(lo, hi + 1)); if (peak < LIMITS.minMove) return { peak, runs: [], in: null, out: null };
  const runs = runsOf(act, Math.max(LIMITS.floor, LIMITS.relFloor * peak), lo, hi), ein = runs.find(r => r.start >= f0 - pad && r.start <= f0 + pad) || null;
  const eout = [...runs].reverse().find(r => r.end >= f1 - pad && r.end <= f1 + pad && r !== ein) || null;
  return { peak, runs, in: ein, out: eout };
}

export function compareRegions({ ref, clone, regions, scale = 1, offset, align = true, mode = 'motion', limit = LIMITS.timing }) {
  if (ref.w !== clone.w || ref.h !== clone.h) throw new Error(`the frames are ${ref.w}x${ref.h} and ${clone.w}x${clone.h}: read both at the same size`);
  const fps = ref.fps, pad = Math.ceil(LIMITS.pad * fps), warnings = [];
  if (Math.abs(clone.fps - ref.fps) > 0.01) warnings.push(`the two were read at ${ref.fps} and ${clone.fps} frames a second`);
  const rects = regions.map(r => rectOf(r.box, ref.w, ref.h)), spans = regions.map(r => [Math.max(1, r.f0 - pad), Math.min(ref.n - 1, r.f1 + pad)]);
  const rAct = rects.map((q, i) => activity(ref.frames, ref.w, ref.h, q, LIMITS.pixel, spans[i][0], spans[i][1]));
  const reach = LIMITS.maxShift + 2, cAct = rects.map((q, i) => activity(clone.frames, clone.w, clone.h, q, LIMITS.pixel, Math.floor(spans[i][0] * scale) - reach, Math.ceil(spans[i][1] * scale) + reach));
  const auto = offset === undefined || offset === null, off = auto ? (align ? alignOffset(rAct, cAct, { scale, spans }) : 0) : Number(offset);
  if (Math.abs(clone.n - ref.n * scale) > fps * 1.5) warnings.push(`the render has ${clone.n} frames and the reference ${ref.n} (times the scale ${r3(scale)}): they may not be the same length`);
  const timed = (a, b) => ({ start: r3(((b.start - a.start) + off / scale) / fps), end: r3(((b.end - a.end) + off / scale) / fps), duration: r3(((b.end - b.start) - (a.end - a.start)) / fps) });
  const out = regions.map((r, ri) => {
    const [lo, hi] = spans[ri], ra = rAct[ri], ca = new Array(ref.n).fill(0); for (let i = lo; i <= hi; i++) ca[i] = cloneAt(cAct[ri], i, scale, off);
    const RE = eventsOf(ra, r.f0, r.f1, pad); if (!RE.in && !RE.out) return { id: r.id, label: r.label, box: r.box, f0: r.f0, f1: r.f1, skipped: 'nothing moves here in the reference' };
    const CE = eventsOf(ca, r.f0, r.f1, pad), events = [];
    for (const kind of ['in', 'out']) {
      const a = RE[kind]; if (!a) continue; const b = CE[kind], err = b ? timed(a, b) : null;
      events.push({ kind, ref: { start: a.start, end: a.end, peak: a.peak, startS: r3(a.start / fps), endS: r3(a.end / fps) }, clone: b ? { start: b.start, end: b.end, peak: b.peak } : null, errorS: err,
        pass: !!err && Math.abs(err.start) <= limit && Math.abs(err.end) <= limit && Math.abs(err.duration) <= limit });
    }
    let mm = 0, n = 0; for (let i = r.f0; i <= Math.min(r.f1, ref.n - 1); i++) { const j = clampI(Math.round(i * scale + off), 0, clone.n - 1); mm += mismatchAt(ref.frames[i], clone.frames[j], ref.w, rects[ri], LIMITS.pixel); n++; }
    const mismatch = r3(n ? mm / n : 0), pass = events.every(e => e.pass) && (mode !== 'pixel' || mismatch <= LIMITS.mismatch);
    return { id: r.id, label: r.label, box: r.box, f0: r.f0, f1: r.f1, events, mismatch, pass };
  });
  const measured = out.filter(r => !r.skipped), failed = measured.filter(r => !r.pass);
  let frame = null; if (mode === 'pixel') { // pixel-faithful: the whole frame too, every frame
    let s = 0, n = 0; for (let i = 0; i < ref.n; i++) { const j = clampI(Math.round(i * scale + off), 0, clone.n - 1); s += mismatchAt(ref.frames[i], clone.frames[j], ref.w, WHOLE(ref.w, ref.h), LIMITS.pixel); n++; }
    frame = { mismatch: r3(s / Math.max(1, n)), pass: s / Math.max(1, n) <= LIMITS.mismatch };
  }
  const ok = !measured.length ? null : !failed.length && (!frame || frame.pass);
  return { ok, mode, limits: { timing: limit, mismatch: LIMITS.mismatch }, fps, scale, offset: off, offsetS: r3(off / scale / fps), aligned: auto && align, measured: measured.length, passed: measured.length - failed.length, regions: out, ...(frame ? { frame } : {}), failed: failed.map(r => r.id), warnings };
}

export function compareFiles(refFile, cloneFile, F, opts = {}) {
  const fps = opts.fps || 25, width = opts.width || 160, ref = decodeGray(refFile, { fps, width, maxSeconds: opts.maxSeconds }), clone = decodeGray(cloneFile, { fps, width, height: ref.h, maxSeconds: opts.maxSeconds });
  const regions = opts.regions || regionsFromFrames(F, fps, opts);
  return { ref, clone, regions, report: compareRegions({ ref, clone, regions, scale: opts.scale || 1, offset: opts.offset, align: opts.align !== false, mode: opts.mode, limit: opts.limit }) };
}
