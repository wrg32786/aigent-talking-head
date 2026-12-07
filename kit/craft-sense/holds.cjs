// Craft sense, holds: a line on screen long enough to read it, measured the way HyperFrames measures its films (heygen-com/hyperframes, Apache-2.0:
// packages/cli/src/utils/craftAudit.ts and skills/hyperframes/references/motion.md, read 2026-12-06; the numbers only, no code). A line the viewer must
// read holds about 0.5 s plus 0.3 s a word; a one- or two-word line may hold 0.4 s; the last line of a film holds 2 s. Studio's titles build word by
// word as they are said, so the last word to land also needs a moment on screen before the title goes (the same 0.4 s as a two-word line).
// A word the person says while it is up is heard, not read: only the words on screen nobody says count toward the time to read (a graphic's rows, a
// title's extra words). On the elk drafts of 2026-12-06 counting every word flagged 8 of 10 spoken titles that read fine with the voice.
// In:  els [{ kind, at, end, words: [{ w, a, b }], text }] (kit/type-sense elementsOf: what a draft drew, at and end in seconds, a and b in frames);
//      o { fps, total, said(word, from, to) } the reel's frame rate and length, and whether a word is said in that time (kit/spoken.cjs said)
// Out: holds(els, o) [{ kind: 'unread' | 'last word' | 'last line', at, end, text, held, need }]; need(words) the seconds a line of that many words needs;
//      LIMITS
'use strict';
const LIMITS = { base: 0.5, perWord: 0.3, short: 2, shortFloor: 0.4, lastLine: 2, tail: 0.4, slack: 1 / 24 };
const r2 = x => +(+x).toFixed(2);
// words the eye reads: a word drawn in stages in one spot is one word (elementsOf already keeps it once), punctuation alone is none
const letters = w => /[\p{L}\p{N}]/u.test(String(w.w || ''));
const count = words => (words || []).filter(letters).length;
const need = n => (n <= LIMITS.short ? LIMITS.shortFloor : LIMITS.base + LIMITS.perWord * n);

function holds(els, o = {}) {
  const fps = +o.fps || 24, total = +o.total || 0, said = typeof o.said === 'function' ? o.said : () => false, out = [];
  const worded = (els || []).filter(e => e && (e.kind === 'title' || e.kind === 'graphic') && +e.end > +e.at && count(e.words));
  worded.forEach((e, i) => {
    const n = count(e.words), read = e.words.filter(w => letters(w) && !said(String(w.w), +e.at - 0.5, +e.end + 0.5)).length, held = +e.end - +e.at, want = need(read), last = i === worded.length - 1;
    const landed = Math.max(...e.words.map(w => +w.a / fps).filter(Number.isFinite)), tail = +e.end - landed;
    if (last && held + LIMITS.slack < LIMITS.lastLine) out.push({ kind: 'last line', at: r2(e.at), end: r2(e.end), text: e.text, held: r2(held), need: LIMITS.lastLine, words: n, ends: total > 0 && +e.end >= total - LIMITS.slack });
    else if (read && held + LIMITS.slack < want) out.push({ kind: 'unread', at: r2(e.at), end: r2(e.end), text: e.text, held: r2(held), need: r2(want), words: read });
    else if (n > LIMITS.short && Number.isFinite(landed) && tail + LIMITS.slack < LIMITS.tail) out.push({ kind: 'last word', at: r2(e.at), end: r2(e.end), text: e.text, held: r2(tail), need: LIMITS.tail, words: n });
  });
  return out;
}

module.exports = { holds, need, count, LIMITS };
