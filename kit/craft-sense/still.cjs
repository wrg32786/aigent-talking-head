// Craft sense, still stretches: more than 3 s where nothing on screen changes, after HyperFrames' dead_stretch check (heygen-com/hyperframes, Apache-2.0,
// packages/cli/src/utils/craftAudit.ts deadStretchSec, read 2026-12-06; the number only). A change is a cut, either edge of a B-roll shot, an effect, or a
// title or graphic coming or going. Running captions are left out: they change with every word anyway, and a reel that is only captions over one shot
// is the still stretch this finds. Studio's own cut sense (kit/cut-sense density) asks heated lines for a change; this asks it of the whole reel.
// In:  events [seconds] where something changes; total the reel's length in seconds
// Out: stills(events, total) [{ kind: 'still', at, end, seconds }]; LIMITS
'use strict';
const LIMITS = { still: 3, edge: 0.05 };
const r2 = x => +(+x).toFixed(2);

function stills(events, total) {
  const T = +total || 0; if (!(T > LIMITS.still)) return [];
  const at = [...new Set((events || []).map(Number).filter(t => Number.isFinite(t) && t > LIMITS.edge && t < T - LIMITS.edge).map(r2))].sort((a, b) => a - b);
  const marks = [0, ...at, T], out = [];
  for (let i = 1; i < marks.length; i++) { const d = marks[i] - marks[i - 1]; if (d > LIMITS.still) out.push({ kind: 'still', at: r2(marks[i - 1]), end: r2(marks[i]), seconds: r2(d) }); }
  return out;
}

module.exports = { stills, LIMITS };
