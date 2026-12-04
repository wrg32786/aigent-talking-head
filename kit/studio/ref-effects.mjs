// The effects of a reference, listed by the chat agent after it looked at the frames (skills/aigent-studio/EFFECT-INVENTORY.md).
//   <teardown>/effects.json           the list of one reference, next to its Reel.md
//   <STUDIO_DIR>/effects-library.json the lists of every reference, so effects can be reused and mixed across references
// The person chooses in the chat (reference.effects); a draft that copies a reference waits for that (server.mjs).
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { basename, join, resolve } from 'path';
import { promisify } from 'util';
import { createRequire } from 'module';
import { applyPatch, catalog, copiesStyle, stateDir, ROOT } from './core.mjs';
import { slugOf, get as bankGet } from './td-bank.mjs';
import { PY } from '../logo-fetch.mjs';
import * as MEM from './memory.mjs';
const require = createRequire(import.meta.url), R = require('../rules.cjs'), SCN = require('../scenes.cjs'), WE = require('../word-edits.cjs'), USE = require('../effect-use.cjs'), run = promisify(execFile);

// what a transition can be, and the Studio transition that makes it
export const TX_TYPES = { 'hard cut': 'cut', flash: 'flash', blur: 'blur', whip: 'whip-pan', 'zoom punch': 'zoom-punch', iris: 'iris', wipe: 'wipe', 'torn paper': 'torn-paper', glitch: 'glitch-slice', shake: 'shake', 'match cut': 'match-cut', crossfade: 'crossfade', 'dip to black': 'dip-black', other: null };
export const KINDS = ['text', 'kinetic', 'transition', 'visual', 'grade', 'sound'], STATUSES = ['has', 'partial', 'missing'];
const MAX = { frames: 48, width: 540, effects: 120 };
const bad = m => Object.assign(new Error(m), { code: 400 });
const readJson = (f, d = null) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const atomic = (f, o) => { writeFileSync(f + '.tmp', JSON.stringify(o, null, 1)); renameSync(f + '.tmp', f); };
const libFile = () => join(stateDir(), 'effects-library.json');

// ---------- which reference ----------
// the same link keeps its name from video to video; a file of yours is named after its breakdown
const keyOf = x => (x.url ? slugOf(x.url) : slugOf('', `${basename(x.out)}-${basename(x.file || '')}`));
const inUse = s => { const r = (s && s.reference) || {}, it = (r.queue || []).find(q => q.id === r.active) || r, out = it.out || r.out; return r.mode !== 'off' && out ? { url: it.url, file: it.file, out } : null; };
// ref: a queue id, a teardown folder, or a name from the teardown bank or the library; left out, the one in use
export function target(s, ref) {
  const r = (s && s.reference) || {}, q = r.queue || [], none = ref == null || ref === '';
  let it = none ? q.find(x => x.id === r.active) || r : q.find(x => String(x.id) === String(ref) || (x.out && (x.out === ref || basename(x.out) === ref || keyOf(x) === ref)));
  if (!it && !none) { try { const m = bankGet(String(ref)); it = { url: m.url, title: m.title, out: m.teardown, file: m.video }; } catch {} }
  const dir = it && it.out ? resolve(ROOT, it.out) : null;
  if (!dir || !existsSync(join(dir, 'Reel.md'))) throw bad(none ? 'No reference is broken down yet.' : `There is no reference ${ref} that is broken down.`);
  return { key: keyOf(it), dir, video: it.file ? resolve(ROOT, it.file) : null, url: it.url || null, title: it.title || null };
}

// ---------- frames ----------
const breakdown = dir => readJson(join(dir, 'videomd', 'breakdown.json')) || readJson(join(dir, 'fallback.json')) || {};
export async function seconds(t) {
  if (!t.video || !existsSync(t.video)) throw bad('The reference video is not on this computer any more. Add the reference again.');
  try { return +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', t.video])).stdout.trim(); }
  catch { throw bad('The frames could not be read: ffmpeg is missing or cannot open this video.'); }
}
// times: exact seconds, or from, to and fps. At most 48 frames a call; next is where the following call starts.
export async function frames(t, { times, from = 0, to, fps = 5, sheets = false } = {}) {
  const dur = await seconds(t), num = (v, d) => (Number.isFinite(+v) ? +v : d), end = Math.min(num(to, dur), dur), a = Math.max(0, num(from, 0)), f = Math.max(0.5, Math.min(30, num(fps, 5)));
  if (Array.isArray(times) ? !times.length || times.some(x => !Number.isFinite(x) || x < 0 || x > dur + 0.05) : a >= end) throw bad(`Those times are outside this reference (it is ${dur.toFixed(2)} s long).`);
  const all = Array.isArray(times) ? [...new Set(times)].sort((x, y) => x - y) : Array.from({ length: Math.ceil((end - a) * f - 1e-6) }, (_, i) => +(a + i / f).toFixed(3));
  const list = all.slice(0, MAX.frames), dir = join(t.dir, 'effect-frames'), out = [], missed = []; mkdirSync(dir, { recursive: true });
  for (const time of list) {
    const file = join(dir, `${slugOf('', basename(t.video))}-${time.toFixed(3).padStart(8, '0')}.jpg`);
    // past the last picture there is nothing to read, so the end is read a little earlier
    if (!existsSync(file)) await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, Math.min(time, dur - 0.1))), '-i', t.video, '-frames:v', '1', '-vf', `scale=${MAX.width}:-2`, '-q:v', '3', file]).catch(() => {});
    (existsSync(file) ? out : missed).push(existsSync(file) ? { t: time, file } : time);
  }
  if (!out.length) throw bad('No frames could be read from this video.');
  const res = { ref: t.key, seconds: +dur.toFixed(2), frames: out, ...(missed.length ? { missed } : {}), next: all.length > list.length ? all[list.length] : null };
  if (sheets) {
    const s0 = list[0], s1 = list[list.length - 1], sd = join(dir, `sheets-${s0}-${s1}`), plan = join(dir, 'plan.json'), rate = Array.isArray(times) ? 4 : Math.max(1, Math.round(f));
    writeFileSync(plan, JSON.stringify({ video: t.video, outDir: sd, stretches: Array.isArray(times) ? list.map(x => ({ from: x, to: x + 0.2 })) : [{ from: s0, to: s1 + 1 / f }], fps: rate, cols: 6, rows: 4 }));
    try { await run(PY, [join(ROOT, 'kit', 'sheets.py'), 'titles', plan]); res.sheets = readJson(join(sd, 'sheets.json')).sheets.map(x => ({ ...x, file: join(sd, x.file) })); } catch { res.sheetsNote = 'The contact sheets need Python with Pillow. Read the frames instead.'; }
  }
  return res;
}
// what the breakdown measured: places to look closer, never a list of effects
export function hints(t) {
  const b = breakdown(t.dir), roles = readJson(join(t.dir, 'title-roles.json')), titles = readJson(join(t.dir, 'titles.json'), []);
  return { ref: t.key, seconds: (b.source || {}).duration || null, shots: (b.shots || []).map(x => [x.start, x.end]),
    titles: (Array.isArray(titles) ? titles : titles.titles || []).map(({ start, end, text, lines, key, build, effect, exit }) => ({ start, end, text: text || (Array.isArray(lines) ? lines.join(' / ') : null), key, build, effect, exit })),
    wordClusters: (Array.isArray(titles) ? titles : []).some(x => x.build === 'cluster'), titleRoles: roles ? { look: roles.look, titles: roles.titles } : null,
    note: 'Measured by the breakdown, and it misses things. Use it to know where to look closer; the frames decide.' };
}

export const speech = t => { const b = breakdown(t.dir), sp = readJson(join(t.dir, 'speech.json')) || b.speech || {}, m = (b.audio || {}).music || {}; return { words: (sp.words || []).map(w => (Array.isArray(w) ? { start: +w[0], end: +w[1], word: String(w[2]).trim() } : w)), beats: (m.beats || (b.audio || {}).beats || []).map(Number).filter(Number.isFinite) }; };
// the word or beat a moment lands on, within 0.15 s
export function landsOn(at, { words, beats }) {
  const w = words.flatMap((x, i) => [{ x, i, edge: 'start', d: Math.abs(x.start - at) }, { x, i, edge: 'end', d: Math.abs(x.end - at) + 0.001 }]).sort((a, b) => a.d - b.d)[0], b = beats.reduce((m, x) => Math.min(m, Math.abs(x - at)), 9);
  return { on: w && w.d <= 0.15 ? `${w.edge} of "${w.x.word}"` : b <= 0.08 ? 'the beat' : 'no word', ...(b <= 0.08 ? { beat: true } : {}) };
}
// every cut the frames show, what it looks like it is, and where it lands: hints the agent checks by eye
export async function transitions(t) {
  await seconds(t); let d; try { d = JSON.parse((await run(PY, [join(ROOT, 'kit', 'tx_hints.py'), t.video], { maxBuffer: 1 << 24 })).stdout); } catch { throw bad('The cuts could not be measured: this needs Python with OpenCV. Find them in the frames instead.'); }
  const sp = speech(t);
  return { ref: t.key, cuts: d.cuts.map(c => ({ ...c, ...landsOn(c.t, sp), studio: TX_TYPES[c.likely[0]] || null, look: [c.from - 0.1, c.to + 0.35].map(x => +Math.max(0, x).toFixed(2)) })), words: sp.words.length ? undefined : 'No transcript of this reference, so a cut can only be matched to the beat.',
    note: 'Measured from small frames. Read the frames of each "look" stretch at 24 a second and log what you see.' };
}
// the closest of our faces for words cut out of the frames: words [{ t, box: [x, y, w, h] in fractions, text, color, role }]
export async function matchFont(t, words) {
  const dur = await seconds(t), dir = join(t.dir, 'effect-frames', 'font'); mkdirSync(dir, { recursive: true }); const items = [];
  for (const w of words) {
    if (!(w.t >= 0 && w.t <= dur) || !Array.isArray(w.box) || w.box.length !== 4 || w.box.some(x => !(x >= 0 && x <= 1)) || !(w.box[2] > 0.01 && w.box[3] > 0.005)) throw bad('Each word needs t (seconds inside the reference) and box: [x, y, width, height] as fractions of the frame.');
    const f = join(dir, `${w.t.toFixed(3)}.png`); if (!existsSync(f)) await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(w.t, dur - 0.1)), '-i', t.video, '-frames:v', '1', f]).catch(() => {});
    items.push({ image: f, box: w.box, text: w.text, fill: w.color || null, role: w.role || 'hero' });
  }
  const f = join(dir, `items-${Date.now()}.json`); writeFileSync(f, JSON.stringify(items));
  let out; try { out = JSON.parse((await run(PY, [join(ROOT, 'kit', 'fontmatch.py'), 'styles', '--json', f])).stdout); } catch { throw bad('Fonts could not be compared: this needs Python with Pillow and OpenCV.'); }
  if (!out.length) throw bad('No letters could be read in those boxes. Put each box tightly round one word, on a frame where it stands still, and give its color.');
  writeFileSync(join(t.dir, 'fonts.json'), JSON.stringify(out.map(x => ({ role: x.role, font: x.best.font, match: x.match })))); // what the reference's memory keeps (ref-memory.mjs)
  return { ref: t.key, roles: out, use: { fontRoles: Object.fromEntries(out.map(x => [x.role, x.best.font])) } };
}

// ---------- what Studio has ----------
const OWN = [
  ['titleStyle:italic-over', 'a big bold word with a slanted italic word laid over it, overlapping, in a contrasting color'],
  ['titleStyle:slash', 'the key word is cut on a slant and its two halves slide apart'],
  ['titleLayer:behind', 'the key word on the background layer, behind the person, for any title, word cluster, curved text or italic over bold (curved text goes behind whole)'],
  ['titleBuild:arc', 'curved text that bends round the head and shoulders, following the outline of the person, word by word'],
  ['titleShadow:soft', 'a soft wide shadow under the words, for one title or one shot'],
  ['titleShadow:strong', 'a dense dark edge round the words, for one title or one shot'],
  ['titleStyle:hero-word', 'one word of the title marked as the hero: alone on its line, the biggest, in the accent color'],
  ['titleBuild:pile', 'a dense pile: many words of mixed sizes, several big ones at once, build one by one round the head, shoulders and chest and clear together; each word can have its own time, place, size, angle, curve, font, color and layer'],
  ['titleBuild:ring', 'one to three rings of words that turn round the head: the far side goes behind it, the near side passes under the chin'],
  ['titleDensity:dense', 'words on screen all the time: wherever somebody talks and nothing is written, what they say piles up round them'],
  ...Object.values(SCN.BUILT).map(x => ['graphic:' + x.id, x.what]),
  ['cutaway:phone-page', 'a web page or app as a phone shows it, scrolled to the part you mean, so the cutaway fills the upright frame'],
  ['titleBuild:cluster', 'word clusters: the words come in one by one as they are said, each in its own spot around the head and shoulders'],
  ['titleBuild:word', 'a title of one to three lines that builds word by word as it is said'],
  ['titleBuild:letter', 'a title that builds letter by letter'],
  ['titleBuild:line', 'a title that builds a line at a time'],
];
// what the agent built in earlier videos and saved (kit/studio/memory.mjs)
const learned = () => MEM.learned().map(e => ({ id: MEM.id(e), what: `${e.title}: ${e.what}`, learned: { type: e.type, from: e.from ? [e.from.title || e.from.ref, e.from.t != null ? `at ${e.from.t} s` : null].filter(Boolean).join(' ') || null : null }, use: e.use }));
export const effectCatalog = kind => [...learned().filter(x => !kind || kind === 'learned' || x.learned.type === kind).map(({ use, ...x }) => x), ...OWN.map(([id, what]) => ({ id, what })), ...Object.entries(R.fontFaces()).map(([id, f]) => ({ id: 'fontFace:' + id, what: `${f.family} (${f.kind}), for one title role (fontRoles)` })), ...Object.values(catalog().items).filter(i => !OWN.some(([id]) => id === i.ref)).map(i => ({ id: i.ref, what: i.label }))].filter(x => !kind || x.learned || x.id.startsWith(kind + ':'));
// the catalog with how to use each: all of it names the moments only (it is long); a kind, a moment or ids bring the whole "use" block
export function guide({ kind, moment, ids } = {}) {
  const mine = Object.fromEntries(learned().map(x => [x.id, x.use])), useOf = id => mine[id] || USE.useOf(id), full = !!(kind || moment || ids);
  const spoken = full ? Object.values(require('../spoken-fx.json').effects).map(e => ({ id: 'spoken:' + e.id, what: e.does })) : [];
  const out = [...effectCatalog(kind === 'spoken' ? undefined : kind), ...spoken].filter(x => (kind !== 'spoken' || x.id.startsWith('spoken:')) && (!kind || kind === 'spoken' || !x.id.startsWith('spoken:')) && (!ids || ids.includes(x.id)))
    .map(x => { const u = useOf(x.id); return { ...x, ...(u ? (full ? { use: u } : { moments: u.moments.join(', ') }) : {}) }; }).filter(x => !moment || ((x.use || {}).moments || []).includes(moment));
  return full && out.length > 90 ? out.map(x => (x.use ? { ...x, use: { moments: x.use.moments, when: x.use.when } } : x)) : out; // an answer has room for about 90 whole blocks: narrow it down for the rest
}
// these sit on the words (or the clip) they are for, so choosing one switches nothing on in the menu: the agent places it
const PLACED = new Set(['titleStyle:hero-word', 'titleBuild:ring', 'titleDensity:dense', 'cutaway:phone-page', ...Object.keys(SCN.BUILT).map(x => 'graphic:' + x)]);
const MIX = id => (PLACED.has(id) ? null : /^titleStyle:/.test(id || '') ? id.slice(11) : /^titleShadow:/.test(id || '') ? 'shadow-' + id.slice(12) : id === 'titleLayer:behind' ? 'behind' : /^titleBuild:/.test(id || '') && R.TITLE_BUILDS.includes(id.slice(11)) ? id.slice(11) : null);

// ---------- the lists ----------
export function check(effects) {
  const errs = [], ids = new Set(), known = new Set(effectCatalog().map(x => x.id)), str = v => typeof v === 'string' && v.trim();
  if (!Array.isArray(effects) || !effects.length || effects.length > MAX.effects) return [`effects: a list of 1 to ${MAX.effects}`];
  effects.forEach((e, i) => {
    const at = `effect ${i + 1}${e && e.id ? ` (${e.id})` : ''}`, no = m => errs.push(`${at}: ${m}`);
    if (!e || typeof e !== 'object') return no('not an object');
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(e.id || '')) no('id needs small letters, numbers and dashes'); else if (ids.has(e.id)) no('the id is used twice'); ids.add(e.id);
    if (!KINDS.includes(e.kind)) no(`kind is one of ${KINDS.join(', ')}`);
    if (!STATUSES.includes(e.status)) no(`status is one of ${STATUSES.join(', ')}`);
    if (!str(e.description)) no('say what it looks like in description');
    if (!Array.isArray(e.times) || !e.times.length || e.times.some(x => !x || !(x.start >= 0) || !(x.end >= x.start))) no('times: every time it shows, as { start, end } in seconds');
    if (e.kind === 'transition') {
      if (!(e.type in TX_TYPES)) no(`a transition needs type: ${Object.keys(TX_TYPES).join(', ')}`);
      if (Array.isArray(e.times) && e.times.some(x => x && !str(x.on))) no('each time of a transition needs on: the word or beat it lands on (studio_reference_transitions says), or "no word"');
    }
    if (e.studio_effect ? !known.has(e.studio_effect) : e.status !== 'missing') no(e.studio_effect ? `studio_effect ${e.studio_effect} is not in the Studio catalog (studio_effect_catalog)` : 'studio_effect: the closest id from studio_effect_catalog');
    if (e.status !== 'has' && !str(e.missing_detail)) no('missing_detail: say what Studio cannot do');
  });
  return errs;
}
export const library = () => readJson(libFile(), {});
export function get(t) { const f = readJson(join(t.dir, 'effects.json')); return library()[t.key] || (f && f.ref === t.key ? f : null); }
// the agent built what Studio could not make: the lists that miss it say so from now on
export function nowBuilt(L) {
  const lib = library(), hit = []; for (const d of Object.values(lib)) for (const e of d.effects) if (e.status !== 'has' && ((L.from && L.from.ref === d.ref && L.from.id === e.id) || MEM.alike(L.what, e.description) >= 0.7)) { e.status = 'has'; e.studio_effect = MEM.id(L); delete e.missing_detail; hit.push({ ref: d.ref, id: e.id }); }
  if (hit.length) atomic(libFile(), lib); return hit;
}
export function save(t, effects, by) {
  const errs = check(effects); if (errs.length) throw bad('The effects were not saved: ' + errs.join('; ') + '.');
  // missing in an earlier video and built since: it is there now
  effects = effects.map(e => { const L = e.status !== 'has' && MEM.madeFor(e); return L ? { ...e, status: 'has', studio_effect: MEM.id(L), missing_detail: undefined } : e; });
  const keep = ({ id, times, kind, type, description, studio_effect, status, missing_detail }) => ({ id, ref: t.key, times: times.map(({ start, end, on }) => ({ start, end, ...(on ? { on } : {}) })).sort((a, b) => a.start - b.start), kind, ...(type ? { type } : {}), description: description.trim(), studio_effect: studio_effect || null, status, ...(missing_detail ? { missing_detail } : {}) });
  const doc = { ref: t.key, title: t.title, url: t.url, by: by || 'agent', savedAt: Date.now(), effects: effects.map(keep) };
  atomic(join(t.dir, 'effects.json'), doc);
  mkdirSync(stateDir(), { recursive: true }); atomic(libFile(), { ...library(), [t.key]: doc });
  return doc;
}

// ---------- the person's choice ----------
const sigOf = s => { const u = inUse(s); return u ? keyOf(u) : 'none'; };
// the choice that holds now: an answer is about the reference in use, like the colors
export const chosen = s => { const c = ((s && s.reference) || {}).effects; return c && c.for === sigOf(s) ? c : null; };
const listOfUse = s => { const u = inUse(s); return u ? get({ key: keyOf(u), dir: resolve(ROOT, u.out) }) : null; };
// { use: [{ ref, id }] (an empty list for none of them), message }. Returns { errs, log, notes }
export function choose(s, p, { from, message } = {}) {
  const use = p && p.use, lib = library(), errs = [], list = listOfUse(s);
  if (!Array.isArray(use)) return { errs: ['reference.effects: { use: [{ ref, id }] }, or use: [] for none'] };
  if (copiesStyle(s.reference) && !list) return { errs: ['reference.effects: go through this reference first and save its effects with studio_save_effect_inventory'] };
  const m = (s.chat || []).find(x => x.id === +message && x.role === 'user' && x.from === 'ui');
  if (from !== 'ui' && !m) return { errs: ["reference.effects needs message: the id of the person's chat message that says which effects to use"] };
  const picked = use.map(u => {
    let k = u && u.ref; if (k != null && !lib[k]) { try { k = target(s, k).key; } catch {} }
    const L = lib[k], e = L && L.effects.find(x => x.id === u.id);
    if (!e) errs.push(`reference.effects: no effect ${u && u.id} in the list of reference ${u && u.ref}`); return e && { ...e, savedAt: L.savedAt };
  });
  const seen = Math.max(0, (list && list.savedAt) || 0, ...picked.filter(Boolean).map(x => x.savedAt));
  if (from !== 'ui' && !errs.length && Date.parse(m.at) < seen) errs.push(`message ${m.id} is from before this list was saved: show the person the list and wait for their answer`);
  if (errs.length) return { errs };
  // what the menu has is switched on there, and off again when it is no longer chosen
  const cat = catalog(), old = (s.reference.effects || {}).picks || [], want = [...new Set(picked.filter(e => e.status !== 'missing' && e.studio_effect && !MIX(e.studio_effect) && !PLACED.has(e.studio_effect) && !/^(fontFace|learned):/.test(e.studio_effect)).map(e => e.studio_effect))], picks = [], notes = [];
  const on = r => { const [kind, id] = r.split(':'); return kind === 'bed' ? s.music.bed === id : (((s.picks[kind] || {}).allow) || []).includes(id); };
  for (const r of old.filter(x => !want.includes(x))) applyPatch(s, { picks: { [r]: 'clear' } }, cat);
  const mine = want.filter(r => !on(r) || old.includes(r)), why = Object.fromEntries(want.filter(r => !on(r)).map(r => [r, applyPatch(s, { picks: { [r]: 'allow' } }, cat).errs.join('; ')]));
  // looked at when all are in: some rule each other out, and only one caption style can be on
  for (const r of want) { if (!on(r)) notes.push(`${r} was chosen but is not on: ${why[r] || 'another choice rules it out'}`); else if (mine.includes(r)) picks.push(r); }
  // a font that was chosen goes to its title role: scripts and italics to the accent word, the rest to the key word
  let fonts;
  { const faces = R.fontFaces(), was = (s.reference.effects || {}).fonts || {}, now = {}, cur = { ...(s.fontRoles || {}) };
    for (const e of picked) { const id = /^fontFace:/.test(e.studio_effect || '') && e.status !== 'missing' ? e.studio_effect.slice(9) : null; if (id && faces[id]) now[/brush|script|italic/.test(faces[id].kind) ? 'accent' : 'hero'] = id; }
    for (const k of Object.keys(was)) if (cur[k] === was[k]) delete cur[k];
    if (Object.keys(was).length || Object.keys(now).length) s.fontRoles = { ...cur, ...now };
    fonts = now; }
  s.reference.effects = { fonts, for: sigOf(s), use: picked.map(({ savedAt, ...e }) => e), picks, notes, message: m ? m.id : null, at: Date.now(), off: !!(list && list.effects.some(e => e.studio_effect === 'titleBuild:cluster')) };
  return { errs, notes, log: [`effects from references: ${picked.map(e => e.id).join(', ') || 'none'}`] };
}
// another reference takes the lead (its pace and base look): the effects chosen from every reference stay on, as long as
// the list of the new lead was there when the person chose
export function carry(s) {
  const c = s.reference.effects, l = listOfUse(s); if (!c || !l || l.savedAt > c.at) return;
  const r = choose(s, { use: c.use.map(({ ref, id }) => ({ ref, id })) }, { from: 'ui' });
  if (!r.errs.length) Object.assign(s.reference.effects, { message: c.message, at: c.at });
}
// why a draft has to wait, or null
export function waiting(s) {
  if (!copiesStyle(s.reference) || chosen(s)) return null;
  return listOfUse(s)
    ? 'Waiting for the effects: the effects of this reference are listed, and you have not chosen which ones to use yet. Agent: choose them yourself with studio_plan_video, show the person the plan in plain words, and when they say yes call studio_plan_video again with message: <id of their chat message>.'
    : 'Waiting for the effects: this reference has not been gone through frame by frame yet, so its effects are not listed. Agent: follow skills/aigent-studio/EFFECT-INVENTORY.md, then show the person your plan. To go on without the reference, set it to Just my footage.';
}
// a saved effect sits on the words the agent put it on (studio_use_library_item); one that is on none is said
const notPlaced = (s, c) => { const want = c.use.filter(e => /^learned:/.test(e.studio_effect || '') || (PLACED.has(e.studio_effect) && e.studio_effect !== 'cutaway:phone-page')); if (!want.length) return []; let on = []; try { const E = WE.read(join(ROOT, 'jobs', s.job)) || {}; on = [...WE.KINDS.flatMap(k => E[k] || []).flatMap(e => ['learned:' + e.learned, 'graphic:' + e.graphic, ...(e.hero ? ['titleStyle:hero-word'] : []), ...[].concat(e.effect || [])]), 'titleDensity:' + E.density]; } catch {}
  return want.filter(e => !on.includes(e.studio_effect)).map(e => `Not on any word yet: ${e.description}`); };
// chosen effects the draft will not have, or has only in part
export const warnings = s => { const c = chosen(s); return c ? [...notPlaced(s, c), ...c.use.filter(e => e.status !== 'has').map(e => `${e.status === 'missing' ? 'Not in this draft' : 'Only partly in this draft'}: ${e.description} (${e.missing_detail})`), ...(c.notes || [])] : []; };
// kit/reel.cjs --title-mix, or null
export function titleMix(s) {
  const c = chosen(s); if (!c) return null;
  const on = [...new Set(c.use.filter(e => e.status !== 'missing').map(e => MIX(e.studio_effect)).filter(Boolean))], accent = (((s.reference || {}).extracted || {}).colors || []).find(x => x.role === 'accent');
  if (c.off && !on.includes('cluster')) on.push('no-cluster');
  return on.length ? on.map(x => (x === 'italic-over' && accent ? `${x}=${accent.hex}` : x)).join(',') : null;
}
