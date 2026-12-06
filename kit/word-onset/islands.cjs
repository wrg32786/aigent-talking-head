// Speech islands: the runs of the voice between its pauses, from the audio. Higgsfield (section 4.2): the RMS envelope at 5 ms steps, gaps shorter than 70 ms
// merged, islands shorter than 60 ms dropped. The envelope and what counts as sound are the cut points' own (kit/cutpoints.cjs: 20 ms windows at 5 ms steps,
// sounding at 12 dB over the room's floor, the hiss band too), so a quiet take is read the way its cuts are; Higgsfield's fixed -38 dBFS fits only a voice
// mastered to -16.5 LUFS.
// In:  an envelope of kit/cutpoints.cjs (envelopeSync or envelopeFromSamples)
// Out: islands(env) [[start, end]] in seconds, start at the first sound of the island
'use strict';
const CP = require('../cutpoints.cjs');
const MERGE = 0.07, SHORTEST = 0.06;

function islands(env) {
  if (!CP.isEnv(env)) return [];
  const { act } = CP.activity(env), hop = env.hop, win = env.win, out = [];
  // a frame's window is [i hop, i hop + win]: the first one that sounds has the sound starting in its last step
  const on = i => i * hop + win - hop / 2, off = i => i * hop + hop / 2;
  for (let i = 0; i < act.length;) { if (!act[i]) { i++; continue; } let j = i; while (j + 1 < act.length && act[j + 1]) j++; out.push([on(i), off(j) + win - hop]); i = j + 1; }
  const merged = []; for (const r of out) { const l = merged[merged.length - 1]; if (l && r[0] - l[1] < MERGE) l[1] = r[1]; else merged.push(r.slice()); }
  return merged.filter(([a, b]) => b - a >= SHORTEST).map(([a, b]) => [+Math.max(0, a).toFixed(3), +b.toFixed(3)]);
}
module.exports = { islands, MERGE, SHORTEST };
