// Close 1-5 frame holes between adjacent full-frame overlays (place full, top,
// frame, stacked-bands or flicker). Planned times often sit off the 24 fps grid, and ffmpeg's trim then
// comes out a frame or two short, so eof_action=pass lets the talking head show
// through: a visible flash. This snaps each insert to the frame grid and, when
// two covering inserts almost touch, extends the earlier one so they overlap by
// one frame. Set keepGap: true on the later insert to leave a planned hole.
'use strict';

const FPS = 24;
const MAX_GAP_FRAMES = 5;

const frameOf = (t, fps = FPS) => Math.round(+t * fps);
const timeOf = (n, fps = FPS) => n / fps;

// A covering insert hides the talking-head frame (or, for "top"/"frame", fills
// the panel so a hole still flashes the full speaker).
function covers(s) {
  if (!s || s.skip || !(+s.dur > 0) || !s.file) return false;
  const p = s.place == null || s.place === '' ? 'full' : s.place;
  return p === 'full' || p === 'top' || p === 'frame' || p === 'stacked-bands' || p === 'flicker';
}

const isFull = s => s.place == null || s.place === '' || s.place === 'full';

function quantize(s, fps = FPS) {
  const a0 = +s.at, d = +s.dur;
  if (!(d > 0) || !Number.isFinite(a0)) return s;
  let a = frameOf(a0, fps), b = frameOf(a0 + d, fps);
  if (b <= a) b = a + 1;
  return { ...s, at: timeOf(a, fps), dur: timeOf(b - a, fps) };
}

// This full-frame scene supplies its own text. Use its actual frame boundaries, without
// the extra transition frame snapInserts may put under the next shot to cover a seam.
function cleanWindow(s) {
  if (!covers(s) || !isFull(s) || s.cleanPicture !== true || !Number.isFinite(+s.at) || !Number.isFinite(+s.dur)) return null;
  const q = quantize(s);
  return { start:q.at, end:timeOf(frameOf(q.at + q.dur)) };
}

// After fps=24 and setpts=PTS-STARTPTS, hold the last frame so the overlay is
// exactly `duration` seconds (same idea as the talking-head tpad in assemble.cjs).
// A 1 s pad is longer than the 5-frame hole we close; stop=-1 can OOM a long insert graph.
// hold: the clip was told to keep its last frame up (kit/studio/lane.mjs), for as long as the insert runs.
function padFilter(duration, hold = false) {
  return `tpad=stop_mode=clone:stop_duration=${hold ? Math.max(1, +duration).toFixed(3) : 1},trim=duration=${(+duration).toFixed(4)}`;
}

function snapInserts(inserts, o = {}) {
  const fps = o.fps || FPS, maxGap = o.maxGapFrames != null ? o.maxGapFrames : MAX_GAP_FRAMES;
  const list = (inserts || []).map(s => quantize({ ...s }, fps));
  const cov = list.map((s, i) => ({ s, i })).filter(x => covers(x.s)).sort((a, b) => +a.s.at - +b.s.at || a.i - b.i);
  for (let k = 0; k < cov.length - 1; k++) {
    const A = cov[k].s, B = cov[k + 1].s;
    if (B.keepGap === true || B.gap === true) continue;
    const endA = frameOf(+A.at + +A.dur, fps), startB = frameOf(+B.at, fps);
    const hole = startB - endA;
    // hole > 0 is a gap; hole === 0 already butts; hole < 0 already overlaps. Two full clips overlap by one frame, the later one over the earlier
    // (one clip on two adjacent beats butted and still flashed a frame); next to a split or a frame they only meet, both would show
    const both = isFull(A) && isFull(B);
    if (hole < 0 || hole > maxGap || (hole === 0 && !both)) continue;
    const startA = frameOf(+A.at, fps);
    if (A.playTo == null) A.playTo = +(+(A.in || 0) + +A.dur).toFixed(6); // the source ends where planned; kit/assemble.cjs holds its last frame over the hole (a clip's baked outro showed, take 3A 12-14)
    A.dur = timeOf(startB - startA + (both ? 1 : 0), fps);
  }
  return list;
}

// Inclusive between() on a frame timestamp would leave an insert on for one extra
// frame. Shift both ends back by half a frame so each insert covers exactly its
// own frames and a neighbour that starts where this one ends takes over cleanly.
function enableWindow(at, dur, fps = FPS) {
  const half = 0.5 / fps;
  return `enable='between(t,${(+at - half).toFixed(5)},${(+at + +dur - half).toFixed(5)})'`;
}

module.exports = { snapInserts, quantize, padFilter, enableWindow, covers, frameOf, timeOf, cleanWindow, FPS, MAX_GAP_FRAMES };

