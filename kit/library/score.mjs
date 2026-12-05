// Scoring a brief against a recipe, in plain parts that each say why. Only what the brief names counts: a brief with just a
// topic is matched on topic alone, and the weights are shared out over the parts that are there. No model call.
//   brief: { topics, text, energy, density, style, asks }
//     topics  string or list: what the video is about ("gear review", "AI tools")
//     text    the person's one-line request; it counts as topic words too
//     energy  'calm' | 'medium' | 'fast' (or 0..1)      density  'sparse' | 'medium' | 'dense' (or text beats per 10 s)
//     style   a creator or style name ("kalylsfilms", "style-nick-saraev", "kalyl")
//     asks    string or list: anything they asked for ("gold caps", "script word", "logo cards", "no outline")
import { ENERGY, DENSITY, features, tokens } from './derive.mjs';

export const WEIGHTS = { topic: 0.3, style: 0.25, asks: 0.25, energy: 0.1, density: 0.1 };
const list = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(String).map(s => s.trim()).filter(Boolean);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

export function normBrief(b) {
  b = b || {};
  const topics = [...list(b.topics), ...list(b.text)], asks = list(b.asks);
  const energy = typeof b.energy === 'number' ? Math.max(0, Math.min(1, b.energy)) : b.energy in ENERGY ? ENERGY[b.energy] : null;
  const density = typeof b.density === 'number' ? Math.max(0, b.density) : b.density in DENSITY ? DENSITY[b.density] : null;
  return { topics, topicWords: tokens(topics.join(' ')), asks, askSets: asks.map(a => ({ a, w: tokens(a), no: /\b(no|without|never)\b/i.test(a) })).filter(x => x.w.length), energy, density, style: b.style ? String(b.style).toLowerCase() : '' };
}

// a style name, loosely given, to the recipes' style ("Kalyl", "style-kalylsfilms", "nick saraev" -> kalylsfilms, nick-saraev)
export function styleMatch(name, f) {
  if (!name) return false; const n = name.replace(/^style-/, '').replace(/[^a-z0-9]+/g, ''), s = f.style.replace(/[^a-z0-9]+/g, '');
  return !!n && (s === n || (n.length >= 4 && (s.includes(n) || n.includes(s))));
}

export function score(nb, r) {
  const f = features(r), parts = [], why = [];
  if (nb.topicWords.length) {
    const hit = nb.topicWords.map(w => f.topics.has(w) ? 1 : f.look.has(w) ? 0.6 : f.detail.has(w) ? 0.3 : 0), got = nb.topicWords.filter((w, i) => hit[i] > 0);
    parts.push(['topic', mean(hit)]); if (got.length) why.push(`topic: ${got.join(', ')}`); else why.push('topic: no word in common');
  }
  if (nb.style) { const ok = styleMatch(nb.style, f); parts.push(['style', ok ? 1 : 0]); why.push(ok ? `style: ${f.style}` : `style: this is ${f.style}, not ${nb.style}`); }
  if (nb.askSets.length) {
    const hits = nb.askSets.map(({ w, no }) => {
      const found = w.filter(x => f.look.has(x) || f.topics.has(x)), part = found.length / w.length;
      if (no) {
        const j = w.join(' ');
        if (/outline|stroke|shadow|glow/.test(j)) return f.outlined ? 0 : 1;
        if (/\b(text|caption|title|type|subtitle)\b/.test(j)) return f.beats < 1 ? 1 : f.beats < 5 ? 0.4 : 0; // "no text": the quiet ones
      }
      return part;
    });
    parts.push(['asks', mean(hits)]);
    nb.askSets.forEach((x, i) => why.push(hits[i] >= 0.99 ? `asked for "${x.a}": yes` : hits[i] > 0 ? `asked for "${x.a}": partly` : `asked for "${x.a}": not in this one`));
  }
  if (nb.energy != null) { const s = 1 - Math.min(Math.abs(nb.energy - f.energy) / 0.6, 1); parts.push(['energy', s]); why.push(`energy: ${f.energyLabel}`); }
  if (nb.density != null) { const s = 1 - Math.min(Math.abs(nb.density - f.beats) / 15, 1); parts.push(['density', s]); why.push(`text density: ${f.beats} beats per 10 s (${f.densityLabel})`); }
  if (!parts.length) return { score: 0, why: ['the brief names nothing to match'], f };
  const w = parts.reduce((x, [k]) => x + WEIGHTS[k], 0), base = parts.reduce((x, [k, s]) => x + WEIGHTS[k] * s, 0) / w;
  const o = r.source.outlier_score, bonus = o ? Math.min(Math.log10(Math.max(o, 1)) * 0.03, 0.04) : 0; // a reel that did well breaks a tie, never decides
  return { score: Math.round((base + bonus * base) * 1000) / 1000, why, f };
}

// the best n, best first, with a small spread: with no style asked for, a second reel of a creator already picked loses a little
export function rank(brief, recipes, n = 3) {
  const nb = normBrief(brief), scored = recipes.map(r => ({ r, ...score(nb, r) })).sort((a, b) => b.score - a.score || (a.r.id < b.r.id ? -1 : 1)), out = [], used = new Map();
  while (out.length < n && scored.length) {
    scored.forEach(x => { x.adj = x.score * (nb.style ? 1 : 1 - 0.04 * (used.get(x.f.account) || 0)); });
    scored.sort((a, b) => b.adj - a.adj || (a.r.id < b.r.id ? -1 : 1)); const top = scored.shift();
    out.push({ id: top.r.id, score: Math.round(top.adj * 1000) / 1000, why: top.why, recipe: top.r }); used.set(top.f.account, (used.get(top.f.account) || 0) + 1);
  }
  return out;
}
