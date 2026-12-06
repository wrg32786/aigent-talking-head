// Edit sense, sound: the music against the cuts and the voice (ideas from Jeff Bartsch, Edit Better). A cut on the beat calls attention to itself, so it
// is kept for what should be felt, and the other cuts fall where the speech pauses (rule 24). The voice is the backbone of the mix: it is set first and
// the rest sits under it; when the words are hard to hear, the rest comes down (rules 37 and 48). Studio's own pace puts the music 14 to 20 dB under the
// voice (kit/brain.cjs musicDb, by energy), so music set louder than its punchiest pace competes with the words.
// In:  cuts [seconds] where the picture changes, beats [seconds] of the music on the reel clock (build/beat-grid.json), total the reel's length;
//      music { bed, bedVol }: the bed of a cut (a kit/music name or a file) and its gain as kit/assemble.cjs mixes it
// Out: onBeat(cuts, beats, total, o) [{ kind: 'on the beat', count, of, share, chance }]; musicLevel(music) [{ kind: 'music level', under, loudest, vol }]:
//      under is how many dB the music sits under the voice; LIMITS, LOUDEST
'use strict';
const R = require('../rules.cjs'), BR = require('../brain.cjs');
// on: a cut within 0.06 s of a beat (a frame and a half) is on it. From 6 cuts, 60% on the beat and twice what chance would put there. bedVol: what
// kit/assemble.cjs mixes a bed at when the cut gives none. lufs: every library bed is matched to -13 LUFS (kit/music/add.mjs)
const LIMITS = { on: 0.06, from: 6, share: 0.6, bedVol: 0.22, lufs: -13 };
// the music of Studio's punchiest pace, in dB under the voice: the most it ever sets
const LOUDEST = Math.min(...BR.ENERGIES.map(e => BR.paceOf(BR.TYPES[0], e).musicDb));
const r2 = x => +(+x).toFixed(2);

function onBeat(cuts, beats, total, o = {}) {
  const C = (cuts || []).map(Number), B = (beats || []).map(Number); if (!B.length || C.length < LIMITS.from || !(total > 0)) return [];
  const on = C.filter(c => B.some(b => Math.abs(b - c) <= LIMITS.on)).length, share = on / C.length, chance = Math.min(1, 2 * LIMITS.on * B.length / total);
  return share >= Math.max(LIMITS.share, 2 * chance) ? [{ kind: 'on the beat', count: on, of: C.length, share: r2(share), chance: r2(chance) }] : [];
}

function musicLevel({ bed, bedVol } = {}) {
  if (!bed) return [];
  const vol = +bedVol || LIMITS.bedVol, lufs = (R.isBed(bed) && +R.BEDS[bed].lufs) || LIMITS.lufs, under = -20 * Math.log10(vol) - (lufs - LIMITS.lufs);
  // half a dB of room: the punchiest pace's own gain is rounded (0.2 for 14 dB)
  return under + 0.5 < LOUDEST ? [{ kind: 'music level', under: +under.toFixed(1), loudest: LOUDEST, vol }] : [];
}

module.exports = { onBeat, musicLevel, LIMITS, LOUDEST };
