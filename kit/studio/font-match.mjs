// The fonts and colors of the titles. A reel's own are measured (MCP studio_match_font): the agent gives the words it sees in the frames, with their
// role; kit/title_fonts.py puts our faces in order by how alike the letters are and reads the letters' colors. The match stays beside the breakdown:
//   <teardown>/fonts.json    the face, the colors (from the top of the letters to their foot) and the capitals of each role
//   <teardown>/fonts/*.jpg   the reel's title next to ours, for the chat, the storyboard and the agent's own eyes
// A video has one pair: two fonts and one accent. pairOf() says which: what the person chose, else the reel's, else one that fits what is said
// (kit/font-pairs.mjs). card() is the question in the chat, titleRoles() what a draft gets: kit/reel.cjs --title-roles, drawn by kit/overlay.html.
// In: the words an agent sees in the frames of a reel, or what the person picked
// Out: one pair of fonts for the video, the picture and the reasons for the chat, and what a draft gets of it
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { promisify } from 'util';
import { createRequire } from 'module';
import { ROOT, confirmedColors, copiesStyle, copiesLook } from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as FP from '../font-pairs.mjs';
import { pickedType } from './brain-type.mjs';
import { lookOf } from './step-sample.mjs';
import { PY } from '../logo-fetch.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), B = require('../brain.cjs'), LK = require('../look.cjs'), RC = require('../read-cache.cjs'), run = promisify(execFile);
const bad = m => Object.assign(new Error(m), { code: 400 }), HEX = /^#[0-9a-f]{6}$/i;
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const saved = dir => readJson(join(dir, 'fonts.json')) || {};
// what was matched in a breakdown, as a list: [{ role, font, match, fill, caps, over }]
export const fontsOf = dir => { const f = saved(dir); return Array.isArray(f) ? f : Object.entries(f.roles || {}).map(([role, x]) => ({ role, ...x })); };
const py = async (args, why) => { try { return JSON.parse((await run(PY, [join(ROOT, 'kit', 'title_fonts.py'), ...args], { maxBuffer: 1 << 24 })).stdout); } catch (e) { const m = String(e.stderr || e.message).trim().split('\n').pop(); throw bad(why + (/ENOENT|No module named/.test(m) ? 'this needs Python with Pillow and OpenCV.' : m.slice(0, 200))); } };
// a file of this kit as the page asks for it
const shown = f => { const r = relative(ROOT, f); return r.startsWith('..') ? f : r.split(sep).join('/'); };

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
  const picks = { ...Object.fromEntries(Object.entries(was.pick || {}).filter(([r]) => !now.has(r))), ...pick }, items = [], frame = w => join(dir, `${w.t.toFixed(3)}.png`);
  for (const w of all) { if (!existsSync(frame(w))) await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(w.t, dur - 0.1)), '-i', t.video, '-frames:v', '1', frame(w)]).catch(() => {}); items.push({ image: frame(w), box: w.box, text: w.text, fill: w.color, role: w.role }); }
  const f = join(dir, 'words.json'); writeFileSync(f, JSON.stringify(items));
  const out = await py(['--json', f, '--pictures', dir, '--pick', JSON.stringify(picks)], 'Fonts could not be compared: ');
  if (!out.length) throw bad('No letters could be read in those boxes. Put each box tightly round one word, on a frame where it stands still, and give its color.');
  const roles = Object.fromEntries(out.map(x => [x.role, { font: x.best.font, match: x.match, fill: x.fill, caps: x.caps, ...(x.over ? { over: true } : {}) }])), far = Object.fromEntries(out.map(x => [x.role, x.far])), M = { roles, words: all, pick: picks, near: FP.near(far) };
  const own = reelPair(t, M), save = () => { writeFileSync(join(t.dir, 'fonts.json.tmp'), JSON.stringify(M, null, 1)); renameSync(join(t.dir, 'fonts.json.tmp'), join(t.dir, 'fonts.json')); RC.keep(t.dir, 'fonts.json', 'fonts'); };
  M.picture = own ? await draw(dir, titleOf(t, M), { reel: own }, 'reel').then(r => r.picture, () => null) : null; save(); // the match holds with no picture too
  const odd = out.filter(x => x.odd).map(x => `${x.role}: ${x.odd.join(', ')} ${x.odd.length === 1 ? 'is' : 'are'} in another font than the rest. Give ${x.odd.length === 1 ? 'it' : 'them'} a role of ${x.odd.length === 1 ? 'its' : 'their'} own.`);
  const hand = out.filter(x => x.role !== 'accent' && R.SCRIPT.test(x.best.kind)).map(x => `${x.role}: "${all.find(w => w.role === x.role).text}" is in a ${x.best.kind}. Give it the role accent: a script is for one to three words.`);
  const pair = roles.hero && roles.accent && !roles.hero.over ? ['The big word was read on its own. Where the reel lays its brush word over the big one, give both words from one such frame: the color runs down the letters there.'] : [];
  // a video has two fonts and one accent: what else the reel has is said, so nobody looks for it in the draft
  const rest = out.filter(x => !R.FONT_ROLES.includes(x.role)).map(x => `${x.role} (${x.best.family})`), weak = out.filter(x => x.match === 'guess').map(x => `${x.role}: none of our fonts is near. Name two or three open ones of Google Fonts that look like it, and call again: fetch: ["..."]`);
  return { ref: t.key, roles: out.map(({ far: _, ...x }) => x), look: join(dir, 'rank.jpg'), picture: M.picture, ...(own ? { pair: { id: own.id, fonts: own.fonts, why: own.why } } : {}), ...(rest.length ? { leftOut: rest } : {}), ...(odd.length || hand.length || weak.length || pair.length ? { fix: [...odd, ...hand, ...weak, ...pair] } : {}) };
}

// ---------- the pair of this video ----------
const meet = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3], famOf = id => (R.fontFaces()[id] || {}).family, names = r => [...new Set([r.hero, r.accent, r.sub, r.small].filter(Boolean).map(id => FP.nameOf(R.fontFaces()[id])))].join(' + ');
const of = (id, p, o = {}) => { const roles = R.fontRules(FP.rolesOf(p)).roles; return { id, name: p.name, roles, caps: p.caps || [], why: p.why, fonts: names(roles), ...o }; };
// the pair of one reel: its own faces, by the name of ours when they are one
function reelPair(t, f) {
  const r = (f && f.roles) || {}, F = R.fontFaces(), get = k => r[k] && F[r[k].font] && r[k].font, hero = get('hero'), accent = get('accent'); if (!hero) return null;
  const pairs = FP.library().pairs;
  const L = Object.values(pairs).find(p => p.hero === hero && p.accent === accent) ||
    (f.near || []).map(id => pairs[id]).find(Boolean) || Object.values(pairs).find(p => p.hero === hero) || { why: accent ? FP.whyOf(F[hero], F[accent]) : 'One loud font for the big word and one calm font for the rest, so nobody has to look for what to read first.' };
  const companion = accent || L.accent;
  const why = companion && (L.hero !== hero || L.accent !== companion) ? FP.whyOf(F[hero], F[companion]) : L.why;
  return of('reel:' + t.key, { ...L, why, name: 'The reel\'s own', hero, accent: companion, sub: get('sub') || L.sub || hero, small: get('small') || L.small, caps: ['hero', 'accent', 'sub'].filter(k => (r[k] || r.hero).caps) }, { fonts: names({ hero, accent: companion, sub: get('sub'), small: get('small') }), reel: t, f: r, words: f.words, near: f.near || Object.keys(FP.library().pairs) });
}
// the reels in use that were matched: one that lays its brush word on the big one shows a pair best, then the lead. A reel that only guides the video
// gives its pair too when it lays a brush word over a bold one: that pairing is the look people pick it for (lap1: the menu led with Anton + Playfair)
function reels(s) {
  const r = s.reference || {}, copy = copiesStyle(r); if (!copy && (!r.mode || r.mode === 'off')) return []; let first = null; try { first = RFX.target(s).dir; } catch {}
  return RFX.references(s).map(t => reelPair(t, saved(t.dir))).filter(p => p && (copy || (p.f.hero.over && p.f.accent))).sort((a, b) => !!b.f.hero.over - !!a.f.hero.over || (b.reel.dir === first) - (a.reel.dir === first));
}
// { id, name, fonts, roles, caps, why }: what they or their agent chose (s.fontPair), else the reel's, else the one that fits what is said. null: the Look's own fonts
export function pairOf(s) {
  const p = s.fontPair, L = FP.library().pairs, get = id => (L[id] ? of(id, L[id]) : reels(s).find(x => x.id === id)), own = p && p.by !== 'studio' && get(p.id);
  return own || (s.fontLock ? null : reels(s)[0] || (p && s.lookAuto && !copiesLook(s) && get(p.id)) || null);
}
// the planner's call (kit/studio/beat-plan.mjs): no reel and no Look of their own to take the fonts from, so it picks a pair by the words, the kind of video and its energy
export function fit(s, said, studyFonts = []) {
  if (!s.fontPair && !s.fontLock && s.lookAuto && !copiesLook(s) && !Object.keys(s.fontRoles || {}).length) s.fontPair = { id: rank(s, said, studyFonts)[0], by: 'studio' };
  return pairOf(s);
}
const rank = (s, said, studyFonts) => FP.forVideo(said, { studyFonts, point: s.point || '', type: pickedType(s) || B.guessType(said.split(/\s+/).map(word => ({ word })), s.point || '').type, energy: (s.pace || {}).energy });
// what a pair is called in the chat: the reel it is from, or its own name. Never its id
const called = p => (p.reel ? `from ${p.reel.title}` : p.name), plain = v => String(v || '').toLowerCase().replace(/^from\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
// id: the id of a pair, or what the chat calls it (the name of the reel, the name of the pair, or its fonts)
export function choose(s, id, by) {
  const all = [...reels(s), ...Object.entries(FP.library().pairs).map(([k, p]) => of(k, p))], hit = all.find(p => p.id === id) || all.find(p => [called(p), p.fonts].some(v => plain(v) === plain(id)));
  if (!hit) return { errs: [`fontPair: no pair ${id} (${all.map(p => p.id).join(', ')})`], log: [] };
  s.fontPair = { id: hit.id, by }; s.fontRoles = {}; return { errs: [], log: [`title fonts ${pairOf(s).fonts}`] };
}

// ---------- the question in the chat: the pair as a picture, why it works, and others to swap it for ----------
// the words of a title, with the frame of the reel they are in: { words, fill, crop }
function titleOf(t, f) {
  const at = r => f.words.filter(w => w.role === r), hero = at('hero').find(h => at('accent').some(a => a.t === h.t && meet(a.box, h.box))) || at('hero')[0], get = r => (r === 'hero' ? hero : at(r).find(w => w.t === hero.t) || at(r)[0]), three = ['hero', 'accent', 'sub'].map(get).filter(w => w && f.roles[w.role]), here = three.filter(w => w.t === hero.t).map(w => w.box);
  const x = Math.min(...here.map(b => b[0])), y = Math.min(...here.map(b => b[1])), words = Object.fromEntries(three.map(w => [w.role, w.text])); if (words.sub && !at('sub').some(w => w.t === hero.t)) delete words.sub; // a line of another title
  return { words, fill: Object.fromEntries(three.map(w => [w.role, f.roles[w.role].fill])), crop: { image: join(t.dir, 'fonts', `${hero.t.toFixed(3)}.png`), box: [x, y, Math.max(...here.map(b => b[0] + b[2])) - x, Math.max(...here.map(b => b[1] + b[3])) - y] } };
}
// pictures of the same title in each of these pairs, and the main one next to the reel. A new name each time: an answer in the chat keeps the picture it was sent with
async function draw(dir, title, pairs, main) {
  mkdirSync(dir, { recursive: true }); const f = join(dir, 'lockups.json'), as = join(dir, `match-${Date.now().toString(36)}.jpg`);
  writeFileSync(f, JSON.stringify({ ...title, pairs: Object.fromEntries(Object.entries(pairs).map(([k, p]) => [k, { ...p.roles, caps: p.caps }])), out: dir, main, as }));
  const r = await py(['--lockups', f], 'The title could not be drawn: '); return { picture: shown(r.picture), pairs: Object.fromEntries(Object.entries(r.pairs).map(([k, p]) => [k, shown(p)])) };
}
// the key word and the word over it, in the colors of the Look: for a video with no reel to read them from
const house = s => { const c = LK.themeColors(lookOf(s).theme || undefined); return { hero: [c.accent], accent: [c.text], sub: [c.text] }; };
// said: the words of the video. title: two of them, as they are said, for a video with no reel
export async function card(s, { said = '', title = [] } = {}) {
  const on = pairOf(s); if (!on) return null; const L = FP.library().pairs, R0 = reels(s), reel = on.reel ? on : R0[0], others = [on, ...R0, ...(reel ? reel.near : rank(s, said)).map(id => of(id, L[id]))].filter((p, i, l) => l.findIndex(x => x.fonts === p.fonts) === i).slice(1, 4);
  const T = reel ? titleOf(reel.reel, { roles: reel.f, words: reel.words }) : { words: { hero: title[0] || 'THIS', accent: title[1] || 'matters' }, fill: house(s) };
  const key = p => p.id.replace(/\W+/g, '-'), dir = reel ? join(reel.reel.dir, 'fonts') : s.job ? join(ROOT, 'jobs', s.job, 'fonts') : null;
  const pics = (dir && await draw(dir, T, Object.fromEntries([on, ...others].map(p => [key(p), p])), key(on)).catch(() => null)) || { pairs: {} }; // no picture, then: the names and the reasons
  const say = p => ({ id: p.id, name: p.name, ...(p.reel ? { from: p.reel.title } : {}), fonts: p.fonts, why: p.why, picture: pics.pairs[key(p)] || null }), F = R.fontFaces();
  return { ...say(on), picture: pics.picture || null, faces: { hero: F[on.roles.hero], accent: F[on.roles.accent] }, swaps: others.map(say) };
}
// the text of it, for a chat that shows no pictures: every pair by a name people can say back
export const sayCard = c => `Title fonts: ${c.fonts}. ${c.why}${c.swaps.length ? `\nOr: ${c.swaps.map(x => `${x.fonts} (${x.from ? `from ${x.from}` : x.name})`).join('; ')}.` : ''}`;

// ---------- what a draft gets of it ----------
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
// For --title-roles: which roles are in capitals, the colors that run down their letters, and the colors of a brush over bold title. With the reel's palette
// they are the ones read off its letters; with any other, the ones the person picked. null: nothing to say
export function titleRoles(s) {
  const p = pairOf(s), c = confirmedColors(s.reference), f = (reels(s)[0] || {}).f, own = !!(c && f && far(c.key, f.hero.fill[0]) > 60), fills = {}, o = {};
  if (f && !own) for (const r of [f.hero, f.accent, f.sub]) if (r && r.fill.length > 1) fills[r.fill[0]] = r.fill;
  if (f && !own && c && f.hero.fill.length > 1) fills[c.key] = f.hero.fill; // the key word keeps the color they said yes to, with the reel's run
  Object.assign(fills, (c || {}).fills); if (p) o.caps = p.caps; if (Object.keys(fills).length) o.fills = fills;
  if (f) o.pair = own ? { key: c.key, ...(c.accent ? { over: c.accent } : {}), sub: c.sub || c.small } : { key: f.hero.fill[0], ...(f.accent ? { over: f.accent.fill[0] } : {}), ...(f.sub ? { sub: f.sub.fill[0] } : {}) };
  return Object.keys(o).length ? o : null;
}
// for a render: what it should have now, none to take it off. null for a draft with nothing to say
export const rolesArg = (s, render) => { const r = titleRoles(s); return r ? JSON.stringify(r) : render && copiesStyle(s.reference) ? 'none' : null; };

// ---------- the storyboard, and what the agent still has to do ----------
export const board = s => (copiesStyle(s.reference) ? RFX.references(s) : []).map(t => ({ t, f: saved(t.dir) })).filter(x => x.f.picture).map(({ t, f }) => ({ title: t.title, picture: f.picture, fonts: Object.entries(f.roles || {}).map(([role, x]) => ({ role, font: famOf(x.font) || x.font, match: x.match })) }));
export const toDo = s => (copiesStyle(s.reference) ? RFX.references(s).filter(t => !saved(t.dir).roles).map(t => ({ tool: 'studio_match_font', for: `the fonts and colors of the titles in ${t.title} (skills/aigent-studio/topics/fonts.md)` })) : []);
