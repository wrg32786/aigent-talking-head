// After a render: a report of what is measurably off, and sheets of our reel above each reference at the same moments of the
// script (the references come from Studio's memory, so their videos can be gone). It only reports and never changes the
// video. The judge is the agent's own score of the render, held to what those sheets show: it starts at "needs work", every
// score names a moment it was seen at, and the gaps become lessons. Saved in jobs/<job>/review/<reel>.json.
// Before a render there is the look at a draft (reviewDraft): the storyboard previews next to each reference's frames, and what is
// wrong on them, so the agent fixes it before the person sees the storyboard. Saved in jobs/<job>/review/draft.json.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { netWhy } from './keys.mjs';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import { basename, dirname, join } from 'path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as BP from './board-preview.mjs';
import * as RFX from './ref-effects.mjs';
import { linesOf } from './storyboard.mjs';
import { momentsOf, refsOf } from './beat-plan.mjs';
import { PY } from '../logo-fetch.mjs';
import * as JUDGE from './judge.mjs';
import * as CU from './frame-closeups.mjs';
import { hardToRead } from './hard-to-read.mjs';
import { assessRender, predictionFor } from '../book-gates/render-assessment.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), TE = require('../take-end.cjs'), SP = require('../spoken.cjs'), PIC = require('../picturecheck.cjs');
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, r2 = x => +(+x).toFixed(2);
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const LIMITS = { pause: 0.6, cta: R.CTA_HOLD, perWord: 0.22, title: 0.8, empty: 2.5, said: 0.6 };

// the reel to look at: the newest version, with its effects when it has them
export function newest(s, keep = () => true) { const v = f => +(f.match(/reel(?:-fx)?-v(\d+)\.mp4$/) || [0, 0])[1], l = C.outputsOf(s).filter(v).filter(keep), top = Math.max(0, ...l.map(v)); return l.filter(f => v(f) === top).sort((a, b) => /-fx-/.test(b) - /-fx-/.test(a))[0] || null; }
const fileOf = (s, reel) => join(C.ROOT, 'jobs', s.job, 'review', basename(reel).replace(/\.mp4$/, '.json'));
export const reviewOf = (s, reel = newest(s)) => (reel ? read(fileOf(s, reel)) : null);

// when the picture itself is what there is to read: a logo, a scene that is more than a light, a full-screen clip they put in themselves. [[from, to]]
export const pictured = (caps, cut) => [...(caps.flips || []).filter(f => f.mode === 5 || (f.mode === 39 && !f.soft && !f.draw)).map(f => [+f.start, +f.end]),
  ...(cut.inserts || []).filter(x => x.own && !x.skip && (x.place || 'full') === 'full').map(x => [+x.at, +x.at + +x.dur])];

// ---------- what is measurably off ----------
// caps and cut as the render used them, words on the reel's clock: [{ check, at, end, what, must }]
export function findings(caps, cut, words, { face = null, text = null, empty = LIMITS.empty } = {}) {
  const out = [], total = R.timeline(cut).total, flips = (caps.flips || []).map(f => ({ ...f, end: Math.min(+f.end, total) })), add = (check, at, end, what, must) => out.push({ check, at: r2(at), end: r2(end), what, ...(must ? { must: true } : {}) });
  words.forEach((w, i) => { const was = i ? words[i - 1].end : 0; if (w.start - was > LIMITS.pause) add('dead air', was, w.start, `${r2(w.start - was)} s with nobody talking`); });
  const titles = flips.filter(f => f.mode === R.TITLE_MODE || f.mode === 6).sort((a, b) => a.start - b.start), L = linesOf(words), last = L.length ? L[L.length - 1] : null;
  // words that come in round the person are read as they are said, so those need no time after the last one
  titles.forEach((f, i) => {
    const shown = Math.max(f.start, ...(f.words || []).map(w => +w[0] || 0)), n = String(f.text || '').split(/[\s|]+/).filter(Boolean).length, held = f.end - shown, ask = f.cta || (i === titles.length - 1 && last && f.end >= last.start && momentsOf(L.length ? last.words.map(w => w.word).join(' ') : '', 1, 2).includes('cta'));
    const need = ask ? LIMITS.cta : R.FREE_BUILDS.includes(f.build) ? 0.25 : Math.max(LIMITS.title, n * LIMITS.perWord); if (held < need - 0.05) add(ask ? 'call to action too short' : 'title too short', f.start, f.end, `"${String(f.text).replace(/\|/g, ' ')}" stays ${r2(held)} s after its last word, it needs ${r2(need)} s`, !!ask);
  });
  for (const f of flips.filter(f => f.text && (f.mode === 0 || f.mode === 1 || f.mode === R.TITLE_MODE) && !f.pinned && !f.cardEdit)) {
    const said = new Set(words.filter(w => w.end > f.start - 0.8 && w.start < f.end + 0.8).flatMap(w => SP.tokens(w.word))), want = SP.tokens(String(f.text).replace(/\|/g, ' ')), hit = want.filter(t => said.has(t) || [...said].some(x => SP.matchKind(t, x))).length;
    if (want.length && said.size && hit / want.length < LIMITS.said) add('text does not match the speech', f.start, f.end, `"${String(f.text).replace(/\|/g, ' ')}" is on screen, and something else is said`);
  }
  // captions that are not drawn, and an overlay with no words (a light, an iris), put no text on screen
  const ups = [...flips.filter(f => (f.mode !== 0 || caps.runningCaptions !== false) && (f.mode !== 39 || f.text)).map(f => [f.start, f.end]), ...pictured(caps, cut)].sort((a, b) => a[0] - b[0]); let t = 0;
  for (const [a, b] of [...ups, [total, total]]) { const talk = words.filter(w => w.end > t && w.start < a); if (a - t > empty && talk.length) add('no text', t, a, `${r2(a - t)} s of talking with no words on screen`); t = Math.max(t, b); }
  for (const e of (face || {}).elements || []) add('text over the face', e.start, e.start, `"${String(e.text || e.kind).replace(/\|/g, ' ')}" covers the face`, true);
  for (const x of (text || {}).pairs || []) add('text on text', x.from, x.to, `"${x.a}" and "${x.b}" sit on the same spot`, true);
  return out.sort((a, b) => a.at - b.at);
}

// ---------- our reel next to each reference ----------
function jpg(video, t, file, cached) {
  const tmp = file + '.' + randomUUID() + '.jpg';
  try {
    if (cached) writeFileSync(tmp, Buffer.from(cached, 'base64'));
    else execFileSync('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1',
      '-vf', 'scale=320:-2', '-q:v', '4', '-threads', '1', tmp], { stdio: 'pipe' });
    if (!existsSync(tmp)) return false;
    renameSync(tmp, file);
    return true;
  } catch { return false; } finally { rmSync(tmp, { force: true }); }
}
// the moments of the script worth a look, six at most: { start, end, said, moments }
function beatsOf(words) {
  const L = linesOf(words).map((l, i, a) => { const said = l.words.map(w => w.word).join(' '); return { start: l.start, end: l.end, said, moments: momentsOf(said, i, a.length) }; }), want = ['hook', 'number', 'proof', 'reveal', 'list', 'objection', 'claim', 'cta'], beats = [];
  for (const m of want) { const l = (m === 'cta' ? [...L].reverse() : L).find(x => x.moments.includes(m) && !beats.includes(x)); if (l && beats.length < 6) beats.push(l); } beats.sort((a, b) => a.start - b.start);
  return beats;
}
export function reviewMoments(words, caps, cut, total) {
  const beats = beatsOf(words);
  if (!beats.length) for (const fraction of [0.1, 0.5, 0.9]) beats.push({ start: total * fraction, end: total * fraction, moments: ['picture'] });
  return { beats, times: beats.map(b => BP.momentsOf(b, caps.flips || [], cut.inserts || [])[0]) };
}
// the references as Studio remembers them: [{ ref, title, frames: [{ t, src, moments, shows }], texts }]
const remembered = s => refsOf(s).map(r => ({ r, e: MEM.get('references', MEM.slug(r.ref)) })).map(({ r, e }) => ({ ref: r.ref, title: e ? e.title : r.name, frames: e ? (e.frames || []).map(f => ({ ...f, src: e.files.find(x => basename(x) === f.file) })) : [], texts: (e && read(e.files.find(f => /text\.json$/.test(f)) || '')) || [] }));
// ours above theirs, one sheet a reference. pic(beat, i, tmp): our frame of that beat, { src, t }
function sheets(base, beats, caps, dir, refs, pic) {
  const out = []; if (!beats.length) return out; const tmp = mkdtempSync(join(dir, 'sheets-'));
  const ours = beats.map((b, i) => { const p = pic(b, i, tmp); return { ...p, caption: `ours ${clock(p.t)} ${b.moments[0]}` }; }), plan = { outDir: dir, sheets: [] }; refs = refs.filter(r => r.frames.length);
  refs.forEach((r, k) => {
    const theirs = beats.map((b, i) => { const fr = r.frames, f = fr.find(x => x.moments[0] === b.moments[0]) || fr.find(x => x.moments.some(m => b.moments.includes(m))) || fr[Math.min(fr.length - 1, Math.round(i * (fr.length - 1) / Math.max(1, beats.length - 1)))]; return { src: f.src, caption: `theirs ${clock(f.t)} ${f.moments[0]}`, f }; });
    plan.sheets.push({ id: `${base}-ref${k + 1}`, title: `Ours above, ${r.title.slice(0, 40)} below`, cols: beats.length, tile_w: 230, items: [...ours, ...theirs] }); out.push({ reference: r.ref, title: r.title, file: join(dir, `${base}-ref${k + 1}.jpg`), side: beats.map((b, i) => ({ moment: b.moments[0], ours: `${clock(ours[i].t)} ${(caps.flips || []).filter(x => x.text && x.start <= ours[i].t && x.end >= ours[i].t).map(x => String(x.text).replace(/\|/g, ' ')).join(' + ') || 'no text'}`, theirs: `${clock(theirs[i].f.t)} ${(theirs[i].f.shows || []).join(' + ') || 'no text'}` })) });
  });
  if (!refs.length) { plan.sheets.push({ id: base, title: 'Ours', cols: beats.length, tile_w: 230, items: ours }); out.push({ reference: null, title: 'no reference', file: join(dir, `${base}.jpg`) }); }
  try { writeFileSync(join(tmp, 'plan.json'), JSON.stringify(plan)); execFileSync(PY, [join(C.ROOT, 'kit', 'sheets.py'), join(tmp, 'plan.json')], { stdio: 'pipe' }); } catch (e) { return out.map(x => ({ ...x, file: null, why: 'the sheets need Python with Pillow' })); } finally { rmSync(tmp, { recursive: true, force: true }); }
  return out;
}

// ---------- the draft, before the person sees it ----------
// what is wrong on the frames of a draft. shots: the storyboard previews ({ n, k, t, shows }); big: how tall the references' biggest
// text is, as a share of the frame; shown: when the picture needs no words (pictured)
export function frameFlags(shots, words, { big = null, shown = [] } = {}) {
  const small = [], out = [], add = (p, check, what) => { if (!out.some(x => x.check === check && x.what === what)) out.push({ card: p.n, at: r2(p.t), check, what }); };
  for (const p of shots) {
    const x = p.shows || {}, up = (x.texts || []).filter(t => !t.hidden && t.px), ring = up.some(t => t.ring), tall = Math.max(0, ...up.map(t => t.px)) / 1920, talk = words.some(w => w.start < p.t + 0.6 && w.end > p.t - 0.6);
    // a still of a camera move (m) or a transition (x) falls where words are on their way in or out: one that is gone there is not missing
    const moving = /^[mx]/.test(p.k), seen = shown.some(([a, b]) => p.t >= a && p.t <= b); if (!up.length && talk && !moving && !seen) add(p, 'no text', 'somebody talks here and no word is on screen');
    for (const what of x.letters || []) add(p, 'letters missing from the font', what);
    for (const t of x.face || []) add(p, 'text on the face', `"${String(t).replace(/\|/g, ' ')}" is on the face`);
    for (const t of (x.texts || []).filter(t => t.hidden && !moving)) add(p, 'title covered', `"${t.text}" should be up, and it is hidden by what is on screen with it`);
    if (x.covered > 0.25 && !ring) add(p, 'title covered', `the person hides ${Math.round(x.covered * 100)}% of the words behind them`);
    if (big && up.length && !ring && tall < big * 0.6) small.push({ p, tall });
  }
  // one finding for the whole draft: one on each still was most of the list, and the others were lost in it
  const pc = x => (x * 100).toFixed(1), c = [...new Set(small.map(x => x.p.n))], l = small.map(x => x.tall); if (small.length) add(small[0].p, 'text too small', `on ${c.length > 1 ? `cards ${c.slice(0, -1).join(', ')} and ${c[c.length - 1]}` : `card ${c[0]}`} the biggest word is ${pc(Math.min(...l))}${pc(Math.min(...l)) === pc(Math.max(...l)) ? '' : ` to ${pc(Math.max(...l))}`}% of the frame tall, in the reference it is usually ${pc(big)}%`);
  return out;
}
const middle = a => { const l = a.filter(x => x > 0).sort((x, y) => x - y); return l.length ? l[Math.floor(l.length / 2)] : null; };
// the biggest text on screen, five times a second where a reference has text: how big its big words usually are. Counted by text, a page of a hundred small texts with
// one stamp over it, up for 0.2 s, was most of the count: every word of a draft was told to be half the frame tall
export const bigOf = texts => { const T = texts || [], at = []; for (let t = 0.1, end = Math.max(0, ...T.map(q => q.t1)); t < end; t += 0.2) { const up = T.filter(q => q.t0 <= t && q.t1 >= t).map(q => q.box[3]); if (up.length) at.push(Math.max(...up)); } return middle(at); };
// the longest stretch of a reference with no text, or null when its text was not read
const gapOf = texts => { let t = 0, g = 0; for (const x of [...(texts || [])].sort((a, b) => a.t0 - b.t0)) { g = Math.max(g, x.t0 - t); t = Math.max(t, x.t1); } return (texts || []).length ? g : null; };
const draftFile = s => join(C.ROOT, 'jobs', s.job, 'review', 'draft.json');
export async function reviewDraft(s) {
  const build = s.job && join(C.ROOT, 'jobs', s.job, 'build'), P = build && BP.saved(build); if (!P) throw bad('the storyboard previews are not there yet: make a draft, then get_storyboard_previews', 409);
  const dir = join(C.ROOT, 'jobs', s.job, 'review'), cut = read(join(build, 'cut.json')), caps = R.readCaptions(join(build, 'captions.js')), words = SP.timeline(cut.segs, build).filter(w => w.end >= w.start).sort((a, b) => a.start - b.start), beats = beatsOf(words), total = R.timeline(cut).total, refs = remembered(s); mkdirSync(dir, { recursive: true });
  (caps.authoredPlan ? TE.asked : R.holdCta)(caps, cut); // as the render will hold it
  // a reference Studio has not read yet: its frames straight from the video, at the same share of its length
  for (const r of refs.filter(r => !r.frames.length)) try { const t = RFX.target(s, r.ref), secs = await RFX.seconds(t), at = beats.map(b => r2(Math.min(secs - 0.2, (b.start + 0.6) / total * secs))), f = await RFX.frames(t, { times: at }); r.frames = f.frames.map(x => ({ t: x.t, src: x.file, shows: [], moments: (beats[at.findIndex(q => Math.abs(q - x.t) < 0.02)] || beats[0]).moments })); r.texts = (read(join(t.dir, 'screen-text.json')) || {}).texts || []; } catch { /* no video and no memory of it: the flags still come */ }
  const near = b => P.shots.filter(x => x.t >= b.start - 0.05 && x.t <= b.end + 0.05).pop() || P.shots.reduce((m, x) => (Math.abs(x.t - b.start) < Math.abs(m.t - b.start) ? x : m));
  const S = sheets('draft', beats, caps, dir, refs, b => { const p = near(b); return { src: p.file, t: p.t }; }), gaps = refs.map(r => gapOf(r.texts)).filter(g => g != null), empty = gaps.length ? Math.max(1.2, Math.min(LIMITS.empty, Math.min(...gaps) + 0.3)) : LIMITS.empty;
  // what the frames show, and what only the whole timeline tells (a stretch between two frames, a call to action that goes too fast)
  const flags = [...hardToRead(build, P), ...frameFlags(P.shots, words, { big: middle(refs.map(r => bigOf(r.texts))), shown: pictured(caps, cut) }), ...findings(caps, cut, words, { empty }).filter(x => x.check !== 'dead air').map(({ at, end, check, what }) => ({ at, end, check, what }))].sort((a, b) => a.at - b.at);
  const out = { sig: P.sig, at: new Date().toISOString(), flags, sheets: S, ...(refs.length && !refs.some(r => r.texts.length) ? { note: 'The text of the references is not read yet, so sizes were not compared: judge them on the sheets.' } : {}) };
  writeFileSync(draftFile(s), JSON.stringify(out, null, 1));
  return { ...out, next: flags.length ? 'Read every sheet. Fix what is listed and what does not look like the reference (set_word_edits), draft again, and look again. Then show the storyboard.' : 'Read every sheet. Fix what does not look like the reference. Then show the storyboard.' };
}
// a draft with references nobody looked over yet, for a reminder
export const draftNotSeen = s => { const P = s.job && BP.saved(join(C.ROOT, 'jobs', s.job, 'build')); return !!(P && refsOf(s).length && (read(draftFile(s)) || {}).sig !== P.sig); };

export async function review(s, { measured, scoreCard, historyDir, automatic = false } = {}) {
  const reel = s.job && newest(s); if (!reel) throw bad('there is no render to look at yet', 409);
  const subject = JUDGE.subject(s, 'render'), file = subject.file, build = subject.dir, dir = join(C.ROOT, 'jobs', s.job, 'review'), cut = read(join(build, 'cut.json')); if (!cut) throw bad('the draft behind this reel is gone (reopen_reel brings it back)', 409);
  const source = statSync(file), prior = reviewOf(s, reel);
  const next = 'Look at the rendered frames and sheets. Review the book scores and their prediction gaps, then call studio_judge_render.';
  if (prior?.calibration?.recorded && prior.source?.size === source.size && prior.source.mtimeMs === source.mtimeMs &&
      (!measured || measured.at === prior.frameJudgeAt) && prior.frames?.length && prior.frames.every(existsSync) &&
      prior.sheets.every(x => x.file && existsSync(x.file))) {
    if (!automatic && prior.automatic) {
      prior.automatic = false;
      writeFileSync(fileOf(s, reel), JSON.stringify(prior, null, 1));
    }
    return { ...prior, next };
  }
  const caps = R.readCaptions(join(build, 'captions.js')), words = SP.timeline(cut.segs, build).filter(w => w.end >= w.start).sort((a, b) => a.start - b.start); mkdirSync(dir, { recursive: true });
  const total = R.timeline(cut).total, name = basename(reel, '.mp4'), framesDir = join(dir, name + '-frames');
  mkdirSync(framesDir, { recursive: true });
  const { beats, times } = reviewMoments(words, caps, cut, total);
  const cache = read(join(dir, name + '-review-images.json'));
  const images = cache?.size === source.size && cache?.mtimeMs === source.mtimeMs && cache.images;
  const frames = [];
  const S = sheets(name, beats, caps, dir, remembered(s), (b, i) => {
    const t = times[i], src = join(framesDir, `frame-${i + 1}.jpg`);
    if (!jpg(file, t, src, images?.[t])) return { src: '', t };
    frames.push(src);
    return { src, t };
  });
  const F = findings(caps, cut, words, { face: read(join(build, 'facecheck.json')), text: read(join(build, 'textcheck.json')) });
  const prediction = predictionFor(file);
  let assessment;
  if (prediction && !measured) {
    try { measured = JUDGE.labelOf(s, reel) ? JUDGE.saved(s, name) : await JUDGE.judge(s, { on: 'render' }); }
    catch (e) { assessment = { scorecard: null, calibration: { recorded: false, required: true, reason: e.ours ? e.message : `the judge stopped (${netWhy(e)})` } }; } // only the judge's own words reach the record
  }
  assessment ??= assessRender({ job: s.job, file, prediction, frames, sheets: S.map(x => x.file).filter(Boolean),
    judge: measured, inserts: cut.inserts || [], revision: [source.size, source.mtimeMs].join('/'), historyDir, scoreCard });
  const titles = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE).length, ours = { shotSeconds: r2(total / cut.segs.length), wordsPerSecond: r2(words.length / total), titlesPerMinute: Math.round(titles / total * 60) };
  const compare = refsOf(s).map(r => ({ r, e: MEM.get('references', MEM.slug(r.ref)) })).filter(x => x.e).map(({ r, e }) => ({ reference: r.ref, title: e.title, shotSeconds: [ours.shotSeconds, (e.look || {}).shotSeconds], wordsPerSecond: [ours.wordsPerSecond, (e.look || {}).wordsPerSecond], bigTextPerMinute: [ours.titlesPerMinute, (e.text || {}).bigPerMinute], textColors: e.text && e.text.colors, textPlaces: e.text && e.text.places }));
  let changed = false; try { changed = statSync(join(build, 'captions.js')).mtimeMs > statSync(join(C.ROOT, reel)).mtimeMs + 60e3; } catch {}
  const out = { reel: basename(reel), at: new Date().toISOString(), seconds: r2(total), findings: F, frames, sheets: S, ...assessment, automatic, frameJudgeAt: measured?.at, source: { size: source.size, mtimeMs: source.mtimeMs }, compare: compare.length ? { note: 'each pair is [ours, theirs]', rows: compare } : null, ...(changed ? { note: 'The draft changed after this render, so some findings may be about the new one.' } : {}), judge: null };
  writeFileSync(fileOf(s, reel), JSON.stringify(out, null, 1)); return { ...out, next };
}

// ---------- the judge ----------
export const AREAS = { hook: 'the first 2 seconds', text: 'titles and captions', pace: 'cuts and pauses', effects: 'what fires and whether it fits', cuts: 'how one shot goes into the next', ending: 'the closing line and how long it holds' };
// a: { scores: [{ area, score, at, saw, reference }], gaps: [{ what, next, tags }] }
export function judge(s, a = {}) {
  const reel = s.job && newest(s), v = reviewOf(s); if (!v || v.automatic) throw bad(reel ? `run studio_review_render on ${basename(reel)} first, and read its sheets` : 'there is no render to judge yet', 409); const fg = frameGate(s, { judge: true, output: reel });
  const errs = [], by = Object.fromEntries((a.scores || []).map(x => [x.area, x])), refs = (v.sheets || []).filter(x => x.reference);
  for (const [k, what] of Object.entries(AREAS)) { const x = by[k]; if (!x) { errs.push(`${k}: score it (${what})`); continue; }
    if (!(x.score >= 1 && x.score <= 10)) errs.push(`${k}: a score from 1 to 10`); if (!(x.at >= 0 && x.at <= v.seconds + 3)) errs.push(`${k}: at, the second of our reel you saw it`); if (String(x.saw || '').trim().length < 20) errs.push(`${k}: saw, what the frames show, in a sentence`);
    if (refs.length && x.score >= 7 && !refs.some(r => r.reference === x.reference)) errs.push(`${k}: ${x.score} is against which reference? (${refs.map(r => r.reference).join(', ')})`);
    if (x.score < 7 && !(a.gaps || []).some(g => (g.tags || []).includes(k))) errs.push(`${k} is a ${x.score}: say the gap in gaps, tagged ${k}`); }
  if ((a.scores || []).filter(x => x.score >= 9).length > 2) errs.push('more than two nines or tens is a red flag: look at the sheets again, and score what you see');
  for (const g of a.gaps || []) if (String(g.next || '').trim().length < 8) errs.push('each gap needs next: what to do next time'); if (errs.length) throw bad('Not judged yet: ' + errs.join('; ') + '.');
  const bookIssues = [];
  if (v.calibration?.required && !v.scorecard) bookIssues.push({ check: 'book scores', must: true, what: v.calibration.reason });
  if (v.scorecard && !v.scorecard.pass) bookIssues.push({ check: 'book scores', must: true, what: v.calibration.report });
  const num = JUDGE.labelOf(s, reel), must = [...v.findings.filter(f => f.must), ...bookIssues, ...(num && num.open ? [{ check: 'open flags', must: true, what: JUDGE.inWords(num) + ' (studio_judge)' }] : [])], low = a.scores.filter(x => x.score < 7), verdict = must.length || low.length ? 'needs work' : 'ready', score = r2(a.scores.reduce((n, x) => n + x.score, 0) / a.scores.length);
  const lessons = (a.gaps || []).map(g => MEM.lesson({ lesson: g.next, what: g.what, tags: g.tags || ['render'], job: s.job })).map(x => ({ name: x.entry.name, merged: x.merged }));
  v.judge = { at: new Date().toISOString(), verdict, score, scores: a.scores, gaps: a.gaps || [] }; writeFileSync(fileOf(s, reel), JSON.stringify(v, null, 1));
  NOTES.add(s.job, [{ kind: 'render', text: `${v.reel} judged: ${verdict}, ${score} of 10. ${a.scores.map(x => `${x.area} ${x.score}`).join(', ')}` }, ...(a.gaps || []).map(g => ({ kind: 'gap', text: `${v.reel}: ${g.what || g.next}` }))]);
  return { reel: v.reel, verdict, score, mustFix: must, lessons, ...(fg ? { frames: fg.line } : {}), next: verdict === 'ready' ? 'Tell the person it is done, with what still differs from their references.' : 'Fix what is off, or tell the person plainly what is not right yet. Do not call it done.' };
}
// ---------- every frame of the newest output ----------
// After a render or a quick render the agent reads every frame of it, 50 to a sheet with each frame's number on it, before it judges the
// render or tells the person it is up: a fault that sits between two sampled frames is seen by nobody else. A chunk is three sheets, named by
// its first frame; it counts as read once the agent says what each sheet showed (saw) and names that chunk, so a retried answer never credits
// the next chunk. Kept in jobs/<job>/review/frames/<output>.json (beside the review files, not among them) with the output's mtime, so a new
// render starts the reading over.
const PER = 50, CHUNK = PER * 3, FONTS = join(C.ROOT, 'kit', 'fonts'), run = promisify(execFile);
const mtime = f => { try { return statSync(join(C.ROOT, f)).mtimeMs; } catch { return 0; } };
// what a task Studio is still running wrote since it started is not an output yet (a full render, render_cuts or render_bites writes reel-vN.mp4 in place)
const writing = (s, f) => !!(s.task && s.task.status === 'running' && mtime(f) >= (s.task.at || Infinity));
const done = s => f => !!f && !!mtime(f) && !writing(s, f);
// the newest finished thing the person can watch: the newest render, or the quick render when that is newer
export function outputOf(s) { if (!s || !s.job) return null; const l = [newest(s, done(s)), `jobs/${s.job}/build/quick/quick.mp4`].filter(done(s)); return l.sort((a, b) => mtime(b) - mtime(a))[0] || null; }
const leftOf = d => { const left = []; let at = 0; for (const [a, b] of [...d.read].sort((x, y) => x[0] - y[0])) { if (a > at) left.push([at, a - 1]); at = Math.max(at, b + 1); } if (at < d.frames) left.push([at, d.frames - 1]); return left; };
// ---------- then the close-ups (kit/studio/frame-closeups.mjs) ----------
// on a render, and on a quick render the person asked for (the Quick render button: server.mjs writes build/quick/asked.json with its mtime).
// A quick render the agent makes for itself is a draft: the sheets only (Titus, 12-11: the close-ups cost about 7 times the sheets). An ask
// holds until a quick render made at or after it has had every close-up looked at (its mtime goes in review/frames/asks-met.json), so a
// quick render the agent makes over the person's inherits the ask: it only ever turns close-ups on, never off
const askOf = out => read(join(C.ROOT, dirname(out), 'asked.json')), metFile = s => join(C.ROOT, 'jobs', s.job, 'review', 'frames', 'asks-met.json');
const asked = (s, out) => { if (basename(out) !== 'quick.mp4') return true; const a = askOf(out); return !!(a && Number.isFinite(a.mtimeMs) && a.mtimeMs <= mtime(out) && !(read(metFile(s)) || []).includes(a.mtimeMs)); };
// the close-ups could not be made (a part B failure): kept on their own field, saved, and logged once (a saved failure is not tried again for
// that output). The sheets and their gate are untouched; once every sheet is read the gate opens with Studio's line saying so
function closeCannot(s, d, file, err) { d.fullCannot = String((err && (err.stderr || err.message)) || err).trim().split('\n').pop().slice(0, 200) || 'unknown error'; delete d.full; d.fullOpen = null; try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(d, null, 1)); } catch {} NOTES.log(s.job, { kind: 'render', text: `The close-ups of ${basename(d.output)} could not be made: ${d.fullCannot}` }); }
const sizeOf = abs => { const st = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', abs], { encoding: 'utf8', stdio: 'pipe' })).streams[0]; return { w: +st.width, h: +st.height }; };
const closeLeft = d => (d.full ? d.full.pictures.map((_, i) => i).filter(i => !d.fullRead.includes(i)) : []);
const inChunk = (d, k) => d.full.pictures.map((p, i) => (p.chunk === k ? i : -1)).filter(i => i >= 0);
// how far the reading of an output is (the newest one when none is named): { output, frames, fps, w, h, read, notes, open, full (the close-ups:
// frame-closeups.mjs plan), fullRead, fullNotes, fullOpen, left, fullLeft, file }, or null
export function frameReading(s, out = outputOf(s)) {
  if (!out) return null;
  const abs = join(C.ROOT, out), m = mtime(out), file = join(C.ROOT, 'jobs', s.job, 'review', 'frames', basename(out).replace(/\.mp4$/, '.json')), have = read(file);
  let d = have && have.mtime === m ? { fullRead: [], fullNotes: [], fullOpen: null, ...have } : null;
  if (!d) { d = { output: out, mtime: m, frames: 0, fps: 0, read: [], notes: [], open: null, fullRead: [], fullNotes: [], fullOpen: null };
    try { const st = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets,r_frame_rate,width,height', '-of', 'json', abs], { encoding: 'utf8', stdio: 'pipe' })).streams[0], [p, q] = String(st.r_frame_rate).split('/'); Object.assign(d, { frames: +st.nb_read_packets, fps: +p / (+q || 1), w: +st.width, h: +st.height }); if (!(d.frames > 0)) throw new Error('no frames in it'); }
    catch (err) { cannot(s, d, file, err); } }
  if (!d.cannot && !d.full && !d.fullCannot && asked(s, out)) try { if (!d.w) Object.assign(d, sizeOf(abs)); d.full = CU.plan(CU.list(s, out, d.fps, d.frames, d.w, d.h), d.w, d.h); } catch (err) { closeCannot(s, d, file, err); }
  return { ...d, left: leftOf(d), fullLeft: closeLeft(d), file };
}
// the review could not run (no ffprobe or ffmpeg, a broken file, a full disk): kept with why, and logged in the job's notes. The gate opens with Studio's line
function cannot(s, d, file, err) { d.cannot = String((err && (err.stderr || err.message)) || err).trim().split('\n').pop().slice(0, 200) || 'unknown error'; try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(d, null, 1)); } catch {} NOTES.log(s.job, { kind: 'render', text: `The frame by frame review of ${basename(d.output)} could not run: ${d.cannot}` }); }
const sheetsOf = ([a, b]) => { const l = []; for (let x = a; x <= b; x += PER) l.push([x, Math.min(b, x + PER - 1)]); return l; };
const couldNot = d => ({ output: d.output, cannot: d.cannot, next: 'The frame review could not run. Tell the person that, in plain words, with why.' });
// the next three sheets of frames nobody has read. output: which one, by name (the newest output when left out, or the newest full render the
// judge scores when a quick render is newer). saw: what each sheet of the open chunk showed, one entry per sheet, in the agent's own words, with
// output and chunk naming what it answers, so a saw is only ever credited to its own output and chunk.
// The sheets are cut by ffmpeg in its own process, so Studio's server keeps answering while they are made.
// Every answer carries flash: the output's flash count (flashOf), and an output over the limit puts it first in next
export async function readFrames(s, o = {}) {
  const r = await readSheets(s, o);
  if (!r.output || r.cannot) return r;
  const f = await flashOf(s, r.output);
  return { ...r, flash: f.line || (f.cannot ? `The flash count could not run: ${f.cannot}.` : 'ok: no more than three flashes in any second.'), ...(f.over.length ? { next: `${f.line} ${r.next || ''}`.trim() } : {}) };
}
// The flash count of an output (kit/picturecheck.cjs flashCount, WCAG 2.3.1: more than three flashes in any second fails), read from its own
// frames once per output, so a flash is caught whatever made it: a spoken effect, a cut, a scene, a made scene. The plan's count
// (kit/spoken-fx.cjs tooManyFlashes) only knows what it placed. Over the limit, or a count that could not run, goes in the job's notes once.
// Saved in review/frames/<output>-flash.json: { mtime, fps, luminance, red: { count, from, to, frames: [first, last] }, over: [channel], line }
export async function flashOf(s, out) {
  const abs = join(C.ROOT, out), m = mtime(out), file = join(C.ROOT, 'jobs', s.job, 'review', 'frames', basename(out).replace(/\.mp4$/, '-flash.json')), have = read(file);
  if (have && have.mtime === m) return have;
  let d;
  try {
    const st = JSON.parse((await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'json', abs])).stdout).streams[0];
    const [p, q] = String(st.r_frame_rate).split('/'), fps = +p / (+q || 1), raw = (await run('ffmpeg', PIC.flashArgs(abs), { encoding: 'buffer', maxBuffer: 512 << 20 })).stdout;
    if (!(fps > 0) || !raw.length || raw.length % PIC.FLASH_BYTES) throw new Error('the frames did not come out whole');
    const n = raw.length / PIC.FLASH_BYTES, c = PIC.flashOfRaw(raw, fps);
    const at = ({ count, time }) => { const a = Math.round(time * fps); return { count, from: r2(time), to: r2(Math.min(time + 1, n / fps)), frames: [a, Math.min(n - 1, a + Math.round(fps) - 1)] }; };
    d = { mtime: m, fps: r2(fps), luminance: at(c.luminance), red: at(c.red) };
    d.over = ['luminance', 'red'].filter(k => d[k].count >= PIC.T.flashFail);
    if (d.over.length) d.line = `${basename(out)} has more than three flashes in a second, over the WCAG 2.3.1 limit: ${d.over.map(k => `${k === 'red' ? 'red' : 'brightness'} changes ${d[k].count} times in frames ${d[k].frames[0]} to ${d[k].frames[1]} (${d[k].from} to ${d[k].to} s)`).join('; ')}. Find what makes it (an effect, a cut, a scene) and change it before the person sees this video.`;
  } catch (err) { d = { mtime: m, over: [], cannot: String((err && (err.stderr || err.message)) || err).trim().split('\n').pop().slice(0, 200) || 'unknown error' }; }
  if (d.line || d.cannot) NOTES.log(s.job, { kind: 'render', text: d.line || `The flash count of ${basename(out)} could not run: ${d.cannot}` });
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(d, null, 1)); } catch {}
  return d;
}
async function readSheets(s, { saw, chunk, output } = {}) {
  const reel = newest(s, done(s)), out = output == null ? outputOf(s) : [outputOf(s), reel].find(f => f && basename(f) === output);
  if (output != null && !out) throw bad(`output: ${output} is not the newest render or quick render (${[outputOf(s), reel].filter(Boolean).map(f => basename(f)).join(' or ') || 'there is none'}).`, 409);
  const d = frameReading(s, out); if (!d) throw bad('There is no render to read yet: make one first (Quick render or Render).', 409);
  if (d.cannot) return couldNot(d);
  let refused = null; const B = !d.open && !d.left.length, open = B ? d.fullOpen : d.open; // B: every sheet is read, a saw answers close-ups
  // a chunk of close-ups is numbered after the last frame (frames + its index), so an answer for a sheet is never taken for one of them
  const num = open == null ? null : B ? d.frames + open : open[0];
  if (saw != null && output !== basename(d.output)) refused = `saw named ${output == null ? 'no output' : `output ${output}`}: nothing was marked read.`;
  else if (saw != null && (num == null || Number(chunk) !== num)) refused = `${chunk == null ? 'saw named no chunk' : `chunk ${chunk} is not open`}: nothing was marked read.`; // the open chunk's number goes in next, below
  else if (saw != null && B) {
    const ids = inChunk(d, open), list = Array.isArray(saw) ? saw.map(x => String(x || '').trim()) : [String(saw).trim()];
    if (list.length !== ids.length) throw bad(`saw: one entry for each picture you were given (${ids.length}), what that picture showed.`);
    const i = list.findIndex(x => x.length < 15); if (i >= 0) throw bad(`saw for the picture of frames ${d.full.pictures[ids[i]].frames.join(', ')}: say what it showed: each word and where it sits, the box or pill round it, the person and the picture, and anything wrong, with frame numbers.`);
    d.fullRead.push(...ids); ids.forEach((p, k) => d.fullNotes.push({ frames: d.full.pictures[p].frames, saw: list[k].slice(0, 800) })); d.fullOpen = null;
  } else if (saw != null) {
    const per = sheetsOf(d.open), list = Array.isArray(saw) ? saw.map(x => String(x || '').trim()) : [String(saw).trim()];
    if (list.length !== per.length) throw bad(`saw: one entry for each sheet you were given (${per.length}), what that sheet showed.`);
    const short = per.find((_, i) => list[i].length < 15); if (short) throw bad(`saw for frames ${short[0]} to ${short[1]}: say what that sheet showed: each caption and title, how it came on and went, the cuts, any effect, and anything wrong.`);
    d.read.push(d.open); per.forEach((x, i) => d.notes.push({ frames: x, saw: list[i].slice(0, 800) })); d.open = null;
  }
  const left = leftOf(d), next = d.open || (left.length ? [left[0][0], Math.min(left[0][1], left[0][0] + CHUNK - 1)] : null), { file, left: _l, fullLeft: _f, ...keep } = d;
  const save = () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(keep, null, 1)); }, total = d.read.reduce((n, [a, b]) => n + b - a + 1, 0);
  const abs = join(C.ROOT, d.output), stem = basename(d.output).replace(/\.mp4$/, ''), counts = d.full && d.full.pictures.length ? { closeups: d.full.pictures.length, looked: d.fullRead.length } : {};
  if (!next) { // every sheet is read: the close-ups, a chunk a call
    const rest = closeLeft(d), k = d.fullOpen ?? (rest.length ? d.full.pictures[rest[0]].chunk : null);
    if (k == null && d.full && d.full.pictures.length && basename(d.output) === 'quick.mp4') { const a = askOf(d.output), met = read(metFile(s)) || []; if (a && a.mtimeMs <= d.mtime && !met.includes(a.mtimeMs)) { mkdirSync(dirname(metFile(s)), { recursive: true }); writeFileSync(metFile(s), JSON.stringify([...met, a.mtimeMs])); } }
    if (k == null) { save(); return { output: d.output, done: true, frames: d.frames, read: total, notes: d.notes, ...counts, ...(d.fullNotes.length ? { closeupNotes: d.fullNotes } : {}), ...(d.fullCannot ? { closeupsCannot: d.fullCannot, next: 'The close-ups could not be made. Tell the person that, in plain words, with why.' } : {}), ...(refused ? { refused } : {}) }; }
    keep.fullOpen = k; save();
    const ids = inChunk(d, k), files = ids.map(i => join(dirname(file), `${stem}-${d.mtime}-close-${String(i).padStart(4, '0')}.jpg`));
    try { await CU.make(abs, ids.map(i => d.full.pictures[i]), files); } catch (err) { closeCannot(s, keep, file, err); return { output: d.output, done: true, frames: d.frames, read: total, notes: d.notes, closeupsCannot: keep.fullCannot, next: 'The close-ups could not be made. Tell the person that, in plain words, with why.' }; }
    return { output: d.output, frames: d.frames, fps: d.fps, read: total, ...counts, closeup: true, chunk: d.frames + k, sheets: ids.map((i, j) => { const p = d.full.pictures[i]; return { file: files[j], kind: p.kind, frames: p.frames, why: Object.fromEntries(p.frames.map(f => [f, d.full.why[f]])) }; }), ...(refused ? { refused } : {}),
      next: `${refused ? refused + ' ' : ''}Every frame is read. Now the close-ups, where a fault hides between two tiles: a crop is a word's box at full size on the frames where it comes on and goes; a whole frame is a cut, a camera move or its edges, an effect, or a word behind the person during a move. why says what happens on each frame. Read each picture, then call again with output: "${basename(d.output)}", chunk: ${d.frames + k} and saw: what each picture showed and anything wrong, with frame numbers, one entry per picture.` };
  }
  keep.open = next; save();
  const sheets = [];
  for (const [a, b] of sheetsOf(next)) {
    const jpgFile = join(dirname(file), `${stem}-${d.mtime}-frames-${String(a).padStart(5, '0')}-${b}.jpg`);
    // the font by its bare name from kit/fonts, so no path (an apostrophe, a colon) is ever quoted into the filter
    if (!existsSync(jpgFile)) try { await run('ffmpeg', ['-v', 'error', '-y', '-i', abs, '-vf', `scale=216:-2,drawtext=fontfile=JetBrainsMono-VF.ttf:text='%{n}':x=4:y=4:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7,select='between(n,${a},${b})',tile=10x5`, '-frames:v', '1', '-q:v', '3', jpgFile], { cwd: FONTS }); if (!existsSync(jpgFile)) throw new Error('ffmpeg made no sheet'); }
      catch (err) { const { open: _o, ...was } = keep; cannot(s, { ...was, open: null }, file, err); return couldNot(read(file)); }
    sheets.push({ file: jpgFile, frames: [a, b], from: r2(a / d.fps), to: r2(b / d.fps) });
  }
  return { output: d.output, frames: d.frames, fps: d.fps, read: total, chunk: next[0], sheets, ...(refused ? { refused } : {}), next: `${refused ? refused + ' ' : ''}Read every sheet, frame by frame, then call again with output: "${basename(d.output)}", chunk: ${next[0]} (its first frame, not a count) and saw: what each sheet showed and anything wrong, with frame numbers.` };
}
// The gate: until every frame of the newest output (made in the last 12 h) is read, every reply of the agent waits, except one that answers a
// message the person sent after that output: it goes, with Studio's own line under it. The judge waits on every frame of the reel it judges
// (output). A review that could not run opens the gate, with a line that says so. Returns null (open), or { line } for the words to carry;
// throws 409 when refused. kit/mcp.mjs runs it on every reply of the agent (core.mjs checkWords)
export function frameGate(s, o = {}) {
  const out = s && s.job && (o.output || outputOf(s)), r = gateOn(s, out, o);
  // a quick render the person did not ask for (a draft the agent made for itself) never lifts the gate of the newest render of the last 12 h
  // while that render's close-ups are unread. A render the person has moved past is not held: they asked for a quick render after it, made
  // no later than this one, and its close-ups were all looked at (a met ask)
  const reel = !o.output && out && basename(out) === 'quick.mp4' && !asked(s, out) && newest(s, done(s)), a = reel && askOf(out);
  const past = !!(a && a.mtimeMs >= mtime(reel) && a.mtimeMs <= mtime(out) && (read(metFile(s)) || []).includes(a.mtimeMs));
  if (reel && !past && Date.now() - mtime(reel) <= 12 * 3600e3) { const d = frameReading(s, reel); if (!d.cannot && d.full && d.full.pictures.length && (d.left.length || d.fullLeft.length)) return gateOn(s, reel, o); }
  return r;
}
function gateOn(s, out, { replyTo, judge = false } = {}) {
  if (!out || Date.now() - mtime(out) > 12 * 3600e3) return null;
  const name = basename(out); if (writing(s, out)) throw bad(`${name} is still being made: wait until it is done, then read every frame of it.`, 409);
  const d = frameReading(s, out);
  if (d.cannot) return { line: `Studio: the frame by frame review of ${name} could not run (${d.cannot}).` };
  const total = d.read.reduce((n, [a, b]) => n + b - a + 1, 0), sheets = d.left.length > 0;
  if (!sheets && d.fullCannot) return { line: `Studio: the close-ups of ${name} could not be made (${d.fullCannot}).` };
  if (!sheets && !d.fullLeft.length) return null;
  const n = d.full ? d.full.pictures.length : 0, looked = sheets ? `${total} of ${d.frames} frames read` : `every frame read, ${n - d.fullLeft.length} of ${n} close-ups looked at`;
  const ids = [].concat(replyTo ?? []).map(Number), after = !judge && (s.chat || []).some(m => m.role === 'user' && (m.from || 'ui') === 'ui' && ids.includes(m.id) && Date.parse(m.at) > d.mtime);
  if (after) return { line: `Studio: ${name}, ${looked}; not checked yet.` };
  throw bad(`${sheets ? `Read every frame of ${name} first` : `Look at the close-ups of ${name} first`}: studio_render_frames with output: "${name}" (${looked}). ${judge ? 'The judge' : 'A reply'} waits until then${judge ? '' : ', except an answer to a message the person sent after it (studio_reply with replyTo)'}.`, 409);
}
// a newer render than the last judged one, for a reminder
export const notJudged = s => { const reel = s.job && newest(s); if (!reel || Date.now() - statSync(join(C.ROOT, reel)).mtimeMs > 12 * 3600e3) return null; const v = reviewOf(s, reel); return v && v.judge ? null : basename(reel); };
