// After a render: a report of what is measurably off, and sheets of our reel above each reference at the same moments of the
// script (the references come from Studio's memory, so their videos can be gone). It only reports and never changes the
// video. The judge is the agent's own score of the render, held to what those sheets show: it starts at "needs work", every
// score names a moment it was seen at, and the gaps become lessons. Saved in jobs/<job>/review/<reel>.json.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { basename, join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as BP from './board-preview.mjs';
import { linesOf } from './storyboard.mjs';
import { momentsOf, refsOf } from './beat-plan.mjs';
import { PY } from '../logo-fetch.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), SP = require('../spoken.cjs');
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, r2 = x => +(+x).toFixed(2);
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const LIMITS = { pause: 0.6, cta: R.CTA_HOLD, perWord: 0.22, title: 0.8, empty: 2.5, said: 0.6 };

// the reel to look at: the newest version, with its effects when it has them
export function newest(s) { const v = f => +(f.match(/reel(?:-fx)?-v(\d+)\.mp4$/) || [0, 0])[1], l = C.outputsOf(s).filter(v), top = Math.max(0, ...l.map(v)); return l.filter(f => v(f) === top).sort((a, b) => /-fx-/.test(b) - /-fx-/.test(a))[0] || null; }
const fileOf = (s, reel) => join(C.ROOT, 'jobs', s.job, 'review', basename(reel).replace(/\.mp4$/, '.json'));
export const reviewOf = (s, reel = newest(s)) => (reel ? read(fileOf(s, reel)) : null);

// ---------- what is measurably off ----------
// caps and cut as the render used them, words on the reel's clock: [{ check, at, end, what, must }]
export function findings(caps, cut, words, { face = null, text = null } = {}) {
  const out = [], total = R.timeline(cut).total, flips = (caps.flips || []).map(f => ({ ...f, end: Math.min(+f.end, total) })), add = (check, at, end, what, must) => out.push({ check, at: r2(at), end: r2(end), what, ...(must ? { must: true } : {}) });
  words.forEach((w, i) => { const was = i ? words[i - 1].end : 0; if (w.start - was > LIMITS.pause) add('dead air', was, w.start, `${r2(w.start - was)} s with nobody talking`); });
  const titles = flips.filter(f => f.mode === R.TITLE_MODE || f.mode === 6).sort((a, b) => a.start - b.start), L = linesOf(words), last = L.length ? L[L.length - 1] : null;
  titles.forEach((f, i) => {
    const shown = Math.max(f.start, ...(f.words || []).map(w => +w[0] || 0)), n = String(f.text || '').split(/[\s|]+/).filter(Boolean).length, held = f.end - shown, ask = f.cta || (i === titles.length - 1 && last && f.end >= last.start && momentsOf(L.length ? last.words.map(w => w.word).join(' ') : '', 1, 2).includes('cta'));
    const need = ask ? LIMITS.cta : Math.max(LIMITS.title, n * LIMITS.perWord); if (held < need - 0.05) add(ask ? 'call to action too short' : 'title too short', f.start, f.end, `"${String(f.text).replace(/\|/g, ' ')}" stays ${r2(held)} s after its last word, it needs ${r2(need)} s`, !!ask);
  });
  for (const f of flips.filter(f => f.text && (f.mode === 0 || f.mode === 1 || f.mode === R.TITLE_MODE) && !f.pinned && !f.cardEdit)) {
    const said = new Set(words.filter(w => w.end > f.start - 0.8 && w.start < f.end + 0.8).flatMap(w => SP.tokens(w.word))), want = SP.tokens(String(f.text).replace(/\|/g, ' ')), hit = want.filter(t => said.has(t) || [...said].some(x => SP.matchKind(t, x))).length;
    if (want.length && said.size && hit / want.length < LIMITS.said) add('text does not match the speech', f.start, f.end, `"${String(f.text).replace(/\|/g, ' ')}" is on screen, and something else is said`);
  }
  const ups = flips.map(f => [f.start, f.end]).sort((a, b) => a[0] - b[0]); let t = 0;
  for (const [a, b] of [...ups, [total, total]]) { const talk = words.filter(w => w.end > t && w.start < a); if (a - t > LIMITS.empty && talk.length) add('no text', t, a, `${r2(a - t)} s of talking with no words on screen`); t = Math.max(t, b); }
  for (const e of (face || {}).elements || []) add('text over the face', e.start, e.start, `"${String(e.text || e.kind).replace(/\|/g, ' ')}" covers the face`, true);
  for (const x of (text || {}).pairs || []) add('text on text', x.from, x.to, `"${x.a}" and "${x.b}" sit on the same spot`, true);
  return out.sort((a, b) => a.at - b.at);
}

// ---------- our reel next to each reference ----------
const jpg = (video, t, file) => { try { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, t)), '-i', video, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', file]); return existsSync(file); } catch { return false; } };
function sheets(s, reel, caps, cut, words, dir) {
  const L = linesOf(words).map((l, i, a) => { const said = l.words.map(w => w.word).join(' '); return { start: l.start, end: l.end, said, moments: momentsOf(said, i, a.length) }; }), want = ['hook', 'number', 'proof', 'reveal', 'list', 'objection', 'claim', 'cta'], beats = [], tmp = join(dir, 'tmp'), out = [];
  for (const m of want) { const l = (m === 'cta' ? [...L].reverse() : L).find(x => x.moments.includes(m) && !beats.includes(x)); if (l && beats.length < 6) beats.push(l); } beats.sort((a, b) => a.start - b.start);
  if (!beats.length) return out; mkdirSync(tmp, { recursive: true });
  const ours = beats.map((b, i) => { const t = BP.momentsOf({ start: b.start, end: b.end }, caps.flips || [], cut.inserts || [])[0], f = join(tmp, `o${i}.jpg`); jpg(join(C.ROOT, reel), t, f); return { src: f, t, caption: `ours ${clock(t)} ${b.moments[0]}` }; });
  const refs = refsOf(s).map(r => ({ ...r, e: MEM.get('references', MEM.slug(r.ref)) })).filter(r => r.e && (r.e.frames || []).length), plan = { outDir: dir, sheets: [] }, base = basename(reel, '.mp4');
  refs.forEach((r, k) => {
    const theirs = beats.map((b, i) => { const fr = r.e.frames, f = fr.find(x => x.moments[0] === b.moments[0]) || fr.find(x => x.moments.some(m => b.moments.includes(m))) || fr[Math.min(fr.length - 1, Math.round(i * (fr.length - 1) / Math.max(1, beats.length - 1)))]; return { src: r.e.files.find(x => basename(x) === f.file), caption: `theirs ${clock(f.t)} ${f.moments[0]}`, f }; });
    plan.sheets.push({ id: `${base}-ref${k + 1}`, title: `Ours above, ${r.e.title.slice(0, 40)} below`, cols: beats.length, tile_w: 230, items: [...ours, ...theirs] }); out.push({ reference: r.ref, title: r.e.title, file: join(dir, `${base}-ref${k + 1}.jpg`), side: beats.map((b, i) => ({ moment: b.moments[0], ours: `${clock(ours[i].t)} ${(caps.flips || []).filter(x => x.text && x.start <= ours[i].t && x.end >= ours[i].t).map(x => String(x.text).replace(/\|/g, ' ')).join(' + ') || 'no text'}`, theirs: `${clock(theirs[i].f.t)} ${(theirs[i].f.shows || []).join(' + ') || 'no text'}` })) });
  });
  if (!refs.length) { plan.sheets.push({ id: base, title: 'Our reel', cols: beats.length, tile_w: 230, items: ours }); out.push({ reference: null, title: 'no reference', file: join(dir, `${base}.jpg`) }); }
  try { writeFileSync(join(tmp, 'plan.json'), JSON.stringify(plan)); execFileSync(PY, [join(C.ROOT, 'kit', 'sheets.py'), join(tmp, 'plan.json')], { stdio: 'pipe' }); } catch (e) { return out.map(x => ({ ...x, file: null, why: 'the sheets need Python with Pillow' })); } finally { rmSync(tmp, { recursive: true, force: true }); }
  return out;
}

export function review(s) {
  const reel = s.job && newest(s); if (!reel) throw bad('there is no render to look at yet', 409);
  const build = join(C.ROOT, 'jobs', s.job, 'build'), dir = join(C.ROOT, 'jobs', s.job, 'review'), cut = read(join(build, 'cut.json')); if (!cut) throw bad('the draft behind this reel is gone (reopen_reel brings it back)', 409);
  const caps = R.readCaptions(join(build, 'captions.js')), words = SP.timeline(cut.segs, build).filter(w => w.end >= w.start).sort((a, b) => a.start - b.start); mkdirSync(dir, { recursive: true });
  const F = findings(caps, cut, words, { face: read(join(build, 'facecheck.json')), text: read(join(build, 'textcheck.json')) }), S = sheets(s, reel, caps, cut, words, dir), total = R.timeline(cut).total;
  const titles = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE).length, ours = { shotSeconds: r2(total / cut.segs.length), wordsPerSecond: r2(words.length / total), titlesPerMinute: Math.round(titles / total * 60) };
  const compare = refsOf(s).map(r => ({ r, e: MEM.get('references', MEM.slug(r.ref)) })).filter(x => x.e).map(({ r, e }) => ({ reference: r.ref, title: e.title, shotSeconds: [ours.shotSeconds, (e.look || {}).shotSeconds], wordsPerSecond: [ours.wordsPerSecond, (e.look || {}).wordsPerSecond], bigTextPerMinute: [ours.titlesPerMinute, (e.text || {}).bigPerMinute], textColors: e.text && e.text.colors, textPlaces: e.text && e.text.places }));
  let changed = false; try { changed = statSync(join(build, 'captions.js')).mtimeMs > statSync(join(C.ROOT, reel)).mtimeMs + 60e3; } catch {}
  const out = { reel: basename(reel), at: new Date().toISOString(), seconds: r2(total), findings: F, sheets: S, compare: compare.length ? { note: 'each pair is [ours, theirs]', rows: compare } : null, ...(changed ? { note: 'The draft changed after this render, so some findings may be about the new one.' } : {}), judge: null };
  writeFileSync(fileOf(s, reel), JSON.stringify(out, null, 1)); return { ...out, next: 'Read every sheet. Then studio_judge_render, before you tell the person it is done.' };
}

// ---------- the judge ----------
export const AREAS = { hook: 'the first 2 seconds', text: 'titles and captions', pace: 'cuts and pauses', effects: 'what fires and whether it fits', cuts: 'how one shot goes into the next', ending: 'the closing line and how long it holds' };
// a: { scores: [{ area, score, at, saw, reference }], gaps: [{ what, next, tags }] }
export function judge(s, a = {}) {
  const reel = s.job && newest(s), v = reviewOf(s); if (!v) throw bad(reel ? `run studio_review_render on ${basename(reel)} first, and read its sheets` : 'there is no render to judge yet', 409);
  const errs = [], by = Object.fromEntries((a.scores || []).map(x => [x.area, x])), refs = (v.sheets || []).filter(x => x.reference);
  for (const [k, what] of Object.entries(AREAS)) { const x = by[k]; if (!x) { errs.push(`${k}: score it (${what})`); continue; }
    if (!(x.score >= 1 && x.score <= 10)) errs.push(`${k}: a score from 1 to 10`); if (!(x.at >= 0 && x.at <= v.seconds + 3)) errs.push(`${k}: at, the second of our reel you saw it`); if (String(x.saw || '').trim().length < 20) errs.push(`${k}: saw, what the frames show, in a sentence`);
    if (refs.length && x.score >= 7 && !refs.some(r => r.reference === x.reference)) errs.push(`${k}: ${x.score} is against which reference? (${refs.map(r => r.reference).join(', ')})`);
    if (x.score < 7 && !(a.gaps || []).some(g => (g.tags || []).includes(k))) errs.push(`${k} is a ${x.score}: say the gap in gaps, tagged ${k}`); }
  if ((a.scores || []).filter(x => x.score >= 9).length > 2) errs.push('more than two nines or tens is a red flag: look at the sheets again, and score what you see');
  for (const g of a.gaps || []) if (String(g.next || '').trim().length < 8) errs.push('each gap needs next: what to do next time'); if (errs.length) throw bad('Not judged yet: ' + errs.join('; ') + '.');
  const must = v.findings.filter(f => f.must), low = a.scores.filter(x => x.score < 7), verdict = must.length || low.length ? 'needs work' : 'ready', score = r2(a.scores.reduce((n, x) => n + x.score, 0) / a.scores.length);
  const lessons = (a.gaps || []).map(g => MEM.lesson({ lesson: g.next, what: g.what, tags: g.tags || ['render'], job: s.job })).map(x => ({ name: x.entry.name, merged: x.merged }));
  v.judge = { at: new Date().toISOString(), verdict, score, scores: a.scores, gaps: a.gaps || [] }; writeFileSync(fileOf(s, reel), JSON.stringify(v, null, 1));
  NOTES.add(s.job, [{ kind: 'render', text: `${v.reel} judged: ${verdict}, ${score} of 10. ${a.scores.map(x => `${x.area} ${x.score}`).join(', ')}` }, ...(a.gaps || []).map(g => ({ kind: 'gap', text: `${v.reel}: ${g.what || g.next}` }))]);
  return { reel: v.reel, verdict, score, mustFix: must, lessons, next: verdict === 'ready' ? 'Tell the person it is done, with what still differs from their references.' : 'Fix what is off, or tell the person plainly what is not right yet. Do not call it done.' };
}
// a newer render than the last judged one, for a reminder
export const notJudged = s => { const reel = s.job && newest(s); if (!reel || Date.now() - statSync(join(C.ROOT, reel)).mtimeMs > 12 * 3600e3) return null; const v = reviewOf(s, reel); return v && v.judge ? null : basename(reel); };
