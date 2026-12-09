// A reel that is kinetic has word clusters all through it: words of mixed sizes that come on one by one round the head and shoulders. A video that copies it has
// them on several lines, never on one, and stays clean: one idea to a line. Loop 4c: the first reel had twelve in forty seconds and the person picked them, the
// plan had one, and the draft none.
// In: the session (its references, how each of them moves as kit/motion-match measures it, what the person picked from them), and the lines of a plan
// Out: how many lines need a cluster (need), the plan with one on that many lines (carry), why a plan with fewer is not saved (short; none once the person signed
//      off a storyboard that had fewer, kit/studio/sb-ready.mjs SOFT), and
//      jobs/<job>/clusters.json for the check of the draft (save, kit/word-clusters.cjs)
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as MOTION from './ref-motion.mjs';
import * as SBR from './sb-ready.mjs';

// KINETIC: the share of a reel's titles that come in with a move, from which it is one.
const CLUSTER = /^titleBuild:(pile|cluster)$/, TITLE = /^title|^entrance:/, PLAIN = /^(titleStyle:hero-word|titleBuild:word)$/, KINETIC = 0.5;
const words = t => String(t || '').replace(/[^\p{L}\p{N}'$%+\s-]/gu, ' ').split(/\s+/).filter(Boolean), has = b => (b.fires || []).some(f => CLUSTER.test(f.id));
// a line that can carry one: not the opening, not the ask, and long enough for words to stand round the head
const can = (b, i) => i > 0 && !(b.moments || []).includes('cta') && words(b.said).length >= 4;
// n of them, spread over the whole row
const spread = (n, of) => (n < 1 || !of ? [] : [...new Set(Array.from({ length: Math.min(n, of) }, (_, k) => Math.floor((k + 0.5) * of / Math.min(n, of))))]);

// reels: [{ title, moves: the share of its titles that come in with a move, picked: what they picked from it, all: every effect of it }].
// The clusters they picked from a reel that is kinetic: { title, times, seconds, moves } of the reel that has most of them, or null
// words: the most words at a time they allowed when they picked them ("only 2 or 3 words at a time", kit/studio/pick-said.mjs), or none
export const kinetic = reels => reels.map(r => {
  const mine = (r.picked || []).filter(e => e.status !== 'missing' && CLUSTER.test(e.studio_effect || '')); if (!(r.moves >= KINETIC) || !mine.length) return null;
  const words = mine.map(e => +e.words).filter(x => x > 0);
  return { title: r.title, times: mine.reduce((n, e) => n + e.times.length, 0), seconds: r.seconds || Math.max(1, ...(r.all || mine).flatMap(e => e.times.map(x => x.end || 0))), moves: r.moves, ...(words.length ? { words: Math.min(...words) } : {}) };
}).filter(Boolean).sort((a, b) => b.times/b.seconds - a.times/a.seconds)[0] || null;
// the same, of a session. A remake has its words where the reel has them, and needs none of this
export function picked(s) {
  const r = s?.reference, chosen = RFX.chosen(s);
  if (!r || !C.copiesStyle(r) || r.mode === 'recreate') return null;
  return kinetic(RFX.references(s).map(t => {
    const all = RFX.get(t)?.effects || [];
    const picked = chosen ? chosen.use.filter(e => e.ref === t.key) : all.filter(e => {
      const [kind, id] = (e.studio_effect || '').split(':');
      return !s.picks?.[kind]?.deny?.includes(id);
    });
    return { title:t.title, moves:MOTION.of(t)?.moves, seconds:RFX.hints(t).seconds, picked, all };
  }));
}
// Match cluster occurrences per second, up to the available spoken lines.
export function need(of, beats) {
  const p = of && of.times ? of : picked(of), room = (beats || []).filter(can).length; if (!p || !room) return null;
  const len = beats[beats.length - 1].end - beats[0].start; return { ...p, n: Math.max(1, Math.min(room, Math.round(p.times * len / p.seconds))) };
}
// the phrase of a line a cluster stands on: its last part when that is three to nine words, so no word of it is left behind as a caption, else its last
// seven words. The longest word of it is the big one. most: the most words they allow at a time: the words that lead up to the big one, so they stand on
// one line right on top of it (lap5e)
const sayOf = (said, most) => {
  const parts = String(said).split(/[,;:.!?]+/).map(words).filter(w => w.length), last = parts[parts.length - 1] || [], w0 = last.length >= 3 ? last : words(said), w = w0.length <= 9 ? w0 : w0.slice(-7);
  if (!most || w.length <= most) return w; const k = w.reduce((b, x, i) => (x.length > w[b].length ? i : b), 0), a = Math.max(0, k - most + 1); return w.slice(a, Math.max(k + 1, a + most));
};
// beats: the lines of a plan, changed in place. A cluster takes the place of a plain title on its line, and no line gets a second idea. Returns what was added
export function carry(beats, s) {
  // a line is free for one when its idea is not a picture, and it has no title or one plain title: a list of three big words, or a brush title, stays what it is
  const w = need(s, beats); if (!w) return []; const titles = b => (b.fires || []).filter(f => TITLE.test(f.id)), free = beats.filter((b, i) => can(b, i) && !has(b) && !b.broll && titles(b).length <= 1 && titles(b).every(f => PLAIN.test(f.id))), added = [];
  for (const i of spread(w.n - beats.filter(has).length, free.length)) {
    const b = free[i], say = sayOf(b.said, w.words), hero = say.reduce((a, x) => (x.length > a.length ? x : a), '');
    b.fires = (b.fires || []).filter(f => !TITLE.test(f.id)); b.fires.push({ id: 'titleBuild:cluster', say: say.join(' '), why: `${w.title} has words like these all through it, ${w.times} times, round the head and shoulders, so yours has them on ${w.n} lines`, fields: { hero } }); delete b.plain; added.push({ beat: b.n, id: 'titleBuild:cluster' });
  }
  return added;
}
// why a plan is not saved, or null
export function short(beats, s) {
  const w = need(s, beats), n = (beats || []).filter(has).length; if (!w || n >= w.n) return null;
  if (s.job && (SBR.read(C.ROOT, s.job).textOk || {}).motion) return null; // they signed the board off with fewer (lap3g): their answer stands
  return `${w.title} is kinetic: words of mixed sizes come on round the head and shoulders ${w.times} times in ${Math.round(w.seconds)} s, and they picked that. This plan has ${n === 1 ? 'one line' : n ? `${n} lines` : 'no line'} like it: put titleBuild:cluster on ${w.n === 1 ? 'one line' : `${w.n} lines`} at least, a short phrase each${w.words ? ` of ${w.words} words at most, as they asked` : ''} with its big word as hero, spread over the video. One idea to a line, so it stays clean. To leave them out, the person unpicks them (studio_effect_pick).`;
}
// An explicit pick applies across the reel even when it has too few beats for a density estimate.
export function coverage(s) {
  if (!C.copiesStyle(s.reference) || s.reference.mode === 'recreate') return null;
  const picks = (RFX.chosen(s)?.use || []).filter(e => CLUSTER.test(e.studio_effect) && e.status !== 'missing');
  const limits = picks.map(e=>+e.words).filter(n=>n>0);
  return picks.length ? {continuous:true, ...(limits.length ? {maxWords:Math.min(...limits)} : {})} : null;
}
// beside the draft, for the check of what it really has
export function save(s, beats) {
  if (!s.job) return null; const f = join(C.ROOT, 'jobs', s.job, 'clusters.json'), w = need(s, beats), pick = coverage(s); if (!w && !pick) { rmSync(f, { force: true }); return null; }
  mkdirSync(join(C.ROOT, 'jobs', s.job), { recursive: true }); writeFileSync(f, JSON.stringify({ need: w?.n || 0, from: w?.title, times: w?.times, seconds: w?.seconds, ...pick }) + '\n'); return w;
}

// Timed observations only. A line-level OCR box stays one run even if it contains several words.
export function observedLayout(titles, runs, effects, offset = 0) {
  const fields = (x, keys) => Object.fromEntries(keys.filter(k => x[k] != null).map(k => [k,x[k]]));
  const page = rows => rows.slice(offset,offset+16);
  const clusters = effects.filter(e => CLUSTER.test(e.studio_effect || ''));
  const count = Math.max(titles.length,runs.length,clusters.length);
  return {units:'Reference seconds. Boxes are [left, top, width, height] in frame fractions. Run heights can be compared at overlapping times.',
    titles:page(titles).map(t => fields(t,['start','end','text','lines','key','build','seenAs','look','over','overlap','effect','entrance','layer','band','bbox','size','y','font','fill','keyColor','smallColor','words','each','accents','lowConfidence'])),
    runs:page(runs).map(r => fields(r,['t0','t1','text','size','place','box','font','fontClass','fontMatch','evidence','color','italic','case'])),
    clusters:page(clusters).map(e => fields(e,['studio_effect','description','times','words'])),
    offset,next:offset+16<count ? offset+16 : null};
}
