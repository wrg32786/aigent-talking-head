// Type sense, the words on screen: shown.json (kit/render.mjs writes it from the overlay's page: every word drawn, its ink box, how tall its letters are
// and its colour) read as titles and captions, each in the lines it is set in. A word is on a line when it shares more than half of its height with it.
// In:  shown { fps, words: [{ w, a, b, full, px, color, box: [x, y, w, h] in shares of the frame, at, kind }] }, and the kinds to keep (titles and
//      captions, or graphics too: the words a graphic draws); two colours
// Out: elementsOf(shown, kinds) [{ kind: 'title' | 'caption' | 'graphic', at, end, words, text, rows }] in the order they come (at and end in seconds on screen), each row
//      { words, text, px (its tallest word), color (that word's), x0, x1, y0, y1 in px of a 1080 x 1920 frame } from the top; capPx(els) how tall
//      the letters of the captions are (the middle one), or null; alike(a, b) two colours the eye takes for one
'use strict';
const W = 1080, H = 1920, r2 = x => +(+x).toFixed(2);
const rgb = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : null);
// two golds a frame apart in a fill read as one colour; a colour nobody knows (a gradient) is never taken for another
const alike = (a, b) => { const p = rgb(a), q = rgb(b); return !!p && !!q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 40; };
// a word drawn in stages in one spot (its letters come or go one at a time: WHILE, HILE, ILE) is that word once, the longest of them
const once = l => l.reduce((k, w) => { const p = k[k.length - 1], over = p && Math.min(w.box[0] + w.box[2], p.box[0] + p.box[2]) - Math.max(w.box[0], p.box[0]);
  if (p && over > 0.5 * Math.min(w.box[2], p.box[2]) && alike(w.color, p.color) && Math.abs(w.px - p.px) < 0.25 * p.px) { if (String(w.w).length > String(p.w).length) k[k.length - 1] = w; } else k.push(w); return k; }, []);

function rowsOf(words) {
  const rows = [];
  for (const w of [...words].sort((p, q) => p.box[1] + p.box[3] / 2 - (q.box[1] + q.box[3] / 2))) {
    const y0 = w.box[1] * H, y1 = (w.box[1] + w.box[3]) * H, r = rows.find(x => Math.min(y1, x.y1) - Math.max(y0, x.y0) > 0.5 * Math.min(y1 - y0, x.y1 - x.y0));
    if (r) { r.words.push(w); r.y0 = Math.min(r.y0, y0); r.y1 = Math.max(r.y1, y1); } else rows.push({ words: [w], y0, y1 });
  }
  return rows.map(r => {
    const l = once(r.words.sort((p, q) => p.box[0] - q.box[0])), big = l.reduce((m, w) => (+w.px > +m.px ? w : m));
    return { words: l, text: l.map(w => w.w).join(' '), px: +big.px, color: big.color || null, x0: Math.min(...l.map(w => w.box[0] * W)), x1: Math.max(...l.map(w => (w.box[0] + w.box[2]) * W)), y0: r.y0, y1: r.y1 };
  }).sort((p, q) => p.y0 - q.y0);
}

function elementsOf(shown, kinds = ['title', 'caption']) {
  const fps = +(shown && shown.fps) || 24, by = new Map();
  for (const w of (shown && shown.words) || []) {
    // only a word that stands still and whole (full) is set: one on its way in or out is not
    if (!w || !w.full || !kinds.includes(w.kind) || !Array.isArray(w.box) || w.box.length < 4 || !(+w.px > 0)) continue;
    const k = `${w.kind}@${w.at}`, e = by.get(k) || by.set(k, { kind: w.kind, a: +w.a, b: +w.b, seen: new Map() }).get(k);
    e.a = Math.min(e.a, +w.a); e.b = Math.max(e.b, +w.b); e.seen.set(`${w.w}@${w.box.map(v => Math.round(v * 500)).join(',')}`, w); // drawn again in its place: one word
  }
  return [...by.values()].map(e => { const words = [...e.seen.values()], rows = rowsOf(words); return { kind: e.kind, at: r2(e.a / fps), end: r2(e.b / fps), words, text: rows.map(x => x.text).join(' '), rows }; }).sort((x, y) => x.at - y.at);
}

const capPx = els => { const l = els.filter(e => e.kind === 'caption').flatMap(e => e.words.map(w => +w.px)).sort((a, b) => a - b); return l.length ? l[Math.floor(l.length / 2)] : null; };

module.exports = { elementsOf, capPx, alike };
