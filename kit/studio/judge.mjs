// The strict judge (MCP studio_judge): numbers with times, never an opinion. It looks at a finished video (a render, or the
// quick render of a draft, kit/studio/quick-render.mjs) and at each reference with the same frame reader (kit/frames_log.py, every frame), and at every
// word the video should show: where the overlay draws it (shown.json, kit/render.mjs) and if it is really there on the
// frames (kit/judge_frames.py). Each check passes or fails, with what we have, what the reference has, when, and what to
// change. Saved in jobs/<job>/review/judge-<video>.json. A video with open flags says so wherever Studio shows it.
//   node kit/studio/judge.mjs --name <job> [--on quick]      the last step of every render and quick render
// (measuring a video against its original frame by frame is an idea from HyperFrames, looking at every cut of a render
//  before anyone sees it one from browser-use/video-use; the code is ours)
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, join, resolve } from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as BP from './board-preview.mjs';
import { newest } from './render-review.mjs';
import * as QR from './quick-render.mjs';
import * as MEM from './memory.mjs';
import * as MM from '../motion-match/index.mjs';
import { PY } from '../logo-fetch.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), SP = require('../spoken.cjs'), WC = require('../word-cover.cjs'), CL = require('../caption-look.cjs'), PFR = require('../plan-fidelity/rendered.cjs'), CS = require('../cut-sense/index.cjs'), ES = require('../edit-sense/index.cjs'), TS = require('../type-sense/index.cjs'), run = promisify(execFile), ME = fileURLToPath(import.meta.url);
const GP = require('../grade-pick.cjs'); // the grade they picked, measured on the video's own frames (lap5e)
const SR = require('../sound-rule.cjs'); // the sound ask, on the record of the video's own mix (lap5f)
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const r2 = x => +(+x).toFixed(2), clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, mean = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), mid = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
// late, early: seconds between a word said and the word on screen. cta: seconds the word of the ask stands there. key: the same
// for any other big word. cut: how far a cut may sit from where the reference has it. The pairs are ours as a share of theirs
export const LIMITS = { late: 0.2, early: 0.4, cta: R.CTA_HOLD, key: 0.4, cut: 0.4, pace: [0.75, 1.35], density: [0.7, 1.9], size: [0.7, 1.6], color: 14, empty: 1.5, seen: 0.1, change: 5 };

// ---------- every word: said, drawn, and there on the frames ----------
const UNIT = /^(percent|dollars?|euros?|pounds?|cents?)$/, UM = /^(u+h+m*|u+m+|er+m*|hm+)$/;
// "ten thousand dollars" is on screen as $10,000: which spoken words each number on screen stands for
function numbers(spoken, shown) {
  const by = new Map(), T = spoken.map(w => SP.tokens(w.word));
  shown.words.forEach((x, xi) => { const d = SP.tokens(x.w).find(t => /^\d/.test(t)); if (!d) return;
    for (let i = 0; i < T.length; i++) if (Math.abs(spoken[i].start - x.a / shown.fps) < 1.7 && SP.numberTokens(T[i].slice(0, 1)).length) for (let n = 1; n <= 5 && i + n <= T.length; n++) { const t = T.slice(i, i + n).flat(); if (!SP.numberTokens(t).includes(d)) continue; for (let k = i; k < i + n + (T[i + n] && UNIT.test(T[i + n][0]) ? 1 : 0); k++) if (!by.has(k)) by.set(k, xi); return; } });
  return by;
}
// spoken [{ start, end, word }], shown (shown.json), seen [share of the letters found on the frames, for each shown word] or null.
// Returns the same words with on (when it comes up), off (how late that is), hold (how long it stands there) and why it is missing.
// hidden: the windows where an effect takes the words away and fills the frame itself: what is missing there is not a mistake
export function wordsOnScreen(spoken, shown, seen = null, hidden = [], flips = []) {
  // a small word a brush line leaves out (kit/brush-title.cjs: one brush word, as the reel the style is from has it) is the title's, not a missing word
  const left = w => (shown.left || []).some(x => w.start >= x.a - 0.2 && w.start <= x.b && Math.abs(x.t - w.start) < 0.6 && SP.tokens(x.w).join() === SP.tokens(w.word).join());
  const fps = shown.fps, there = i => !seen || seen[i] == null || seen[i] >= LIMITS.seen, pool = shown.words.flatMap((x, i) => SP.tokens(x.w).map(t => ({ t, x, i, used: false })));
  // the one that is up while it is said comes first (a whole phrase may be up since its first word), then the nearest
  const up = (x, w) => x.a / fps < w.start + 0.15 && x.b / fps > w.start + 0.02, away = (x, w) => Math.abs(x.a / fps - w.start) + (up(x, w) ? 0 : 9);
  const pick = (t, w, ok) => pool.filter(p => !p.used && ok(p.t, t) && (up(p.x, w) || (Math.abs(p.x.a / fps - w.start) < 1.7 && p.x.b / fps > w.start - 0.1))).sort((a, b) => away(a.x, w) - away(b.x, w))[0];
  const num = numbers(spoken, shown), out = spoken.map((w, k) => {
    const tk = SP.tokens(w.word), row = { word: String(w.word).trim(), start: w.start, end: w.end }; if (!tk.length || tk.every(t => UM.test(t))) return null;
    const hit = tk.map(t => { const p = pick(t, w, (a, b) => !!SP.matchKind(b, a) && !(b.startsWith(a) && b.length - a.length > 1)); /* "thr" is not three yet */ if (p) p.used = true; return p; }).filter(Boolean);
    const h = hit[0] || (num.has(k) ? { x: shown.words[num.get(k)], i: num.get(k), num: true } : null);
    if (!h) { const part = tk[0].length > 2 && pick(tk[0], w, (a, b) => a.length > 1 && a.length < b.length && b.startsWith(a)); if (part) part.used = true; return { ...row, why: part ? 'cut off' : 'not drawn' }; }
    const full = h.x.full || [h.x.a, h.x.b]; return { ...row, i: h.i, unit: `${h.x.at}@${h.x.a}`, on: r2(h.x.a / fps), off: h.num ? 0 : r2(h.x.a / fps - w.start), hold: r2((full[1] - full[0]) / fps), px: h.x.px, color: h.x.color, kind: h.x.kind, ...(h.x.b - h.x.a < fps * 0.13 && !h.num ? { why: 'cut off' } : there(h.i) ? {} : { why: 'covered' }) };
  }).filter(w => w && !(w.why && hidden.some(z => w.start > z.start - 0.2 && w.start < z.end)) && !(w.why && left(w)));
  // A caption or static title can show a whole phrase at once. A spoken title has a cue for each word.
  const timed = new Set(flips.filter(f => f.mode === R.TITLE_MODE && (f.phrase || f.words?.length)).map(f => f.start));
  const grouped = out.filter(w => w.unit && !(w.kind === 'title' && timed.has(shown.words[w.i].at)));
  for (const u of new Set(grouped.map(w => w.unit))) {
    const line = grouped.filter(w => w.unit === u);
    if (line.length < 2) continue;
    const first = Math.min(...line.map(w => w.start));
    for (const w of line) w.off = r2(w.on - first);
  }
  return out;
}

// ---------- what a frame record says (frames.json) ----------
export function measures(F) {
  const T = F.texts, N = F.frames, up = new Array(N).fill(0); for (const x of T) for (let f = x.f0; f <= Math.min(N - 1, x.f1); f++) up[f]++;
  let empty = 0, run = 0; for (const n of up) { run = n ? 0 : run + 1; empty = Math.max(empty, run); } const big = T.filter(x => x.size === 'big');
  return { seconds: F.seconds, luma:F.per?.light?.length?mean(F.per.light):null, onScreen: r2(mean(up)), newPerSecond: r2(T.length / F.seconds), withText: r2(up.filter(Boolean).length / N), longestEmpty: r2(empty / F.fps), bigHeight: big.length ? mid(big.map(x => x.box[3])) : null, bigHold: big.length ? r2(mid(big.map(x => (x.f1 - x.f0 + 1) / F.fps))) : null,
    cuts: F.events.filter(e => e.type === 'cut' || e.type === 'transition').map(e => e.t), captions: CL.band(F) };
}
// which cut of ours answers which of theirs: in order, as close as can be. Returns { pairs: [[ours, theirs]], missed, extra }
export function alignCuts(ours, theirs, tol = LIMITS.cut) {
  const n = ours.length, m = theirs.length, D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i && j ? 0 : i + j)));
  const cost = (i, j) => { const d = Math.abs(ours[i] - theirs[j]); return d <= tol ? d / tol : 9; };
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost(i - 1, j - 1));
  const pairs = [], missed = [], extra = []; let i = n, j = m;
  while (i || j) { if (i && j && D[i][j] === D[i - 1][j - 1] + cost(i - 1, j - 1) && cost(i - 1, j - 1) < 9) { pairs.unshift([ours[--i], theirs[--j]]); } else if (i && D[i][j] === D[i - 1][j] + 1) extra.unshift(ours[--i]); else missed.unshift(theirs[--j]); }
  return { pairs, missed, extra };
}
const lab = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }), f = v => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116), x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
// how far apart two colors look: under 3 nobody sees it, over 14 it is another color
export const colorDistance = (a, b) => { const A = lab(a), B = lab(b); return Math.round(Math.hypot(...A.map((v, i) => v - B[i]))); };

// ---------- the checks ----------
// ours: { seconds, words (wordsOnScreen), cuts: [{ at, transition, change, black, stray }], m (measures), face: [...], overlap: [...],
//         text: what the text check found, colors: { key, small } confirmed, hasText: captions or titles are on }
// refs: [{ ref, title, lead, seconds, m, cuts: [seconds], types: [names] or null, scale }], the lead one first. Returns the rows
export function check(ours, refs = []) {
  const rows = [], lead = refs.find(r => r.lead) || refs[0] || null, L = lead && lead.m, share = (a, b) => (b ? r2(a / b) : null), off = (x, [a, b]) => x != null && (x < a || x > b);
  const add = (id, ok, o) => rows.push({ id, ok, ...o }), list = (l, f, n = 12) => l.slice(0, n).map(f);

  // text: every word that is said, when it comes up, how long it stays
  const W = ours.words, all = ours.everyWord !== false && (L ? L.newPerSecond / Math.max(0.1, lead.wordsPerSecond || 2.5) >= 0.6 || L.withText >= 0.7 : ours.captions !== false); // a reference that shows only key words asks for those only (everyWord: the draft read it so, kit/look.cjs), and so does a person who wants no captions
  const miss = W.filter(w => w.why && (all || w.why !== 'not drawn')); // one that is drawn and cannot be read is always wrong
  if (ours.hasText) {
    add('missing words', !miss.length, { ours: `${W.filter(w => !w.why).length} of ${W.length} words on screen`, ...(all ? {} : { note: L ? 'this reference shows only some of its words' : 'captions are off, so only titles are expected' }),
      at: runs(miss).slice(0, 14).map(r => ({ at: r2(r[0].start), end: r2(r[r.length - 1].end), what: `"${r.map(w => w.word).join(' ')}" is ${r[0].why === 'covered' ? 'drawn and covered by something on top of it' : r[0].why === 'cut off' ? 'gone before it is all there' : 'never on screen'}` })),
      fix: 'Put these words on screen: set_word_edits titles on them, or take away what covers them (a full frame graphic or B-roll card).' });
    // a word up from the first frame is the hook the reel opens on, early on purpose (kit/word-onset/hook.cjs, lap5d)
    const late = W.filter(w => w.off != null && !w.why && (w.off > LIMITS.late || (w.off < -LIMITS.early && w.on > 0.1))).sort((a, b) => Math.abs(b.off) - Math.abs(a.off)), err = W.filter(w => w.off != null).map(w => Math.abs(w.off));
    add('word timing', !late.length, { ours: `${r2(mean(err))} s off on average, ${r2(Math.max(0, ...err))} s at most`, limit: `${LIMITS.late} s late or ${LIMITS.early} s early`, at: list(late, w => ({ at: r2(w.start), what: `"${w.word}" comes up ${Math.abs(w.off)} s ${w.off > 0 ? 'after' : 'before'} it is said`, word: w.word, off: w.off })), fix: 'Move the title or caption to its word: set_word_edits with say on that word.' });
    const j = R.ctaWord(W.map(w => w.word)), ask = j >= 0 ? W[j] : null, cta = ask && ours.ended ? Math.min(LIMITS.cta, r2(Math.max(0.3, ours.seconds - Math.max(ask.on || 0, ask.start) - 0.2))) : LIMITS.cta /* the take has no more picture: nothing is held still for it (kit/take-end.cjs) */, need = L && L.bigHold ? Math.max(LIMITS.key, r2(L.bigHold * 0.6)) : LIMITS.key;
    const tall = Math.max(0, ...W.map(w => w.px || 0)), keys = W.filter(w => w !== ask && !w.why && w.kind === 'title' && w.px >= tall * 0.6 && w.hold < need - 0.05), bads = [...(ask && (ask.why || ask.hold < cta - 0.05) ? [{ at: r2(ask.start), what: `"${ask.word}", the word they are asked to write, stands there ${ask.why ? 0 : ask.hold} s and needs ${cta}` }] : []), ...(ask && !ask.why && tall && ask.px < tall * 0.6 ? [{ at: r2(ask.start), what: `"${ask.word}", the word they are asked to write, is ${ask.px} px tall and other words are ${tall}` }] : []), ...(ask && !ask.why && j > 0 && W[j - 1].px && W[j - 1].px < ask.px / 3 - 2 ? [{ at: r2(W[j - 1].start), what: `"${W[j - 1].word}" over "${ask.word}" is ${W[j - 1].px} px tall, and needs a third of ${ask.px}` }] : []), ...list(keys, w => ({ at: r2(w.start), what: `"${w.word}" stands there ${w.hold} s` }))];
    add('key words', !bads.length, { ours: ask ? `the word of the ask: ${ask.why ? 0 : ask.hold} s` : 'no "comment this word" is said', limit: `${cta} s for the word of the ask, ${need} s for the other big ones`, at: bads, fix: 'Hold it longer with seconds in set_word_edits, or put fewer words on that beat. The word of the ask is the hero, alone on its line.' });
  }
  // text against the reference: how much, how big, how long without any
  if (L && ours.m) {
    const a = share(ours.m.newPerSecond, L.newPerSecond), b = share(ours.m.onScreen, L.onScreen), d = Math.min(a, b);
    add('text density', !off(d, LIMITS.density) && !off(b, LIMITS.density), { ours: `${ours.m.newPerSecond} new pieces of text a second, ${ours.m.onScreen} up at once`, theirs: `${L.newPerSecond} and ${L.onScreen}`, ratio: d, limit: `${LIMITS.density[0]} to ${LIMITS.density[1]} of the reference`, at: [], fix: d < 1 ? 'More text: density dense, whole sentences in one titleBuild:pile, words that stay while others join.' : 'Less text at once: fewer titles, and let the last ones leave.' });
    const z = share(ours.m.bigHeight, L.bigHeight); if (L.bigHeight) add('title size', ours.m.bigHeight != null && !off(z, LIMITS.size), { ours: ours.m.bigHeight == null ? 'no big text' : `big words are ${ours.m.bigHeight}% of the frame tall`, theirs: `${L.bigHeight}%`, ratio: z, limit: `${LIMITS.size[0]} to ${LIMITS.size[1]} of the reference`, at: [], fix: 'Set the size of the key words (size big or huge on that word), or give them a line of their own.' });
  }
  // captions stay where the reference has them, not on the chest or the hands (kit/caption-look.cjs)
  if (L && L.captions && ours.m && ours.m.captions) { const low = m => `${Math.round(m.captions.at * 100)}% of the way down`; add('caption place', Math.abs(ours.m.captions.at - L.captions.at) <= 0.08, { ours: low(ours.m), theirs: low(L), limit: '8%', at: [], fix: 'Clear the caption style or place that was picked (studio_set_selections picks "clear"): a draft puts captions where the reference has them.' }); }
  if (ours.hasText && all) {
    // a reference whose text is almost never off screen: no stretch of talk longer than that without words, measured on every frame
    const never = !!L && L.withText >= 0.9, max = never ? WC.NEVER : L ? Math.max(1.2, r2(L.longestEmpty + 0.3)) : LIMITS.empty, gaps = [], vis = W.filter(w => !w.why && w.on != null).map(w => [w.on, Math.max(w.on + 0.2, w.on + (w.hold || 0))]).sort((a, b) => a[0] - b[0]); let t = 0;
    if (never && ours.on) { const on = ours.on.up, fps = ours.on.fps, last = W.length ? W[W.length - 1].end : 0; let run = 0; for (let f = 0; f <= on.length; f++) { if (f < on.length && !on[f]) { run++; continue; } const a = (f - run) / fps, z = f / fps; if (run / fps > max + 0.02 && a < last && z > (W[0] || {}).start) gaps.push({ at: r2(a), end: r2(z), what: `${r2(run / fps)} s with no word on screen` }); run = 0; } }
    else for (const [x, y] of [...vis, [ours.seconds, ours.seconds]]) { const talk = W.filter(w => w.end > t + 0.05 && w.start < x - 0.05); if (x - t > max && talk.length > 1) gaps.push({ at: r2(t), end: r2(x), what: `${r2(x - t)} s of talking with no word on screen` }); t = Math.max(t, y); }
    add('no text', !gaps.length, { ours: gaps.length ? `${gaps.length} stretch${gaps.length > 1 ? 'es' : ''}` : 'none', limit: `${max} s${never ? ', as the text of the reference is almost never off screen' : L ? ', as long as the reference ever goes' : ''}`, at: gaps.slice(0, 12), fix: 'Put what is said there on screen, or turn on density dense.' });
  }
  // the text check of every frame (kit/text-check.cjs): what nobody can read. Without it, the two older checks
  if (ours.text) {
    const blob = ours.text.filter(x => x.check === 'blob'), names = ours.text.filter(x => x.check === 'name'), stills = ours.text.filter(x => x.check === 'still'), still = ours.text.filter(x => x.check === 'motion'), rest = ours.text.filter(x => !['blob', 'name', 'still', 'motion'].includes(x.check)), at = l => list(l, x => ({ at: x.at, end: x.end, what: x.what, fix: x.fix }), 20);
    add('text you can read', !rest.length, { ours: rest.length ? `${rest.length} place${rest.length === 1 ? '' : 's'} nobody can read` : 'all of it, on every frame', at: at(rest), fix: 'Fix each one: its own "fix" says how. Fewer words are better than words on each other.' });
    // names, letter for letter as the person writes them (kit/names.cjs)
    add('names', !names.length, { ours: names.length ? `${names.length} written another way` : 'all as they write them', at: at(names), fix: 'Type each one letter for letter.' });
    // cutaways with somebody's video or a stranger in them (kit/clean-still.mjs)
    add('cutaways', !stills.length, { ours: stills.length ? `${stills.length} with something that does not belong there` : 'nothing that does not belong there', at: at(stills), fix: 'Capture the page again, and put the new picture on that spot.' });
    // titles that stand still while those of the reference move (kit/title-moves.cjs)
    if (L) add('title motion', !still.length, { ours: still.length ? still[0].what : 'titles move as often as in the reference', at: at(still), fix: 'Give some of them an entrance.' });
    // and letters that ran together (kit/blob-check.cjs)
    add('clean letters', !blob.length, { ours: blob.length ? `letters that ran together in ${blob.length} place${blob.length === 1 ? '' : 's'}` : 'all of them', at: at(blob), fix: 'Nothing round the letters, the weight and the spacing their font has, and big enough.' });
  }
  if (ours.face && !ours.text) add('text on the face', !ours.face.length, { ours: `${ours.face.length} place${ours.face.length === 1 ? '' : 's'}`, at: list(ours.face, e => ({ at: r2(e.start), what: `"${String(e.text || e.kind).replace(/\|/g, ' ')}" is on the face` })), fix: 'Give the words another place (above, chest, left, right), or put them behind the person.' });
  if (ours.overlap && !ours.text) add('text on text', !ours.overlap.length, { ours: `${ours.overlap.length} pair${ours.overlap.length === 1 ? '' : 's'}`, at: list(ours.overlap, x => ({ at: r2(x.from), end: r2(x.to), what: `"${x.a}" and "${x.b}" sit on the same spot` })), fix: 'Move one of them, or end it before the other starts.' });
  // colors, as the frames have them, against what the person said yes to
  if (ours.colors) {
    const of = (want, l) => l.filter(w => w.real && !w.why && w.hold >= 0.2).map(w => ({ w, d: colorDistance(w.real, want) })), tall = Math.max(0, ...W.map(w => w.px || 0)), hero = of(ours.colors.key, W.filter(w => w.kind === 'title' && w.px >= tall * 0.6)), small = of(ours.colors.small, W.filter(w => w.px < tall * 0.6)), wrong = [...hero.map(x => ({ ...x, k: 'key' })), ...small.map(x => ({ ...x, k: 'small' }))].filter(x => x.d > LIMITS.color && colorDistance(x.w.real, ours.colors[x.k === 'key' ? 'small' : 'key']) > LIMITS.color);
    const own = hero.filter(x => x.d > LIMITS.color); if (hero.length || small.length) add('colors', wrong.length < Math.max(2, (hero.length + small.length) * 0.1) && own.length <= hero.length * 0.5, { ours: `big words ${hero.length ? r2(mean(hero.map(x => x.d))) : '-'} away, small words ${small.length ? r2(mean(small.map(x => x.d))) : '-'} away`, theirs: `${ours.colors.key} and ${ours.colors.small}, which the person said yes to`, limit: `${LIMITS.color} (0 is the same color)`, at: list(wrong, x => ({ at: r2(x.w.start), what: `"${x.w.word}" is ${x.w.real}` })), fix: 'Take the color off that title (set_word_edits color), or pass the confirmed colors on.' });
  }
  // cuts: how often, where, what they look like, and each one on the frames
  const cuts = ours.cuts.filter(c => c.change == null || c.change >= LIMITS.change), at = cuts.map(c => c.at), broken = ours.cuts.filter(c => (c.black && !/dip|black|fade|film/.test(c.transition)) || (c.stray && ['cut', 'match-cut'].includes(c.transition))); // a drawn cut may be black, or a blend of both shots
  add('cuts look right', !broken.length, { ours: `${ours.cuts.length} cuts looked at`, at: list(broken, c => ({ at: c.at, what: c.black ? 'a black frame on the cut' : 'one frame of another picture on the cut' })), fix: 'Move the cut a little (set_word_edits cuts), or make it a plain cut.' });
  if (lead && lead.cuts && lead.cuts.length) {
    const per10 = (n, s) => r2(n / s * 10), mine = per10(at.length, ours.seconds), all10 = refs.filter(r => r.cuts && r.cuts.length).map(r => per10(r.cuts.length, r.seconds)), lo10 = Math.min(...all10), hi10 = Math.max(...all10), p = share(mine, Math.min(hi10, Math.max(lo10, mine))), k = lead.scale || 1, want = lead.cuts.map(t => r2(t * k)).filter(t => t < ours.seconds - 0.2), A = alignCuts(at, want), ends = [0, ...at, Math.max((at[at.length - 1] || 0) + 0.1, Math.min(ours.seconds, (W.length ? W[W.length - 1].end : ours.seconds) + 0.4))], longest = l => Math.max(...l.slice(1).map((x, i) => x - l[i])), lo = longest(ends), lt = longest([0, ...lead.cuts, lead.seconds]) * k;
    const slow = ends.slice(1).map((x, i) => [ends[i], x]).filter(([a, b]) => b - a > Math.max(lt * 1.2, lt + 0.5));
    add('pace', !off(p, LIMITS.pace) && !slow.length, { ours: `${per10(at.length, ours.seconds)} cuts in 10 s, the longest shot ${r2(lo)} s`, theirs: `${lo10 === hi10 ? lo10 : `${lo10} to ${hi10}`} cuts in 10 s, the longest shot ${r2(lt)} s`, ratio: p, limit: `${LIMITS.pace[0]} to ${LIMITS.pace[1]} of the reference`, at: slow.slice(0, 8).map(([a, b]) => ({ at: r2(a), end: r2(b), what: `one shot runs ${r2(b - a)} s` })), fix: p < 1 || slow.length ? 'More cuts: set_word_edits cuts on the words where the reference would cut, or B-roll there.' : 'Fewer cuts: take some cuts off.' });
    const same = lead.same === true; // the same words at the same times: every cut has its place
    add('cuts like the reference', same ? A.missed.length <= want.length * 0.1 && A.extra.length <= Math.max(1, want.length * 0.15) : null, { ours: `${A.pairs.length} of ${want.length} cuts are where the reference has them, ${r2(mean(A.pairs.map(([a, b]) => Math.abs(a - b))))} s off on average`, missed: A.missed, extra: A.extra, off: A.pairs.map(([a, b]) => ({ ours: a, theirs: b, by: r2(a - b) })), limit: `${LIMITS.cut} s`, ...(same ? {} : { note: 'Your words have their own times here, so this is for your eyes: the pace is what counts.' }), at: same ? [...A.missed.map(t => ({ at: t, what: 'the reference cuts here, ours does not' })), ...A.extra.map(t => ({ at: t, what: 'ours cuts here, the reference does not' }))].sort((a, b) => a.at - b.at).slice(0, 14) : [], fix: 'Put a cut on the word said there, and take the extra ones out.' });
    const types = new Set((lead.types || []).map(t => (RFX.TX_TYPES[t] === undefined ? t : RFX.TX_TYPES[t]) || t)), plain = new Set(['cut', 'match-cut']), drawn = ours.cuts.filter(c => !plain.has(c.transition)), alien = drawn.filter(c => !types.has(c.transition) && !like(c.transition, types)), unused = [...types].filter(t => !plain.has(t) && !ours.cuts.some(c => c.transition === t || like(c.transition, new Set([t]))));
    if (lead.types) add('transitions', !alien.length && !unused.length, { ours: tally(ours.cuts.map(c => c.transition)), theirs: tally(lead.types), at: [...list(alien, c => ({ at: c.at, what: `${c.transition}: the reference has none` })), ...unused.map(t => ({ what: `the reference uses ${t}, ours never does` }))], fix: 'set_word_edits cuts: the transition the reference uses at the same kind of moment; the rest are plain cuts.' });
  }
  return rows;
}
const tally = l => Object.entries(l.reduce((a, x) => { a[x] = (a[x] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
// the same move under another name ("dip" and "dip-black", "whip" and "whip-pan", any wipe)
const stem = t => String(t).replace(/-(left|right|up|down|pan|punch|slice|black|white|fast|slow|in|close)$/g, ''), like = (t, set) => [...set].some(x => stem(x) === stem(t));
const runs = l => l.reduce((a, w) => { const r = a[a.length - 1], z = r && r[r.length - 1]; if (z && w.start - z.end < 0.5 && w.why === z.why) r.push(w); else a.push([w]); return a; }, []);

// ---------- gathering ----------
// the frames of a video as numbers, once: beside a reference's breakdown, or in the review folder
async function record(video, out) {
  if (existsSync(out) && statSync(out).mtimeMs >= statSync(video).mtimeMs - 1000) { const j = read(out); if (j && j.texts) return j; }
  mkdirSync(dirname(out), { recursive: true }); const tmp = out + '.tmp';
  try { await run(PY, [join(C.KIT, 'frames_log.py'), 'read', video, '--out', tmp], { maxBuffer: 1 << 24, timeout: 20 * 60e3, env: { ...process.env, PYTHONUTF8: '1' } }); } catch { throw bad('The frames could not be read: this needs Python with OpenCV (Setup check installs it).'); }
  renameSync(tmp, out); return read(out);
}
// a reference, every frame of it (frames.json beside its Reel.md): read once, null when its video is gone
export async function frameRecord(t) { const f = join(t.dir, 'frames.json'), j = read(f); return j && j.texts ? j : t.video && existsSync(t.video) ? record(t.video, f) : null; }
// the video to judge: the newest render, or the quick one. Each has the files it was made from beside it
export function subject(s, on) {
  const job = s.job && join(C.ROOT, 'jobs', s.job); if (!job) throw bad('name the job first'); const reel = newest(s), quick = QR.fileOf(s.job), snap = reel && join(job, `reel-v${(reel.match(/v(\d+)\.mp4$/) || [])[1]}.build`);
  const time = f => { try { return statSync(f).mtimeMs; } catch { return 0; } }, abs = reel && join(C.ROOT, reel), want = on || (time(quick) > time(abs || '') ? 'quick' : 'render');
  if (want === 'quick' ? !existsSync(quick) : !reel) throw bad(want === 'quick' ? 'there is no quick render yet: studio_run quick makes one' : 'there is no render yet: studio_run quick makes a small one to look at', 409);
  const live = join(job, 'build'), again = /-fx-/.test(reel || '') && time(join(live, 'shown.json')) < time(abs); // the effects pass draws the words again, after the build of the reel was saved
  return want === 'quick' ? { kind: 'quick', name: 'quick', file: quick, dir: QR.dirOf(s.job), words: live } : { kind: 'render', name: basename(reel, '.mp4'), file: abs, dir: !again && existsSync(join(snap, 'cut.json')) ? snap : live };
}
const hiddenIn = dir => { try { return JSON.parse(readFileSync(join(dir, 'fxzones.js'), 'utf8').replace(/^[^[]*|;\s*$/g, '')).filter(z => z.act === 'hide'); } catch { return []; } }; // kit/fx.cjs
// every reference that is copied: how its frames look, its cuts, and the transitions the agent noted by eye. With none, a saved
// style in use (kit/studio/reel-style.mjs) is what the video is held to. Borrowing a few parts of a reference is not copying it
async function references(s, say = () => {}) {
  const st = !C.copiesStyle(s.reference) && s.myStyle && MEM.get('styles', s.myStyle); if (st && st.measured) return [{ ref: 'style ' + st.name, title: st.title, lead: true, scale: 1, ...st.measured }];
  const r = s.reference || {}, q = C.copiesStyle(r) ? (r.queue || []).filter(x => x.status === 'ready' && !x.alone && x.out) : [], plan = read(join(C.ROOT, 'jobs', s.job, 'build', 'plan.json')) || {}, out = [];
  for (const it of q) { let t; try { t = RFX.target(s, it.id); } catch { continue; }
    if (!existsSync(join(t.dir, 'frames.json'))) say(`reading every frame of ${it.title || t.key}`); const F = await frameRecord(t); if (!F) { out.push({ ref: t.key, title: it.title || t.key, lead: it.id === r.active, gone: true }); continue; }
    const inv = RFX.get(t), tx = ((inv && inv.effects) || []).filter(e => e.kind === 'transition'), seen = tx.flatMap(e => e.times.map(x => ({ t: x.start, type: e.type }))).sort((a, b) => a.t - b.t), m = measures(F), words = RFX.speech(t).words;
    out.push({ ref: t.key, title: it.title || t.key, lead: it.id === r.active, seconds: F.seconds, m, wordsPerSecond: words.length / F.seconds, cuts: seen.length >= 3 ? seen.map(x => x.t) : m.cuts, types: seen.length >= 3 ? seen.map(x => x.type) : null, same: r.mode === 'recreate', scale: r.mode === 'recreate' ? plan.scale || null : 1, video: t.video, dir: t.dir });
  }
  return out.sort((a, b) => !!b.lead - !!a.lead);
}
export function plainCutRow(cuts) {
  const at = cuts.filter(c => !['cut','match-cut'].includes(c.transition) || c.ink?.length || c.stray)
    .map(c => ({at:c.at, what:c.transition, frames:c.ink}));
  return {id:'plain cut transition ink', ok:!at.length, ours:at.length+' marked seams', at, fix:'Remove the transition at the marked cut and rebuild the picture.'};
}
function safeTitleRows(dir, shown) {
  const {caps, look} = require('../look.cjs').open(dir);
  const safe = require('../safe-fit.cjs'), frame = safe.frame(caps.exportFrame,look.words.safeFrame);
  if (!frame) return [];
  const rect = require('../safe-areas/index.cjs').rect(frame);
  return [...require('../opening-headline.cjs').firstFrames(caps.flips,shown,frame.h,rect),require('../title-safe.cjs').judge(shown,rect,safe.column(frame),frame.gridCrop)];
}
const fileOf = (s, name) => join(C.ROOT, 'jobs', s.job, 'review', `judge-${name}.json`);
export async function judge(s, { on, say = () => {} } = {}) {
  const v = subject(s, on), cut = read(join(v.dir, 'cut.json')), caps = R.readCaptions(join(v.dir, 'captions.js')), spoken = SP.timeline(cut.segs, v.words || v.dir).filter(w => w.end >= w.start).sort((a, b) => a.start - b.start), total = R.timeline(cut).total, dir = join(C.ROOT, 'jobs', s.job, 'review'); mkdirSync(dir, { recursive: true });
  const shown = read(join(v.dir, 'shown.json')); if (!shown) throw bad('this video was made before Studio kept a record of its words: render it again, or make a quick render', 409);
  const cuts = BP.cutsOf(cut, spoken, caps), ask = join(dir, `ask-${process.pid}.json`), looks = shown.words.map(w => { const f = w.full || [w.a, w.b]; return [...new Set([0.3, 0.6, 0.9].map(q => Math.min(f[1] - 1, Math.floor(f[0] + (f[1] - f[0]) * q))))]; });
  const pageNote = PFR.noteIn(v.dir, join(C.ROOT, 'jobs', s.job, 'build'));
  const plain = R.plainCuts(cut) || (cut.locks?.transitions == null && RFX.pickedCuts(s)?.every(t => t === 'hard cut'));
  const detail=require('../insert-detail.cjs'), insertDetail=detail.asks(cut,shown);
  say('looking at every word and every cut'); writeFileSync(ask, JSON.stringify({ captionTracks:shown.captionEvidence, captionCards:(shown.captionCards||[]).map(c=>[Math.round(c.at*shown.fps),Math.round((c.at+c.dur)*shown.fps)]), seen:LIMITS.seen, trackFraming:!!(cut.turnFraming || caps.faceTrack?.zones?.length), insertDetail, plain, plainFrames:cuts.filter(c=>c.plain).map(c=>Math.round(c.at*shown.fps)), words: shown.words.map((w, i) => ({ f: looks[i], ...require('../speech-read.cjs').probe(shown,w), list:(w.kind==='title' && shown.speechRead?.lists.some(l=>l.at===w.at)) || shown.reading?.some(r=>r.at===w.at && (w.kind==='caption'?r.band:r.ground && r.kind!=='caption')), color: /^#[0-9a-f]{6}$/i.test(w.color || '') ? w.color : '#000000', box: w.box })), cuts: cuts.map(c => Math.round(c.at * shown.fps)), ...PFR.asks(cut, shown.fps, pageNote) }));
  let P = null; try { P = JSON.parse((await run(PY, [join(C.KIT, 'judge_frames.py'), v.file, ask], { maxBuffer: 1 << 26, timeout: 10 * 60e3 })).stdout.trim().split('\n').pop()); } catch { throw bad('The frames could not be read: this needs Python with OpenCV (Setup check installs it).'); } finally { rmSync(ask, { force: true }); }
  const W = wordsOnScreen(spoken, shown, shown.words.map((w, i) => (w.color && /^#/.test(w.color) ? P.words[i][0] : null)), hiddenIn(v.dir), caps.flips); for (const w of W) if (w.i != null && P.words[w.i][1]) w.real = P.words[w.i][1];
  say('reading every frame of the video'); const m = measures(await record(v.file, join(dir, `frames-${v.name}.json`))), refs = await references(s, say), on2 = refs.filter(r => r.m), picked = RFX.pickedCuts(s); if (picked && on2[0]) on2[0].types = picked; // an effect they did not pick is never asked for
  const ours = { seconds: total, ended: !!cut.ended, words: W, on: { up: shown.on, fps: shown.fps }, hasText: caps.runningCaptions !== false || (caps.flips || []).some(f => f.mode === R.TITLE_MODE), captions: caps.runningCaptions !== false, everyWord: caps.everyWord, m, cuts: cuts.map((c, i) => ({ at: c.at, transition: c.transition, plain:c.plain, ...P.cuts[i], f: undefined })), text: (read(join(v.dir, 'textflags.json')) || {}).flags || null, face: (read(join(v.dir, 'facecheck.json')) || {}).elements || null, overlap: (read(join(v.dir, 'textcheck.json')) || {}).pairs || null, colors: C.confirmedColors(s.reference) };
  for (const r of on2) if (!r.scale) r.scale = total / r.seconds;
  const build = v.words || v.dir;
  const checks = [
    ...check(ours, on2),
    ...(plain || cuts.some(c=>c.plain) ? [plainCutRow(plain ? ours.cuts : ours.cuts.filter(c=>c.plain))] : []),
    require('../authored-layout.cjs').row(shown),
    ...require('../shot-reading-judge.cjs').rows(shown,P.captionFrames,shown.shotCuts||[],spoken),
    ...require('../phrase-reading-judge.cjs').rows(caps.flips,shown,P.captionFrames),
    ...require('../hero-judge.cjs').rows(caps.flips,shown,P.captionFrames),
    ...require('../caption-evidence.cjs').rows(spoken,shown,P.captionFrames,SP.sameWord),
    require('../word-clearance.cjs').row(shown),
    require('../caption-order.cjs').row(spoken,caps,shown,P.words.map(p=>p[0]!=null && p[0]>=LIMITS.seen),ours.everyWord),
    ...safeTitleRows(v.dir, shown),
    ...(caps.flips.some(f=>f.groupCap) ? [require('../pile-coverage.cjs').heroRow(caps.flips,shown,ours.text||[])] : []),
    ...(caps.flips.some(f=>f.liveGroups) ? [require('../live-groups.cjs').drawn(caps.flips,shown,require('../word-clusters.cjs').setting(build)?.average)] : []),
    require('../page-caption.cjs').row(shown,(cut.inserts||[]).filter(s=>s.page && s.card && !s.skip),ours.overlap || []),
    require('../camera-plan/holds.cjs').row(cut,caps.flips,P.framingChanges,total),
    require('../camera-plan/index.cjs').cadence.judge(cut, on2, [...m.cuts,...ours.cuts.filter(c=>c.change>=LIMITS.change).map(c=>c.at)], total),
    ...require('../speech-read.cjs').rows(shown,P.listReads,P.listOnsets),
    ...require('../reading-judge.cjs').rows(shown,P.listReads,P.words.map(p=>p[0]>=LIMITS.seen)),
    detail.row(insertDetail,P.insertDetail,shown.fps),
    detail.extensionRow(insertDetail,P.insertDetail,shown.fps),
    require('../insert-framing.cjs').row(cut,v.dir), ...require('../insert-framing.cjs').subjectRows(cut,join(C.ROOT,'jobs',s.job,'build'),v.file,PY),
    require('../headline-face.cjs').row(shown),
    {id:'headline phrase cap height and entrance',ok:shown.phraseHeights ? !shown.phraseHeights.length : null,at:shown.phraseHeights||[]},
    require('../opening-headline.cjs').row(caps.flips,shown,cut.frame?.h),
    require('../caption-scene-color.cjs').backingRow(shown,caps),
    ...(caps.titleRoles ? [require('../reference-ink.cjs').row(shown.titlePaint || { fills: caps.titleRoles.fills, defaultShadow: caps.captionShadow })] : []),
    require('../word-onset/index.cjs').phrase.judge(caps.flips, spoken, shown),
    require('../list-start.cjs').judge(caps.flips),
    ...(cut.gradePick?.target ? [require('../reference-luma.cjs').row(m.luma,cut.gradePick.target.luma??on2.find(r=>r.lead)?.m?.luma)] : []),
    ...GP.rows({ python: PY, video: v.file, cut }),
    ...(await MM.rows({ file: v.file, refs: on2, dir, name: v.name, say })),
    ...PFR.rows(PFR.flags({ cut, shown, build, faces: P.faces || {}, panels: P.panels, inks: P.words,
      fz: read(join(v.dir, 'facezone.json')), note: pageNote, caps, cuts: cuts.map((c, i) => ({ ...c, ...P.cuts[i] })) })),
    ...CS.row(v.dir, { words: spoken }), ...TS.row(v.dir), ...ES.row(v.dir, { words: spoken })], flags = checks.filter(c => c.ok === false);
  { const sr = SR.rows({ video: v.file, cut, ask: s.sound }); checks.push(...sr); flags.push(...sr.filter(c => c.ok === false)); } // every added sound the person's sound ask allows, from the mix of this video (lap5f)
  const eye = read(join(C.ROOT, 'jobs', s.job, 'build', 'storyboard', 'eye.json'));
  checks.push({ id: 'eye', ok: null, ours: eye?.checked ? eye.diffs.length + ' warnings' : 'no measured comparison', note: (eye?.diffs || []).map(d => d.say), at: eye?.diffs || [] });
  const out = { video: basename(v.file), kind: v.kind, job: s.job, at: new Date().toISOString(), verdict: flags.length ? 'fail' : 'pass', open: flags.length, checks, against: refs.map(r => (r.gone ? { reference: r.ref, title: r.title, note: 'its video is not on this computer any more, so it was not compared' } : { reference: r.ref, title: r.title, lead: !!r.lead, seconds: r.seconds, cutsPer10s: r2(r.cuts.length / r.seconds * 10), ...r.m, cuts: r.cuts.length })), ours: { seconds: total, ...m, cuts: cuts.length }, words: W.map(({ word, start, on, off, hold, px, why }) => ({ word, at: r2(start), on, off, hold, px, why })) };
  writeFileSync(fileOf(s, v.name), JSON.stringify(out, null, 1)); return out;
}

export const saved = (s, name) => read(fileOf(s, name));

// ---------- the label ----------
// what is known about a video: { open, at } or null when nobody judged it since it was made
const LABELS = new Map(); // file -> { m, label }: every push of the page's state asks
export function labelOf(s, video) {
  const f = s.job && fileOf(s, basename(video, '.mp4')); let m; try { const stat = statSync(f); m = [stat.ino, stat.mtimeMs, stat.size].join('|'); } catch { return null; }
  let x = LABELS.get(f); if (!x || x.m !== m) { const j = read(f); x = { m, label: j && { open: j.open, at: j.at, flags: j.checks.filter(c => c.ok === false).map(c => c.id), timing: ((j.checks.find(c => c.id === 'word timing' && c.ok === false) || {}).at || []).filter(a => a.word).slice(0, 3).map(a => ({ word: a.word, off: a.off })) } }; LABELS.set(f, x); }
  try { return x.label && statSync(join(C.ROOT, video)).mtimeMs <= Date.parse(x.label.at) ? x.label : null; } catch { return null; }
}
export const labels = (s, files) => Object.fromEntries(files.map(f => [f, labelOf(s, f)]).filter(x => x[1]));
export const inWords = l => (!l ? 'not checked yet' : l.open ? `${l.open} open flag${l.open > 1 ? 's' : ''}: ${l.flags.join(', ')}` : 'all checks pass');
// what the agent reads: the flags first, each with its numbers, then the checks that pass in one line each
export const forAgent = j => ({ video: j.video, kind: j.kind, verdict: j.verdict, flags: j.checks.filter(c => c.ok === false), passed: j.checks.filter(c => c.ok).map(c => `${c.id}: ${c.ours}`), notes: j.checks.filter(c => c.ok == null).map(c => ({ id: c.id, ours: c.ours, note: c.note, missed: c.missed, extra: c.extra, at: c.at })), against: j.against, everyWord: `jobs/${j.job}/review/judge-${basename(j.video, '.mp4')}.json has every word: when it is said, when it comes up, how far off that is, how long it stays`,
  next: j.open ? 'Tell the person in plain words what is still off and how you would fix each (its "fix" says how), and fix them all in your next draft when they say go: one draft for each go, every draft shown. A video with open flags is never called done. When one cannot be fixed, say which and why.' : j.kind === 'quick' ? 'It passes. Show the storyboard, then render and judge the render too.' : 'It passes. Now studio_review_render and studio_judge_render, then tell the person.' });

if (process.argv[1] && resolve(process.argv[1]) === ME) {
  const a = process.argv, opt = k => { const i = a.indexOf('--' + k); return i > 0 ? a[i + 1] : undefined; };
  try { const s = C.load(); if (opt('name') && opt('name') !== s.job) s.job = opt('name'); const j = await judge(s, { on: opt('on'), say: x => console.log('judge: ' + x) });
    for (const c of j.checks.filter(c => c.ok === false)) console.log(`FLAG ${c.id}: ${c.ours}${c.theirs ? ` (the reference: ${c.theirs})` : ''}${(c.at || []).slice(0, 3).map(x => `; ${x.at != null ? clock(x.at) + ' ' : ''}${x.what}`).join('')}`);
    console.log(`judge: ${j.video} ${j.open ? `has ${j.open} open flags` : 'passes every check'}`); } catch (e) { console.log('judge: not checked (' + e.message + ')'); } // a render never fails because it could not be judged
}
