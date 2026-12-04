// The look of a draft that copies a reference, resolved in one place (LOOK-PATH.md says how it got here).
//   resolve()   the reference's breakdown plus what the person picked or signed off -> one look object, build/look.json
//   planCuts()  the reference's own transitions on our cuts
//   seal()      cut.json, captions.js and theme.js put in line with that object, at the end of a draft and before every
//               render, so the renderers read nothing else. What tried to change it is said in the log and taken back
// Our own style (a pack, a preset, a theme, glitch cuts, the opening glitch, the house grade) never fills what the reference
// leaves out: the neutral base below does. The person's own edits (card edits, word edits, pins) are kept.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), RM = require('./reelmd.cjs'), SCN = require('./scenes.cjs'), { lum, satOf } = require('./teardown/palette.cjs');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const HEX = /^#[0-9a-f]{6}$/i, same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), r3 = x => +(+x).toFixed(3);

// what a transition of a reference can be, and the Studio transition that makes it
const TX_TYPES = { 'hard cut': 'cut', flash: 'flash', blur: 'blur', whip: 'whip-pan', 'zoom punch': 'zoom-punch', iris: 'iris', wipe: 'wipe', 'torn paper': 'torn-paper', glitch: 'glitch-slice', shake: 'shake', 'match cut': 'match-cut', crossfade: 'crossfade', 'dip to black': 'dip-black', other: null };
const PLAIN = ['cut', 'match-cut'];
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
const pinned = s => !!(s.wordWas || s.wordCut); // a cut put on a word (kit/word-edits.cjs)
// On segs (in place): as many of the reference's drawn transitions as it has among its cuts, each on the cut of ours at the
// matching moment (how far in, and whether the picture changes place there); every other cut is a plain hard cut.
// refAt(i): for a Recreate, when the reference's shot behind piece i starts. only: the transitions the person picked. A pinned cut stays as it is.
function planCuts({ segs, log = [], refDur, refAt = null, only = null }) {
  if (only) only = only.map(asDrawn);
  let t = 0; const at = segs.map(s => { const x = t; t += s.out - s.in + (s.pad || 0); return x; }), ok = n => !only || only.includes(n), out = [];
  const put = (i, x) => { segs[i].transition = x.name; if (x.seconds >= 0.08 && !PLAIN.includes(x.name)) segs[i].transitionDur = Math.min(0.8, x.seconds); out.push({ t: r3(at[i]), name: x.name, ref: x.t }); };
  segs.forEach((s, i) => { if (pinned(s)) return; delete s.transitionDur; if (i) s.transition = 'cut'; });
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
  if (a) out.accent = /serif/.test(a.font) ? 'playfair-italic' : /sans/.test(a.font) ? 'poppins-italic' : caps || a.font === 'brush' ? 'knewave' : 'kaushan-script';
  return out;
}

// ---------- colours ----------
// x (graphics, a saved look) in the colours the person said yes to, mine: [key, small, accent]. was: the key and the small colour it has now, which
// become theirs. Any other colour becomes the one of theirs, or black, nearest in brightness, so words stay readable on their box. White, grey and black stay
const recolor = (x, mine, was = []) => JSON.parse(JSON.stringify(x).replace(/#[0-9a-f]{6}\b/gi, h => (satOf(h) < 0.2 || mine.includes(h.toLowerCase()) ? h : mine[was.indexOf(h.toLowerCase())] || [...mine, '#111111'].reduce((a, b) => (Math.abs(lum(b) - lum(h)) < Math.abs(lum(a) - lum(h)) ? b : a)))));
// the key and the small colour of a reference, from its recipe's or look's Style lines
const ownColors = (st = {}) => [st['title-key-color'], st['title-partner-color'] || st['caption-color']].map(x => String(x || '').toLowerCase());
// the graphics a reference brought, recoloured. What the person or their agent put on a word or made keeps the colours it was given
const dress = (flips, mine, was) => flips.map(f => (f.mode === 0 || f.mode === R.TITLE_MODE || (f.scene ? (SCN.get(f.scene) || {}).by === 'agent' : f.wordEdit) ? f : recolor(f, mine, was)));

// ---------- the look ----------
// Does the reference show every word it says? With running captions it does; without, its titles have to carry them. Under 60
// percent the words with no title are left off here too
function everyWord(dir, recipe) {
  const said = ((dir && readJson(path.join(dir, 'speech.json'))) || {}).words || [], shown = (recipe.titles || []).reduce((n, t) => n + String(t.text || '').split(/[\s/|]+/).filter(Boolean).length, 0);
  return !/^(off|no|false)$/i.test(String((recipe.style || {})['running-captions'] || '')) || !said.length || !shown || shown >= said.length * 0.6;
}
// recipe: the parsed Reel.md, or a style look's (then look is that style look). picks: what the person chose for this video and said yes to
function resolve({ recipe, look = null, recut = false, picks = {} }) {
  const dir = recipe.file && !look ? path.dirname(path.resolve(recipe.file)) : null, st = recipe.style || {}, shots = recipe.shots || [];
  const preset = { ...NEUTRAL, ...RM.toPreset({ ...recipe, brand: { ...recipe.brand, preset: 'none', theme: 'none' } }), theme: 'neutral', transition: 'cut', glitch: false };
  if (!preset.fonts || preset.fonts === 'theme') preset.fonts = NEUTRAL.fonts;
  // zoom punches only where the reference has them. An older breakdown wrote our own pair (shot 2 and the last) into every recipe
  const big = shots.filter(s => s.punch === 'big').map(s => shots.indexOf(s) + 1);
  preset.punch = !look && big.length > 0 && !(byTeardown(recipe) && same(big, [2, shots.length]));
  const cols = preset.colors || [], hex = (...l) => (l.find(x => HEX.test(x || '')) || '#ffffff').toLowerCase(), pc = picks.colors || {};
  const key = hex(pc.key, st['title-key-color'], require('./recreate.cjs').accentFor({ colors: cols })), small = hex(pc.small, st['title-partner-color'], st['caption-color']);
  // the reference's third colour is drawn until the person says which colours to use. From then on only one they kept or picked is
  const accent = pc.key ? pc.accent : cols.find(x => HEX.test(x) && ![key, small].includes(x.toLowerCase())), colors = { key, small, ...(accent ? { accent: accent.toLowerCase() } : {}) };
  return {
    version: 1, reference: (look && look.from && look.from.reference) || ((recipe.card || {}).source || {}).file || null, mode: look ? 'look' : recut ? 'recreate' : 'recipe', signedOff: picks.signedOff || {},
    preset: pc.key ? { ...recolor(preset, Object.values(colors), ownColors(st)), colors: Object.values(colors) } : preset, colors,
    fonts: { ...((look && look.fontRoles) || fontRoles(dir, recipe)), ...(picks.fonts || {}) },
    log: (look && (look.transitions || {}).log) || txLog(dir, recipe), everyWord: look ? (look.captions || {}).everyWord !== false : everyWord(dir, recipe),
    refDur: +((look && look.from && look.from.duration) || ((recipe.card || {}).source || {}).duration) || null, shakes: [], absent: Object.keys(SEEN).filter(k => sawNo(dir, k, k === 'glitch' && calm(recipe))),
  };
}
// build/theme.js: the neutral theme (or one the person picked) in the reference's colours
function writeTheme(build, look) {
  const c = look.colors;
  fs.writeFileSync(path.join(build, 'theme.js'), fs.readFileSync(path.join(__dirname, 'themes', (look.theme || 'neutral') + '.js'), 'utf8') + `\n// the reference's colours (kit/ref-look.cjs)\nwindow.THEME.name = 'reference';\nObject.assign(window.THEME.colors, { accent: '${c.key}', text: '${c.small}' });\n`);
}

const read = build => readJson(path.join(build, 'look.json'));
const write = (build, look) => { fs.writeFileSync(path.join(build, 'look.json'), JSON.stringify(look, null, 1) + '\n'); return look; };
const drop = build => fs.rmSync(path.join(build, 'look.json'), { force: true });
const CUT = ['glitch', 'grade', 'punch', 'finish', 'hits', 'dropHits'];
const CAPS = ['captionStyle', 'fonts', 'fontRoles', 'lockup', 'titleLayer', 'titleEntrance', 'titleFlicker', 'titleEffect', 'titleExit', 'captionPosition', 'captionColor', 'captionOutline', 'captionShadow', 'captionCase', 'captionSize', 'captionPlate', 'captionAt', 'runningCaptions', 'everyWord', 'glitchAt', 'bursts'];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const cutsAt = cut => { let t = 0; return (cut.segs || []).map(s => { const at = r3(t); t += s.out - s.in + (s.pad || 0); return { at, s }; }); };
// a transition the person or the agent put on a word, or one held back by "transitions on topic changes only"
const own = s => pinned(s) || 'heldTransition' in s;
const open = build => ({ look: read(build), cut: readJson(path.join(build, 'cut.json')), caps: fs.existsSync(path.join(build, 'captions.js')) ? R.readCaptions(path.join(build, 'captions.js')) : null });
const save = (build, cut, caps) => { fs.writeFileSync(path.join(build, 'cut.json'), JSON.stringify(cut, null, 1)); fs.writeFileSync(path.join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); };
const note = (look, cut, caps) => Object.assign(look, { cut: pick(cut, CUT), captions: pick(caps, CAPS), fadeIn: ((cut.segs || [])[0] || {}).fadeIn, transitions: cutsAt(cut).slice(1).filter(x => !own(x.s)).map(x => ({ t: x.at, name: x.s.transition || 'cut' })) });

// The end of a draft: what the reference does not set goes to the neutral base, and what is left is the look
function settle(build) {
  const { look, cut, caps } = open(build); if (!look || !cut || !caps) return;
  const hits = [...(look.shakes || []), ...((cut.wordHits || {}).added || [])];
  Object.assign(cut, { glitch: false, grade: false, punch: false, hits: (cut.hits || []).filter(h => hits.some(x => Math.abs(x[0] - h[0]) < 0.15)) }); delete cut.dropHits;
  if ((cut.segs || [])[0]) cut.segs[0].fadeIn = 0;
  Object.assign(caps, { titleEntrance: caps.titleEntrance || 'none', titleFlicker: false, glitchAt: [], bursts: [], lockup: { ...(caps.lockup || {}), heroColor: look.colors.key, partnerColor: look.colors.small, accentColor: look.colors.accent } });
  if (Object.keys(look.fonts).length) caps.fontRoles = look.fonts;
  if (look.everyWord === false) caps.everyWord = false;
  save(build, cut, caps); writeTheme(build, look); write(build, note(look, cut, caps));
}
// A render starts: what was changed since the draft was changed by hand, so it is part of the look from here on
function adopt(build) {
  const { look, cut, caps } = open(build); if (!look || !cut || !caps) return;
  const lk = caps.lockup || {}; look.colors = { key: lk.heroColor || look.colors.key, small: lk.partnerColor || look.colors.small, accent: lk.accentColor }; look.fonts = caps.fontRoles || {}; look.signedOff = readJson(path.join(path.dirname(build), 'look-choices.json')) || look.signedOff;
  write(build, note(look, cut, caps));
}
// Just before anything is drawn: what a step of ours changed since is taken back. Returns a line for each
function seal(build) {
  const { look, cut, caps } = open(build), said = []; if (!look || !look.captions || !cut || !caps) return said;
  const back = (o, k, v, what) => { if (same(o[k], v)) return; said.push(`WARNING: the reference sets the look, so this was taken back: ${what || k} ${JSON.stringify(o[k] ?? null)}`.slice(0, 220)); if (v === undefined) delete o[k]; else o[k] = v; };
  for (const k of CAPS) back(caps, k, look.captions[k]);
  for (const k of CUT) back(cut, k, look.cut[k]);
  if ((cut.segs || [])[0]) back(cut.segs[0], 'fadeIn', look.fadeIn, 'a fade in of');
  for (const { at, s } of cutsAt(cut).slice(1)) { const x = own(s) ? null : look.transitions.find(q => Math.abs(q.t - at) < 0.02); if (x) back(s, 'transition', x.name, `the cut at ${at}s by`); }
  if (said.length) save(build, cut, caps);
  writeTheme(build, look); return said;
}
module.exports = { TX_TYPES, NEUTRAL, uses, txLog, sawNo, planCuts, fontRoles, isAccent, everyWord, recolor, dress, ownColors, resolve, read, write, drop, settle, adopt, seal };
