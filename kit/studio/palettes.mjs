// Which colors do the titles get? Four to six named palettes, shown as swatches in the chat: one for each reel they gave, with the way its color
// runs down the letters (kit/palette_read.py), the colors they used before, and some built from the reel and from their own footage. A color they do
// not want (kit/studio/color-taste.mjs) is in none. They pick one. Each title role then has its color: the big bold words, the brush word over them,
// the small words, and the line under them.
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import { colorsOf } from './reference.mjs';
import { refsOf } from './ref-effects.mjs';
import { sayCard, toDo } from './font-match.mjs';
import { PY } from '../logo-fetch.mjs';
import * as TASTE from './color-taste.mjs';
import { gated } from './editor-mode.mjs';
import { footageColors } from './footage-colors.mjs';

const RM = createRequire(import.meta.url)('../reelmd.cjs'), bad = (m, code = 400) => Object.assign(new Error(m), { code }), json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const HEX = /^#[0-9a-f]{6}$/i, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => { const A = rgb(a), B = rgb(b), m = (A[0] + B[0]) / 2; return Math.sqrt((2 + m / 256) * (A[0] - B[0]) ** 2 + 4 * (A[1] - B[1]) ** 2 + (2 + (255 - m) / 256) * (A[2] - B[2]) ** 2); };
const NAMES = { gold: '#f3c45d', yellow: '#ffe600', lime: '#cfff00', green: '#2fbf4a', mint: '#a8f0d0', teal: '#13a89e', 'sky blue': '#62b4f2', blue: '#2f62ff', purple: '#8a3ffc', pink: '#ff5fa2', red: '#c00010', 'red-orange': '#e8462a', orange: '#ff8c1a', white: '#ffffff', cream: '#f4ead2', gray: '#9aa0a6', black: '#111111', brown: '#7a4b2b' };
export const nameOf = hex => Object.entries(NAMES).sort((a, b) => far(a[1], hex) - far(b[1], hex))[0][0];
const named = p => { const l = [nameOf(p.key), p.accent && `${nameOf(p.accent)} brush`, nameOf(p.small)].filter(Boolean), t = l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]; return t[0].toUpperCase() + t.slice(1); };

// how the colors of a reel run down its letters: { "#key": ["#top", "#foot"] }. Read once, kept beside its breakdown
function runs(dir, video, colors) {
  const f = join(dir, 'title-fills.json'), was = json(f); if (was && colors.every(c => c in was)) return Object.fromEntries(Object.entries(was).filter(([c, v]) => v && colors.includes(c)));
  const texts = (json(join(dir, 'screen-text.json')) || {}).texts || []; if (!texts.length || !video || !existsSync(video)) return {};
  const d = mkdtempSync(join(tmpdir(), 'fills-')); try {
    const ask = colors.map(color => ({ color, looks: texts.filter(t => HEX.test(t.color || '') && t.box[3] > 0.05 && far(t.color, color) < 90).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, 8).map(t => [(t.t0 + t.t1) / 2, t.box]) }));
    writeFileSync(join(d, 'ask.json'), JSON.stringify(ask)); const got = JSON.parse(execFileSync(PY, [join(C.KIT, 'palette_read.py'), video, join(d, 'ask.json')], { timeout: 60e3, stdio: ['ignore', 'pipe', 'pipe'] }).toString()); writeFileSync(f, JSON.stringify(got)); return Object.fromEntries(Object.entries(got).filter(x => x[1]));
  } catch { return {}; /* flat colors, then */ } finally { rmSync(d, { recursive: true, force: true }); }
}
// [{ n, name, from, key, small, accent, sub, fills }], the lead reference first
const MOST = 6, LEAST = 4;
export function list(s) {
  const no = TASTE.unwanted(), out = [], bad = c => !!c && no.includes(nameOf(c)), refs = refsOf(s), lead = (s.reference || {}).out, spare = [];
  const add = p => {
    if (bad(p.key)) { const other = p.accent && !bad(p.accent) ? p.accent : null; if (!other) return; p = { ...p, key: other, accent: undefined }; } // a reel without the color they are over: its next one leads
    if (bad(p.accent)) p = { ...p, accent: undefined };
    if (bad(p.small) && nameOf(p.small) !== 'white') p = { ...p, small: '#ffffff', sub: '#ffffff' }; // the small words are white then. White itself stays: "no white" is about the big words, and the words you read have no other color
    if (out.length < MOST && !out.some(q => far(q.key, p.key) < 60 && (!p.accent || !q.accent || far(q.accent, p.accent) < 90)) && !out.some(q => q.name === named(p))) out.push({ n: out.length + 1, name: named(p), ...p });
  };
  for (const t of [...refs].sort((a, b) => b.dir.endsWith(lead || '-') - a.dir.endsWith(lead || '-'))) {
    let r; try { r = RM.load(join(t.dir, 'Reel.md')); } catch { continue; } const c = Object.fromEntries(colorsOf(r).map(x => [x.role, x.hex])), key = c['key words']; if (!key) continue;
    const small = HEX.test((r.style || {})['title-partner-color'] || '') ? r.style['title-partner-color'].toLowerCase() : '#ffffff', accent = c.accent && far(c.accent, small) > 90 ? c.accent : undefined, p = { from: t.title, key, small, accent, sub: small, fills: runs(t.dir, t.video, [key, accent].filter(Boolean)) };
    add(p); spare.push(p);
  }
  for (const e of MEM.list('styles')) { const c = (e.on || {}).colors; if (c && HEX.test(c.key || '')) add({ from: `your style "${e.title}"`, key: c.key.toLowerCase(), small: (c.small || '#ffffff').toLowerCase(), sub: (c.small || '#ffffff').toLowerCase(), fills: {} }); }
  // built from the reel and from what they filmed, until there is something to choose from
  const a = spare.find(p => !bad(p.key)) || spare[0], brush = a && [a.accent, a.key].find(c => c && !bad(c)), own = () => footageColors((s.footage || []).map(f => resolve(C.ROOT, f)).filter(existsSync)), white = { small: '#ffffff', sub: '#ffffff' }, more = [
    ...(a ? [() => [{ from: `${a.from}, the other way round`, key: a.accent, small: a.small, accent: a.key, sub: a.sub, fills: a.fills }], () => own().map(c => ({ from: 'your own video', key: c, ...white, accent: brush && far(brush, c) > 120 ? brush : undefined, fills: {} })), () => [{ from: a.from, key: '#ffffff', ...white, accent: brush, fills: {} }, { from: a.from, key: NAMES.cream, ...white, accent: brush, fills: {} }]] : [])];
  for (const make of more) if (out.length < LEAST) for (const p of make()) if (p.key && out.length < LEAST) add(p);
  return out;
}
// Posted in the chat: the one question about how the titles look. The text an agent or a plain client reads, with the swatches for the page. fonts: their
// title fonts, shown above the colors (kit/studio/font-match.mjs card). noFonts: the words of a reel could not be matched
export function ask(s, { fonts = null, noFonts } = {}) {
  const todo = !gated() || noFonts ? [] : toDo(s); if (todo.length) throw bad(`the fonts and the colors are one question, so match the fonts first. studio_match_font: ${todo.map(x => x.for).join('; ')}. Only when a reel's title words cannot be matched, call this again with noFonts: true`, 409);
  // colors to choose from in every mode of the reference: a reel they only borrow a few parts from has its colors too (lap5d, lap5e: the question went out
  // with the fonts alone, twice)
  const L = list(s); if (!L.length && !fonts) throw bad('there are no title colors to show yet');
  if (L.length) s.reference.palettes = { at: Date.now(), list: L };
  return { palettes: L, text: [fonts && (L.length ? 'These are your title fonts. Keep them or swap them, then pick your colors.' : 'These are your title fonts. Keep them, or swap them.'), fonts && sayCard(fonts), L.length && `Which colors for your titles? Pick one, or tell me your own.\n\n${L.map(p => `${p.n}. ${p.name} (${p.from})`).join('\n')}`].filter(Boolean).join('\n\n') };
}
// pick: the number of a palette, or their own colors { key, small, accent, sub }. The page is the person; an agent brings the id of their message
export function answer(s, { pick, message, from }) {
  const q = s.reference.palettes || (!gated() && typeof pick === 'object' ? {list:[]} : null); if (!q) throw bad('show them the swatches first: call studio_color_pick with nothing', 409);
  const own = pick && typeof pick === 'object' ? pick : null, p = own ? { name: 'Your own', sub: own.small, fills: {}, ...own } : q.list.find(x => x.n === +pick); if (!p) throw bad(`no palette ${pick} (1 to ${q.list.length})`);
  if (gated() && from !== 'ui') C.personSaid(s, message, q.at, 'these colors');
  const r = C.applyPatch(s, { reference: { colors: { key: p.key, small: p.small, ...(p.accent ? { accent: p.accent } : {}) }, message }, from }); if (r.errs.length) throw bad(r.errs.join('; '));
  Object.assign(s.reference.colors, { name: p.name, sub: p.sub, ...(Object.keys(p.fills || {}).length ? { fills: p.fills } : {}) }); return s.reference.colors;
}
