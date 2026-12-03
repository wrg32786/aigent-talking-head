// Close 1-5 frame holes between adjacent full-frame overlays (place full, top or
// frame). Planned times often sit off the 24 fps grid, and ffmpeg's trim then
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
  return p === 'full' || p === 'top' || p === 'frame';
}

function quantize(s, fps = FPS) {
  const a0 = +s.at, d = +s.dur;
  if (!(d > 0) || !Number.isFinite(a0)) return s;
  let a = frameOf(a0, fps), b = frameOf(a0 + d, fps);
  if (b <= a) b = a + 1;
  const out = { ...s, at: timeOf(a, fps), dur: timeOf(b - a, fps) };
  if (s.in != null && Number.isFinite(+s.in)) out.in = timeOf(frameOf(+s.in, fps), fps);
  return out;
}

// After fps=24 and setpts=PTS-STARTPTS, hold the last frame so the overlay is
// exactly `duration` seconds (same idea as the talking-head tpad in assemble.cjs).
function padFilter(duration) {
  return `tpad=stop_mode=clone:stop_duration=0.25,trim=duration=${(+duration).toFixed(4)}`;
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
    // hole > 0 is a gap, hole === 0 is a perfect butt; both get a 1-frame overlap
    if (hole > maxGap) continue;
    if (hole < 0) continue; // already overlaps
    const startA = frameOf(+A.at, fps);
    A.dur = timeOf(startB + 1 - startA, fps);
  }
  return list;
}

module.exports = { snapInserts, quantize, padFilter, covers, frameOf, timeOf, FPS, MAX_GAP_FRAMES };
