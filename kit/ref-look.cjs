// What a reference's breakdown says it looks like: its own cuts, fonts, colours, which words it shows, on a plain neutral base (nothing of
// ours fills what it leaves out). Who wins over it is decided in kit/look.cjs. planCuts() puts its transitions on our cuts.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), RM = require('./reelmd.cjs'), SCN = require('./scenes.cjs'), CL = require('./caption-look.cjs'), { lum, satOf } = require('./teardown/palette.cjs');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const HEX = /^#[0-9a-f]{6}$/i, same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), r3 = x => +(+x).toFixed(3);

// what a transition of a reference can be, and the Studio transition that makes it
const TX_TYPES = { 'hard cut': 'cut', flash: 'flash', blur: 'blur', whip: 'whip-pan', 'zoom punch': 'zoom-punch', iris: 'iris', wipe: 'wipe', 'torn paper': 'torn-paper', 'film burn': 'film-burn', glitch: 'glitch-slice', shake: 'shake', 'match cut': 'match-cut', crossfade: 'crossfade', 'dip to black': 'dip-black', other: null };
const PLAIN = ['cut', 'match-cut'];
const straight = names => !!names?.length && names.every(n => PLAIN.includes(n));
function transitionPick(look, names) {
  if (straight(names)) return names;
  if (!names && straight(look?.log?.map(x => x.name))) return ['cut'];
  return names && !names.every(n => look?.own?.includes(n)) ? names : null;
}
const asDrawn = n => (n === 'glitch' ? 'glitch-slice' : n); // ours is a hit on a hard cut, theirs is drawn
// the base under a reference: plain hard cuts, white words, nothing of ours
const NEUTRAL = { name: 'reference', label: 'The reference, on a neutral base', theme: 'neutral', look: 'kinetic', fonts: 'anton', titles: true, finish: null, transition: 'cut', glitch: false, punch: false, cards: 'off', sfxMap: false, titleLayer: 'front' };

// is a reference's look in use? A saved style look, a Recreate, or any recipe a breakdown wrote (your own Reel.md is your look)
const byTeardown = recipe => /teardown/.test(String((((recipe || {}).card || {}).generator || {}).name || ''));
const uses = ({ look, recipe, recut }) => !!(look || (recipe && (recut || byTeardown(recipe))));

// ---------- transitions ----------
// The breakdown says this reference does not glitch: a cut it guessed that reads as one (kit/rules.cjs BARS) is a plain cut
const calm = recipe => /^(off|no|false)$/i.test(String((recipe.style || {}).glitch || ''));
// every cut of the reference, in order: [{ t, name, seconds, on }]. What the agent logged frame by frame wins over the breakdown's guess
function txLog(dir, recipe) {
  const known = n => (n && R.xfadeMode(n) !== undefined ? n : null); // one the agent built (learned:...) goes by its type
  const inv = dir && readJson(path.join(dir, 'effects.json')), tx = ((inv && inv.effects) || []).filter(e => e.kind === 'transition'), out = [];
  for (const e of tx) for (const x of e.times || []) out.push({ t: r3(x.start), name: known(String(e.studio_effect || '').replace(/^transition:/, '')) || TX_TYPES[e.type] || 'cut', seconds: r3(x.end - x.start), ...(x.on ? { on: x.on } : {}) });
  if (!tx.length) for (const s of (recipe.shots || []).slice(1)) out.push({ t: r3(s.start), name: s.transition && s.transition !== 'none' && !(calm(recipe) && R.BARS.has(s.transition)) ? String(s.transition) : 'cut' });
  for (const x of out) x.name = asDrawn(x.name);
  return out.filter(x => R.xfadeMode(x.name) !== undefined).sort((a, b) => a.t - b.t);
}
// What the breakdown measured and the agent, going through every frame, did not see is not there: moving text reads as a shaking
// camera, a round word as a sticker. While nobody listed the effects the answer is unlisted
const SEEN = { shake: /shak|handheld/i, sticker: /sticker|badge|seal|starburst|stamp/i, glitch: /glitch|scan ?lines/i };
const sawNo = (dir, what, unlisted = false) => { const inv = dir && readJson(path.join(dir, 'effects.json')); return inv ? !(inv.effects || []).some(e => SEEN[what].test(`${e.type || ''} ${e.studio_effect || ''} ${e.description || ''}`)) : unlisted; };
const pinned = s => !!(s.wordWas || s.wordCut || s.cadenceCut); // a cut put on a word (kit/word-edits.cjs)
// On segs (in place): as many of the reference's drawn transitions as it has among its cuts, each on the cut of ours at the
// matching moment (how far in, and whether the picture changes place there); every other cut is a plain hard cut.
// refAt(i): for a Recreate, when the reference's shot behind piece i starts. only: the transitions the person picked. A pinned cut stays as it is.
function planCuts({ segs, log = [], refDur, refAt = null, only = null }) {
  if (only) only = only.map(asDrawn);
  let t = 0; const at = segs.map(s => { const x = t; t += s.out - s.in + (s.pad || 0); return x; }), ok = n => !only || only.includes(n), out = [];
  const put = (i, x) => { segs[i].transition = x.name; if (x.seconds >= 0.08 && !PLAIN.includes(x.name)) segs[i].transitionDur = Math.min(0.8, x.seconds); out.push({ t: r3(at[i]), name: x.name, ref: x.t }); };
  segs.forEach((s, i) => {
    if (pinned(s) && !straight(only) && !(s.cadenceCut && !s.wordWas && !s.wordCut)) return;
    delete s.transitionDur;
    if (i) s.transition = straight(only) && PLAIN.includes(s.transition) ? s.transition : 'cut';
  });
  const drawn = log.filter(x => !PLAIN.includes(x.name) && ok(x.name));
  if (refAt) segs.forEach((s, i) => { const r = i && !pinned(s) ? refAt(i) : null, x = r == null ? null : drawn.filter(q => Math.abs(q.t - r) < 0.4).sort((a, b) => Math.abs(a.t - r) - Math.abs(b.t - r))[0]; if (x) put(i, x); });
  else {
    // a transition the person picked that this reference does not have goes where one of its own would
    const list = [...drawn, ...(only && only.length < 9 ? only.filter(n => !PLAIN.includes(n) && !drawn.some(x => x.name === n)).map((name, k) => ({ t: (refDur || t) * (k + 1) / (only.length + 1), name })) : [])].sort((a, b) => a.t - b.t);
    const cuts = segs.map((s, i) => i).slice(1).filter(i => !pinned(segs[i])), n = list.length ? Math.min(cuts.length, Math.max(new Set(list.map(x => x.name)).size, Math.round(cuts.length * list.length / Math.max(list.length, log.length)))) : 0, free = new Set(cuts), place = i => segs[i].file !== segs[i - 1].file;
    for (let k = 0; k < n && free.size; k++) {
      const x = list[Math.floor(k * list.length / n)], far = i => Math.abs(at[i] / t - x.t / (refDur || t)) + (place(i) ? 0 : 0.15), i = [...free].sort((a, b) => far(a) - far(b))[0];
      free.delete(i); put(i, x);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---------- fonts ----------
const faceOf = family => { const k = Object.entries(R.fontFaces()).find(([, f]) => f.family.toLowerCase() === String(family || '').toLowerCase()); return k ? k[0] : null; };
const { isAccent } = require('./phrase-titles.cjs');
// the face of each title role: what studio_match_font found (fonts.json beside the breakdown), else the breakdown's own read.
// An accent face only where the reference sets words in italic or script
function fontRoles(dir, recipe) {
  const saved = (dir && (readJson(path.join(dir, 'fonts.json')) || {}).roles) || {}, st = recipe.style || {}, out = {};
  for (const k of R.FONT_ROLES) if (saved[k] && R.fontFaces()[saved[k].font]) out[k] = saved[k].font;
  if (!out.hero) { const f = faceOf(st['font-face']); if (f && !isAccent(R.fontFaces()[f].kind)) out.hero = f; }
  // nobody compared its letters yet: the nearest kind we ship
  const a = !out.accent && (recipe.titles || []).find(t => isAccent(t.font)), caps = a && typeof a.key === 'string' && a.key === a.key.toUpperCase();
  if (a) out.accent = /serif/.test(a.font) ? 'playfair-italic' : /sans/.test(a.font) ? 'poppins-italic' : caps || a.font === 'brush' ? 'protest-revolution' : 'kaushan-script';
  return R.fontRules(out).roles;
}

// ---------- colours ----------
// x (graphics, a saved look) in the colours the person said yes to, mine: [key, small, accent]. was: the key and the small colour it has now, which
// become theirs. Any other colour becomes the one of theirs, or black, nearest in brightness, so words stay readable on their box. White, grey and black stay
const recolor = (x, mine, was = []) => JSON.parse(JSON.stringify(x).replace(/#[0-9a-f]{6}\b/gi, h => (satOf(h) < 0.2 || mine.includes(h.toLowerCase()) ? h : mine[was.indexOf(h.toLowerCase())] || [...mine, '#111111'].reduce((a, b) => (Math.abs(lum(b) - lum(h)) < Math.abs(lum(a) - lum(h)) ? b : a)))));
// the key and the small colour of a reference, from its recipe's or look's Style lines
const ownColors = (st = {}) => [st['title-key-color'], st['title-partner-color'] || CL.small(st)].map(x => String(x || '').toLowerCase()); // captions with a hue are no small words (kit/caption-look.cjs)
// the graphics a reference brought, recoloured. What the person or their agent put on a word or made keeps the colours it was given
const dress = (flips, mine, was) => flips.map(f => (f.mode === 0 || f.mode === R.TITLE_MODE || (f.scene ? (SCN.get(f.scene) || {}).by === 'agent' : f.wordEdit) ? f : recolor(f, mine, was)));

// ---------- the look ----------
// Does the reference show every word it says? With running captions it does; without, its titles have to carry them. Under 60
// percent the words with no title are left off here too
function everyWord(dir, recipe) {
  const said = ((dir && readJson(path.join(dir, 'speech.json'))) || {}).words || [], shown = (recipe.titles || []).reduce((n, t) => n + String(t.text || '').split(/[\s/|]+/).filter(Boolean).length, 0);
  return !/^(off|no|false)$/i.test(String((recipe.style || {})['running-captions'] || '')) || !said.length || !shown || shown >= said.length * 0.6;
}
// What the breakdown says the reel looks like, on the neutral base. Who wins over it is decided in kit/look.cjs resolve().
// recipe: the parsed Reel.md, or a style look's (then look is that style look)
function breakdown({ recipe, look = null, recut = false }) {
  const dir = recipe.file && !look ? path.dirname(path.resolve(recipe.file)) : null; recipe = { ...recipe, style: { ...recipe.style, ...CL.lines(dir, recipe.style) } };
  const st = recipe.style, shots = recipe.shots || [];
  const preset = { ...NEUTRAL, ...RM.toPreset({ ...recipe, brand: { ...recipe.brand, preset: 'none', theme: 'none' } }), theme: 'neutral', transition: 'cut', glitch: false };
  if (!preset.fonts || preset.fonts === 'theme') preset.fonts = NEUTRAL.fonts;
  // zoom punches only where the reference has them. An older breakdown wrote our own pair (shot 2 and the last) into every recipe
  const big = shots.filter(s => s.punch === 'big').map(s => shots.indexOf(s) + 1);
  preset.punch = !look && big.length > 0 && !(byTeardown(recipe) && same(big, [2, shots.length]));
  const palette = preset.colors || [], hex = (...l) => l.find(x => HEX.test(x || '')) || null;
  return {
    reference: (look && look.from && look.from.reference) || ((recipe.card || {}).source || {}).file || null, mode: look ? 'look' : recut ? 'recreate' : 'recipe', dir, preset,
    colors: { key: hex(st['title-key-color'], require('./recreate.cjs').accentFor({ colors: palette })), small: hex(st['title-partner-color'], st['caption-color']), palette },
    fonts: (look && look.fontRoles) || fontRoles(dir, recipe), own: [...new Set([st.transition, ...shots.map(x => x.transition)].filter(Boolean))],
    log: (look && (look.transitions || {}).log) || txLog(dir, recipe), everyWord: look ? (look.captions || {}).everyWord !== false : everyWord(dir, recipe),
    refDur: +((look && look.from && look.from.duration) || ((recipe.card || {}).source || {}).duration) || null, absent: Object.keys(SEEN).filter(k => sawNo(dir, k, k === 'glitch' && calm(recipe))),
  };
}
module.exports = { transitionPick, straight, TX_TYPES, uses, txLog, sawNo, planCuts, fontRoles, isAccent, everyWord, recolor, dress, ownColors, breakdown };
