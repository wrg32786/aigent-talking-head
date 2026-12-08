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
  return { moves: r2(mean(L.map(m => m.moves))), low: r2(mean(L.map(m => m.low))), from: L.length > 1 ? 'the references' : 'the reference', ...(ways.length ? { ways: [...new Set(ways)] } : {}) };
}
export function save(s) {
  if (!s.job) return; const f = join(C.ROOT, 'jobs', s.job, 'motion.json'), w = want(s); if (!w) return rmSync(f, { force: true });
  mkdirSync(join(C.ROOT, 'jobs', s.job), { recursive: true }); writeFileSync(f, JSON.stringify(w) + '\n');
}

// ---------- the plan ----------
// the things of a reference that move by themselves. Its cuts are placed by the draft, and the titles' entrances by kit/title-moves.cjs
const MOVES = /^(graphic:iris|titleBuild:(ring|arc|card|letter))$/, TITLE = /^title(Build|Style|Effect)/, PLAIN = /^(titleStyle:hero-word|titleBuild:word)$/;
// Place measured occurrences on eligible beats nearest their proportional time.
// A repeated call counts existing fires toward the same target.
export function carry(beats, refs, moments, phrase) {
  if (!beats.length) return [];
  const start = beats[0].start, length = beats.at(-1).end - start, added = [];
  for (const r of refs) {
    const seconds = r.seconds || Math.max(1, ...r.effects.flatMap(e => e.times.map(t => t.end || t.start || 0)));
    for (const e of r.effects) {
      const id = e.studio_effect, fits = moments(id);
      if (!fits || !MOVES.test(id) || e.status === 'missing' || !e.times.length) continue;
      const target = Math.min(beats.length, Math.max(1, Math.round(e.times.length * length / seconds)));
      const already = beats.filter(b => b.fires.some(f => f.id === id)).length;
      for (let k = already; k < target; k++) {
        const at = start + length * (k + 0.5) / target;
        const eligible = beats.filter(b => !b.broll && !b.fires.some(f => MOVES.test(f.id)) &&
          String(b.said).split(/\s+/).length > 2 && (!TITLE.test(id) || b.fires.every(f => !TITLE.test(f.id) || PLAIN.test(f.id))));
        const rank = b => (b.moments.some(m => fits.includes(m)) ? 0 : length) + Math.abs(b.start - at);
        const b = eligible.sort((a, b) => rank(a) - rank(b))[0];
        if (!b) break;
        const t = TITLE.test(id) && b.fires.find(f => PLAIN.test(f.id));
        if (t) b.fires = b.fires.filter(f => f !== t);
        b.fires.push({id, say: t ? t.say : phrase(b.said), why: `${r.name} uses this move ${e.times.length} times`});
        delete b.plain;
        added.push({beat:b.n, id, at:b.start});
      }
    }
  }
  return added;
}
