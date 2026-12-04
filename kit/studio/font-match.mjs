// The fonts and colors of a reference's titles (MCP studio_match_font). The agent gives the words it sees in the frames, with their role;
// kit/title_fonts.py puts our faces in order by how alike the letters are and reads the letters' colors. The match stays beside the breakdown:
//   <teardown>/fonts.json    the face, the colors (from the top of the letters to their foot) and the capitals of each role
//   <teardown>/fonts/*.jpg   the reel's words next to ours, for the chat, the storyboard and the agent's own eyes
// titleRoles() is what a draft gets of it: kit/reel.cjs --title-roles, drawn by kit/overlay.html.
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { promisify } from 'util';
import { createRequire } from 'module';
import { ROOT, confirmedColors, copiesStyle } from './core.mjs';
import * as RFX from './ref-effects.mjs';
import { PY } from '../logo-fetch.mjs';

const R = createRequire(import.meta.url)('../rules.cjs'), run = promisify(execFile);
const bad = m => Object.assign(new Error(m), { code: 400 }), HEX = /^#[0-9a-f]{6}$/i;
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const saved = dir => readJson(join(dir, 'fonts.json')) || {};
// what was matched in a breakdown, as a list: [{ role, font, match, fill, caps, over }]
export const fontsOf = dir => { const f = saved(dir); return Array.isArray(f) ? f : Object.entries(f.roles || {}).map(([role, x]) => ({ role, ...x })); };

// ---------- the match ----------
// words: [{ t, box: [x, y, w, h] in fractions, text, color, role }]. pick: { role: a face } the agent chose by eye. A call adds to what was
// matched before, so the picture always has every role
export async function match(t, words = [], pick = {}) {
  const dur = await RFX.seconds(t), was = saved(t.dir), faces = R.fontFaces(), dir = join(t.dir, 'fonts'); mkdirSync(dir, { recursive: true });
  for (const [role, f] of Object.entries(pick)) if (!faces[f]) throw bad(`pick.${role}: there is no font ${f} (kit/fonts/faces.json has them)`);
  const given = words.map(w => {
    if (!(w.t >= 0 && w.t <= dur) || !Array.isArray(w.box) || w.box.length !== 4 || w.box.some(x => !(x >= 0 && x <= 1)) || !(w.box[2] > 0.01 && w.box[3] > 0.005)) throw bad('Each word needs t (seconds inside the reference) and box: [x, y, width, height] as fractions of the frame.');
    if (w.color != null && !HEX.test(w.color)) throw bad(`color of "${w.text}": #rrggbb, the color of the letters`);
    return { t: w.t, box: w.box, text: String(w.text), color: w.color || null, role: String(w.role || 'hero').toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 24) || 'hero' };
  });
  const now = new Set(given.map(w => w.role)), all = [...(was.words || []).filter(w => !now.has(w.role)), ...given]; if (!all.length) throw bad('Give words first: what is written, when and where.');
  const picks = { ...Object.fromEntries(Object.entries(was.pick || {}).filter(([r]) => !now.has(r))), ...pick }, items = [];
  for (const w of all) {
    const image = join(dir, `${w.t.toFixed(3)}.png`); if (!existsSync(image)) await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(w.t, dur - 0.1)), '-i', t.video, '-frames:v', '1', image]).catch(() => {});
    items.push({ image, box: w.box, text: w.text, fill: w.color, role: w.role });
  }
  const f = join(dir, 'words.json'); writeFileSync(f, JSON.stringify(items));
  let out; try { out = JSON.parse((await run(PY, [join(ROOT, 'kit', 'title_fonts.py'), '--json', f, '--pictures', dir, '--pick', JSON.stringify(picks)], { maxBuffer: 1 << 24 })).stdout); } catch (e) { const why = String(e.stderr || e.message).trim().split('\n').pop(); throw bad('Fonts could not be compared: ' + (/ENOENT|No module named/.test(why) ? 'this needs Python with Pillow and OpenCV.' : why.slice(0, 200))); }
  if (!out.length) throw bad('No letters could be read in those boxes. Put each box tightly round one word, on a frame where it stands still, and give its color.');
  // a new name each time: an answer in the chat keeps the picture it was sent with
  const picture = join(dir, `match-${Date.now().toString(36)}.jpg`); renameSync(join(dir, 'match.jpg'), picture);
  const roles = Object.fromEntries(out.map(x => [x.role, { font: x.best.font, match: x.match, fill: x.fill, caps: x.caps, ...(x.over ? { over: true } : {}) }]));
  writeFileSync(join(t.dir, 'fonts.json.tmp'), JSON.stringify({ roles, words: all, pick: picks, picture: shown(picture) }, null, 1)); renameSync(join(t.dir, 'fonts.json.tmp'), join(t.dir, 'fonts.json'));
  const set = Object.fromEntries(out.filter(x => R.FONT_ROLES.includes(x.role)).map(x => [x.role, x.best.font])), other = Object.fromEntries(out.filter(x => !set[x.role]).map(x => [x.role, x.best.font]));
  const odd = out.filter(x => x.odd).map(x => `${x.role}: ${x.odd.join(', ')} ${x.odd.length === 1 ? 'is' : 'are'} in another font than the rest. Give ${x.odd.length === 1 ? 'it' : 'them'} a role of ${x.odd.length === 1 ? 'its' : 'their'} own.`);
  const pair = roles.hero && roles.accent && !roles.hero.over ? ['The big word was read on its own. Where the reel lays its brush word over the big one, give both words from one such frame: the color runs down the letters there.'] : [];
  return { ref: t.key, roles: out, look: join(dir, 'rank.jpg'), picture: shown(picture), use: { fontRoles: set }, ...(Object.keys(other).length ? { wordFonts: other } : {}), ...(odd.length || pair.length ? { fix: [...odd, ...pair] } : {}) };
}
// a file of this kit as the page asks for it
const shown = f => { const r = relative(ROOT, f); return r.startsWith('..') ? f : r.split(sep).join('/'); };

// ---------- what a draft gets of it ----------
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
// the reel whose brush over bold titles this video copies: the first in use that lays a brush word on its big one, else the lead
const lead = s => { try { return RFX.target(s).dir; } catch { return null; } };
function pairRef(s) {
  const first = lead(s), all = RFX.references(s).map(t => ({ t, f: saved(t.dir).roles || {} })).filter(x => x.f.hero && x.f.accent && (x.f.hero.fill || []).length && (x.f.accent.fill || []).length).sort((a, b) => (b.t.dir === first) - (a.t.dir === first));
  return all.find(x => x.f.hero.over) || all[0] || null;
}
// "make it match the reel" is an answer to whose colors those titles get
const SAID = /\b(match|copy|recreate|steal)(es|ing)?\b(?!\s+(my|our)\b)[^.?!]{0,40}\b(reels?|videos?|references?|look|style|vibe|these|those|them|theirs)\b|\b(look|looks|feel|feels|be)\b[^.?!]{0,24}\blike\b[^.?!]{0,12}\b(this|that|these|those|them|it|the reel|the video)\b|\b(same|exact) (vibe|look|style|fonts?|titles?)\b/i;
const asked = s => (s.chat || []).some(m => m.role === 'user' && m.from === 'ui' && SAID.test(m.text));
// { p, own: the person's title colors are others than the reel's, use: 'reel' | 'mine', said: they answered (or said to match it) }
function pairOf(s) {
  const p = copiesStyle(s.reference) ? pairRef(s) : null; if (!p) return null;
  const c = confirmedColors(s.reference), own = !!c && far(c.key, p.f.hero.fill[0]) > 60, a = s.reference.pair, ans = a && a.for === p.t.key ? a.use : asked(s) ? 'reel' : null;
  return { p, c, own, use: ans || (own ? 'mine' : 'reel'), said: !!ans };
}
// The whole of it for --title-roles: which roles are in capitals, a color that runs down its letters, and the colors of a brush over bold title.
// fonts: the brush over bold titles keep the faces of the reel they come from when another one leads. null: no match, or no reference look in use
export function titleRoles(s) {
  const run = (confirmedColors(s.reference) || {}).fills, q = pairOf(s); if (!q) return run ? { fills: run } : null; // run: colors they picked that run down the letters too
  const { p, c, own, use } = q, f = p.f, mine = own && use === 'mine', fills = {}, caps = Object.keys(f).filter(k => f[k].caps);
  if (!mine) for (const r of [f.hero, f.accent, f.sub]) if (r && r.fill.length > 1) fills[r.fill[0]] = r.fill;
  if (c && !own && f.hero.fill.length > 1) fills[c.key] = f.hero.fill; // the key word keeps the color they said yes to, with the reel's run
  Object.assign(fills, run);
  const fonts = lead(s) === p.t.dir ? null : Object.fromEntries(['hero', 'accent', 'sub'].filter(k => f[k]).map(k => [k, f[k].font]));
  return { caps, ...(fonts ? { fonts } : {}), ...(Object.keys(fills).length ? { fills } : {}), ...(mine ? {} : { pair: { key: f.hero.fill[0], over: f.accent.fill[0], ...(f.sub ? { sub: f.sub.fill[0] } : {}) } }) };
}
// for a render: what it should have now, none to take it off. null for a draft with nothing to say
export const rolesArg = (s, render) => { const r = titleRoles(s); return r ? JSON.stringify(r) : render && copiesStyle(s.reference) ? 'none' : null; };

// Asked once, with the picture: their colors or the reel's, on the titles that have a brush word over a bold one. null when there is nothing to ask
export function question(s) {
  const q = pairOf(s); if (!q || !q.own || q.said) return null;
  if ((s.chat || []).some(m => m.role === 'assistant' && m.picture && /\?/.test(m.text))) return null; // it was in the message with the picture
  const { hero, accent } = q.p.f;
  return `Their titles are ${q.c.key}. The reel's bold and brush titles are ${hero.fill[0]} with ${accent.fill[0]} on it. Ask once, in the same message as the picture: the reel's colors on those titles, or theirs? Their answer: studio_set_selections { reference: { pair: "reel" or "mine", message: <id of their message> } }. Until then those titles are in their colors.`;
}
export function choosePair(s, v, { from, message } = {}) {
  const p = pairRef(s), m = (s.chat || []).find(x => x.id === +message && x.role === 'user' && x.from === 'ui');
  if (!['reel', 'mine'].includes(v)) return { errs: ['reference.pair: "reel" (the reel\'s colors on its bold and brush titles) or "mine" (theirs)'], log: [] };
  if (!copiesStyle(s.reference) || !p) return { errs: ['reference.pair: no reel with a bold and a brush word is matched yet (studio_match_font)'], log: [] };
  if (from !== 'ui' && !m) return { errs: ["reference.pair needs message: the id of the person's chat message that says whose colors"], log: [] };
  s.reference.pair = { use: v, for: p.t.key, ...(m ? { message: m.id } : {}) };
  return { errs: [], log: [`bold and brush titles in ${v === 'reel' ? 'the reel\'s' : 'your'} colors`] };
}

// ---------- the storyboard, and what the agent still has to do ----------
export const board = s => (copiesStyle(s.reference) ? RFX.references(s) : []).map(t => ({ t, f: saved(t.dir) })).filter(x => x.f.picture).map(({ t, f }) => ({ title: t.title, picture: f.picture, fonts: Object.entries(f.roles || {}).map(([role, x]) => ({ role, font: (R.fontFaces()[x.font] || {}).family || x.font, match: x.match })) }));
export const toDo = s => (copiesStyle(s.reference) ? RFX.references(s).filter(t => !saved(t.dir).roles).map(t => ({ tool: 'studio_match_font', for: `the fonts and colors of the titles in ${t.title} (skills/aigent-studio/topics/fonts.md)` })) : []);
