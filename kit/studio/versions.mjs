// Every change after the first draft is a version of the edit: undo, redo, compare two, or go back to one. What changed and what
// was left alone is read from the edit itself, card by card, and the page shows it under the agent's answer, so nobody has to
// claim it. (A version a change, and a reply that says what it left alone, is how Submagic's Iris does it.)
//   jobs/<job>/versions/index.json    { at, list: [{ n, at, by, from, changed, same }] }
//   jobs/<job>/versions/<n>/          facts.json, session.json, the small files that make the edit, and a picture a card
// Your locks and hand changes are yours: a version never brings an older state of them back.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as BP from './board-preview.mjs';

const require = createRequire(import.meta.url), WE = require('../word-edits.cjs'), PINS = require('../card-pins.cjs');
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, r1 = x => +(+x || 0).toFixed(1);
const write = (f, o) => { writeFileSync(f + '.tmp', typeof o === 'string' ? o : JSON.stringify(o, null, 1)); renameSync(f + '.tmp', f); };
export const KEEP = 40, JOB = ['word-edits.json', 'card-edits.json', 'spoken-fx.json', 'motion.json', 'choices.json', 'cleanup.json'], BUILD = ['cut.json', 'captions.js', 'look.json', 'theme.js', 'fonts.js', 'plan.json', 'fxzones.js'];
// what of the session belongs to the edit. The words of the chat, the footage and the references never go back
const KEYS = [...C.LOOK_KEYS, 'fontPair', 'noBroll', 'keepEnds', 'point', 'myStyle'];
const jobDir = job => join(C.ROOT, 'jobs', job), dirOf = job => join(jobDir(job), 'versions'), index = job => read(join(dirOf(job), 'index.json')) || { at: 0, list: [] };

// ---------- the edit in plain words ----------
const PART = { words: 'words', titles: 'titles', graphics: 'graphics', broll: 'B-roll', cuts: 'cuts', effects: 'effects', captions: 'captions' };
export function facts(s, board) {
  const e = (() => { try { return WE.read(jobDir(s.job)) || WE.EMPTY(); } catch { return WE.EMPTY(); } })(), r = s.reference || {}, look = x => Object.entries(x).filter(([k, v]) => !['text', 'at', 'end', 'drawn'].includes(k) && v != null).map(([k, v]) => `${k} ${v}`).join(' ');
  return {
    // times from the start of their card, so a tighter cut does not look like a change of every card
    cards: board.cards.map(c => { const at = x => r1(x.at - c.start); return { n: c.n, start: c.start, end: c.end, words: c.said, titles: c.titles.map(x => [x.text, look(x), at(x)]), graphics: c.graphics.map(x => [x.kind, x.text || '', at(x)]), broll: c.broll.map(x => [x.name, x.place, at(x), x.seconds]), cuts: c.cuts.map(x => [x.kind, x.transition, at(x)]), effects: [...c.effects.map(x => [x.id, at(x), x.seconds]), ...c.extras.map(x => [x.kind, x.text || '', at(x)])], captions: c.captions.map(x => [x.text]) }; }),
    // asked for on a word, and on screen after the next draft
    asked: Object.fromEntries(WE.KINDS.map(k => [k, (e[k] || []).map(x => [x.say + (x.nth > 1 ? ` (time ${x.nth})` : ''), JSON.stringify(x)])])), density: e.density || 'normal',
    settings: { Music: [s.music.bed, s.music.energy, s.music.upload || ''], Sounds: [s.sound.sfx, s.sound.cap], Pace: [s.pace.tighten, s.pace.energy || '', s.pace.punch, s.pace.motion || ''], Colors: r.colors && r.mode !== 'off' ? [r.colors.key, r.colors.small] : [], Fonts: [C.fontRolesArg(s), ((s.picks.font || {}).allow || []).join()], Look: [s.pack || '', s.styleLook || '', JSON.stringify(Object.fromEntries(Object.entries(s.picks || {}).filter(([k]) => k !== 'font').map(([k, v]) => [k, v.allow, v.deny])))], Sizes: [(s.sizes || []).join()] },
  };
}
// the same but for a moment that moved a little (a render puts things on the beat)
const alike = (a, b) => Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => alike(x, b[i])) : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.25 : (a ?? null) === (b ?? null);
const words = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim(), KIND = { titles: 'title', graphics: 'graphic', effects: 'effect', cuts: 'cut', shade: 'shadow' };
const span = l => { const s = [...l].sort((a, b) => a - b), out = []; for (const n of s) { const g = out[out.length - 1]; if (g && n === g[1] + 1) g[1] = n; else out.push([n, n]); } return out.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`)).join(', '); };
// what is different from a to b: { changed: ['Card 3: titles'], same: ['cards 1, 2, 4 to 9', 'music'], cards: [3] }
export function diff(a, b) {
  const changed = [], touched = [], used = new Set();
  for (const c of b.cards) {
    const was = a.cards.find(x => !used.has(x.n) && words(x.words) === words(c.words)) || a.cards.find(x => !used.has(x.n) && x.n === c.n && !b.cards.some(y => words(y.words) === words(x.words))); if (!was) { changed.push(`Card ${c.n}: new ("${c.words.slice(0, 40)}")`); touched.push(c.n); continue; } used.add(was.n);
    const parts = Object.keys(PART).filter(k => (k === 'words' ? words(c.words) !== words(was.words) : !alike(c[k], was[k])));
    if (parts.length) { changed.push(`Card ${c.n}: ${parts.map(k => PART[k]).join(', ')}`); touched.push(c.n); }
  }
  const gone = a.cards.filter(x => !used.has(x.n)); if (gone.length) changed.push(`${gone.length} line${gone.length === 1 ? '' : 's'} taken out ("${gone[0].words.slice(0, 40)}"${gone.length > 1 ? ' ...' : ''})`);
  // set on a word, and not on a card yet
  for (const k of WE.KINDS) { const A = a.asked[k] || [], B = b.asked[k] || [], add = B.filter(x => !A.some(y => y[1] === x[1])), off = A.filter(x => !B.some(y => y[0] === x[0])); if (add.length && !touched.length) changed.push(`${KIND[k]}${add.length > 1 ? 's' : ''} on ${add.slice(0, 4).map(x => `"${x[0]}"`).join(', ')} (with the next draft)`); if (off.length && !touched.length) changed.push(`${KIND[k]}${off.length > 1 ? 's' : ''} taken off ${off.slice(0, 4).map(x => `"${x[0]}"`).join(', ')} (with the next draft)`); }
  if (a.density !== b.density) changed.push(`text: ${b.density}`); const set = Object.keys(b.settings), moved = set.filter(k => !alike(a.settings[k] || [], b.settings[k])); changed.push(...moved);
  const rest = b.cards.map(c => c.n).filter(n => !touched.includes(n)), same = [...(rest.length ? [rest.length === b.cards.length ? 'every card' : `card${rest.length === 1 ? '' : 's'} ${span(rest)}`] : []), ...set.filter(k => !moved.includes(k)).map(k => k.toLowerCase())];
  return { changed, same, cards: touched };
}

// ---------- keep, list ----------
function store(job, n, s, F) {
  const d = join(dirOf(job), String(n)), b = join(jobDir(job), 'build'); rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); write(join(d, 'facts.json'), F);
  write(join(d, 'session.json'), { ...Object.fromEntries(KEYS.filter(k => s[k] !== undefined).map(k => [k, s[k]])), broll: (s.broll || {})[job] || null });
  for (const [from, l, p] of [[jobDir(job), JOB, 'job-'], [b, BUILD, 'build-']]) for (const f of l) if (existsSync(join(from, f))) copyFileSync(join(from, f), join(d, p + f));
  pictures(job, n);
}
// the storyboard's pictures of this version, one a card, once they are made
function pictures(job, n) { const d = join(dirOf(job), String(n)), P = BP.saved(join(jobDir(job), 'build')); if (!P || readdirSync(d).some(f => /\.jpg$/.test(f))) return; for (const x of P.shots) { const f = join(d, `card-${x.n}.jpg`); if (!x.transition && !existsSync(f) && existsSync(x.file)) copyFileSync(x.file, f); } }
// keep what there is now as a version when something is different from the last one. Returns the index entry, or null when nothing is
export function snap(s, board, { by = null } = {}) {
  if (!s.job || !board || !board.ready || !existsSync(join(jobDir(s.job), 'build', 'cut.json'))) return null;
  const F = facts(s, board), I = index(s.job), cur = I.list.find(x => x.n === I.at), old = cur && read(join(dirOf(s.job), String(cur.n), 'facts.json')), d = old && diff(old, F);
  if (old && !d.changed.length) { if (existsSync(join(dirOf(s.job), String(cur.n)))) pictures(s.job, cur.n); return null; }
  const n = Math.max(0, ...I.list.map(x => x.n)) + 1; store(s.job, n, s, F); I.list.push({ n, at: new Date().toISOString(), by, from: cur ? cur.n : null, changed: old ? d.changed.slice(0, 20) : ['First draft'], same: old ? d.same : [] }); I.at = n;
  for (const x of I.list.slice(0, -KEEP)) rmSync(join(dirOf(s.job), String(x.n)), { recursive: true, force: true }); I.list = I.list.slice(-KEEP); write(join(dirOf(s.job), 'index.json'), I); return I.list[I.list.length - 1];
}
export const list = job => { const I = index(job); return { at: I.at, versions: I.list.map(x => ({ ...x, current: x.n === I.at })), undo: (I.list.find(x => x.n === I.at) || {}).from || null, redo: (I.list.filter(x => x.from === I.at).pop() || {}).n || null }; };
export const current = job => index(job).at || 0;
const factsOf = (job, n) => read(join(dirOf(job), String(n), 'facts.json'));
// two versions next to each other: what is different, and the pictures of the cards that are
export function compare(job, a, b) {
  if (![a, b].every(n => /^\d+$/.test(String(n)))) throw bad('a and b: version numbers, such as 3 (studio_versions lists them)'); // never a path into another folder
  const A = factsOf(job, a), B = factsOf(job, b); if (!A || !B) throw bad(`there is no version ${A ? b : a} (studio_versions lists them)`, 404); const d = diff(A, B), pic = (n, c) => { const f = join(dirOf(job), String(n), `card-${c}.jpg`); return existsSync(f) ? f : null; };
  return { from: +a, to: +b, changed: d.changed, same: d.same, cards: d.cards.map(c => ({ card: c, said: (B.cards.find(x => x.n === c) || {}).words, before: pic(a, c), after: pic(b, c) })) };
}
// what is different since the version the person heard about last, for the agent's answer. s.toldVersion moves on
export function since(s) { const at = current(s.job), was = (s.toldVersion || {})[s.job]; if (!at || at === was) return null; const A = was && factsOf(s.job, was), B = factsOf(s.job, at); s.toldVersion = { ...(s.toldVersion || {}), [s.job]: at }; if (!A || !B) return null; const d = diff(A, B); return d.changed.length ? { from: was, to: at, changed: d.changed.slice(0, 8), more: Math.max(0, d.changed.length - 8), same: d.same } : null; }

// ---------- undo, redo, go to one ----------
// s is changed in place (the caller saves it). agent: an agent asked, so a card the person locked stays as it is
export function go(s, n, { agent = false } = {}) {
  const job = s.job, I = index(job), x = I.list.find(v => v.n === +n), d = x && join(dirOf(job), String(x.n)); if (!x || !existsSync(join(d, 'facts.json'))) throw bad(`there is no version ${n} (studio_versions lists them)`, 404); if (s.task && s.task.status === 'running') throw bad('wait for the draft or render to finish first', 409);
  if (agent) { const B = factsOf(job, I.at), A = read(join(d, 'facts.json')), hit = B ? diff(A, B).cards.map(k => B.cards.find(c => c.n === k)).find(c => c && PINS.lockedIn(jobDir(job), c.start, c.end).length) : null; if (hit) throw bad(`The person locked card ${hit.n}, and going to version ${x.n} would change it. Ask them to do it on the page, or to unlock the card.`, 423); }
  const here = join(dirOf(job), String(I.at)); // a move too small to be a version of its own stays in the one it was made in
  for (const [to, l, p] of [[jobDir(job), JOB, 'job-'], [join(jobDir(job), 'build'), BUILD, 'build-']]) for (const f of l) { const src = join(d, p + f), dst = join(to, f); if (existsSync(dst) && existsSync(here)) copyFileSync(dst, join(here, p + f)); if (existsSync(src)) { copyFileSync(src, dst + '.tmp'); renameSync(dst + '.tmp', dst); } else if (p === 'job-' || f === 'look.json') rmSync(dst, { force: true }); } // the look of a later draft (kit/look.cjs) is not this version's
  const S = read(join(d, 'session.json')) || {}; for (const k of KEYS) { if (S[k] !== undefined) s[k] = S[k]; else if (k in s && k !== 'sizes') delete s[k]; } if (S.broll) s.broll = { ...(s.broll || {}), [job]: S.broll }; const def = C.defaultState(); for (const k of KEYS) if (s[k] === undefined && def[k] !== undefined) s[k] = def[k];
  I.at = x.n; write(join(dirOf(job), 'index.json'), I); return x;
}
export function step(s, way, o) { const L = list(s.job), n = way === 'undo' ? L.undo : L.redo; if (!n) throw bad(way === 'undo' ? 'there is nothing to undo' : 'there is nothing to redo', 409); return go(s, n, o); }
export const pictureOf = (job, n, f) => { const p = join(dirOf(job), String(+n), basename(f)); return /^card-\d+\.jpg$/.test(basename(f)) && existsSync(p) ? p : null; };
