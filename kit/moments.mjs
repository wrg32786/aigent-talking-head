// Moment-picking helpers for long talks: pure functions, no ffmpeg, no Whisper, no network.
// Highlights (kit/highlights.mjs) uses them to size the job by the length of the talk, finish each clip as a whole
// thought (the question that frames an answer is in, the next topic's question is out), drop duplicate picks, and say
// which picks to offer first. An agent reads the transcript as numbered rows with rowsText and windows.
//
// The ideas (pick the moment, not the effect; a clip is a complete question and answer; size the job by the source
// length; keep a floor of picks and a cap; let the model choose whole rows so cuts land on sentence edges) come from
// studying zhouxiaoka/autoclip (MIT). Nothing here is copied from it: the code is our own and works on Studio's
// sentences ({ i, start, end, text }), not on its subtitle rows.

const TERMINAL = /[.?!]["')\]]*$/;
const QUESTION = /\?["')\]]*\s*$/;

// How big a job fits a talk of this length. Product judgment, not a tested truth: revisit when we have real runs.
// short: a 3 to 8 minute take; medium: up to 30 minutes; long: anything longer, which scales with the hours.
export function profileFor(seconds, { maxN = 20 } = {}) {
  const sec = Math.max(0, +seconds || 0), hours = sec / 3600;
  if (sec < 8 * 60) return { tier: 'short', n: 4, min: 15, max: 45, minKeep: 2, maxClips: 6 };
  if (sec < 30 * 60) return { tier: 'medium', n: 8, min: 20, max: 60, minKeep: 3, maxClips: 10 };
  return { tier: 'long', n: Math.min(maxN, Math.max(10, Math.round(8 * hours))), min: 20, max: 75, minKeep: 3, maxClips: maxN };
}

// "m:ss" or "h:mm:ss"
export const clock = sec => {
  const s = Math.max(0, Math.floor(+sec || 0));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// The transcript as one short line per sentence: `row|m:ss|text`. Fewer tokens than JSON, and the agent can answer with
// row numbers (startRow, endRow) instead of times, so a cut can only land on a sentence edge.
export function rowsText(S, { first = 0, last = (S || []).length - 1 } = {}) {
  const out = [];
  for (let k = Math.max(0, first); k <= Math.min((S || []).length - 1, last); k++) out.push(`${S[k].i}|${clock(S[k].start)}|${String(S[k].text).replace(/\s+/g, ' ').trim()}`);
  return out.join('\n');
}

// Windows over a long transcript so one read stays inside a model's context: about `sec` seconds and `chars`
// characters each, sharing `overlap` seconds so a moment on a seam is whole in at least one window.
// Returns [{ first, last, start, end }] as indexes into S.
export function windows(S, { sec = 3600, overlap = 240, chars = 70000 } = {}) {
  if (!S || !S.length) return [];
  const out = [];
  let first = 0;
  while (first < S.length) {
    let last = first, used = S[first].text.length;
    while (last + 1 < S.length && S[last + 1].end - S[first].start <= sec && used + S[last + 1].text.length <= chars) { last++; used += S[last].text.length; }
    out.push({ first, last, start: S[first].start, end: S[last].end });
    if (last + 1 >= S.length) break;
    let back = last;
    while (back > first && S[last].end - S[back].start < overlap) back--;
    first = Math.max(back, first + 1);
  }
  return out;
}

// Row numbers to times. Rows a little outside the talk are pulled in; far outside means the agent misread, so null.
export function rowsToRange(S, startRow, endRow) {
  if (!S || !S.length) return null;
  const a = Math.round(+startRow), b = Math.round(+endRow);
  if (!isFinite(a) || !isFinite(b)) return null;
  const hi = S.length - 1, lo2 = Math.max(0, Math.min(a, b)), hi2 = Math.min(hi, Math.max(a, b));
  if (Math.min(a, b) > hi + 2 || Math.max(a, b) < -2) return null;
  if (lo2 > hi2) return null;
  return { first: lo2, last: hi2, start: S[lo2].start, end: S[hi2].end };
}

const STOP = new Set('the a an and or but so to of in on at for with is are was were be been it this that i you we they he she my your our their me us them do does did have has had not no yes just like um uh what why how'.split(' '));
const words = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
// true when `a` mostly says what `b` says: a question that repeats the opening is a loop, not a new topic
const echoes = (a, b) => { const x = words(a), y = words(b); if (!x.size || !y.size) return false; let hit = 0; for (const w of x) if (y.has(w)) hit++; return hit / Math.min(x.size, y.size) >= 0.6; };
const indexAt = (S, t, tol) => { for (let k = 0; k < S.length; k++) if (S[k].end > t + tol) return k; return -1; };
const lastBefore = (S, t, tol) => { for (let k = S.length - 1; k >= 0; k--) if (S[k].start < t - tol) return k; return -1; };

// Finish a clip as one whole thought. a and b are the clip's start and end in seconds, already on sentence edges.
//  - trailing question: a question near the end with only a stub of an answer after it (a few seconds) is the NEXT topic
//    opening in an interview or podcast, so the clip ends before it. A question that repeats the clip's own opening is a
//    deliberate loop, and a question that is the very last sentence is left alone: we cannot tell a host from a hook
//  - leading question: a question right before the start frames the answer, so it comes in (a clip that opens on the
//    answer alone has no context)
//  - dangling end: a last sentence with no end mark runs on to the sentence that finishes it
// Every change is checked against minSec and maxSec and thrown away if it would break them. Idempotent.
// Returns { start, end, ops }; ops names what changed, empty when nothing did.
export function completeThought(S, a, b, { minSec = 15, maxSec = 90, pad = 0.12, lead = 20, tail = 25, trailing = 20, stub = 6, tol = 0.15, dur } = {}) {
  if (!S || !S.length) return { start: a, end: b, ops: [] };
  let i = indexAt(S, a, tol), j = lastBefore(S, b, tol);
  if (i < 0 || j < i) return { start: a, end: b, ops: [] };
  const ops = [];
  const span = (x, y) => S[y].end - S[x].start;
  const rangeOf = (x, y) => [+Math.max(0, S[x].start - pad).toFixed(2), +Math.min(dur == null ? Infinity : dur, S[y].end + pad).toFixed(2)];

  // a question near the end, followed by only the start of an answer: that is the next topic
  for (let k = j - 1; k > i; k--) {
    if (S[k].start < S[j].end - trailing) break;
    if (QUESTION.test(S[k].text) && S[j].end - S[k].end <= stub && !echoes(S[k].text, S[i].text) && span(i, k - 1) >= minSec) { j = k - 1; ops.push('dropped the next topic\'s question'); break; }
  }
  // a question just before the start frames the answer
  if (i > 0 && QUESTION.test(S[i - 1].text) && !QUESTION.test(S[i].text) && S[i].start - S[i - 1].end <= 1.5 && S[i].start - S[i - 1].start <= lead && span(i - 1, j) <= maxSec) {
    i -= 1; ops.push('added the question that frames the answer');
  }
  // an end with no end mark runs on to the sentence that finishes it
  while (j + 1 < S.length && !TERMINAL.test(S[j].text.trim()) && S[j + 1].end - S[j].end <= tail && span(i, j + 1) <= maxSec) { j++; if (!ops.includes('finished the last sentence')) ops.push('finished the last sentence'); }
  if (!ops.length) return { start: a, end: b, ops };
  const [start, end] = rangeOf(i, j);
  return { start, end, ops };
}

// Two picks that share more than `ratio` of the shorter one are the same moment. The higher score stays.
// items: [{ start, end, score }]. Returns { kept, dropped } with kept in time order.
export function dedupe(items, ratio = 0.5) {
  const kept = [], dropped = [];
  for (const c of [...(items || [])].sort((x, y) => (y.score || 0) - (x.score || 0) || x.start - y.start)) {
    const same = kept.find(o => Math.min(c.end, o.end) - Math.max(c.start, o.start) > ratio * Math.min(c.end - c.start, o.end - o.start));
    if (same) dropped.push({ ...c, sameAs: same.id || null }); else kept.push(c);
  }
  kept.sort((x, y) => x.start - y.start);
  return { kept, dropped };
}

// Which picks to offer first: everything at or over the threshold, topped up to minKeep from the best of the rest, and
// capped at maxClips. Returns the ids as a Set. A floor means a talk with no standout still gets a few offered;
// a cap means a long talk does not get a wall of them.
export function recommend(items, { threshold = 70, minKeep = 2, maxClips = 10 } = {}) {
  const ranked = [...(items || [])].sort((x, y) => (y.score || 0) - (x.score || 0) || x.start - y.start);
  let chosen = ranked.filter(c => (c.score || 0) >= threshold);
  if (chosen.length < minKeep) for (const c of ranked) { if (chosen.length >= minKeep) break; if (!chosen.includes(c)) chosen.push(c); }
  if (chosen.length > maxClips) chosen = chosen.slice(0, maxClips);
  return new Set(chosen.map(c => c.id));
}

// One small record of what was done, so a run can be checked and a regression seen.
export function report({ candidates = [], ops = [], dropped = [], skipped = 0, duration = 0 } = {}) {
  const lens = candidates.map(c => c.seconds != null ? c.seconds : c.end - c.start).filter(x => x > 0);
  const total = lens.reduce((x, y) => x + y, 0);
  return {
    picked: candidates.length, skipped, deduped: dropped.length, finished: ops.filter(o => o.ops && o.ops.length).length,
    seconds: lens.length ? { min: +Math.min(...lens).toFixed(1), max: +Math.max(...lens).toFixed(1), mean: +(total / lens.length).toFixed(1) } : null,
    coverage: duration > 0 ? +Math.min(1, total / duration).toFixed(3) : null,
  };
}
