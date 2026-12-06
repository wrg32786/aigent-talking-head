// Edit sense, pace: the rhythm of the picture and how the reel opens (ideas from Jeff Bartsch, Edit Better). Contrast is what makes the special thing
// stand out, so shots that all run about as long give the eye nothing to notice (rule 14). Enter late: a reel starts on the first word that says
// something, never on quiet or a warm-up, and a shot begins just before its action (rules 18 and 21).
// In:  cuts [seconds] where the picture changes, total the reel's length; words [{ start, end, word }] on the reel clock, in time order
// Out: even(cuts, total, o) [{ kind: 'even', count, mean, spread }]; opening(words, o) [{ kind: 'late start' | 'warm-up', at, end, said }]; LIMITS, WARM
'use strict';
// even: from 6 shots, their lengths spread less than a fifth round the mean. late: the first word after 0.6 s. warm: the first 2 s are read for a warm-up
const LIMITS = { evenFrom: 6, spread: 0.2, late: 0.6, warm: 2 };
// a talk that opens before it says anything: a filler, a hello, "in this video", "today I want to". "So I tried it" is no warm-up
const WARM = /^(?:(?:so|okay|ok|alright|right|well|and)\b[\s,.!]*)*(?:um+|uh+|erm|hi|hey|hello|yo|what'?s up|welcome(?: back)?|in this video|today (?:i|we)(?:'m|'re| am| are)? ?(?:want|going|gonna|will)|let me (?:tell|show) you)\b/i;
const r2 = x => +(+x).toFixed(2);

function even(cuts, total, { from = LIMITS.evenFrom, spread = LIMITS.spread } = {}) {
  const at = [...new Set((cuts || []).map(Number).filter(t => t > 0.05 && t < total - 0.05))].sort((a, b) => a - b), edges = [0, ...at, +total];
  const len = edges.slice(1).map((t, i) => t - edges[i]).filter(d => d > 0.05); if (len.length < from) return [];
  const mean = len.reduce((a, b) => a + b, 0) / len.length, sd = Math.sqrt(len.reduce((a, d) => a + (d - mean) ** 2, 0) / len.length);
  return sd / mean < spread ? [{ kind: 'even', count: len.length, mean: r2(mean), spread: r2(sd / mean) }] : [];
}

function opening(words, { late = LIMITS.late, warm = LIMITS.warm } = {}) {
  const W = (words || []).filter(w => w && String(w.word || '').trim()); if (!W.length) return [];
  const out = [], first = W.filter(w => +w.start < Math.max(warm, +W[0].start + 0.5));
  if (+W[0].start > late) out.push({ kind: 'late start', at: 0, end: r2(W[0].start), said: String(W[0].word).trim() });
  const said = first.map(w => String(w.word).trim()).join(' '), m = WARM.exec(said);
  // said: the first words, so the agent sees what the reel opens on; end: where the warm-up words end
  if (m) { const k = Math.max(1, m[0].trim().split(/\s+/).length), w = W[Math.min(k, first.length) - 1]; out.push({ kind: 'warm-up', at: r2(W[0].start), end: r2(w.end), said: W.slice(0, 6).map(x => String(x.word).trim()).join(' ') }); }
  return out;
}

module.exports = { even, opening, LIMITS, WARM };
