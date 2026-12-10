// Motion tracks: the animated top panel of a split-screen reel (or a full-frame overlay), built from timed scenes.
//
// A track is one JSON file: { name, w, h, fps, duration, theme, words, scenes, music, sfx }.
//   w x h       the panel (default 1080 x 960, the top half of a 1080 x 1920 reel)
//   words       [[start, end, word], ...] the spoken words the scenes are timed to (the reference's, or your take's)
//   scenes      [{ id, start, end, template, params } or { id, start, end, html, css, anim }, ...]; one scene shows at a
//               time; a scene with full: true is a gap (no panel: the reel goes full frame on the speaker there)
//   mascots     on a scene: [{ src, path, w, move, at, face }], a matched character in it (library.cjs, mascot)
//   rings       on a scene: [{ x, y, r, color, w, at, grow, glow }], thin circles behind it (library.cjs, ring)
//   music       { bed: "<kit/music id>", gain: 0.0 to 1, from: seconds } or null
//   sfx         [{ at, sound: "pop" | "hit" | "tick" | "type" | "whoosh" | "<category>/<file>", gain }] (scenes add their own)
// Times anywhere (scene start/end, anim at, sfx at) are seconds, or a word cue resolved against words:
//   "w:12"         start of word 12 (0-based)        "w:12.end"  its end
//   "word:illegal" start of the first "illegal"       "word:illegal#2"  the second one     "word:illegal.end"
//   any of these + or - seconds: "word:leaked-0.1"; a scene's end can be "end" (the end of the track)
// Inside a scene, anim times are seconds from the scene's start (numbers) or word cues (made scene-relative).
// So the same track re-times itself to a new take: give that take's words and render again (kit/motion/render.mjs).
//
// anim steps (run by kit/motion/runtime.js, the only script on the page; scene html/css hold no scripts):
//   { sel, at, dur, from: {..}, to: {..}, ease }   props: opacity, x, y (px), scale, sx, sy, rotate (deg), blur (px),
//                                                  clip (0..1 revealed left to right), clipY (0..1 top to bottom)
//   { sel, at, text: "typed text", dur }           types the text into the element
//   { sel, at, count: [from, to], dur, prefix, suffix }
//   { sel, at, add: "class" } / { sel, at, remove: "class" }   switch a class (colours, borders, glows)
//   { fx: "pop" | "stamp" | "slide-up" | "slide-down" | "slide-left" | "fade" | "drop" | "shake" | "fly-in" | "out" |
//         "flip" | "pulse" | "wipe", sel, at, dur, sfx }   ready-made moves; stamp and pop add a hit or pop sound
//   ease: linear, in, out, inout, back, expo, spring, elastic
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const LIB = require('./library.cjs'), INK = require('../text-ink.cjs');
const LAYOUT = require('./layout.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const KIT = path.join(ROOT, 'kit');
const r3 = x => +(+x).toFixed(3);
const cl = (v, a, z) => Math.min(z, Math.max(a, v));
const okName = s => /^[a-z0-9][a-z0-9-]{0,80}$/.test(String(s || ''));
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const okId = s => /^[a-z0-9][a-z0-9-]{0,60}$/.test(String(s || ''));

// where tracks live: STUDIO_DIR/motion/<name>/ (MOTION_DIR overrides). A network path (\\server\share, //server/share)
// is refused here, before any track or page is read or written: renders only load files from this machine
const remote = p => /^[\\/]{2}/.test(p);
function motionDir() {
  const d = process.env.MOTION_DIR ? path.resolve(process.env.MOTION_DIR) : path.join(path.resolve(process.env.STUDIO_DIR || path.join(ROOT, 'jobs', '.studio')), 'motion');
  if (remote(d)) throw new Error(`motion renders need a local folder, not the network path ${d} (MOTION_DIR or STUDIO_DIR)`);
  return d;
}
const trackDir = name => path.join(motionDir(), name);
const trackFile = name => path.join(trackDir(name), 'track.json');

// ---- word cues ----
const norm = w => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}$%]+/gu, '');
const NUMW = { 0: 'zero', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };
const NUMN = Object.fromEntries(Object.entries(NUMW).map(([k, v]) => [v, k]));
let cue = function cue(v, words) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return +s;
  const m = /^(w|word):([^#+\s]+?)(?:#(\d+))?(\.end)?(?:\s*([+-])\s*(\d+(?:\.\d+)?))?$/i.exec(s);
  if (!m) throw new Error(`time "${s}": a number of seconds, w:<n>, or word:<word>[#n][.end][+/-s]`);
  const W = Array.isArray(words) ? words : [];
  let hit = null;
  if (m[1].toLowerCase() === 'w') { const i = +m[2]; if (!Number.isInteger(i)) throw new Error(`time "${s}": w: takes a word number`); hit = W[i]; }
  else {
    // the exact word first; then the same number written the other way ("4" / "four"); then a word that starts with
    // it ("chat" finds "ChatGPT", "exp" finds "expensive"), so a reference's cues still land on a take that says it differently
    const want = norm(m[2]), alt = NUMW[want] || NUMN[want] || null, tries = [x => x === want];
    if (alt) tries.push(x => x === alt);
    if (want.length >= 3) tries.push(x => x.length > want.length && x.startsWith(want));
    for (const t of tries) { let n = +(m[3] || 1); for (const w of W) if (t(norm(w[2])) && --n === 0) { hit = w; break; } if (hit) break; }
  }
  if (!hit) throw new Error(`time "${s}": no such word in the track's words`);
  const base = m[4] ? +hit[1] : +hit[0], off = m[6] ? (m[5] === '-' ? -1 : 1) * +m[6] : 0;
  return r3(Math.max(0, base + off));
};

// ---- checks ----
const BAD = /<\s*script|javascript:|\son[a-z]+\s*=|<\s*(iframe|object|embed|link|meta|base|form)\b|@import/i;
function checkMarkup(html, css) {
  const errs = [], both = String(html || '') + '\n' + String(css || '');
  if (BAD.test(both)) errs.push('no scripts, event handlers, frames, links or @import (the runtime runs the motion; scenes are HTML and CSS only)');
  for (const m of both.matchAll(/(?:url\(\s*['"]?|\b(?:src|href|srcset|poster|xlink:href)\s*=\s*['"]?)\s*([^'")\s>]+)/gi))
    if (!/^(data:|#|asset:)/i.test(m[1])) { errs.push(`only data: or asset:<file> URLs (no ${m[1].slice(0, 40)})`); break; }
  if (String(html || '').length > 60000 || String(css || '').length > 40000) errs.push('html 60 KB and css 40 KB at most (pictures go in assets/)');
  return errs;
}
const FX = ['pop', 'stamp', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'fade', 'drop', 'shake', 'fly-in', 'out', 'flip', 'pulse', 'wipe', 'glow'];
const PROPS = ['opacity', 'x', 'y', 'scale', 'sx', 'sy', 'rotate', 'blur', 'clip', 'clipY'];
const EASES = ['linear', 'in', 'out', 'inout', 'back', 'expo', 'spring', 'elastic'];
function checkAnim(anim) {
  const errs = [];
  if (anim == null) return errs;
  if (!Array.isArray(anim)) return ['anim: a list of steps'];
  if (anim.length > 400) errs.push('anim: 400 steps at most');
  anim.forEach((a, i) => {
    if (!a || typeof a !== 'object') { errs.push(`anim[${i}]: an object`); return; }
    if (!a.sel || typeof a.sel !== 'string') errs.push(`anim[${i}]: sel (a CSS selector inside the scene)`);
    if (a.at == null) errs.push(`anim[${i}]: at`);
    if (a.fx && !FX.includes(a.fx)) errs.push(`anim[${i}]: fx is one of ${FX.join(', ')}`);
    if (a.ease && !EASES.includes(a.ease)) errs.push(`anim[${i}]: ease is one of ${EASES.join(', ')}`);
    for (const k of ['from', 'to']) if (a[k]) for (const p of Object.keys(a[k])) if (!PROPS.includes(p)) errs.push(`anim[${i}].${k}.${p}: props are ${PROPS.join(', ')}`);
    const kinds = ['fx', 'to', 'from', 'text', 'count', 'add', 'remove'].filter(k => a[k] != null);
    if (!kinds.length) errs.push(`anim[${i}]: one of fx, from/to, text, count, add, remove`);
  });
  return errs;
}
function checkScene(sc) {
  const s = sc || {}, errs = [];
  if (!okId(s.id)) errs.push('id: lower case letters, digits and dashes');
  if (s.start == null || s.end == null) errs.push('start and end (seconds or word cues)');
  if (s.full) return errs;
  if (s.template) { if (!LIB.get(s.template)) errs.push(`template ${s.template}: not in the library (motion_library lists them)`); }
  else if (!String(s.html || '').trim()) errs.push('a template, or html (+ css + anim)');
  errs.push(...checkMarkup(s.html, s.css), ...checkAnim(s.anim), ...LAYOUT.check(s.layout));
  if (s.mascots) for (const m of [].concat(s.mascots)) if (!m || typeof m.src !== 'string' || (m.move && !LIB.MOVES.includes(m.move)) || (m.path && !(Array.isArray(m.path) && m.path.length && m.path.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))))) errs.push(`mascots: [{ src, path: [[x, y], ...], w, move: ${LIB.MOVES.join(' | ')}, at }]`);
  for (const g of [].concat(s.rings || [])) if (!g || !['x', 'y', 'r'].every(k => Number.isFinite(g[k]))) errs.push('rings: [{ x, y, r, color, w, at, grow, glow }], x, y and r as shares of the frame');
  if (s.layers) for (const l of [].concat(s.layers)) if (!l || l.kind !== 'frames' || !okId(l.name)) errs.push('layers: [{ kind: "frames", name, x, y, w, h }] (a rendered frame sequence in the track\'s frames/<name>/)');
  return errs;
}
function check(track) {
  const t = track || {}, errs = [];
  if (!okName(t.name)) errs.push('name: lower case letters, digits and dashes');
  if (!(+t.duration > 0 && +t.duration <= 600)) errs.push('duration: seconds, up to 600');
  errs.push(...LAYOUT.check(t.layout).map(e => 'track ' + e));
  if (t.w && !(+t.w >= 64 && +t.w <= 2160)) errs.push('w: 64 to 2160');
  if (t.h && !(+t.h >= 64 && +t.h <= 3840)) errs.push('h: 64 to 3840');
  const ids = new Set();
  for (const s of t.scenes || []) { for (const e of checkScene(s)) errs.push(`scene ${s && s.id}: ${e}`); if (s && ids.has(s.id)) errs.push(`scene ${s.id}: two scenes with one id`); ids.add(s && s.id); }
  return errs;
}

// ---- resolve: word cues to seconds, templates to html/css/anim, presets to steps, sounds to a list ----
function sceneWindow(s, words, dur) { const at = v => (v === 'end' ? +dur : cue(v, words)); return [at(s.start), at(s.end)]; }
function resolve(track, wordsOverride, { duration = null } = {}) {
  const t = JSON.parse(JSON.stringify(track));
  if (duration) t.duration = +duration;
  const words = wordsOverride || t.words || [];
  // another take's words: a cue that take does not have falls back to the reference's time, scaled to the take's length
  const missed = [];
  if (wordsOverride && t.words && t.words.length) {
    const k = (+t.duration || 1) / (+track.duration || +t.duration || 1);
    const own = cue; cue = (v, w) => { try { return own(v, w); } catch (e) { if (w !== words) throw e; const x = own(v, t.words); missed.push(String(v)); return r3(x * k); } };
    try { return resolveWith(t, words, missed); } finally { cue = own; }
  }
  return resolveWith(t, words, missed);
}
function resolveWith(t, words, missed) {
  const W = +t.w || 1080, H = +t.h || 960, theme = { ...LIB.THEME, ...(t.theme || {}) };
  const out = { name: t.name, w: W, h: H, fps: cl(+t.fps || 30, 12, 60), duration: +t.duration, theme, scenes: [], sfx: [], music: t.music || null, warnings: [] };
  for (const s of t.scenes || []) {
    const [a, b] = sceneWindow(s, words, out.duration);
    if (!(b > a)) { out.warnings.push(`scene ${s.id}: ends before it starts (${a} to ${b}), left out`); continue; }
    const rel = v => { const x = cue(v, words); return typeof v === 'number' || /^-?\d/.test(String(v)) ? x : r3(x - a); };
    if (s.full) { out.scenes.push({ id: s.id, start: a, end: b, full: true }); continue; }
    const layout = { ...LAYOUT.DEFAULTS, ...((s.template && LIB.get(s.template) || {}).layout || {}), ...(t.layout || {}), ...(s.layout || {}) };
    let html = s.html || '', css = s.css || '', anim = s.anim || [], sounds = [].concat(s.sfx || []);
    if (s.template) {
      // template times (params.at) may be word cues too: made scene-relative here
      const p = JSON.parse(JSON.stringify(s.params || {}));
      const at = p.at && typeof p.at === 'object' ? p.at : {};
      for (const k of Object.keys(at)) at[k] = Array.isArray(at[k]) ? at[k].map(rel) : rel(at[k]);
      const built = LIB.get(s.template).build({ ...p, at }, { seconds: r3(b - a), theme, w: W, h: H });
      html = built.html; css = built.css + '\n' + css; anim = [...built.anim, ...anim]; sounds = [...(built.sfx || []), ...sounds];
    }
    [].concat(s.mascots || []).forEach((m, i) => {
      const mc = LIB.mascot({ ...m, at: m.at == null ? 0 : Array.isArray(m.at) ? m.at.map(rel) : rel(m.at) }, i + 1, { seconds: r3(b - a) });
      html += mc.html; css += '\n' + mc.css; anim = [...anim, ...mc.anim]; sounds.push(...mc.sfx);
    });
    [].concat(s.rings || []).forEach((g, i) => { const q = LIB.ring({ ...g, at: g.at == null ? 0 : rel(g.at) }, i, { seconds: r3(b - a), theme, w: W }); html += q.html; css += '\n' + q.css; anim = [...anim, ...q.anim]; });
    for (const m of String(html).matchAll(/\{\{\s*icon:((?:lucide:)?[a-z0-9-]+)\s*\}\}/g)) if (!icon(m[1])) out.warnings.push(`scene ${s.id}: no icon ${m[1]} (motion_library lists the icon ids)`);
    anim = anim.map(x => ({ ...x, at: rel(x.at) }));
    const steps = expand(anim);
    for (const x of steps.sfx) sounds.push(x);
    for (const x of sounds) { const at0 = rel(x.at); if (at0 == null || at0 < 0 || at0 > b - a + 0.01) continue; out.sfx.push({ at: r3(a + at0), sound: x.sound, gain: x.gain == null ? 1 : +x.gain, scene: s.id }); }
    const layers = (s.layers || []).map(l => { const m = readJson(path.join(trackDir(t.name), 'frames', String(l.name), 'meta.json'), {}); return { ...l, at: l.at == null ? 0 : rel(l.at), count: l.count || m.count || 1, fps: l.fps || m.fps || out.fps }; });
    out.scenes.push({ id: s.id, start: a, end: b, html, css, anim: steps.steps, layers, bg: s.bg, layout: layers.length && !(s.layout || {}).fit && !(t.layout || {}).fit && !(s.template && (LIB.get(s.template) || {}).layout) ? { ...layout, fit: 'none' } : layout, header: /class="hdr"/.test(html) });
  }
  for (const x of t.sfx || []) { const at = cue(x.at, words); if (at != null) out.sfx.push({ at, sound: x.sound, gain: x.gain == null ? 1 : +x.gain }); }
  out.scenes.sort((x, y) => x.start - y.start);
  for (let i = 1; i < out.scenes.length; i++) if (out.scenes[i].start < out.scenes[i - 1].end - 0.001) out.warnings.push(`scenes ${out.scenes[i - 1].id} and ${out.scenes[i].id} overlap; the later one shows from ${out.scenes[i].start}s`);
  out.sfx.sort((x, y) => x.at - y.at);
  if (missed.length) out.warnings.push(`${missed.length} word cue${missed.length === 1 ? '' : 's'} not in these words, placed at the reference's time scaled to this length: ${[...new Set(missed)].slice(0, 8).join(', ')}`);
  return out;
}

// ready-made moves to plain steps (the runtime only knows tweens, text, count and classes)
function expand(anim) {
  const steps = [], sfx = [];
  for (const a of anim) {
    if (!a.fx) { steps.push(a); continue; }
    const at = +a.at, sel = a.sel, d = a.dur;
    const S = (from, to, dur, ease, off = 0) => steps.push({ sel, at: r3(at + off), dur, from, to, ease });
    switch (a.fx) {
      case 'pop': S({ scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1 }, d || 0.32, 'back'); if (a.sfx !== false) sfx.push({ at, sound: a.sfx || 'pop', gain: 0.7 }); break;
      case 'stamp': S({ scale: 2.6, opacity: 0, rotate: (a.rotate || -8) - 6 }, { scale: 1, opacity: 1, rotate: a.rotate || -8 }, d || 0.22, 'in');
        steps.push({ sel, at: r3(at + (d || 0.22)), dur: 0.18, from: { scale: 0.94 }, to: { scale: 1 }, ease: 'out' });
        if (a.sfx !== false) sfx.push({ at: r3(at + (d || 0.22) - 0.02), sound: a.sfx || 'hit', gain: 0.9 }); break;
      case 'slide-up': S({ y: a.dist || 40, opacity: 0 }, { y: 0, opacity: 1 }, d || 0.35, 'expo'); break;
      case 'slide-down': S({ y: -(a.dist || 40), opacity: 0 }, { y: 0, opacity: 1 }, d || 0.35, 'expo'); break;
      case 'slide-left': S({ x: a.dist || 60, opacity: 0 }, { x: 0, opacity: 1 }, d || 0.35, 'expo'); break;
      case 'slide-right': S({ x: -(a.dist || 60), opacity: 0 }, { x: 0, opacity: 1 }, d || 0.35, 'expo'); break;
      case 'fade': S({ opacity: 0 }, { opacity: 1 }, d || 0.25, 'out'); break;
      case 'out': S({ opacity: 1 }, { opacity: 0 }, d || 0.2, 'in'); break;
      case 'drop': S({ y: -(a.dist || 220), opacity: 0, rotate: a.rotate || 0 }, { y: 0, opacity: 1, rotate: a.rotate || 0 }, d || 0.45, 'spring'); if (a.sfx) sfx.push({ at, sound: a.sfx, gain: 0.6 }); break;
      case 'fly-in': S({ y: a.dist || 120, scale: 0.8, opacity: 0 }, { y: 0, scale: 1, opacity: 1 }, d || 0.4, 'back'); break;
      case 'shake': for (let k = 0; k < 6; k++) S({ x: k % 2 ? 10 : -10 }, { x: k % 2 ? -10 : 10 }, 0.04, 'linear', k * 0.04); S({ x: 10 }, { x: 0 }, 0.04, 'linear', 0.24); break;
      case 'flip': S({ sy: 1 }, { sy: 0.05 }, (d || 0.22) / 2, 'in'); S({ sy: 0.05 }, { sy: 1 }, (d || 0.22) / 2, 'out', (d || 0.22) / 2); if (a.sfx !== false) sfx.push({ at, sound: a.sfx || 'tick', gain: 0.5 }); break;
      case 'pulse': S({ scale: 1 }, { scale: 1.12 }, (d || 0.3) / 2, 'out'); S({ scale: 1.12 }, { scale: 1 }, (d || 0.3) / 2, 'in', (d || 0.3) / 2); break;
      case 'wipe': S({ clip: 0 }, { clip: 1 }, d || 0.4, 'inout'); break;
      case 'glow': steps.push({ sel, at, add: 'glow' }); break;
    }
  }
  return { steps, sfx };
}

// ---- the page ----
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON_DIR = path.join(KIT, 'icons'), LUCIDE = require('../lucide/index.cjs');
const EXTRA_ICONS = {
  footprint: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none"><ellipse cx="10" cy="15" rx="3.6" ry="5.2"/><circle cx="7.2" cy="7.4" r="1.25"/><circle cx="9.6" cy="6.1" r="1.35"/><circle cx="12.3" cy="6.3" r="1.3"/><circle cx="14.6" cy="7.7" r="1.15"/><circle cx="16.2" cy="9.8" r="1"/></svg>',
  claude: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><g transform="translate(12 12)">' + [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((r, i) => `<rect x="-1.1" y="-10" width="2.2" height="${i % 2 ? 7.5 : 9.5}" rx="1.1" transform="rotate(${r})"/>`).join('') + '</g></svg>',
};
function iconIds() { let f = []; try { f = fs.readdirSync(ICON_DIR).filter(x => x.endsWith('.svg')).map(x => x.slice(0, -4)); } catch {} return [...new Set([...Object.keys(EXTRA_ICONS), ...f])].sort(); }
function icon(name) {
  if (/^lucide:/.test(String(name))) { const l = String(name).slice(7); return LUCIDE.exists(l) ? LUCIDE.svg(l).replace(/\swidth="\d+"|\sheight="\d+"/g, '') : ''; } // a Lucide icon (ISC) by name, from the lucide-static package
  const n = String(name || '').replace(/[^a-z0-9-]/g, '');
  if (EXTRA_ICONS[n]) return EXTRA_ICONS[n];
  try { return fs.readFileSync(path.join(ICON_DIR, n + '.svg'), 'utf8').replace(/<\?xml[^>]*>/, '').replace(/\swidth="\d+"|\sheight="\d+"/g, ''); } catch { return ''; }
}
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif' };
function fill(str, assetsDir) {
  return String(str || '')
    .replace(/\{\{\s*icon:((?:lucide:)?[a-z0-9-]+)\s*\}\}/g, (_, n) => icon(n))
    .replace(/asset:([A-Za-z0-9._-]+)/g, (m, f) => {
      if (!assetsDir) return m;
      const p = path.join(assetsDir, f); if (!p.startsWith(assetsDir) || !fs.existsSync(p)) return m;
      return `data:${MIME[path.extname(f).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(p).toString('base64')}`;
    });
}
const FONTS = [['Inter Tight', 'InterTight-VF.ttf', '100 900'], ['JetBrains Mono', 'JetBrainsMono-VF.ttf', '100 800'], ['Oswald', 'Oswald-VF.ttf', '200 700'], ['Anton', 'Anton-Regular.ttf', '400'], ['Bebas Neue', 'BebasNeue-Regular.ttf', '400'], ['Archivo Black', 'ArchivoBlack-Regular.ttf', '400'], ['Sofia Sans Extra Condensed', 'SofiaSansExtraCondensed-VF.ttf', '100 900']];
function page(res, { frameUrl = n => n, only = null, transparent = false, assetsDir = null } = {}) {
  const th = res.theme, W = res.w, H = res.h;
  const fonts = FONTS.map(([f, file, wt]) => `@font-face{font-family:'${f}';src:url('${require('url').pathToFileURL(path.join(KIT, 'fonts', file)).href.replace(/'/g, '%27')}');font-weight:${wt};font-display:block}`).join('\n');
  const scenes = res.scenes.filter(s => !s.full && (!only || only.includes(s.id)));
  const body = scenes.map(s => {
    const layers = (s.layers || []).map(l => `<img class="mf-frames" data-frames="${esc(frameUrl(l.name))}" data-fps="${+l.fps || res.fps}" data-count="${+l.count || 0}" data-at="${+l.at || 0}" style="position:absolute;left:${+l.x || 0}px;top:${+l.y || 0}px;width:${+l.w || W}px;height:${+l.h || H}px;object-fit:contain${l.z != null ? ';z-index:' + (+l.z) : ''}" alt="">`).join('');
    return `<section class="scene" id="sc-${s.id}" data-start="${s.start}" data-end="${s.end}" data-layout='${JSON.stringify({ ...s.layout, header: !!s.header }).replace(/'/g, '&#39;')}'${s.bg ? ` style="background:${esc(s.bg)}"` : ''}>${fill(s.html, assetsDir)}${layers}</section>`;
  }).join('\n');
  const css = scenes.map(s => `#sc-${s.id}{${fill(s.css, assetsDir).replace(/<\/style/gi, '')}}`).join('\n');
  const anim = Object.fromEntries(scenes.map(s => [s.id, s.anim]));
  const runtime = fs.readFileSync(path.join(__dirname, 'runtime.js'), 'utf8'), layoutSrc = fs.readFileSync(path.join(__dirname, 'layout.cjs'), 'utf8');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
${INK.css}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:${transparent ? 'transparent' : th.base}}
*{box-sizing:border-box}
#stage{position:absolute;inset:0;overflow:hidden;font-family:${th.font};color:${th.fg};${transparent ? '' : 'background:' + LIB.backdrop(th)}}
.scene{position:absolute;inset:0;display:none}
.scene *{will-change:auto}
${LIB.baseCss(th)}
${css}</style></head><body><div id="stage">${body}</div>
<script>window.__ANIM=${JSON.stringify(anim).replace(/</g, '\\u003c')};window.__DUR=${res.duration};</script>
<script>${layoutSrc}</script>
<script>${runtime}</script></body></html>`;
}

// ---- tracks on disk ----
function load(name) { if (!okName(name)) throw new Error('track name: lower case letters, digits and dashes'); try { return JSON.parse(fs.readFileSync(trackFile(name), 'utf8')); } catch { return null; } }
function save(track) {
  const errs = check(track); if (errs.length) throw Object.assign(new Error('track: ' + errs.join('; ')), { code: 400 });
  // every cue must resolve
  resolve(track);
  fs.mkdirSync(trackDir(track.name), { recursive: true });
  const f = trackFile(track.name), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ ...track, updated: new Date().toISOString() }, null, 1) + '\n'); fs.renameSync(tmp, f);
  return track;
}
function list() { const dir = motionDir(); let d = []; try { d = fs.readdirSync(dir); } catch { return []; } return d.filter(n => okName(n) && fs.existsSync(trackFile(n))).map(n => { const t = load(n); return t && { name: n, duration: t.duration, scenes: (t.scenes || []).length, from: t.from || null, updated: t.updated || null }; }).filter(Boolean); }
function create({ name, duration, words = [], from = null, w = 1080, h = 960, fps = 30, theme = {}, music = null }) {
  const t = { name, w, h, fps, duration: r3(duration), from, theme, words, scenes: [], music, sfx: [] };
  return save(t);
}
// a fetched logo, a real screenshot or a matched mascot given as a file goes into the track's own assets, so a scene can name it by path
function takePictures(name, sc) {
  const real = p => { try { return fs.realpathSync(p); } catch { return null; } };
  const put = v => {
    if (!v || typeof v !== 'string' || /^(asset:|data:image\/)/i.test(v)) return v;
    const f = real(path.resolve(ROOT, v));
    const home = [ROOT, path.join(ROOT, 'jobs'), motionDir()].map(real).some(r => r && f && f.startsWith(r + path.sep));
    if (!home || !MIME[path.extname(f).toLowerCase()]) throw Object.assign(new Error(`no picture ${v} (a png, svg, jpg or webp in this install, or asset:<file>)`), { code: 400 });
    const dir = path.join(trackDir(name), 'assets'), pic = fs.readFileSync(f); let to = path.basename(f).replace(/[^A-Za-z0-9._-]+/g, '-');
    // another picture already has this name (every set of screenshots starts at 01.jpg)
    if (fs.existsSync(path.join(dir, to)) && !fs.readFileSync(path.join(dir, to)).equals(pic)) to = crypto.createHash('sha1').update(pic).digest('hex').slice(0, 8) + '-' + to;
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, to), pic); return 'asset:' + to;
  };
  const p = sc.params;
  if (p) { for (const k of ['logo', 'mascot', 'photo', 'map']) if (p[k]) p[k] = put(p[k]); if (Array.isArray(p.images)) p.images = p.images.map(put); if (sc.template === 'mascot-hop') for (const c of p.cards || []) if (c && c.logo) c.logo = put(c.logo); }
  for (const m of [].concat(sc.mascots || [])) m.src = put(m.src);
  return sc;
}
function upsertScene(name, scene) {
  const t = load(name); if (!t) throw Object.assign(new Error(`no track ${name}`), { code: 404 });
  const sc = JSON.parse(JSON.stringify(scene)); const errs = checkScene(sc); if (errs.length) throw Object.assign(new Error(`scene ${sc.id}: ` + errs.join('; ')), { code: 400 });
  takePictures(name, sc);
  const i = (t.scenes || []).findIndex(x => x.id === sc.id);
  t.scenes = t.scenes || []; if (i >= 0) t.scenes[i] = sc; else t.scenes.push(sc);
  save(t); return { track: t, replaced: i >= 0 };
}
function removeScene(name, id) { const t = load(name); if (!t) return false; const n = (t.scenes || []).length; t.scenes = (t.scenes || []).filter(x => x.id !== id); save(t); return t.scenes.length < n; }

// a new track from a banked teardown (kit/studio/td-bank.mjs): its words and length, ready for scenes
function fromBank(slug, name, opts = {}) {
  const dir = path.join(path.resolve(process.env.STUDIO_DIR || path.join(ROOT, 'jobs', '.studio')), 'teardowns', String(slug));
  const meta = readJson(path.join(dir, 'meta.json'), null); if (!meta) throw Object.assign(new Error(`no teardown ${slug} in the bank`), { code: 404 });
  const words = readJson(path.join(dir, 'words.json'), []);
  const t = create({ name: name || slug, duration: +meta.seconds || (words.length ? words[words.length - 1][1] + 1 : 30), words, from: slug, ...opts });
  return { track: t, reference: meta.video && fs.existsSync(meta.video) ? meta.video : null, frames: (meta.frames || []).map(f => path.join(dir, f)) };
}
const referenceOf = t => { if (!t || !t.from) return null; const m = readJson(path.join(path.resolve(process.env.STUDIO_DIR || path.join(ROOT, 'jobs', '.studio')), 'teardowns', t.from, 'meta.json'), null); return m && m.video && fs.existsSync(m.video) ? m.video : null; };

// the panel's spans on the reel, for cut.json "top" inserts (kit/split.cjs): one insert per stretch between full-frame gaps
// A full-frame track (9:16) covers the speaker, only while one of its scenes is up.
function inserts(res, file, { overlap = 0, fit = 'cover' } = {}) {
  if (res.h / res.w > 1.6) return res.scenes.filter(s => !s.full).map(s => ({ file, at: r3(s.start), dur: r3(s.end - s.start), in: r3(s.start), place: 'full', motion: res.name }));
  const gaps = res.scenes.filter(s => s.full).map(s => [s.start, s.end]).sort((a, b) => a[0] - b[0]);
  const spans = []; let at = 0;
  for (const [a, b] of gaps) { if (a - at > 0.05) spans.push([at, a]); at = Math.max(at, b); }
  if (res.duration - at > 0.05) spans.push([at, res.duration]);
  return spans.map(([a, b]) => ({ file, at: r3(a), dur: r3(b - a), in: r3(a), place: 'top', fit, overlap, motion: res.name }));
}

// scenes the agent made, kept for reuse in later tracks (motion/scenes/<id>.json)
const sceneLibDir = () => path.join(motionDir(), 'scenes');
function keepScene(sc, note) {
  const s = { id: sc.id, name: sc.name || sc.id, html: sc.html, css: sc.css, anim: sc.anim, note: note || null, made: new Date().toISOString() };
  const errs = [...checkMarkup(s.html, s.css), ...checkAnim(s.anim)]; if (!okId(s.id) || !s.html) errs.push('id and html');
  if (errs.length) throw Object.assign(new Error('scene: ' + errs.join('; ')), { code: 400 });
  fs.mkdirSync(sceneLibDir(), { recursive: true }); fs.writeFileSync(path.join(sceneLibDir(), s.id + '.json'), JSON.stringify(s, null, 1)); return s;
}
function keptScenes() { try { return fs.readdirSync(sceneLibDir()).filter(f => f.endsWith('.json')).map(f => { try { return JSON.parse(fs.readFileSync(path.join(sceneLibDir(), f), 'utf8')); } catch { return null; } }).filter(Boolean); } catch { return []; } }

module.exports = {
  LAYOUT, iconIds, cue: (v, w) => cue(v, w), fromBank, referenceOf, readJson, ROOT, KIT, motionDir, trackDir, trackFile, check, checkScene, checkMarkup, checkAnim, resolve, expand, page, icon, fill, load, save, list, create, upsertScene, removeScene, inserts, keepScene, keptScenes, FX, PROPS, EASES, okName, okId };
