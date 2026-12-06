// Cut sense, scale: one face cut to almost the same size of itself reads as a jump, not as a new shot (the in-between cut, an idea from Walter Murch,
// In the Blink of an Eye). A clear change of size reads as meant, and so does none. The size at a cut is the one the viewer sees: where the shot before
// ends (a push-in ends closer) against where the next one starts.
// In:  shots [{ at, zoom, out }] in reel order: where each starts (seconds), its scale as it starts and as it ends (out is zoom when it holds still);
//      o { same, clear }. shotsOf(cut, look): those shots of a draft, from its cut and look as kit/look.cjs open() gives them
// Out: scaleJumps(shots, o) [{ at, from, to, ratio, change }] the cuts in between, change in percent; shotsOf(cut, look); SAME, CLEAR
'use strict';
const R = require('../rules.cjs'), PF = require('../plan-fidelity/index.cjs');
// under 3% the framing counts as the same, as the plan check counts a push-in (kit/plan-fidelity camera.cjs). From 25% a change reads as a new shot
const SAME = PF.camera.OVER, CLEAR = 1.25, r3 = x => +(+x).toFixed(3);

function scaleJumps(shots, { same = SAME, clear = CLEAR } = {}) {
  const out = [], S = shots || [];
  for (let i = 1; i < S.length; i++) {
    const a = +(S[i - 1].out ?? S[i - 1].zoom) || 1, b = +S[i].zoom || 1, r = Math.max(a, b) / Math.min(a, b);
    if (r > same && r < clear) out.push({ at: +S[i].at, from: r3(a), to: r3(b), ratio: r3(r), change: Math.round((r - 1) * 100) });
  }
  return out;
}
// as kit/assemble.cjs zoomOf draws a segment: its own zoom, every other one punched in when the look punches (a reframed one only with punchRoom), a match
// cut with no zoom of its own framed as the shot before; a push eases closer over the segment (a minus one starts closer), a big punch ends 12% closer
function shotsOf(cut, look = {}) {
  const segs = (cut && cut.segs) || [], T = R.timeline(cut || {}).segs, punch = +look.punch || 0;
  const zoomOf = (g, i) => (i && (g.look || {}).transition === 'match-cut' && g.zoom == null && segs[i - 1].zoom == null ? zoomOf(segs[i - 1], i - 1)
    : (p => (g.zoom != null ? +g.zoom * (g.punchRoom ? p : 1) : p))(1 + (punch && i % 2 === 1 ? punch : 0)));
  return segs.map((g, i) => {
    const z = zoomOf(g, i), m = g.look || {}, push = +m.push || 0;
    return { at: T[i].start, zoom: !m.bigPunch && push < 0 ? z * (1 - push) : z, out: m.bigPunch ? z * (1 + R.PUNCH.big) : push > 0 ? z * (1 + push) : z };
  });
}

module.exports = { scaleJumps, shotsOf, SAME, CLEAR };
