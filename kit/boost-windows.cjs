// The moments a render darkens a little behind its caption words (captions.js "boost", drawn by kit/text-ink.cjs) because
// kit/legibility.py read them under 3:1. They belong to the picture of one render, so every render works them out again
// from what it measured: none is kept from an earlier build (fleet 3: 9 windows of old builds stayed after boost was
// turned off). Each low moment is padded 0.3 s so the halo does not blink on a word, but never across a cut of the
// picture, a seam or the edge of a B-roll insert ("the text shadow switching after the scene does"), nor past the reel.
// In: the build folder, the low spans [[start, end]] the legibility pass found, the cut (segs, inserts) and the reel's length
// Out: captions.js "boost" written as [[start, end]], sorted and merged; clear() says what it took out
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs');
const PAD = 0.3, r2 = x => +x.toFixed(2);
// where the picture changes: the seams of the take and both edges of every B-roll insert
const cutsOf = cut => [...R.timeline(cut).seams, ...(cut.inserts || []).filter(x => x && !x.skip && +x.dur > 0).flatMap(x => [+x.at, +x.at + +x.dur])];
function windows(spans, cut, len) {
  const cuts = cutsOf(cut || {}), out = [];
  for (const [a, b] of spans) {
    let s = Math.max(0, a - PAD), e = Math.min(len, b + PAD);
    for (const c of cuts) { if (c > s && c <= a) s = c; if (c >= b && c < e) e = c; }
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else out.push([s, e]);
  }
  return out.map(([s, e]) => [r2(s), r2(e)]);
}
const capsOf = build => path.join(build, 'captions.js'), write = (f, caps) => fs.writeFileSync(f, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
// before a render draws: the windows of an earlier build go. off: --no-boost, the person turned it off (report 4 item 19). Returns a line for the log, or null
function clear(build, off = false) {
  const f = capsOf(build); if (!fs.existsSync(f)) return null; const caps = R.readCaptions(f), n = (caps.boost || []).length;
  if (!('boost' in caps)) return null; delete caps.boost; write(f, caps);
  return n ? `legibility: ${n} marked moment${n > 1 ? 's' : ''} of an earlier build cleared; ${off ? 'off for this reel' : 'this render is measured afresh'}` : null;
}
// after the legibility pass: the windows of this render, or none. Returns them
function into(build, spans, cut, len) {
  const f = capsOf(build), caps = R.readCaptions(f), w = windows([...spans].sort((x, y) => x[0] - y[0]), cut, len);
  if (w.length) caps.boost = w; else delete caps.boost; write(f, caps); return w;
}
module.exports = { PAD, cutsOf, windows, clear, into };
