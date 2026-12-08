// Which fonts go together, and why. The library is kit/fonts/faces.json: every face with its roles, moods and what its letters measure, and the named
// pairs, each two fonts and one accent. The rules behind them are skills/aigent-studio/topics/font-pairing.md.
// In: the words of a video, or how far the letters of a reel are from each of our faces
// Out: ids of pairs, the best first, and why two faces go together
//   npm run fonts:library     measures every face again and writes traits, license and the faces it goes with ("pairs")
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
const R = createRequire(import.meta.url)('./rules.cjs'), FONTS = join(dirname(fileURLToPath(import.meta.url)), 'fonts'), FILE = join(FONTS, 'faces.json');
export const library = () => ({ ...JSON.parse(readFileSync(FILE, 'utf8')), faces: R.fontFaces() });
export const nameOf = f => f.family + (f.style === 'italic' ? ' Italic' : '');
export const rolesOf = p => Object.fromEntries(R.FONT_ROLES.filter(k => p[k]).map(k => [k, p[k]]));

// ---------- why two faces go together: kit/face-contrast.cjs, CommonJS so the checks of kit/type-sense use the same rule ----------
export const { differ, whyOf } = createRequire(import.meta.url)('./face-contrast.cjs');

// ---------- which pair ----------
// for what is said: the words of the video and its point, the kind of video (kit/brain.cjs) and its energy. Ids, the best first
export function forVideo(text, { point = '', type = null, energy = null, studyFonts = [] } = {}) {
  const { pairs, faces } = library(), P = Object.entries(pairs), MOOD = { punchy: ['energetic', 'sporty', 'bold'], calm: ['calm', 'elegant', 'minimal', 'personal'] }[energy] || [];
  const hits = (p, t) => p.words.filter(w => new RegExp(`\\b(${w})\\b`, 'i').test(t)).length;
  const shared = p => new Set(Object.values(rolesOf(p)).map(id => faces[id]?.family).filter(family => studyFonts.includes(family))).size;
  return P.map(([id, p], i) => ({ id, i, shared: shared(p), n: Math.min(3, hits(p, text)) + 3 * Math.min(1, hits(p, point)) + (p.types.includes(type) ? 1.5 : 0) + (p.moods.some(m => MOOD.includes(m)) ? 0.5 : 0) })).sort((a, b) => b.n - a.n || b.shared - a.shared || a.i - b.i).map(x => x.id);
}
// for the letters of a reel: far is { role: { face: how far its letters are } } (kit/title_fonts.py). Ids, the nearest first. A reel with a word by hand is
// nearer to a pair that has one too, however alike the letters of a serif are
export function near(far) {
  const { pairs, faces } = library(), hand = id => !!id && R.SCRIPT.test(faces[id].kind), own = far.accent && hand(Object.keys(far.accent).sort((a, b) => far.accent[a] - far.accent[b])[0]);
  return Object.entries(pairs).map(([id, p]) => { const r = ['hero', 'accent', 'sub'].filter(k => far[k] && p[k]); return { id, d: r.reduce((n, k) => n + (far[k][p[k]] ?? 9), 0) / Math.max(1, r.length) + (far.accent && own !== hand(p.accent) ? 1.5 : 0) }; }).sort((a, b) => a.d - b.d).map(x => x.id);
}

// ---------- npm run fonts:library ----------
async function measure() {
  const { py } = await import('./logo-fetch.mjs'), L = JSON.parse(readFileSync(FILE, 'utf8')), T = await py('title_fonts.py', ['--measure', 'all'], 300000), F = L.faces, P = Object.values(L.pairs);
  for (const [id, f] of Object.entries(F)) { const slug = f.family.toLowerCase().replace(/ /g, ''); delete f.pairs; Object.assign(f, { traits: T[id], license: existsSync(join(FONTS, `OFL-${slug}.txt`)) ? 'OFL-1.1' : 'Apache-2.0' }); }
  // what it goes with: the named pairs first, then the faces that differ from it most and share a mood
  const acc = f => f.roles.includes('accent'), read = f => !acc(f) && !f.roles.includes('hero');
  for (const [id, f] of Object.entries(F)) { const own = P.flatMap(p => (acc(f) ? p.accent === id && [p.hero] : [p.hero, p.sub, p.small].includes(id) && [p.hero === id ? p.accent : p.hero]) || []), o = Object.entries(F).filter(([k, g]) => (acc(f) ? g.roles.includes('hero') && !acc(g) : read(f) ? g.roles.includes('hero') && g.family !== f.family : acc(g)) && k !== id).map(([k, g]) => [k, differ(f, g).length + (g.moods.some(m => f.moods.includes(m)) ? 1.5 : 0)]).sort((a, b) => b[1] - a[1]); f.pairs = [...new Set([...own, ...o.map(x => x[0])])].slice(0, 3); }
  const row = o => `{${Object.entries(o).map(([k, v]) => `"${k}": ${JSON.stringify(v)}`).join(', ')}}`, LONG = ['words', 'why', 'when', 'where', 'avoid'], pair = p => `{\n   ${Object.entries(p).filter(([k]) => !LONG.includes(k)).map(([k, v]) => `"${k}": ${JSON.stringify(v)}`).join(', ')},\n   ${LONG.map(k => `"${k}": ${JSON.stringify(p[k])}`).join(',\n   ')}\n  }`, all = (o, f) => `{\n${Object.entries(o).map(([k, v]) => `  "${k}": ${f(v)}`).join(',\n')}\n }`;
  writeFileSync(FILE, `{\n "note": ${JSON.stringify(L.note)},\n "sizes": ${JSON.stringify(L.sizes)},\n "was": ${JSON.stringify(L.was)},\n "faces": ${all(F, row)},\n "pairs": ${all(L.pairs, pair)}\n}\n`); console.log(`${Object.keys(F).length} faces measured, ${P.length} pairs`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await measure();
