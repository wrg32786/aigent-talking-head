// The first cut never drops a planned line (lap4a and lap5c lost "Comment SUCCESS", the planned ending: the kept part of the take stopped at 13.3 s). Every
// line of the video's plan, and the last line said in the take, is inside what a draft is made from; one that is not is added whole, in its place in the
// take, with its breath (kit/studio/cut.mjs edges). Called on the pieces of every draft (kit/studio/server.mjs comboOf), so the plan and the board follow.
// The last line counts in a take of up to two minutes (a long talk's clips are no ending of it), and a line the person set aside or marked a retake on Best lines
// stays out: their choice wins.
// In:  pieces of one take [{ kind, ranges: [[a, b]] in take seconds }], the take's words [[start, end, word]] and length, the plan's lines [{ said }], cats ({ l3: 'aside' })
// Out: keep(pieces, { words, dur, plan, cats }) { pieces (changed in place), added: [{ said, range }] }
import { edges, sentences, spoken } from './cut.mjs';

const toks = t => String(t || '').toLowerCase().replace(/[‘’]/g, "'").split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
// the spoken line that holds a said text: its words in a row, the first ones as many as there are
function lineOf(S, said) {
  const want = toks(said); if (!want.length) return null;
  return S.find(s => { const w = s.w.map(x => toks(x[2])[0]).filter(Boolean); for (let i = 0; i + Math.min(3, want.length) <= w.length; i++) if (want.slice(0, Math.min(want.length, w.length - i)).every((x, k) => w[i + k] === x)) return true; return false; }) || null;
}
export function keep(pieces, { words = [], dur = 0, plan = [], cats = {} } = {}) {
  const own = (pieces || []).filter(x => x.kind !== 'testimonial' && !x.source && Array.isArray(x.ranges) && x.ranges.length), S = spoken(sentences(words)); if (!own.length || !S.length) return { pieces, added: [] };
  const inside = s => own.some(x => x.ranges.some(([a, b]) => s.start >= a - 0.15 && s.end <= b + 0.15)), added = [];
  for (const s of [...new Set([...(plan || []).map(b => lineOf(S, b && b.said)), dur <= 120 ? S[S.length - 1] : null])].filter(Boolean).sort((p, q) => p.start - q.start)) {
    if (inside(s) || ['aside', 'retake'].includes(cats['l' + (s.i + 1)])) continue;
    const r = edges(s, dur), x = own.filter(p => p.ranges[0][0] <= s.start).pop() || own[0], R = [...x.ranges, r].sort((p, q) => p[0] - q[0]), M = [];
    for (const q of R) { const l = M[M.length - 1]; if (l && q[0] <= l[1] + 0.05) l[1] = Math.max(l[1], q[1]); else M.push(q.slice()); } // one range where two meet
    x.ranges = M; added.push({ said: s.text, range: r });
  }
  return { pieces, added };
}
