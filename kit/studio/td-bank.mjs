// Teardown bank: every reference Studio tears down is kept next to the Studio session (STUDIO_DIR/teardowns/<slug>/,
// gitignored with the rest of the state) with an index, so a later reel can start from a breakdown that is already done.
//   <slug>/meta.json      the link, site, author, title, length, shots, when, where the raw teardown is
//   <slug>/Reel.md, teardown.md, contact.jpg   copies of the measured teardown (kit/teardown.mjs)
//   <slug>/screen.json   every shot's text lines, boxes, colours and speaker framing, and the caption style (kit/scene_look.py)
//   <slug>/words.json     the reference's spoken words with times ([[start, end, word]]), when it has speech
//   <slug>/frames-NN.jpg  labelled frame sheets (2 a second, each tile stamped with its time) the agent reads to see the reel
//   <slug>/breakdown.md   the agent's full breakdown (shots, cuts, framing, captions, effects, B-roll, sound, pacing, hook)
//   <slug>/script.txt     only the spoken lines, in order, for the person to copy and film
//   <slug>/cues.md        optional delivery cues per line (where to look, beats, gestures, framing)
//   index.json            one row per teardown, newest first
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, renameSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { cp, copyFile, mkdir, writeFile } from 'fs/promises';
import { spawn } from 'child_process';
import { spawnSync } from 'child_process';
import { stateDir } from './core.mjs';

export const bankDir = () => join(stateDir(), 'teardowns');
const okSlug = s => /^[a-z0-9][a-z0-9_-]{0,80}$/.test(String(s || ''));
const atomic = (f, data) => { const t = f + '.tmp'; writeFileSync(t, data); renameSync(t, f); };
const readJson = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };

// a stable name for a link: ig-<shortcode>, tt-<id>, yt-<id>, else the host and path
export function slugOf(url, fallback = 'ref') {
  const u = String(url || '');
  let m = u.match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i); if (m) return 'ig-' + m[1].toLowerCase();
  m = u.match(/tiktok\.com\/.*\/video\/(\d+)/i); if (m) return 'tt-' + m[1];
  m = u.match(/(?:youtube\.com\/(?:shorts\/|watch\?v=)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i); if (m) return 'yt-' + m[1].toLowerCase();
  const s = (u.replace(/^https?:\/\/(www\.)?/i, '') || String(fallback)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'ref';
}

export function index() { return readJson(join(bankDir(), 'index.json'), []); }
function writeIndex(rows) { mkdirSync(bankDir(), { recursive: true }); atomic(join(bankDir(), 'index.json'), JSON.stringify(rows, null, 2)); }
function rowOf(slug) {
  const d = join(bankDir(), slug), m = readJson(join(d, 'meta.json'), null); if (!m) return null;
  const has = f => existsSync(join(d, f));
  return { slug, url: m.url, site: m.site, wordsFrom: m.wordsFrom || null, author: m.author || null, title: m.title || null, seconds: m.seconds || null, shots: m.shots || null,
    at: m.at, updated: m.updated || m.at, words: has('words.json'), breakdown: has('breakdown.md'), script: has('script.txt'), cues: has('cues.md') };
}
function reindex(slug) { const rows = index().filter(r => r.slug !== slug), r = rowOf(slug); if (r) rows.unshift(r); rows.sort((a, b) => String(b.updated).localeCompare(String(a.updated))); writeIndex(rows); return r; }

// labelled frame sheets: 2 frames a second, 6 x 3 tiles, each stamped mm:ss.t. Returns the file names.
function sheetArgs(video, dir, { fps = 2, cols = 6, rows = 3, width = 216 } = {}) {
  const font = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf'].find(f => existsSync(f));
  const label = `drawtext=${font ? `fontfile='${font.replace(/:/g, '\\:')}':` : ''}text='%{pts\\:gmtime\\:0\\:%M\\\\\\:%S}.%{eif\\:mod(t*10\\,10)\\:d}':x=6:y=6:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.7`;
  return ['-v', 'error', '-y', '-i', video, '-vf', `fps=${fps},scale=${width}:-2,${label},tile=${cols}x${rows}`, '-q:v', '3', join(dir, 'frames-%02d.jpg')];
}
const sheetsIn = dir => readdirSync(dir).filter(f => /^frames-\d+\.jpg$/.test(f)).sort();
// sync version (tests, small clips): blocks until ffmpeg is done
export function frameSheets(video, dir, o = {}) {
  const r = spawnSync('ffmpeg', sheetArgs(video, dir, o), { encoding: 'utf8' });
  return r.status !== 0 ? [] : sheetsIn(dir);
}
// the same without blocking the server: a long reel takes a while
export function frameSheetsAsync(video, dir, o = {}) {
  return new Promise(ok => {
    let p; try { p = spawn('ffmpeg', sheetArgs(video, dir, o), { stdio: 'ignore' }); } catch { return ok([]); }
    p.on('error', () => ok([])); p.on('close', c => ok(c === 0 ? sheetsIn(dir) : []));
  });
}

// keep one finished teardown: called when a reference turns ready. root is the kit folder, out the teardown folder
// (relative to root), file the downloaded or dropped video, words its speech or null.
// slug: the entry this belongs to when it already exists (a renamed entry keeps its name); frames: sheets already made
// (undefined: made here, blocking). A second call for the same video passes the frames of the first.
export function record({ root, url, site, title, author, out, file, words, wordsFrom, extracted, seconds, slug: given, frames: madeFrames }) {
  const slug = okSlug(given) ? given : slugOf(url, title || file);
  const d = join(bankDir(), slug); mkdirSync(d, { recursive: true });
  const src = resolve(root, out || '.');
  for (const f of ['Reel.md', 'teardown.md', 'contact.jpg', 'screen.json']) { try { if (out && existsSync(join(src, f))) copyFileSync(join(src, f), join(d, f)); } catch {} }
  if (Array.isArray(words) && words.length) atomic(join(d, 'words.json'), JSON.stringify(words));
  const video = file ? resolve(root, file) : null;
  const frames = Array.isArray(madeFrames) ? madeFrames : video && existsSync(video) ? frameSheets(video, d) : [];
  const old = readJson(join(d, 'meta.json'), {});
  const now = new Date().toISOString();
  const ex = extracted || {};
  const meta = { ...old, slug, url: url || null, site: site || null, title: (given ? old.title || title : title || old.title) || null, author: author || old.author || null,
    seconds: seconds || ex.duration || old.seconds || null, shots: ex.shots || (ex.cuts ? ex.cuts.length + 1 : null) || old.shots || null,
    wordsFrom: Array.isArray(words) && words.length ? (wordsFrom || 'teardown') : (old.wordsFrom || null),
    teardown: out || null, video: file || null, frames, at: old.at || now, updated: now };
  atomic(join(d, 'meta.json'), JSON.stringify(meta, null, 2));
  return reindex(slug);
}

// record() for the server: the frame sheets are made without blocking, and not again when this video already has them
export async function recordAsync(a) {
  const slug = okSlug(a.slug) ? a.slug : slugOf(a.url, a.title || a.file), d = join(bankDir(), slug), video = a.file ? resolve(a.root, a.file) : null;
  const old = readJson(join(d, 'meta.json'), {});
  let frames = [];
  if (video && existsSync(video)) {
    if (old.video === a.file && Array.isArray(old.frames) && old.frames.length && old.frames.every(f => existsSync(join(d, f)))) frames = old.frames;
    else { mkdirSync(d, { recursive: true }); frames = await frameSheetsAsync(video, d); }
  }
  return record({ ...a, slug, frames });
}

// a link this bank read before, with its teardown (Reel.md) and video still on disk: a new video copies them in, nothing is
// downloaded or read again (take 3A 12-13: six banked links were read again, 15 minutes and more). null when not reusable.
export function reusable(root, url) {
  if (!url) return null;
  const own = slugOf(url), slug = existsSync(join(bankDir(), own, 'meta.json')) ? own : (index().find(r => r.url === url) || {}).slug;
  const m = okSlug(slug) ? readJson(join(bankDir(), slug, 'meta.json'), null) : null;
  if (!m || !m.teardown || !m.video) return null;
  const dir = resolve(root, m.teardown), video = resolve(root, m.video);
  return existsSync(join(dir, 'Reel.md')) && existsSync(video) ? { slug, dir, video, title: m.title || null, seconds: m.seconds || null } : null;
}

// a reusable() hit copied into a new video: its teardown into out (under root) and its video to file. Copies, so removing it from the
// video never deletes the bank's; .read-from says its effect list and frame by frame read are another video's (kit/studio/ref-effects.mjs)
export async function copyInto(hit, root, out, file) {
  await mkdir(dirname(file), { recursive: true }); await cp(hit.dir, join(root, out), { recursive: true, force: true }); await copyFile(hit.video, file);
  await writeFile(join(root, out, '.read-from'), hit.dir + '\n');
}

// what the agent writes after reading the teardown and the frame sheets. script is the spoken lines only.
export function save(slug, { breakdown, script, cues, title } = {}) {
  if (!okSlug(slug)) throw Object.assign(new Error('unknown teardown: ' + slug), { code: 400 });
  const d = join(bankDir(), slug); if (!existsSync(join(d, 'meta.json'))) throw Object.assign(new Error('no teardown in the bank called ' + slug), { code: 404 });
  const clean = t => String(t).replace(/\u2014/g, ', ').replace(/\r\n/g, '\n').trim() + '\n';
  if (breakdown != null) atomic(join(d, 'breakdown.md'), clean(breakdown));
  if (script != null) {
    const s = clean(script);
    if (/```/.test(s)) throw Object.assign(new Error('script is the spoken lines only, no code fences'), { code: 400 });
    atomic(join(d, 'script.txt'), s);
  }
  if (cues != null) atomic(join(d, 'cues.md'), clean(cues));
  const m = readJson(join(d, 'meta.json'), {}); m.updated = new Date().toISOString(); if (title) m.title = String(title).slice(0, 120);
  atomic(join(d, 'meta.json'), JSON.stringify(m, null, 2));
  return reindex(slug);
}

// of two reads of the same speech, the one with more clean words (a noisy or partial read loses)
export function better(a, b) {
  const score = ws => (ws || []).filter(x => /^[\p{L}\p{N}'’.,!?%$&-]+$/u.test(String(x[2]))).length;
  return score(b) > score(a) ? b : a;
}
// every read of the speech, kept for the agent to cross-check: [{ from: teardown | studio, words }]
export function saveReads(slug, reads) {
  if (!okSlug(slug)) throw Object.assign(new Error('unknown teardown: ' + slug), { code: 400 });
  const d = join(bankDir(), slug); if (!existsSync(d)) return;
  atomic(join(d, 'reads.json'), JSON.stringify(reads || []));
}
export function get(slug) {
  if (!okSlug(slug)) throw Object.assign(new Error('unknown teardown: ' + slug), { code: 400 });
  const d = join(bankDir(), slug), meta = readJson(join(d, 'meta.json'), null);
  if (!meta) throw Object.assign(new Error('no teardown in the bank called ' + slug), { code: 404 });
  const txt = f => { try { return readFileSync(join(d, f), 'utf8'); } catch { return null; } };
  return { ...meta, dir: d, words: readJson(join(d, 'words.json'), null), files: readdirSync(d).sort().map(f => join(d, f)),
    frames: (meta.frames || []).map(f => join(d, f)), contact: existsSync(join(d, 'contact.jpg')) ? join(d, 'contact.jpg') : null,
    reads: (readJson(join(d, 'reads.json'), []) || []).map((r, i) => ({ n: i + 1, from: r.from, words: (r.words || []).length, text: (r.words || []).map(w => w[2]).join(' ') })),
    breakdown: txt('breakdown.md'), script: txt('script.txt'), cues: txt('cues.md'), teardownReport: txt('teardown.md') };
}

// screen.json (kit/scene_look.py) in as few words as it takes: what each shot shows and where
export function onScreen(screen) {
  if (!screen) return {};
  return { captions: screen.captions || null, onScreen: (screen.shots || []).map(s => ({ shot: s.n, start: s.start, end: s.end, at: s.at, text: (s.lines || []).map(l => [l.text, ...l.box]), boxes: (s.boxes || []).slice(0, 4), colours: s.colours, ...(s.speaker ? { speaker: s.speaker } : {}) })) };
}

// the product and brand names said in it (capitalised words inside a sentence, side by side ones joined): each one's
// real logo is worth fetching. A starting point: names only on screen are for the agent to spot.
export function logosToFetch(words) {
  const out = []; let run = [], start = true;
  const end = () => { const n = run.join(' '); if (n && !out.some(x => x.toLowerCase() === n.toLowerCase())) out.push(n); run = []; };
  for (const [, , w] of words || []) {
    const t = String(w).trim(), c = t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/, '');
    if (/^\p{Lu}/u.test(c) && (!start || run.length || /\p{Lu}/u.test(c.slice(1))) && !/^(I|I['’]\w+|AI|OK|TV|US|USA|UK|CEO|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)$/.test(c)) run.push(c); else end();
    start = /[.!?]["')]?$/.test(t); if (/[.,!?;:]["')]?$/.test(t)) end();
  }
  end(); return out.slice(0, 20);
}

// the reference's words as plain sentences, one per line, with the time each starts (a starting point for the script)
export function lines(words, { gap = 0.6 } = {}) {
  const out = []; let cur = null;
  for (const [a, b, w] of words || []) {
    if (!cur || a - cur.end > gap) { if (cur) out.push(cur); cur = { start: a, end: b, text: w }; }
    else { cur.text += ' ' + w; cur.end = b; }
    if (/[.!?]["')]?$/.test(w)) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.map(l => ({ start: +l.start.toFixed(2), end: +l.end.toFixed(2), text: l.text.trim() }));
}
