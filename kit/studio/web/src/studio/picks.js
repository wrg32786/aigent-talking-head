// The title fonts and colours an agent offers in a chat message (kit/studio/palettes.mjs ask, font-match.mjs card), as plain
// rules so test/studio-picks.test.mjs reads them. Picks.jsx draws them, ChatRail.jsx says which message has them.
// In: state.chat and state.reference from the server's view. Out: liveOf, fontPick, colorPick, colorsOf, groundOf, fromSaid, faceOf.

const last = (chat, has) => { for (let i = (chat || []).length - 1; i >= 0; i--) if (has(chat[i])) return chat[i]; return null; };
const some = l => Array.isArray(l) && l.length > 0;
// Only the newest question can be answered: the server reads a colour's number in the list it asked last, so a click on an
// older message would pick another colour. { fonts, colors }: the id of the message that shows each, or null
export function liveOf(chat, reference) {
  const f = last(chat, m => m.fonts), p = last(chat, m => some(m.palettes)), asked = ((reference || {}).palettes || {}).list;
  const same = p && some(asked) && asked.length === p.palettes.length && p.palettes.every((x, i) => x.n === asked[i].n && x.key === asked[i].key && x.name === asked[i].name);
  return { fonts: f ? f.id : null, colors: same ? p.id : null };
}

// the person's own click, sent as the page's (x-studio-page)
export const PAGE = { 'x-studio-page': '1' };
export const fontPick = id => ({ route: '/api/color-pick', body: { fonts: id } });
export const colorPick = n => ({ route: '/api/color-pick', body: { pick: n } });

const rgb = h => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16));
const light = h => { const [r, g, b] = rgb(h); return .299 * r + .587 * g + .114 * b; };
// What the sample words stand on, so dark letters show too: of dark, light and grey, the one farthest in lightness from the
// word nearest to it (kit/title_fonts.py ground). words: each word's colours, a run down the letters or one
export function groundOf(words) {
  const tones = words.map(w => w.reduce((n, c) => n + light(c), 0) / w.length);
  const g = [24, 225, 120].map(x => [x, Math.min(...tones.map(t => Math.abs(t - x)))]).sort((a, b) => b[1] - a[1])[0][0];
  return `rgb(${g}, ${g}, ${g})`;
}
// one palette: { n, name, from, ground, words: { hero, accent, small }, on }. A word is a list of colours, top to foot
export function colorsOf(p, chosen) {
  const run = c => (p.fills || {})[c] || [c], words = { hero: run(p.key), accent: run(p.accent || p.small), small: [p.small] };
  return { n: p.n, name: p.name, from: p.from || '', words, ground: groundOf(Object.values(words)), on: !!chosen && chosen.name === p.name && chosen.key === p.key };
}
// under a palette's name: whether it is in use, and what its colours were taken from
export const fromSaid = p => (p.from ? (p.on ? 'In use, from ' : 'From ') + p.from : p.on ? 'In use' : '');
// one of our fonts as the titles have it: slanted or heavier where its file is not (kit/fonts/faces.json)
export const faceOf = f => (f && f.file ? { family: `ST ${f.file} ${f.size || ''}`.trim(), file: 'kit/fonts/' + f.file, size: f.size || 0, load: { weight: /-VF\./.test(f.file) ? '100 900' : String(f.weight), style: f.style || 'normal' },
  css: { fontWeight: f.weight, fontStyle: f.lean || f.style === 'italic' ? 'italic' : 'normal' } } : null);
