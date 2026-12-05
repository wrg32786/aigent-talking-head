// motion-match/manner: how the big titles of a video come in, and where they stand, whatever they say. Two videos with other words
// can be held next to each other by it: a reel whose titles slide in all over the place, and one where each is simply there on top.
//   manner(F, decoded, { fps? })   F: a video's frames.json (kit/frames_log.py), decoded: what frames.mjs decodeGray gives at `fps` (25)
//        -> { titles, moves, low }   moves: the share that takes 3 frames or more to come in. low: the share that does not stand above the head
import { activity, rectOf, runsOf, LIMITS } from './compare.mjs';

const LONG = 3, r2 = x => +(+x).toFixed(2);
export function manner(F, decoded, { fps = 25 } = {}) {
  const k = fps / (F.fps || fps), T = (F.texts || []).filter(t => t.size === 'big' && (t.f1 - t.f0) * k >= 5 && t.box[2] * t.box[3] >= 120), took = [];
  for (const t of T) {
    const f0 = Math.round(t.f0 * k), lo = Math.max(1, f0 - 3), hi = Math.min(decoded.n - 1, f0 + 15), act = activity(decoded.frames, decoded.w, decoded.h, rectOf(t.box, decoded.w, decoded.h), LIMITS.pixel, lo, hi), peak = Math.max(0, ...act.slice(lo, hi + 1));
    const run = peak >= LIMITS.minMove && runsOf(act, Math.max(LIMITS.floor, 0.2 * peak), lo, hi).find(r => r.end >= f0 - 1); if (run) took.push(run.end - run.start + 1);
  }
  const seen = T.filter(t => t.place && t.place !== 'no person on screen');
  return { titles: T.length, moves: took.length ? r2(took.filter(n => n >= LONG).length / took.length) : 0, low: seen.length ? r2(seen.filter(t => t.place !== 'above the head').length / seen.length) : 0 };
}
