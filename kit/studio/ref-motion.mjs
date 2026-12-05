// How much the references of a video move, so that the plan and the draft move like them: fewer and cleaner, and never all of it standing still at the top. Their titles
// are measured on their own frames (kit/motion-match). kit/title-moves.cjs gives ours the same share, and what else moves in them goes into the plan.
// In: the session with its references and what the person picked from them
// Out: jobs/<job>/motion.json before a draft, and the closest things we have on the lines of a plan that has none of them
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as MM from '../motion-match/index.mjs';

const read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, mean = l => l.reduce((a, b) => a + b, 0) / (l.length || 1), r2 = x => +x.toFixed(2);
// one reference, measured once: { titles, moves, low }, or null without its frames
export function of(t) {
  const F = join(t.dir, 'frames.json'), file = join(t.dir, 'motion.json'); if (!existsSync(F)) return null; const at = statSync(F).mtimeMs, was = read(file); if (was && was.at === at) return was;
  if (!t.video || !existsSync(t.video)) return null;
  try { const m = { at, ...MM.manner(JSON.parse(readFileSync(F, 'utf8')), MM.decodeGray(t.video, { fps: 25, width: 160 })) }; writeFileSync(file, JSON.stringify(m) + '\n'); return m; } catch { return null; }
}
// what a draft that copies a look should have. A remake has its titles where the reel has them, so it needs none
export function want(s) {
  const r = s.reference || {}; if (!C.copiesStyle(r) || r.mode === 'recreate') return null;
  const L = (r.queue || []).filter(q => q.status === 'ready' && !q.alone && q.out).map(q => { try { return of(RFX.target(s, q.id)); } catch { return null; } }).filter(m => m && m.titles >= 3); if (!L.length) return null;
  const picked = RFX.chosen(s), ways = ((picked || {}).use || []).map(e => e.studio_effect || '').filter(x => /^entrance:/.test(x)).map(x => x.slice(9));
  return { moves: r2(mean(L.map(m => m.moves))), low: r2(mean(L.map(m => m.low))), from: L.length > 1 ? 'the references' : 'the reference', ...(ways.length ? { ways: [...new Set(ways)].slice(0, 2) } : {}) };
}
export function save(s) {
  if (!s.job) return; const f = join(C.ROOT, 'jobs', s.job, 'motion.json'), w = want(s); if (!w) return rmSync(f, { force: true });
  mkdirSync(join(C.ROOT, 'jobs', s.job), { recursive: true }); writeFileSync(f, JSON.stringify(w) + '\n');
}

// ---------- the plan ----------
// the things of a reference that move by themselves. Its cuts are placed by the draft, and the titles' entrances by kit/title-moves.cjs
const MOVES = /^(graphic:iris|titleBuild:(ring|arc|card|letter))$/, TITLE = /^title(Build|Style|Effect)/, PLAIN = /^(titleStyle:hero-word|titleBuild:word)$/, MOST = 3, APART = 6;
// beats: the lines of the plan, changed in place. refs: their effects, only the picked ones (kit/studio/beat-plan.mjs). moments: what each effect fits, or null for one this video may not have. Returns what was added
export function carry(beats, refs, moments, phrase) {
  const on = new Set(beats.flatMap(b => b.fires.map(f => f.id))), added = [], busy = b => b.fires.some(f => MOVES.test(f.id)) || added.some(a => Math.abs(a.at - b.start) < APART);
  for (const r of refs) for (const e of r.effects) {
    const id = e.studio_effect || '', fits = moments(id); if (added.length >= MOST || !fits || !MOVES.test(id) || e.status === 'missing' || on.has(id)) continue;
    // a ring or a curve is the one title of its line, so it takes the place of a plain one. The opening and the ask stay as clear as they are
    const ok = beats.filter((b, i) => i && !b.moments.includes('cta') && !busy(b) && String(b.said).split(/\s+/).length > 2 && (!TITLE.test(id) || b.fires.every(f => !TITLE.test(f.id) || PLAIN.test(f.id)))), b = ok.find(x => x.moments.some(m => fits.includes(m))) || ok[0]; if (!b) continue;
    const t = TITLE.test(id) && b.fires.find(f => PLAIN.test(f.id)), say = t ? t.say : id === 'graphic:iris' ? String(b.said).split(/\s+/).slice(0, 2).join(' ').replace(/[,.;:!?]+$/, '') : phrase(b.said);
    if (t) b.fires = b.fires.filter(f => f.say !== t.say || !TITLE.test(f.id)); b.fires.push({ id, say, why: `${r.name} does this too, ${e.times.length === 1 ? 'once' : `${e.times.length} times`}` }); delete b.plain; on.add(id); added.push({ beat: b.n, id, at: b.start });
  }
  return added;
}
