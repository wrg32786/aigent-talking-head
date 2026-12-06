// Cut sense, density: how often the picture changes follows how heated a line is, and less is more (ideas from Walter Murch, In the Blink of an Eye:
// the rhythm serves the feeling, and fewer cleaner cuts do more). A calm line with a change every second, or a heated one where nothing moves, is out of
// line with what it says; a whole reel with more than a change a second leaves no change room to land.
// In:  cuts [seconds or { at }] the picture changes and effects of the reel; lines [{ n, a, b, cls, said }] (kit/plan-fidelity linesFor; start, end
//      and class are read too) with the classes of kit/script-sense; o { seconds } the length of the reel
// Out: density(cuts, lines, o) [{ kind: 'busy' | 'flat' | 'more with less', n, at, end, cls, heat, count, perSecond, said }]; HEAT, LIMITS
'use strict';
// how heated each kind of line is (kit/script-sense classes); any other is steady and is held to the whole reel's ceiling only
const HEAT = { hook: 'heated', 'contrast-pair': 'heated', turn: 'heated', tagline: 'heated', plain: 'calm', bridge: 'calm', cta: 'calm' };
// calm: busy at a change every 1.5 s or faster, from 2 changes. heated: flat under one change in 3 s, from 2.5 s long. The reel: over one a second
const LIMITS = { calm: 1 / 1.5, heated: 1 / 3, flatFrom: 2.5, reel: 1 };
const r2 = x => +(+x).toFixed(2);

function density(cuts, lines, o = {}) {
  const at = (cuts || []).map(c => +(c && typeof c === 'object' ? c.at : c)).filter(Number.isFinite).sort((x, y) => x - y), out = [];
  for (const L of lines || []) {
    const a = +(L.a ?? L.start), b = +(L.b ?? L.end), cls = L.cls || L.class, heat = HEAT[cls] || 'steady', d = b - a; if (!(d > 0)) continue;
    const count = at.filter(t => t >= a && t < b).length, ps = count / d, row = kind => out.push({ kind, n: L.n ?? null, at: r2(a), end: r2(b), cls, heat, count, perSecond: r2(ps), said: String(L.said || '') });
    if (heat === 'calm' && count >= 2 && ps >= LIMITS.calm) row('busy');
    else if (heat === 'heated' && d >= LIMITS.flatFrom && ps < LIMITS.heated) row('flat');
  }
  const s = +o.seconds || Math.max(0, ...(lines || []).map(L => +(L.b ?? L.end) || 0));
  if (s > 0 && at.length / s > LIMITS.reel) out.push({ kind: 'more with less', n: null, at: 0, end: r2(s), cls: null, heat: null, count: at.length, perSecond: r2(at.length / s), said: '' });
  return out;
}

module.exports = { density, HEAT, LIMITS };
