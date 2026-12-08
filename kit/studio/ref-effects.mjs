// The effects of a reference, listed by the chat agent after it looked at the frames (skills/aigent-studio/EFFECT-INVENTORY.md).
//   <teardown>/effects.json           the list of one reference, next to its Reel.md
//   <STUDIO_DIR>/effects-library.json the lists of every reference, so effects can be reused and mixed across references
// The person chooses in the chat (reference.effects); a draft that copies a reference waits for that (server.mjs).
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { basename, join, resolve } from 'path';
import { promisify } from 'util';
import { createRequire } from 'module';
import { applyPatch, catalog, copiesStyle, personSaid, stateDir, ROOT } from './core.mjs';
import { slugOf, get as bankGet } from './td-bank.mjs';
import { PY } from '../logo-fetch.mjs';
import * as MEM from './memory.mjs';
import { listOf, MORE } from './effect-list.mjs';
import { gated } from './editor-mode.mjs';
import { saidOf } from './pick-said.mjs';
const require = createRequire(import.meta.url), R = require('../rules.cjs'), SCN = require('../scenes.cjs'), WE = require('../word-edits.cjs'), USE = require('../effect-use.cjs'), RC = require('../read-cache.cjs'), run = promisify(execFile);

// what a transition can be, and the Studio transition that makes it
export const TX_TYPES = require('../ref-look.cjs').TX_TYPES;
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

// The timed observations already present in the teardown, even before an editor adds an inventory.
export function inventory(t) {
  const recipe = require('../reelmd.cjs').load(join(t.dir,'Reel.md'));
  const log = readJson(join(t.dir,'frames.json'));
  const transitions = (log?.events || []).filter(e => e.type === 'cut' || e.type === 'transition')
    .map(({t,from,to,looks}) => ({at:t,start:from ?? t,end:to ?? t,looks}));
  const observed = get(t)?.effects || [];
  return {ref:t.key,video:t.video,shots:recipe.shots,transitions,titles:recipe.titles,cards:recipe.cards,
    broll:recipe.broll,graphics:recipe.graphics,sounds:recipe.sfx,observed,
    note:'Times are in reference seconds. An empty list means the teardown has no observation for that category.'};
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
  const dur = await seconds(t), num = (v, d) => (Number.isFinite(+v) ? +v : d), end = Math.min(num(to, dur), dur), a = Math.max(0, num(from, 0)), f = Math.max(0.5, Math.min(120, num(fps, 5)));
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
// ---------- every frame ----------
// The agent looks at every frame of every reference, on every job: chunks of three sheets, each frame with its number and
// time, with what the frame log measured there (kit/frames_log.py, frames.json beside Reel.md). A chunk counts as read once
// the agent says what it saw in it (frames-read.json, by job). A draft waits for all of them (waiting below).
const SHEET = 60, CHUNK = SHEET * 3, OLD = 'Frame by frame reading needs Python with OpenCV. Read the frames with from, to and fps instead.';
const readFile = t => join(t.dir, 'frames-read.json'), jobKey = s => (s && s.job) || 'none';
export async function frameLog(t) {
  const f = join(t.dir, 'frames.json'), have = readJson(f); if (have && have.frames) return have;
  await seconds(t);
  try { await run(PY, [join(ROOT, 'kit', 'frames_log.py'), 'read', t.video, '--out', f], { maxBuffer: 1 << 24 }); RC.keep(t.dir, 'frames.json'); } catch { const all = readJson(readFile(t), {}); atomic(readFile(t), { ...all, cannot: OLD }); throw bad(OLD); }
  return readJson(f);
}
// what is left to read for this job: { frames, read, left } with frame numbers, or null when there is nothing to read
export function coverage(t, job) {
  if (!t.video || !existsSync(t.video)) return null;
  // a folder copied from another job's reading of the same reel (kit/read-cache.cjs) brings that job's frame by frame read along: it counts here too
  const all = readJson(readFile(t), {}), n = (readJson(join(t.dir, 'frames.json')) || {}).frames || 0, cov = v => v.read.reduce((k, [x, y]) => k + y - x + 1, 0), done = Object.values(all).filter(v => v && Array.isArray(v.read)).sort((p, q) => cov(q) - cov(p))[0];
  const mine = all[job] || (done ? { read: done.read, notes: done.notes || [] } : { read: [] }); if (all.cannot && !n) return null;
  const read = mine.read.slice().sort((a, b) => a[0] - b[0]), left = []; let at = 0;
  for (const [a, b] of read) { if (a > at) left.push([at, a - 1]); at = Math.max(at, b + 1); }
  if (at < n || !n) left.push([at, Math.max(at, n - 1)]);
  return { frames: n, read, left, notes: mine.notes || [], open: mine.open || null };
}
const says = e => `${e.t.toFixed(2)}s ${e.type}${e.looks ? ` (looks like ${e.looks.join(' or ')})` : ''}${e.place ? `: ${e.size} ${e.color} text ${e.place}, until ${e.until}s` : ''}${e.by ? ` by ${Math.round(e.by * 100)} percent, to ${e.to}s` : ''}`;
// the next chunk nobody has read in this job, or the stretch from, to (seconds). saw: what the last one showed, in the agent's own words
export async function everyFrame(t, job, { saw, from, to } = {}) {
  const log = await frameLog(t), all = readJson(readFile(t), {}), mine = all[job] || (all[job] = { read: [], notes: [] }), keep = () => { atomic(readFile(t), all); RC.keep(t.dir, 'frames-read.json'); };
  if (mine.open && saw) { if (String(saw).trim().length < 15) throw bad('Say what those frames showed: the text, how it came on, the cuts and any effect.'); mine.read.push(mine.open); mine.notes.push({ frames: mine.open, saw: String(saw).trim().slice(0, 600) }); mine.open = null; keep(); }
  const c = coverage(t, job), total = { frames: log.frames, read: c.read.reduce((n, [a, b]) => n + b - a + 1, 0) };
  const f = x => Math.max(0, Math.min(log.frames - 1, Math.round(x * log.fps))), a0 = Number.isFinite(from) ? f(from) : null; if (a0 != null && !(a0 < (Number.isFinite(to) ? f(to) : Infinity))) throw bad(`Those times are outside this reference (it is ${log.seconds} s long).`);
  const next = a0 != null ? [a0, Math.min(a0 + CHUNK - 1, Number.isFinite(to) ? f(to) : log.frames - 1)] : mine.open || (c.left.length ? [c.left[0][0], Math.min(c.left[0][1], c.left[0][0] + CHUNK - 1)] : null);
  if (!next) return { ref: t.key, done: true, ...total, notes: mine.notes };
  const again = !!mine.open && a0 == null; mine.open = next; keep();
  const dir = join(t.dir, 'effect-frames'), sheets = []; mkdirSync(dir, { recursive: true });
  for (let a = next[0]; a <= next[1]; a += SHEET) {
    const b = Math.min(next[1], a + SHEET - 1), file = join(dir, `every-${String(a).padStart(6, '0')}-${b}.jpg`);
    if (!existsSync(file)) { try { await run(PY, [join(ROOT, 'kit', 'frames_log.py'), 'sheet', t.video, file, '--frames', `${a}-${b}`]); } catch { throw bad(OLD); } }
    sheets.push({ file, frames: [a, b], from: +(a / log.fps).toFixed(2), to: +(b / log.fps).toFixed(2) });
  }
  return { ref: t.key, ...total, sheets, ...(a0 != null && next[1] < (Number.isFinite(to) ? f(to) : log.frames - 1) ? { from: +((next[1] + 1) / log.fps).toFixed(3) } : {}), measured: log.events.filter(e => e.f >= next[0] && e.f <= next[1] && e.type !== 'word off').map(says), next: `${again ? 'You have not said what these frames showed yet. ' : ''}Read every sheet, then call again with saw: what these frames show (the text and how it comes on, the cuts, any effect).` };
}
// the log itself, for a stretch: the events, or every frame with its numbers
export async function timeline(t, { from = 0, to = Infinity, frames: each = false } = {}) {
  const L = await frameLog(t), a = Math.max(0, +from || 0), b = Math.min(L.seconds, Number.isFinite(+to) ? +to : L.seconds), ev = L.events.filter(e => e.t >= a && e.t <= b); if (a >= b) throw bad(`Those times are outside this reference (it is ${L.seconds} s long).`);
  const f0 = Math.round(a * L.fps), f1 = Math.min(L.frames - 1, Math.round(b * L.fps)), P = L.per;
  return { ref: t.key, seconds: L.seconds, fps: L.fps, frames: L.frames, events: ev.slice(0, 400), ...(ev.length > 400 ? { more: ev[400].t } : {}),
    ...(each ? { each: Array.from({ length: Math.min(150, f1 - f0 + 1) }, (_, k) => { const i = f0 + k; return { f: i, t: +(i / L.fps).toFixed(3), changed: P.diff[i], light: P.light[i], zoom: P.zoom[i] / 1000, move: [P.dx[i] / 1000, P.dy[i] / 1000], face: P.face[i] || null, text: L.texts.filter(x => x.f0 <= i && x.f1 >= i).map(({ box, color, size, place }) => ({ box, color, size, place })) }; }), ...(f1 - f0 >= 150 ? { next: +((f0 + 150) / L.fps).toFixed(3) } : {}) } : {}) };
}
// what the log saw and the list does not have: the agent looks at those frames again
const missed = (t, effects) => { const L = readJson(join(t.dir, 'frames.json')); if (!L) return []; const hit = (e, kinds) => effects.some(x => (!kinds || kinds.includes(x.kind)) && x.times.some(q => e.t >= q.start - 0.35 && e.t <= q.end + 0.35));
  return L.events.filter(e => (e.type === 'transition' ? !hit(e, ['transition']) : ['shake', 'flash'].includes(e.type) ? !hit(e) : e.type === 'word on' && e.size === 'big' && !hit(e, ['text', 'kinetic']))).slice(0, 40).map(says); };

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
  await seconds(t); let d; const log = readJson(join(t.dir, 'frames.json')); // the frame log has them, with the titles that only looked like cuts left out
  if (log) d = { cuts: log.events.filter(e => e.type === 'cut' || e.type === 'transition').map(e => ({ t: e.t, from: e.from ?? e.t, to: e.to ?? e.t, likely: e.looks || ['hard cut', 'match cut'] })) };
  else try { d = JSON.parse((await run(PY, [join(ROOT, 'kit', 'tx_hints.py'), t.video], { maxBuffer: 1 << 24 })).stdout); } catch { throw bad('The cuts could not be measured: this needs Python with OpenCV. Find them in the frames instead.'); }
  const sp = speech(t);
  return { ref: t.key, cuts: d.cuts.map(c => ({ ...c, ...landsOn(c.t, sp), studio: TX_TYPES[c.likely[0]] || null, look: [c.from - 0.1, c.to + 0.35].map(x => +Math.max(0, x).toFixed(2)) })), words: sp.words.length ? undefined : 'No transcript of this reference, so a cut can only be matched to the beat.',
    note: 'Measured from small frames. Read the frames of each "look" stretch at 24 a second and log what you see.' };
}
export { refsOf as references }; // all in use; their title fonts are matched in kit/studio/font-match.mjs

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
  ['titleBuild:ring', 'one to three big rings of heavy words that turn round the head, under the person, and grow out past the camera at the end'],
  ['titleBuild:card', 'a full card in the accent color with tall words that stretch in, then the card snaps down to a strip on black with the next words on it'],
  ['titleDensity:dense', 'words on screen all the time: wherever somebody talks and nothing is written, what they say piles up round them'],
  ...Object.values(SCN.BUILT).map(x => ['graphic:' + x.id, x.what]),
  ['cutaway:phone-page', 'a web page or app as a page card: the top of the page with its name and its picture, or its name in the look of the reel, full frame or in the top half'],
  ['titleBuild:cluster', 'word clusters: the words come in one by one as they are said, each in its own spot around the head and shoulders'],
  ['titleBuild:word', 'a title of one to three lines that builds word by word as it is said'],
  ['titleBuild:letter', 'a title that builds letter by letter'],
  ['titleBuild:built-list', 'a built list: each spoken item joins under the last in the same ink and the rows stay up together'],
  ['titleBuild:line', 'a title that builds a line at a time'],
];
// what the agent built in earlier videos and saved (kit/studio/memory.mjs)
const learned = () => MEM.learned().map(e => ({ id: MEM.id(e), what: `${e.title}: ${e.what}`, learned: { type: e.type, from: e.from ? [e.from.title || e.from.ref, e.from.t != null ? `at ${e.from.t} s` : null].filter(Boolean).join(' ') || null : null }, use: e.use }));
export const effectCatalog = kind => [...learned().filter(x => !kind || kind === 'learned' || x.learned.type === kind).map(({ use, ...x }) => x), ...OWN.map(([id, what]) => ({ id, what })), ...Object.entries(R.fontFaces()).map(([id, f]) => ({ id: 'fontFace:' + id, what: `${f.family} (${f.kind}), for one title role (fontRoles)` })), ...Object.values(catalog().items).filter(i => !OWN.some(([id]) => id === i.ref)).map(i => ({ id: i.ref, what: i.label }))].filter(x => !kind || x.learned || x.id.startsWith(kind + ':'));
// the catalog with how to use each: all of it names the moments only (it is long); a kind, a moment or ids bring the whole "use" block
export function guide({ kind, moment, ids, guidance = false } = {}) {
  const mine = Object.fromEntries(learned().map(x => [x.id, x.use])), useOf = id => mine[id] || USE.useOf(id), full = !!(guidance || kind || moment || ids);
  const spoken = Object.values(require('../spoken-fx.json').effects).map(e => ({ id: 'spoken:' + e.id, what: e.does }));
  const out = [...effectCatalog(kind === 'spoken' ? undefined : kind), ...spoken].filter(x => (kind !== 'spoken' || x.id.startsWith('spoken:')) && (!kind || kind === 'spoken' || !x.id.startsWith('spoken:')) && (!ids || ids.includes(x.id)))
    .map(x => { const u = useOf(x.id); return { ...x, ...(u ? (full ? { use: u } : { moments: u.moments.join(', ') }) : {}) }; }).filter(x => !moment || ((x.use || {}).moments || []).includes(moment));
  return !guidance && full && out.length > 90 ? out.map(x => (x.use ? { ...x, use: { moments: x.use.moments, when: x.use.when } } : x)) : out; // an answer has room for about 90 whole blocks: narrow it down for the rest
}
// these sit on the words (or the clip) they are for, so choosing one switches nothing on in the menu: the agent places it
const PLACED = new Set(['titleStyle:hero-word', 'titleBuild:ring', 'titleBuild:card', 'titleDensity:dense', 'cutaway:phone-page', ...Object.keys(SCN.BUILT).map(x => 'graphic:' + x)]);
const MIX = id => (PLACED.has(id) ? null : /^titleStyle:/.test(id || '') ? id.slice(11) : /^titleShadow:/.test(id || '') ? 'shadow-' + id.slice(12) : id === 'titleLayer:behind' ? 'behind' : /^titleBuild:/.test(id || '') && R.TITLE_BUILDS.includes(id.slice(11)) ? id.slice(11) : null);

// A global title control holds one value. Borrowed alternatives go on individual titles.
function mixedMoves(effects) {
  const ids = [...new Set(effects.filter(e => e.status !== 'missing').map(e => e.studio_effect))];
  return ['titleExit:', 'titleEffect:'].flatMap(prefix => {
    const moves = ids.filter(id => id?.startsWith(prefix));
    return moves.length > 1 ? moves : [];
  });
}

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
export function get(t) { const f = readJson(join(t.dir, 'effects.json')); return library()[t.key] || (f && (f.ref === t.key || existsSync(join(t.dir, '.read-from'))) ? f : null); } // a reading copied from another job's (kit/read-cache.cjs) has that job's list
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
  atomic(join(t.dir, 'effects.json'), doc); RC.keep(t.dir, 'effects.json');
  mkdirSync(stateDir(), { recursive: true }); atomic(libFile(), { ...library(), [t.key]: doc });
  return { ...doc, missed: missed(t, doc.effects) };
}

// ---------- the person's choice ----------
const sigOf = s => { const u = inUse(s); return u ? keyOf(u) : 'none'; };
// the choice that holds now: an answer is about the reference in use, like the colors
export const chosen = s => { const c = ((s && s.reference) || {}).effects; return c && c.for === sigOf(s) ? c : null; };
// the kinds of cuts they picked, from all their references, as often as each is there. Null while nothing was picked. One that is drawn as a graphic is no cut
export const pickedCuts = s => { const cuts = chosen(s)?.use.filter(e => e.kind === 'transition' && /^transition:/.test(e.studio_effect || '')); return cuts?.length ? ['hard cut', ...cuts.flatMap(e => e.times.map(() => e.type))] : null; };
const listOfUse = s => { const u = inUse(s); return u ? get({ key: keyOf(u), dir: resolve(ROOT, u.out) }) : null; };
// { use: [{ ref, id }] (an empty list for none of them), message }. Returns { errs, log, notes }
export function choose(s, p, { from, message } = {}) {
  const use = p && p.use, lib = library(), errs = [], list = listOfUse(s);
  if (!Array.isArray(use)) return { errs: ['reference.effects: { use: [{ ref, id }] }, or use: [] for none'] };
  if (gated() && copiesStyle(s.reference) && !list) return { errs: ['reference.effects: go through this reference first and save its effects with studio_save_effect_inventory'] };
  const m = (s.chat || []).find(x => x.id === +message && x.role === 'user' && x.from === 'ui');
  if (gated() && from !== 'ui' && !m) return { errs: ["reference.effects needs message: the id of the person's chat message that says which effects to use"] };
  const picked = use.map(u => {
    let k = u && u.ref; if (k != null && !lib[k]) { try { k = target(s, k).key; } catch {} }
    const L = lib[k], e = L && L.effects.find(x => x.id === u.id);
    if (!e) errs.push(`reference.effects: no effect ${u && u.id} in the list of reference ${u && u.ref}`); return e && { ...e, savedAt: L.savedAt };
  });
  const seen = Math.max(0, (list && list.savedAt) || 0, ...picked.filter(Boolean).map(x => x.savedAt));
  if (gated() && from !== 'ui' && !errs.length && Date.parse(m.at) < seen) errs.push(`message ${m.id} is from before this list was saved: show the person the list and wait for their answer`);
  if (errs.length) return { errs };
  // what the menu has is switched on there, and off again when it is no longer chosen
  // a caption style borrowed from a reel is the one its frames show: small plain lines stay plain captions (kit/caption-look.cjs borrowed; lap5e)
  const shown = e => { const m = /^captionStyle:(.+)$/.exec(e.studio_effect); if (!m) return e.studio_effect; let dir = null; try { dir = target(s, e.ref).dir; } catch { /* no breakdown here: as it was saved */ } return 'captionStyle:' + require('../caption-look.cjs').borrowed(dir, m[1]); };
  const mixed = mixedMoves(picked);
  const cat = catalog(), old = (s.reference.effects || {}).picks || [], want = [...new Set(picked.filter(e => e.status !== 'missing' && e.studio_effect && !mixed.includes(e.studio_effect) && !MIX(e.studio_effect) && !PLACED.has(e.studio_effect) && !/^(fontFace|learned):/.test(e.studio_effect)).map(shown))], picks = [], notes = [];
  const on = r => { const [kind, id] = r.split(':'); return kind === 'bed' ? s.music.bed === id : (((s.picks[kind] || {}).allow) || []).includes(id); };
  // one they switched off stays off: a yes to a plan, or another reference taking the lead, never switches it on again (lap5d); allowing it brings it back
  const off = r => { const [kind, id] = r.split(':'); return kind !== 'bed' && (((s.picks[kind] || {}).deny) || []).includes(id); };
  for (const r of want.filter(off)) { notes.push(`${r} is switched off by you, so it stays off`); want.splice(want.indexOf(r), 1); }
  for (const r of old.filter(x => !want.includes(x) && !off(x))) applyPatch(s, { picks: { [r]: 'clear' } }, cat);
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
  // an answer to the list that was posted (the page is the person)
  const q = s.reference.effectAsk; if (from === 'ui' || (m && q && q.for === pickFor(s) && Date.parse(m.at) >= q.at)) s.reference.effectPick = { for: pickFor(s), at: Date.now(), message: m ? m.id : null, all: false, use: picked.map(({ ref, id }) => ({ ref, id })) };
  return { errs, notes, log: [`effects from references: ${picked.map(e => e.id).join(', ') || 'none'}`] };
}
// another reference takes the lead (its pace and base look): the effects chosen from every reference stay on, as long as
// the list of the new lead was there when the person chose
export function carry(s) {
  const c = s.reference.effects, l = listOfUse(s); if (!c || !l || l.savedAt > c.at) return;
  const was = s.reference.effectPick, r = choose(s, { use: c.use.map(({ ref, id }) => ({ ref, id })) }, { from: 'ui' }); s.reference.effectPick = was; // what they answered stays what they answered
  if (!r.errs.length) Object.assign(s.reference.effects, { message: c.message, at: c.at });
}
// every reference of this video that is broken down: the lead and the others in the list
export const refsOf = s => { const r = s.reference || {}, q = (r.queue || []).filter(x => x.out && x.status === 'ready' && !x.alone), u = inUse(s), list = u && !q.some(x => x.out === u.out) ? [u, ...q] : q; return list.map(x => ({ key: keyOf(x), dir: resolve(ROOT, x.out), video: x.file ? resolve(ROOT, x.file) : null, title: x.title || basename(x.file || x.out) })).filter(t => existsSync(join(t.dir, 'Reel.md'))); };
// ---------- the effect pick ----------
// What each reference does, shown to the person before anything is planned, and their answer: "all you can do", or a list. Studio writes the
// list and posts it in the chat, so it cannot be skipped. An answer counts for the references and lists it was given for.
const pickFor = s => refsOf(s).map(t => { const L = get(t); return `${t.key}:${L ? L.effects.map(e => e.id).join() : ''}`; }).join('|');
export const pickOf = s => { const p = ((s && s.reference) || {}).effectPick; return p && p.for === pickFor(s) ? p : null; };
// { text, items: [{ n, ref, id, status }], more: [texts] }: a long list is the 8 the reels do most, in groups, and more of it each time they say "more" (kit/studio/effect-list.mjs)
export function pickList(s) {
  return listOf(refsOf(s).map(t => { const L = get(t); if (!L) throw bad(`the effects of ${t.title} are not listed yet: go through it frame by frame first (skills/aigent-studio/EFFECT-INVENTORY.md)`); return { key: t.key, title: t.title, effects: L.effects }; }));
}
// the list was posted: an answer has to come after it
export function asked(s) { const L = pickList(s); s.reference.effectAsk = { for: pickFor(s), at: Date.now(), items: L.items, parts: L.more.length }; return L; }
// the next part of a long list: its text, or null when all of it is in the chat (a list from before there were parts was shown whole).
// A list that would be numbered another way now (an effect was timed again) is not the one they saw: it is asked again
export function more(s) {
  const q = s.reference.effectAsk, again = () => bad('show them the list first: call studio_effect_pick with nothing', 409); if (!q || q.for !== pickFor(s)) throw again();
  const k = q.shown || 0; if (k >= (q.parts || 0)) return null; const L = pickList(s); if (L.items.some((x, i) => x.ref !== q.items[i].ref || x.id !== q.items[i].id)) throw again();
  q.shown = k + 1; return L.more[k];
}
// they wrote "more" under the list and nothing else: Studio shows the next part itself, at once, and that is the answer to their message.
// With nothing more to show, or after they picked, the message is the agent's
export function saidMore(s) {
  const m = s.chat[s.chat.length - 1], q = (s.reference || {}).effectAsk; if (!m || m.role !== 'user' || !MORE.test(m.text) || !q || pickOf(s)) return;
  let t; try { t = more(s); } catch { return; } // another list than the one they were shown: the agent asks again
  if (!t) return; applyPatch(s, { reply: t, from: 'assistant' }); if (m.to === 'agent') Object.assign(m, { status: 'answered', answeredAt: new Date().toISOString() });
}
// use: 'all', 'none', or the numbers they said
export function answer(s, { use, message }) {
  const q = s.reference.effectAsk; if (!q || q.for !== pickFor(s)) throw bad('show them the list first: call studio_effect_pick with nothing', 409);
  const m = personSaid(s, message, q.at, 'the list of effects'), all = use === 'all', nums = all || use === 'none' ? [] : [].concat(use).map(Number), miss = nums.filter(k => !q.items.some(x => x.n === k));
  if (!all && use !== 'none' && (!nums.length || nums.some(k => !(k > 0)))) throw bad('use: "all", "none", or the numbers they said'); if (miss.length) throw bad(`no number ${miss.join(', ')} on the list (1 to ${q.items.length})`);
  const mine = q.items.filter(x => (all ? x.status !== 'missing' : nums.includes(x.n))), r = choose(s, { use: mine.map(({ ref, id }) => ({ ref, id })) }, { from: 'agent', message: m.id }); if (r.errs.length) throw bad(r.errs.join('; '));
  // what they said after a number goes with that pick: "1 but only 2 or 3 words at a time" (kit/studio/pick-said.mjs; lap5e)
  const said = saidOf(m.text, nums); for (const e of s.reference.effects.use || []) { const x = mine.find(y => y.id === e.id && (!e.ref || y.ref === e.ref)); if (x && said[x.n]) Object.assign(e, said[x.n]); }
  s.reference.effectPick = { for: q.for, at: Date.now(), message: m.id, all, use: mine.map(({ ref, id }) => ({ ref, id })) }; return { ...r, picked: s.reference.effectPick };
}

// why a draft, or a plan, has to wait, or null
export function waiting(s) {
  if (!copiesStyle(s.reference)) return null;
  for (const t of refsOf(s)) { const c = coverage(t, jobKey(s)), n = c && c.left.length ? c.read.reduce((k, [a, b]) => k + b - a + 1, 0) : null;
    if (n != null) return `Waiting for the frames: ${c.frames ? `${n} of ${c.frames} frames` : 'none of the frames'} of the reference ${t.title} have been looked at in this video. Agent: go on with studio_reference_frames ref: "${t.key}", every: true until it says done. To go on without the reference, set it to Just my footage.`; }
  const none = refsOf(s).find(t => !get(t)); if (none || !listOfUse(s)) return `Waiting for the effects: ${none ? none.title : 'this reference'} has not been gone through frame by frame yet, so its effects are not listed. Agent: follow skills/aigent-studio/EFFECT-INVENTORY.md, then ask the person which to use. To go on without the reference, set it to Just my footage.`;
  return pickOf(s) ? null : 'Waiting for your pick: you have not said which effects of your references you want. Agent: call studio_effect_pick. It posts the list of every reference in the chat. Wait for the answer ("all you can do", or some of them), then call it again with use and the id of their message. Plan after that.';
}
// a saved effect sits on the words the agent put it on (studio_use_library_item); one that is on none is said
const unplaced = (s, c) => { const want = c.use.filter(e => /^learned:/.test(e.studio_effect || '') || (PLACED.has(e.studio_effect) && e.studio_effect !== 'cutaway:phone-page')); if (!want.length) return []; let on = []; try { const E = WE.read(join(ROOT, 'jobs', s.job)) || {}; on = [...WE.KINDS.flatMap(k => E[k] || []).flatMap(e => ['learned:' + e.learned, 'graphic:' + e.graphic, ...(e.hero ? ['titleStyle:hero-word'] : []), ...[].concat(e.effect || [])]), 'titleDensity:' + E.density]; } catch {}
  return want.filter(e => !on.includes(e.studio_effect)); };
const notPlaced = (s, c) => unplaced(s, c).map(e => `Not on any word yet: ${e.description}`);
// the ones a draft does not have at all, for the person: [{ ref, id, description }]
export const leftOut = s => { const c = chosen(s); return c ? [...unplaced(s, c), ...c.use.filter(e => e.status === 'missing')] : []; };
// chosen effects the draft will not have, or has only in part
export const warnings = s => { const c = chosen(s); return c ? [...notPlaced(s, c), ...c.use.filter(e => e.status !== 'has').map(e => `${e.status === 'missing' ? 'Not in this draft' : 'Only partly in this draft'}: ${e.description} (${e.missing_detail})`), ...(c.notes || [])] : []; };
// kit/reel.cjs --title-mix, or null
export function titleMix(s) {
  const c = chosen(s); if (!c) return null;
  const on = [...new Set(c.use.filter(e => e.status !== 'missing').map(e => MIX(e.studio_effect)).filter(Boolean))]; // the colours come from the look (kit/ref-look.cjs), which knows the ones left out
  const mixed = mixedMoves(c.use);
  for (const ref of new Set(c.use.filter(e => mixed.includes(e.studio_effect)).map(e => e.ref))) {
    const effects = c.use.filter(e => e.ref === ref);
    let seconds;
    try { seconds = hints(target(s, ref)).seconds; } catch { /* older saved inventory */ }
    seconds ||= Math.max(1, ...effects.flatMap(e => e.times.map(t => t.end)));
    for (const e of effects.filter(e => mixed.includes(e.studio_effect))) {
      const [kind, id] = e.studio_effect.split(':'), pick = s.picks?.[kind];
      if (pick?.allow?.length || pick?.deny?.includes(id)) continue;
      for (const t of e.times) on.push(e.studio_effect + '@' + Math.min(1, t.start / seconds).toFixed(4));
    }
  }
  if (on.includes('behind')) {
    const shares = c.use.filter(e => e.studio_effect === 'titleLayer:behind' && e.status !== 'missing').flatMap(e => {
      let titles;
      try { titles = hints(target(s, e.ref)).titles; } catch { return []; }
      if (!titles.length) return [];
      const behind = titles.filter(t => e.times.some(w => w.start < t.end && t.start < w.end)).length;
      return [behind / titles.length];
    });
    if (shares.length) on[on.indexOf('behind')] = 'behind=' + Math.max(...shares);
  }
  if (c.off && !on.includes('cluster')) on.push('no-cluster');
  return on.length ? on.join(',') : null;
}
