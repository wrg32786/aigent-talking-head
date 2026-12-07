// A reel that is kinetic has word clusters all through it: words of mixed sizes that come on one by one round the head and shoulders. A video that copies it has
// them on several lines, never on one, and stays clean: one idea to a line. Loop 4c: the first reel had twelve in forty seconds and the person picked them, the
// plan had one, and the draft none.
// In: the session (its references, how each of them moves as kit/motion-match measures it, what the person picked from them), and the lines of a plan
// Out: how many lines need a cluster (need), the plan with one on that many lines (carry), why a plan with fewer is not saved (short; none once the person signed
//      off a storyboard that had fewer, kit/studio/sb-ready.mjs SOFT), and
//      jobs/<job>/clusters.json for the check of the draft (save, kit/word-clusters.cjs)
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import live from '../live-groups.cjs';
import { readFileSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as MOTION from './ref-motion.mjs';
import * as SBR from './sb-ready.mjs';

// KINETIC: the share of a reel's titles that come in with a move, from which it is one. SHARE: how often ours has a cluster against the reel: a third, so it stays clean
const CLUSTER = /^titleBuild:(pile|cluster)$/, TITLE = /^title|^entrance:/, PLAIN = /^(titleStyle:hero-word|titleBuild:word)$/, KINETIC = 0.5, SHARE = 1 / 3;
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
  return { title: r.title, times: mine.reduce((n, e) => n + e.times.length, 0), seconds: Math.max(1, ...(r.all || mine).flatMap(e => e.times.map(x => x.end || 0))), moves: r.moves, ...(words.length ? { words: Math.min(...words) } : {}) };
}).filter(Boolean).sort((a, b) => b.times - a.times)[0] || null;
// the same, of a session. A remake has its words where the reel has them, and needs none of this
export function picked(s) {
  const r = (s || {}).reference || {}, c = RFX.chosen(s); if (!c || !C.copiesStyle(r) || r.mode === 'recreate') return null;
  return kinetic(RFX.references(s).map(t => ({ title: t.title, moves: (MOTION.of(t) || {}).moves, picked: c.use.filter(e => e.ref === t.key), all: (RFX.get(t) || {}).effects })));
}
// how many lines of this plan should have one: a third as often as the reel, on one line at least, and on no more than half of the lines that can carry one.
// Picked with a few words at a time, one line: they asked for less than the busy reel (lap5e: a floor of two lines made Studio refuse the plan until two
// lines had piles, and "set the" and "business can" stood alone round the head). of: the session, or what kinetic() gave
export function need(of, beats) {
  const p = of && of.times ? of : picked(of), room = (beats || []).filter(can).length; if (!p || room < 2) return null;
  const len = beats[beats.length - 1].end - beats[0].start; return { ...p, n: p.words ? 1 : Math.max(1, Math.min(Math.floor(room / 2), Math.round(p.times * len / p.seconds * SHARE))) };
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
// The reference supplies layout preferences for selected piles and a rate for optional fill.
function preferences(s) {
  if (!C.copiesStyle(s.reference) || s.reference.mode === 'recreate') return null;
  const selected = (RFX.chosen(s)?.use || []).filter(e => e.status !== 'missing');
  const steady = selected.find(e => PLAIN.test(e.studio_effect) && /steady|changes? on speech|replac/i.test(e.description || ''));
  const picks = selected.filter(e => CLUSTER.test(e.studio_effect));
  const pileSelected = picks.length > 0;
  if (steady) picks.unshift(steady);
  const limits = picks.map(e=>+e.words).filter(n=>n>0);
  const source=picks.length && RFX.references(s).find(t=>t.key===picks[0].ref);
  let average=null, cap=null;
  let rate = picks.length && MEM.get('references',MEM.slug(picks[0].ref))?.text?.bigPerMinute;
  if(source)try{
    const record=JSON.parse(readFileSync(join(source.dir,'frames.json'),'utf8'));
    if(!steady) average=live.reference(record);
    const big=(record.texts || []).filter(t=>t.size==='big');
    const heights=big.map(t=>t.box?.[3]).filter(h=>h>0).sort((a,b)=>a-b);
    if(heights.length) cap=heights[Math.floor(heights.length/2)]/100;
    if(!rate && record.seconds>0 && record.texts?.length) rate=Math.round(big.length*60/record.seconds);
  }catch{}
  return picks.length ? {continuous:true,...(steady && pileSelected ? {pileSelected:true} : {}),...(steady ? {steady:true} : {}),...(cap ? {cap} : {}),...(rate>0 ? {rate} : {}),...(average?{average}:{}), ...(limits.length ? {maxWords:Math.min(...limits)} : {})} : null;
}
export function coverage(s) {
  if (s.pace?.headlineFill !== true || s.titles === 'off' || s.reference?.mode === 'recreate') return null;
  return {...preferences(s), headlineFill:true};
}
// beside the draft, for the check of what it really has
export function save(s, beats = NOTES.read(s.job).plan?.beats || []) {
  if (!s.job) return null;
  const f=join(C.ROOT,'jobs',s.job,'clusters.json'), w=need(s,beats);
  const fill=coverage(s), pick=fill || preferences(s);
  if (!w && !pick) { rmSync(f,{force:true}); return null; }
  mkdirSync(join(C.ROOT,'jobs',s.job),{recursive:true});
  writeFileSync(f,JSON.stringify({need:w?.n||0,from:w?.title,times:w?.times,seconds:w?.seconds,...pick})+'\n');
  return w;
}
