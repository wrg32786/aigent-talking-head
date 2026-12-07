// Moment-picking helpers for long talks: pure functions, no ffmpeg, no Whisper, no network.
// In: a talk as sentences ({ i, start, end, text }) or a length in seconds, and scored clips
// Out: a size for the job, numbered rows, windows, a finished range, a recommended set, and a short report
// Highlights (kit/highlights.mjs) uses them to size the job by the length of the talk, finish each clip as a whole
// thought (the question that frames an answer is in, the next topic's question is out), drop duplicate picks, and say
// which picks to offer first. An agent reads the transcript as numbered rows with rowsText and windows.
//
// The ideas (pick the moment, not the effect; a clip is a complete question and answer; size the job by the source
// length; offer a floor and a cap of picks; let the model choose whole rows so cuts land on sentence edges; read a long
// talk in overlapping windows) come from studying zhouxiaoka/autoclip (MIT). This is an adaptation, not a copy: the code is
// written for Studio's own sentences ({ i, start, end, text }) in JavaScript, but the shape of the duration tiers, the
// minimum-keep and cutoff numbers in recommend, the overlap window and the overlap-ratio duplicate rule follow theirs, so
// their MIT notice is kept in THIRD_PARTY.md.
import { clock as clockOf } from './studio/cut.mjs';

const TERMINAL = /[.?!]["')\]]*$/;
const QUESTION = /\?["')\]]*\s*$/;

// How big a job fits a talk of this length. These numbers are a starting guess, not a measured truth: revisit them
// after real runs. Three bands by minutes of talk. n is how many moments to look for, min and max the clip length in
// seconds, minKeep the fewest to offer first, maxClips the most to offer first.
const BANDS = [
  { tier: 'short', upTo: 6, n: 4, min: 15, max: 45, minKeep: 2, maxClips: 3 },
  { tier: 'medium', upTo: 25, n: 8, min: 20, max: 60, minKeep: 3, maxClips: 5 },
];
export function profileFor(seconds, { maxN = 20 } = {}) {
  const sec = Math.max(0, +seconds || 0), band = BANDS.find(b => sec < b.upTo * 60);
  if (band) { const { upTo, ...rest } = band; return rest; }
  const perHour = 9, n = Math.min(maxN, Math.max(10, Math.round(perHour * sec / 3600)));
  return { tier: 'long', n, min: 20, max: 75, minKeep: 3, maxClips: 8 };
}

// "m:ss" or "h:mm:ss", the same clock Studio's Cut step uses
export const clock = clockOf;

// The transcript as one short line per sentence: `row|m:ss|text`. Fewer tokens than JSON, and the agent can answer with
// row numbers (startRow, endRow) instead of times, so a cut can only land on a sentence edge.
export function rowsText(S, { first = 0, last = (S || []).length - 1 } = {}) {
  const out = [];
  for (let k = Math.max(0, first); k <= Math.min((S || []).length - 1, last); k++) out.push(`${S[k].i}|${clock(S[k].start)}|${String(S[k].text).replace(/\s+/g, ' ').trim()}`);
  return out.join('\n');
}

// Windows over a long transcript so one read fits a model's context. Each window holds at most `sec` seconds and
// `chars` characters of text (the text is counted twice over in a reply, so keep chars modest), and the next window
// starts `overlap` seconds before the last one ended, so a moment sitting on a seam is whole in at least one window.
// Returns [{ first, last, start, end }] as indexes into S.
export function windows(S, { sec = 1500, overlap = 120, chars = 30000 } = {}) {
  const out = [];
  let from = 0;
  while (S && from < S.length) {
    let to = from, size = 0;
    while (to < S.length && (to === from || (S[to].end - S[from].start <= sec && size + S[to].text.length <= chars))) size += S[to++].text.length;
    to -= 1;
    out.push({ first: from, last: to, start: S[from].start, end: S[to].end });
    if (to >= S.length - 1) break;
    const seam = S[to].end - overlap;
    let next = from + 1;
    while (next < to && S[next].start < seam) next++;
    from = next;
  }
  return out;
}

// Row numbers to times. A row a little outside the talk is pulled in; either end far outside means the agent misread, so null.
export function rowsToRange(S, startRow, endRow) {
  if (!S || !S.length) return null;
  const a = Math.round(+startRow), b = Math.round(+endRow);
  if (!isFinite(a) || !isFinite(b)) return null;
  const hi = S.length - 1;
  if (a < -2 || b < -2 || a > hi + 2 || b > hi + 2) return null;
  const lo2 = Math.max(0, Math.min(hi, Math.min(a, b))), hi2 = Math.min(hi, Math.max(0, Math.max(a, b)));
  return { first: lo2, last: hi2, start: S[lo2].start, end: S[hi2].end };
}

// How much room there is to breathe before or after sentence k: never more than `pad`, and never into the neighbour.
export function edgePad(S, k, side, pad = 0.12) {
  if (!S || !S[k]) return 0;
  if (side === 'before') {
    const prev = k > 0 ? S[k - 1].end : 0;
    const gap = S[k].start - prev;
    return +Math.min(pad, Math.max(0, gap / 2)).toFixed(2);
  }
  const next = k < S.length - 1 ? S[k + 1].start : Infinity;
  const gap = next - S[k].end;
  return +Math.min(pad, Math.max(0, Number.isFinite(gap) ? gap / 2 : pad)).toFixed(2);
}

const STOP = new Set('the a an and or but so to of in on at for with is are was were be been it this that i you we they he she my your our their me us them do does did have has had not no yes just like um uh what why how'.split(' '));
const words = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
// true when `a` mostly says what `b` says: a question that repeats the opening is a loop, not a new topic
const echoes = (a, b) => { const x = words(a), y = words(b); if (!x.size || !y.size) return false; let hit = 0; for (const w of x) if (y.has(w)) hit++; return hit / Math.min(x.size, y.size) >= 0.6; };
const indexAt = (S, t, tol) => { for (let k = 0; k < S.length; k++) if (S[k].end > t + tol) return k; return -1; };
const lastBefore = (S, t, tol) => { for (let k = S.length - 1; k >= 0; k--) if (S[k].start < t - tol) return k; return -1; };

// A tag question asks nothing new ("right?", "you know?"), so it does not frame an answer.
const TAG = /(?:^|,\s*)(?:right|okay|ok|yeah|yes|no|you know|isn't it|aren't they|don't you think|see|huh|eh)\s*\?["')\]]*\s*$/i;

// Finish a clip as one whole thought. a and b are the clip's start and end in seconds, already on sentence edges.
//  - leading question: a question right before the start frames the answer, so it comes in (a clip that opens on the
//    answer alone has no context). A tag question ("right?") does not count.
//  - trailing question: a question at the end, or near the end with only the unfinished start of an answer after it,
//    is the NEXT topic opening, so the clip ends before it. A tag, a question that repeats the clip's own opening, a
//    question with a finished answer after it, or a drop that would make the clip too short, is left alone.
//  - dangling end: a last sentence with no end mark runs on to the sentence that finishes it
// Every change is checked against minSec and maxSec and thrown away if it would break them. A side that does not move keeps
// its original time (so a trimmed edge stays trimmed). It repeats until nothing more changes (three passes at most), so a
// second call on its own answer changes nothing. Pass exact: true to leave a range alone.
// Returns { start, end, ops }; ops names what changed, empty when nothing did.
export function completeThought(S, a, b, o = {}) {
  let cur = { start: a, end: b, ops: [] };
  if (o.exact || !S || !S.length) return cur;
  for (let pass = 0; pass < 3; pass++) {
    const next = finishOnce(S, cur.start, cur.end, o);
    if (!next.ops.length) break;
    cur = { start: next.start, end: next.end, ops: [...new Set([...cur.ops, ...next.ops])] };
  }
  return cur;
}

function finishOnce(S, a, b, { minSec = 15, maxSec = 90, pad = 0.12, lead = 20, tail = 25, trailing = 20, stub = 6, tol = 0.15, dur } = {}) {
  const i0 = indexAt(S, a, tol), j0 = lastBefore(S, b, tol);
  if (i0 < 0 || j0 < i0) return { start: a, end: b, ops: [] };
  let i = i0, j = j0;
  const ops = [];
  const span = (x, y) => S[y].end - S[x].start;
  const finished = k => TERMINAL.test(S[k].text.trim());

  // the answer to the question at k is finished just past the clip's end (a pause mid-answer): keep the question
  const answeredSoon = k => j + 1 < S.length && finished(j + 1) && !QUESTION.test(S[j + 1].text) && S[j + 1].end - S[k].end <= stub + 2;
  // a question that is the last sentence, or near the end with only the unfinished start of an answer after it
  for (let k = j; k > i; k--) {
    if (S[k].start < S[j].end - trailing) break;
    if (!QUESTION.test(S[k].text) || TAG.test(S[k].text) || echoes(S[k].text, S[i].text)) continue;
    if (k < j && (finished(j) || answeredSoon(k) || S[j].end - S[k].end > stub)) continue;
    if (span(i, k - 1) >= minSec) { j = k - 1; ops.push("dropped the next topic's question"); break; }
  }
  // a question just before the start frames the answer
  if (i > 0 && QUESTION.test(S[i - 1].text) && !TAG.test(S[i - 1].text) && !QUESTION.test(S[i].text) && S[i].start - S[i - 1].end <= 1.5 && S[i].start - S[i - 1].start <= lead && span(i - 1, j) <= maxSec) {
    i -= 1; ops.push('added the question that frames the answer');
  }
  // an end with no end mark runs on to the sentence that finishes it
  // (look at most two sentences ahead for one that ends properly and is not a question; with no end marks at all, stay put)
  if (!finished(j)) {
    for (let k = j + 1; k <= j + 2 && k < S.length; k++) {
      if (S[k].end - S[j].end > tail || span(i, k) > maxSec) break;
      if (finished(k) && !QUESTION.test(S[k].text)) { j = k; ops.push('finished the last sentence'); break; }
    }
  }
  if (!ops.length) return { start: a, end: b, ops };
  const start = i === i0 ? a : +Math.max(0, S[i].start - edgePad(S, i, 'before', pad)).toFixed(2);
  const end = j === j0 ? b : +Math.min(dur == null ? Infinity : dur, S[j].end + edgePad(S, j, 'after', pad)).toFixed(2);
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

// Which picks to offer first. Rank by score; offer every pick at or over the threshold, but never fewer than minKeep
// (so a talk with no standout still gets a few) and never more than maxClips (so a long talk gets no wall of them).
// Returns the ids as a Set.
export function recommend(items, { threshold = 70, minKeep = 2, maxClips = 10 } = {}) {
  const ranked = [...(items || [])].sort((x, y) => (y.score || 0) - (x.score || 0) || x.start - y.start);
  const over = ranked.filter(c => (c.score || 0) >= threshold).length;
  return new Set(ranked.slice(0, Math.min(maxClips, Math.max(minKeep, over))).map(c => c.id));
}

// One small record of what was done, so a run can be checked and a regression seen.
export function report({ candidates = [], dropped = [], skipped = 0, duration = 0 } = {}) {
  const lens = candidates.map(c => c.seconds != null ? c.seconds : c.end - c.start).filter(x => x > 0);
  const total = lens.reduce((x, y) => x + y, 0);
  return {
    picked: candidates.length, skipped, deduped: dropped.length, finished: candidates.filter(c => c.finished && c.finished.length).length,
    seconds: lens.length ? { min: +Math.min(...lens).toFixed(1), max: +Math.max(...lens).toFixed(1), mean: +(total / lens.length).toFixed(1) } : null,
    coverage: duration > 0 ? +Math.min(1, total / duration).toFixed(3) : null,
  };
}

// What get_highlights returns. The first window includes the candidates, the brief and the talk facts; later
// windows are only the rows for that stretch, so a long talk is not sent twice.
export function toolView(h, windowArg) {
  const wins = windows(h.sentences || []);
  const idx = windowArg == null || windowArg === '' ? 0 : Math.max(0, Math.min(Math.max(0, wins.length - 1), Math.round(+windowArg) || 0));
  const w = wins[idx];
  const slice = { window: w ? idx : undefined, windows: wins.length > 1 ? wins : undefined, rows: w ? rowsText(h.sentences, w) : undefined };
  if (idx > 0) return slice;
  return {
    source: h.source, duration: h.duration, long: h.long, n: h.n, min: h.min, max: h.max, tier: h.tier,
    scoredBy: h.scoredBy, pending: h.pending, tx: h.tx, usedAsTake: h.usedAsTake, report: h.report,
    candidates: (h.candidates || []).map(c => ({ id: c.id, start: c.start, end: c.end, seconds: c.seconds, score: c.score, reason: c.reason, text: c.text, keep: c.keep, recommended: c.recommended, overlaps: c.overlaps, finished: c.finished })),
    brief: h.brief, ...slice
  };
}
