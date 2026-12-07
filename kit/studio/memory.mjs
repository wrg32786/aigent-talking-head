// What Studio remembers for you, kept between videos and restarts: STUDIO_DIR/memory (jobs/.studio/memory), never inside
// a video's folder. The chat agent reads INDEX.md at the start of every video and loads only what fits.
//   INDEX.md                 one line per entry, the built-in effect skills (kit/effect-skills.mjs) and the editing skills from books
//                            (video-ai-skills/, found by kit/video-skills.cjs)
//   lessons/<name>/          a point learned from a render or from what you said; the same point again only counts up
//   styles/<name>/           a style you said to keep (kit/studio/style-memory.mjs)
//   references/<name>/       how a reference looks: words on screen, effects, colors, pace, a contact sheet (ref-memory.mjs)
//   effects/<name>/          what the agent built and saved, with its parameters, its "use" block and a small picture
// Each entry is entry.json plus small text and pictures. Video is never kept. An entry is made in a temp folder, checked,
// then moved into place, so a stop half way leaves the old one.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { execFile, spawnSync } from 'child_process';
import { promisify } from 'util';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { builtIn } from '../effect-skills.mjs';

const require = createRequire(import.meta.url);
const USE = require('../effect-use.cjs'), VS = require('../video-skills.cjs'), WE = require('../word-edits.cjs'), SCN = require('../scenes.cjs'), ME = require('../motion/engine.cjs');
const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const dir = () => join(resolve(process.env.STUDIO_DIR || join(ROOT, 'jobs', '.studio')), 'memory');
export const KINDS = ['lessons', 'styles', 'references', 'effects'];
const LABEL = { lessons: 'Lessons', styles: 'Styles', references: 'References', effects: 'Effects built before' };
// frames: 360 px wide, at most 6 an entry; a contact sheet is one more picture. An entry over the size needs the person's yes
export const CAPS = { frames: 6, frameW: 360, entry: 1.5e6, total: 150e6 };
const OK_FILE = /^[a-z0-9][a-z0-9._-]{0,60}\.(json|md|txt|jpg)$/i, OK_NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const bad = (m, code = 400, o) => Object.assign(new Error(m), { code }, o);
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
export const slug = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '');
const plain = (t, n) => String(t || '').replace(/\u2014/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
const tagsOf = t => [...new Set((Array.isArray(t) ? t : String(t || '').split(',')).map(x => slug(x)).filter(Boolean))].slice(0, 12);
const at = (kind, name) => { if (!KINDS.includes(kind)) throw bad(`kind: ${KINDS.join(', ')}`); if (!OK_NAME.test(String(name || ''))) throw bad('name: small letters, numbers and dashes'); return join(dir(), kind, name); };
const filesIn = d => { try { return readdirSync(d).filter(f => OK_FILE.test(f)).sort(); } catch { return []; } };
const bytesOf = d => filesIn(d).reduce((a, f) => a + statSync(join(d, f)).size, 0);

// ---------- the store ----------
export function list(kind) {
  return (kind ? [kind] : KINDS).flatMap(k => { let n = []; try { n = readdirSync(join(dir(), k)).filter(x => OK_NAME.test(x)); } catch {}
    return n.map(x => readJson(join(dir(), k, x, 'entry.json'))).filter(Boolean).map(e => ({ ...e, kind: k })); }).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}
export function get(kind, name) { const d = at(kind, name), e = readJson(join(d, 'entry.json')); return e && { ...e, kind, files: filesIn(d).filter(f => f !== 'entry.json').map(f => join(d, f)) }; }
export const total = () => KINDS.reduce((a, k) => { try { return a + readdirSync(join(dir(), k)).reduce((b, n) => b + bytesOf(join(dir(), k, n)), 0); } catch { return a; } }, 0);
// files: { 'name.jpg': Buffer or text, or null to take one out }. big: the person said yes to one over the size. auto: Studio
// keeps it by itself with no one to ask, so one entry may be over the size, but the total holds: the oldest references go to make room
export function put(kind, name, entry, files = {}, { big = false, auto = false } = {}) {
  const d = at(kind, name), now = new Date().toISOString(), old = readJson(join(d, 'entry.json')), tmp = join(dir(), `.new-${process.pid}-${kind}-${name}`), gone = tmp.replace('.new-', '.old-');
  const e = { ...entry, name, title: plain(entry.title || name.replace(/-/g, ' '), 300), when: plain(entry.when, 200) || 'any video', tags: tagsOf(entry.tags), made: (old && old.made) || now, updated: now }; delete e.kind; delete e.files;
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  try {
    if (old) cpSync(d, tmp, { recursive: true });
    for (const [f, v] of Object.entries(files)) { if (!OK_FILE.test(f) || f === 'entry.json') throw bad(`${f}: only small text and jpg files are kept, never video`); if (v === null) rmSync(join(tmp, f), { force: true }); else writeFileSync(join(tmp, f), v); }
    writeFileSync(join(tmp, 'entry.json'), JSON.stringify(e, null, 1) + '\n');
    const pics = filesIn(tmp).filter(f => /\.jpg$/i.test(f) && !/^sheet/.test(f)).length, size = bytesOf(tmp), mb = x => (x / 1e6).toFixed(1) + ' MB'; let all = total() - (old ? bytesOf(d) : 0) + size;
    if (pics > CAPS.frames) throw bad(`at most ${CAPS.frames} small pictures an entry (this has ${pics})`);
    if (auto && all > CAPS.total) all -= makeRoom(all - CAPS.total, d);
    if (auto && all > CAPS.total) throw bad(`The memory would be ${mb(all)} even without the references Studio kept by itself, and it is kept up to ${mb(CAPS.total)}. The person can delete what they no longer need on the Memory page.`, 413);
    if (!big && !auto && (size > CAPS.entry || all > CAPS.total)) throw bad(`${size > CAPS.entry ? `This is ${mb(size)}, and an entry is kept up to ${mb(CAPS.entry)}` : `The memory would be ${mb(all)}, and it is kept up to ${mb(CAPS.total)}`}. Ask the person if it may be saved anyway, then send it again with bigOk: the id of their chat message. Or make it smaller.`, 413, { ask: true });
    mkdirSync(dirname(d), { recursive: true }); if (old || existsSync(d)) renameSync(d, gone);
    renameSync(tmp, d);
  } finally { if (!existsSync(d) && existsSync(gone)) renameSync(gone, d); for (const x of [tmp, gone]) rmSync(x, { recursive: true, force: true }); }
  writeIndex(); return get(kind, name);
}
// the oldest references (Studio keeps one of each reel it reads, and makes it again when the reel is read again) go until
// `over` bytes are free; none go when they cannot free that much, and never `keep` or what the person kept. Returns the bytes freed
function makeRoom(over, keep) {
  const old = list('references').reverse().map(e => at('references', e.name)).filter(x => x !== keep).map(x => [x, bytesOf(x)]);
  if (old.reduce((a, [, n]) => a + n, 0) < over) return 0;
  let freed = 0; for (const [x, n] of old) { if (freed >= over) break; rmSync(x, { recursive: true, force: true }); freed += n; }
  return freed;
}
export function remove(kind, name) { const d = at(kind, name); if (!existsSync(d)) return false; rmSync(d, { recursive: true, force: true }); writeIndex(); return true; }
// what the person changes on the memory page: the words of an entry, never its files
export function edit(kind, name, p) {
  const e = get(kind, name); if (!e) throw bad(`nothing called ${name} in ${kind}`, 404);
  const n = { ...e }; for (const k of ['title', 'when', 'tags', 'what', 'use']) if (p[k] !== undefined) n[k] = p[k];
  if (kind === 'effects') { const errs = USE.useErrs(n.use); if (errs.length) throw bad(errs.join('; ')); }
  return put(kind, name, n, {}, { big: true });
}
const free = (kind, base) => { const b = base || 'entry'; for (let i = 1; ; i++) { const n = i === 1 ? b : `${b.slice(0, 44)}-${i}`; if (!existsSync(at(kind, n))) return n; } };
// a small jpg of a picture or a moment of a video, or null with no ffmpeg
export function frame(file, t = 0, w = CAPS.frameW) {
  if (!file || !existsSync(file)) return null;
  const r = spawnSync('ffmpeg', ['-v', 'error', ...(t ? ['-ss', String(t)] : []), '-i', file, '-frames:v', '1', '-vf', `scale='min(${w},iw)':-2`, '-q:v', '5', '-f', 'mjpeg', '-'], { maxBuffer: 1 << 26 });
  return r.status === 0 && r.stdout.length ? r.stdout : null;
}

// ---------- the index and the search ----------
const lineOf = e => `- ${e.name} (${e.kind.slice(0, -1)}, when: ${e.when}): ${e.title}${(e.tags || []).length ? ` [${e.tags.join(', ')}]` : ''}${e.count > 1 ? ` seen ${e.count} times` : ''}`;
export function indexText() {
  const all = list();
  return ['# What Studio remembers', '', 'One line per entry. Load only what fits this video: studio_memory_get with a name, a kind or tags.', '',
    ...KINDS.flatMap(k => [`## ${LABEL[k]}`, '', ...(all.some(e => e.kind === k) ? all.filter(e => e.kind === k).map(lineOf) : ['Nothing yet.']), '']),
    '## Built in', '', ...builtIn().map(x => `- ${x.name} (built-in effect, when: ${x.moments.join(', ')}): ${x.what}`), '',
    '## Editing skills from books', '', ...VS.list().map(x => `- ${x.name} (video AI skill, Read ${[x.file, ...x.files].join(', ')}): ${x.description}`), ''].join('\n');
}
function writeIndex() { mkdirSync(dir(), { recursive: true }); const f = join(dir(), 'INDEX.md'); writeFileSync(f + '.tmp', indexText()); renameSync(f + '.tmp', f); }
// a stop between the two moves of put() left the old entry aside: it goes back
function heal() { let l = []; try { l = readdirSync(dir()); } catch {} for (const f of l) { const m = /^\.old-\d+-([a-z]+)-(.+)$/.exec(f); if (m && KINDS.includes(m[1]) && !existsSync(join(dir(), m[1], m[2]))) renameSync(join(dir(), f), join(dir(), m[1], m[2])); } }
export function index() { heal(); if (!existsSync(join(dir(), 'INDEX.md'))) writeIndex(); return { file: join(dir(), 'INDEX.md'), text: indexText() }; }
export function find({ name, kind, tags, q } = {}) {
  const want = tagsOf(tags), w = wordsOf(q || '');
  const hit = list(kind).filter(e => (!name || e.name === name) && (!want.length || want.some(t => e.tags.includes(t))) && (!w.size || [...w].some(x => wordsOf(`${e.name} ${e.title} ${e.when} ${e.what || ''} ${e.tags.join(' ')}`).has(x))));
  return hit.slice(0, 12).map(e => get(e.kind, e.name));
}

// ---------- lessons ----------
const STOP = new Set('the a an and or but so of to in on at for with by from is are was were be been it its this that these those i you we they he she my your our their not dont never always more than then there here when what which who how all any some just very too also will would should can could must make made keep least last first one'.split(' '));
const wordsOf = t => new Set(String(t).toLowerCase().replace(/call(s)? to action/g, 'cta').replace(/[’']/g, '').split(/[^\p{L}\p{N}$%]+/u).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')));
// the share of the shorter text's words that the other one has too
export function alike(a, b) { const A = wordsOf(a), B = wordsOf(b), n = [...A].filter(x => B.has(x)).length; return n < 2 ? 0 : n / Math.min(A.size, B.size); }
// { lesson, when, tags, what, job }: the same point again (a shared tag and similar words) counts up and takes the new date
export function lesson(a) {
  const text = plain(a.lesson, 300), tags = tagsOf(a.tags); if (text.length < 8) throw bad('lesson: what to do next time, in plain words'); if (!tags.length) throw bad('tags: one or more words it is about (cta, titles, pace, hook, b-roll ...)');
  const seen = { job: a.job || null, at: new Date().toISOString(), ...(a.what ? { what: plain(a.what, 200) } : {}) };
  const same = list('lessons').map(e => ({ e, s: Math.max(...[e.title, ...(e.also || [])].map(x => alike(x, text))), t: e.tags.some(x => tags.includes(x)) })).filter(x => x.s >= (x.t ? 0.45 : 0.8)).sort((x, y) => y.s - x.s)[0];
  if (same) { const e = same.e, said = [e.title, ...(e.also || [])];
    return { merged: true, entry: put('lessons', e.name, { ...e, tags: [...e.tags, ...tags], count: (e.count || 1) + 1, also: said.includes(text) ? e.also || [] : [...(e.also || []), text].slice(-4), seen: [...(e.seen || []), seen].slice(-10) }, {}, { big: true }) }; }
  return { merged: false, entry: put('lessons', free('lessons', slug(text)), { title: text, when: a.when || tags.join(', '), tags, count: 1, seen: [seen] }, {}, { big: true }) };
}

// ---------- effects the agent built ----------
export const TYPES = ['title', 'graphic', 'effect', 'transition', 'technique'];
// how it is made again: word edits without their words (set_word_edits), a scene, a motion scene, settings, or steps in words
const ON_WORD = { title: 'titles', graphic: 'graphics', effect: 'effects', cut: 'cuts', shade: 'shade' }, MAKE = [...Object.keys(ON_WORD), 'scene', 'motion', 'selections', 'steps'];
// the settings a saved effect or style may change: looks only, never the footage, the job or the chat (an imported one too)
export const SETTINGS = ['pack', 'picks', 'music', 'sound', 'pace', 'fontRoles', 'keyWords', 'titles', 'transitionsWhen', 'finishWhen', 'boost', 'styleLook'];
export const onlySettings = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => SETTINGS.includes(k)));
export const id = e => 'learned:' + e.name;
function checkMake(m) {
  if (!m || typeof m !== 'object' || !Object.keys(m).length) return [`make: how to make it again, with one or more of ${MAKE.join(', ')}`];
  const errs = Object.keys(m).filter(k => !MAKE.includes(k)).map(k => `make: unknown part ${k}`);
  const v = WE.validate(Object.fromEntries(Object.entries(ON_WORD).filter(([k]) => m[k]).map(([k, kind]) => [kind, [{ say: 'two words', ...m[k] }]]))); errs.push(...v.errs.map(x => 'make: ' + x));
  if (m.scene && SCN.check(m.scene).length) errs.push(...SCN.check(m.scene).map(x => 'make.scene: ' + x));
  if (m.motion) errs.push(...[...ME.checkMarkup(m.motion.html, m.motion.css), ...ME.checkAnim(m.motion.anim)].map(x => 'make.motion: ' + x));
  if (m.selections && (typeof m.selections !== 'object' || Object.keys(m.selections).some(k => !SETTINGS.includes(k)))) errs.push(`make.selections: only ${SETTINGS.join(', ')}`);
  if (m.steps && !(typeof m.steps === 'string' && m.steps.trim().length >= 20)) errs.push('make.steps: the steps in plain words');
  return errs;
}
// a: { name, what, type, make, use, from: { ref, id, t, title }, tags, preview: Buffer, job, by }. make.scene may be a scene's id.
// Saving the same name again writes the new version over it.
export function saveEffect(a, opt) {
  const name = slug(a.name), make = { ...(a.make || {}) }, errs = [];
  if (typeof make.scene === 'string') { const sc = SCN.get(make.scene); if (!sc) errs.push(`make.scene: no scene ${make.scene} (studio_make_scene returns its id)`); make.scene = sc || undefined; if (!sc) delete make.scene; }
  if (!name) errs.push('name: a few words'); if (plain(a.what, 400).length < 12) errs.push('what: say plainly what it looks like'); if (!TYPES.includes(a.type)) errs.push(`type: ${TYPES.join(', ')}`);
  errs.push(...checkMake(make), ...USE.useErrs(a.use)); if (errs.length) throw bad('Not saved: ' + errs.join('; ') + '.');
  const old = existsSync(at('effects', name)) ? get('effects', name) : null;
  return put('effects', name, { title: a.name, what: plain(a.what, 400), type: a.type, make, use: a.use, from: a.from || null, by: a.by || 'agent', job: a.job || null, when: a.use.moments.join(', '), tags: [a.type, ...a.use.moments, ...tagsOf(a.tags)], used: (old && old.used) || [] }, a.preview ? { 'preview.jpg': a.preview } : {}, opt);
}
export const learned = () => list('effects');
export const learnedBy = i => { const n = String(i || '').replace(/^learned:/, ''); return OK_NAME.test(n) ? get('effects', n) : null; };
// one made for the same thing, for a reference's effect Studio could not make before
export const madeFor = e => learned().map(x => ({ x, s: (x.from && x.from.id === e.id) ? 1 : alike(x.what, e.description) })).filter(q => q.s >= 0.7).sort((p, q) => q.s - p.s).map(q => q.x)[0] || null;
// on the words said in this video: the word edits with its saved parameters (o: say, nth, and what to change this time)
export function editsOf(e, { say, nth, text, seconds, layer, color, shadow, edge } = {}) {
  const base = { say, ...(nth ? { nth } : {}), learned: e.name }, over = Object.fromEntries(Object.entries({ text, seconds, layer, color, shadow }).filter(([, v]) => v !== undefined)), out = WE.EMPTY(), m = e.make;
  const only = (k, o) => Object.fromEntries(Object.entries(o).filter(([x]) => ({ titles: ['text', 'seconds', 'layer', 'color', 'shadow'], graphics: ['seconds'], effects: ['seconds'], cuts: [], shade: ['shadow', 'seconds'] })[k].includes(x)));
  for (const [k, kind] of Object.entries(ON_WORD)) if (m[k]) { const x = { ...m[k], ...only(kind, over), ...base }; if (text && x.fields) x.fields = { ...x.fields, text }; if (k === 'cut' && edge) x.edge = edge; out[kind].push(x); }
  if (m.scene) out.graphics.push({ ...base, graphic: SCN.save(m.scene).scene.id, ...(seconds ? { seconds } : {}), ...(text ? { fields: { text } } : {}) }); // back in the scene library if it was taken out
  return out;
}
export const usedIn = (name, job) => { const e = get('effects', name); if (e) put('effects', name, { ...e, used: [...(e.used || []), { job, at: new Date().toISOString() }].slice(-30) }, {}, { big: true }); };

// ---------- export and import (the memory page) ----------
const PYZIP = `import sys,zipfile,os
m,z,d=sys.argv[1:4]
if m=='c':
    with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as f:
        for r,_,fs in os.walk(d):
            if '/.' in r[len(d):].replace(os.sep,'/'): continue
            for n in fs: p=os.path.join(r,n); f.write(p,os.path.relpath(p,d))
else:
    with zipfile.ZipFile(z) as f:
        if sum(i.file_size for i in f.infolist())>int(sys.argv[4]): sys.exit('too big')
        f.extractall(d)`;
const py = (PY, a) => { const r = spawnSync(PY, ['-c', PYZIP, ...a], { encoding: 'utf8' }); if (r.status !== 0) throw bad(/too big/.test(r.stderr) ? 'That file is bigger than the memory may be.' : 'That is not a memory export (a zip file), or Python is missing.'); };
// a folder of its own each time, so two exports never share a file (the zip skips it: its name starts with a dot), and
// zipped in a child process the server does not wait on. The caller removes dirname(the file) once it is sent
export async function exportZip(PY) {
  index(); const out = join(mkdtempSync(join(dir(), '.export-')), 'memory.zip');
  try { await promisify(execFile)(PY, ['-c', PYZIP, 'c', out, dir()]); return out; }
  catch { rmSync(dirname(out), { recursive: true, force: true }); throw bad('The memory could not be zipped: Python is missing, or the disk is full.', 500); }
}
// adds what the file has. An entry you already have stays yours, unless replace is true
export function importZip(PY, zip, { replace = false } = {}) {
  const tmp = join(dir(), `.in-${process.pid}`), added = [], kept = []; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  try {
    py(PY, ['x', zip, tmp, String(CAPS.total)]);
    for (const k of KINDS) for (const n of (() => { try { return readdirSync(join(tmp, k)).filter(x => OK_NAME.test(x)); } catch { return []; } })()) {
      const d = join(tmp, k, n), e = readJson(join(d, 'entry.json')); if (!e) continue;
      if (k === 'effects' && [...checkMake(e.make), ...USE.useErrs(e.use)].length) { kept.push(`${k}/${n}`); continue; }
      if (existsSync(at(k, n)) && !replace) { kept.push(`${k}/${n}`); continue; }
      put(k, n, e, Object.fromEntries(filesIn(d).filter(f => f !== 'entry.json').map(f => [f, readFileSync(join(d, f))])), { big: true }); added.push(`${k}/${n}`);
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  if (!added.length && !kept.length) throw bad('There is no Studio memory in that file.');
  return { added, kept };
}
