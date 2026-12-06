// Type sense, the space between letters and between lines (ideas from Craig and Scala, Designing with Type): big display letters are set tight, small
// capitals and small text a little open, and lowercase is never spread much. Lines of one title stack close enough to read as one block: over-open lines
// drift apart and lose it, and lines too close let the letters of one reach into the next.
// In:  lockups [{ kind, start, end, hero, heroSize, heroTrack, partners: [{ txt, size, track, script }] }] of lockups.json (the overlay records the
//      tracking it drew, in em of each line's size); els: the titles on screen (onscreen.cjs elementsOf)
// Out: tracking(lockups) [{ kind: 'tight letters' | 'open letters' | 'tight small caps', at, end, text, em, caps?, share? }];
//      leading(els) [{ kind: 'loose lines' | 'crowded lines', at, end, a, b, gap }] with gap in heights of the letters; LIMITS
'use strict';
const { alike } = require('./onscreen.cjs');
// in em of the letters' size, on a 1080 x 1920 frame:
// tight: the big word under this runs into one shape, round letters first; Studio's own pairs go to -0.03 (kit/fonts/pairings.json).
// open: big capitals over this lose the shape of the word, and the frame is only 1080 wide: an 8-letter word set 0.08 em open is 0.56 em wider, about
//   12 percent smaller to fit. Studio's own go to +0.02. lower: lowercase is read at its own spacing; spread past this it falls apart into letters.
// smallCaps: a line in capitals at half the big word's size or less (small) runs together under this; Studio's tracked lines are 0.12 to 0.2.
// Lines, in heights of their letters: loose over 1 (a whole line of air between them), crowded under 0.1. Lines laid over each other further than
// overlap are an accent across the big word's foot, on purpose (topics/font-pairing.md), and letters that touch are the text check's (kit/text-check.cjs).
// size: lines as big as each other, to a share
const LIMITS = { tight: -0.04, open: 0.08, lower: 0.05, smallCaps: 0.03, small: 0.5, loose: 1, crowded: 0.1, overlap: -0.25, size: 0.15 };
const caps = s => /\p{L}/u.test(String(s || '')) && String(s) === String(s).toUpperCase(), r3 = x => +(+x).toFixed(3);

function tracking(lockups) {
  const out = [];
  for (const l of (Array.isArray(lockups) ? lockups : []).filter(x => x && x.kind === 'title' && Number.isFinite(+x.heroTrack) && x.heroTrack !== null)) {
    const t = +l.heroTrack, up = caps(l.hero), at = +l.start, end = +(l.end ?? l.start);
    if (t < LIMITS.tight) out.push({ kind: 'tight letters', at, end, text: l.hero, em: r3(t) });
    else if (t > (up ? LIMITS.open : LIMITS.lower)) out.push({ kind: 'open letters', at, end, text: l.hero, em: r3(t), caps: up });
    for (const p of (l.partners || []).filter(x => x && !x.script && Number.isFinite(+x.track) && x.track !== null && +x.size > 0)) {
      if (caps(p.txt) && +p.size <= LIMITS.small * +l.heroSize && +p.track < LIMITS.smallCaps) out.push({ kind: 'tight small caps', at, end, text: p.txt, em: r3(p.track), share: Math.round(+p.size / +l.heroSize * 100) });
      else if (!caps(p.txt) && +p.track > LIMITS.lower) out.push({ kind: 'open letters', at, end, text: p.txt, em: r3(p.track), caps: false });
    }
  }
  return out;
}

function leading(els) {
  const out = [];
  for (const e of (els || []).filter(x => x.kind === 'title')) for (let i = 1; i < e.rows.length; i++) {
    const a = e.rows[i - 1], b = e.rows[i];
    // one block: lines as big as each other, in one colour, one over the other
    if (Math.abs(a.px - b.px) > LIMITS.size * a.px || !alike(a.color, b.color) || Math.min(a.x1, b.x1) <= Math.max(a.x0, b.x0)) continue;
    const gap = (b.y0 - a.y1) / a.px;
    if (gap > LIMITS.loose) out.push({ kind: 'loose lines', at: e.at, end: e.end, a: a.text, b: b.text, gap: +gap.toFixed(1) });
    else if (gap < LIMITS.crowded && gap > LIMITS.overlap) out.push({ kind: 'crowded lines', at: e.at, end: e.end, a: a.text, b: b.text, gap: +gap.toFixed(2) });
  }
  return out;
}

module.exports = { tracking, leading, LIMITS };
