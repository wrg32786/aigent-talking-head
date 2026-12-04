// Effects, graphics and cuts pinned to a word you say: jobs/<job>/word-edits.json, applied on every draft and render
// (kit/reel.cjs). Kept by word, not by time, so a new cut never moves them off their words.
//   { titles: [{ say, nth, effect, text, key, layer, shadow, contrast, color, seconds }],   a title on those words
//     graphics: [{ say, nth, graphic, fields, seconds }],                                    a graphic (kit/graphics.json)
//     effects: [{ say, nth, effect, fields, seconds }],                                      one of the 51 effects (effects/catalog.json), drawn by the render
//     cuts: [{ say, nth, edge, transition, seconds, on }],                                   a cut at the start or end of the word
//     shade: [{ say, nth, shadow, contrast, seconds }] }                                     every title and caption from that word on
// A graphic can also be a scene you built (a ref-... id, kit/scenes.cjs). "learned" names the saved effect an edit came from
// (kit/studio/memory.mjs), "plan" marks what the plan put there (kit/studio/beat-plan.mjs), so a new plan replaces only its own.
// Applying twice gives the same files: what an earlier pass did is taken back first.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), S = require('./spoken.cjs'), CE = require('./card-edits.cjs'), PT = require('./phrase-titles.cjs');
const SCN = require('./scenes.cjs');
const GFX = JSON.parse(fs.readFileSync(path.join(__dirname, 'graphics.json'), 'utf8')).graphics;
const FXC = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'effects', 'catalog.json'), 'utf8')).effects;

const KINDS = ['titles', 'graphics', 'effects', 'cuts', 'shade'], SHADOWS = ['none', 'soft', 'strong'], LAYERS = ['front', 'behind'], STACKS = ['italic-over', 'slash'];
const KEYS = { titles: ['effect', 'text', 'key', 'layer', 'shadow', 'contrast', 'color', 'seconds'], graphics: ['graphic', 'fields', 'seconds'], effects: ['effect', 'fields', 'seconds'], cuts: ['edge', 'transition', 'seconds', 'on'], shade: ['shadow', 'contrast', 'seconds'] };
const EMPTY = () => ({ titles: [], graphics: [], effects: [], cuts: [], shade: [] });
const fileOf = jobDir => path.join(jobDir, 'word-edits.json');
const r3 = x => +(+x).toFixed(3), clean = w => String(w).replace(/^[^\p{L}\p{N}$#@]+|[.,;:!?"”)]+$/gu, '');
const norm = s => String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}$%]+/u).filter(Boolean);

// a catalog id -> what it sets on a title, or null
function lookOf(effect) {
  const [kind, id] = String(effect).split(':');
  if (kind === 'titleStyle' && STACKS.includes(id)) return { stack: id };
  if (kind === 'titleBuild' && R.TITLE_BUILDS.includes(id)) return { build: id };
  if (kind === 'titleEffect' && R.TITLE_EFFECTS.includes(id)) return { effect: id };
  if (kind === 'titleExit' && R.TITLE_EXITS.includes(id)) return { exit: id };
  if (kind === 'entrance' && R.ENTRANCES.includes(id)) return { entrance: id };
  if (kind === 'titleLayer' && LAYERS.includes(id)) return { layer: id };
  return null;
}
const effectsOf = t => (Array.isArray(t.effect) ? t.effect : t.effect ? [t.effect] : []);

function validate(x) {
  const errs = [], out = EMPTY();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { errs: [`word edits must be an object: { ${KINDS.join(', ')} }`], edits: out };
  for (const k of Object.keys(x)) if (!KINDS.includes(k)) errs.push(`unknown key "${k}" (use ${KINDS.join(', ')})`);
  for (const kind of KINDS) {
    const list = x[kind] === undefined ? [] : x[kind]; if (!Array.isArray(list)) { errs.push(`${kind} must be a list`); continue; }
    list.forEach((e, i) => {
      const no = m => errs.push(`${kind}[${i}]: ${m}`), num = (k, a, b) => { if (e[k] !== undefined && !(typeof e[k] === 'number' && e[k] >= a && e[k] <= b)) no(`${k} is a number from ${a} to ${b}`); };
      if (!e || typeof e !== 'object' || !norm(e.say).length) return no('say: the word or phrase as it is said');
      for (const k of Object.keys(e)) if (!['say', 'nth', 'learned', 'plan', ...KEYS[kind]].includes(k)) no(`unknown key "${k}"`);
      num('nth', 1, 99); num('contrast', 0, 1); num('seconds', kind === 'cuts' ? 0.04 : 0.3, kind === 'cuts' ? 1 : 30);
      if (e.shadow !== undefined && !SHADOWS.includes(e.shadow)) no(`shadow is ${SHADOWS.join(', ')}`);
      if (e.layer !== undefined && !LAYERS.includes(e.layer)) no(`layer is ${LAYERS.join(' or ')}`);
      if (e.color !== undefined && !/^#[0-9a-f]{6}$/i.test(e.color)) no('color is #rrggbb');
      if (kind === 'titles') {
        for (const f of effectsOf(e)) if (!lookOf(f)) no(`${f} cannot go on a title (use titleStyle, titleBuild, titleEffect, titleExit, entrance or titleLayer ids from studio_effect_catalog)`);
        if (e.text !== undefined && !(typeof e.text === 'string' && e.text.trim() && e.text.length <= 80)) no('text is up to 80 characters');
        if (effectsOf(e).includes('titleStyle:italic-over') && norm(e.text || e.say).length < 2) no('italic-over needs two words or more: one bold, one to lay over it');
      }
      if (kind === 'effects') { const f = FXC.find(q => q.name === e.effect), has = k => (e.fields || {})[k] !== undefined && (e.fields || {})[k] !== '', need = f && [...f.required, ...(f.fromProfile || []), ...Object.entries(f.requiredIf || {}).flatMap(([k, m]) => m[(e.fields || {})[k]] || [])].filter(k => !has(k));
        if (!f) no(`no effect ${e.effect}`); else if (need.length) no(`${e.effect} needs fields.${need.join(', fields.')} (${need.map(k => f.options[k] || 'your words').join('; ')})`); }
      if (kind === 'graphics' && /^ref-/.test(e.graphic || '')) { if (!SCN.get(e.graphic)) no(`no scene ${e.graphic}`); }
      else if (kind === 'graphics') { const g = GFX.find(q => q.id === e.graphic); if (!g) no(`no graphic ${e.graphic}`); else for (const k of (g.required || []).filter(k => k !== 'text')) if (!(e.fields || {})[k]) no(`${e.graphic} needs fields.${k}`); }
      if (kind === 'cuts') {
        if (!e.transition || R.xfadeMode(e.transition) === undefined) no(`no transition ${e.transition} (studio_effect_catalog kind transition)`);
        if (e.edge !== undefined && !['start', 'end'].includes(e.edge)) no('edge is start or end');
        if (e.on !== undefined && !['scene', 'broll'].includes(e.on)) no('on is scene or broll');
      }
      out[kind].push(e);
    });
  }
  return { errs, edits: out };
}
function read(jobDir) {
  if (!fs.existsSync(fileOf(jobDir))) return null;
  const v = validate(JSON.parse(fs.readFileSync(fileOf(jobDir), 'utf8')));
  if (v.errs.length) throw new Error('word-edits.json problems:\n- ' + v.errs.join('\n- '));
  return v.edits;
}
const idOf = e => norm(e.say).join(' ') + '#' + (e.nth || 1) + (e.edge || '');
// a new edit takes the place of a saved one of the same kind on the same words
const merge = (old, add) => Object.fromEntries(KINDS.map(k => [k, [...((old || {})[k] || []).filter(o => !((add || {})[k] || []).some(n => idOf(n) === idOf(o))), ...((add || {})[k] || [])]]));
function write(jobDir, x) {
  const v = validate(x); if (v.errs.length) throw new Error(v.errs.join('; '));
  fs.writeFileSync(fileOf(jobDir), JSON.stringify(v.edits, null, 1) + '\n'); return v.edits;
}

// where a phrase is said: { i, n, start, end } on the reel's clock, or null. words: [{ start, end, word }]
function find(words, say, nth = 1) {
  const want = norm(say), toks = words.flatMap((w, i) => norm(w.word).map(t => [t, i])); let seen = 0;
  for (let a = 0; a + want.length <= toks.length; a++) if (want.every((t, k) => toks[a + k][0] === t) && ++seen === nth) {
    const i = toks[a][1], j = toks[a + want.length - 1][1]; return { i, n: j - i + 1, start: words[i].start, end: words[j].end };
  }
  return null;
}

function applyCaptions(caps, edits, words, log = []) {
  const T = R.TITLE_MODE, hits = (a, b) => a.start < b.end - 0.02 && b.start < a.end - 0.02;
  let flips = (caps.flips || []).filter(f => !f.wordEdit);
  const at = (e, what) => { const w = find(words, e.say, e.nth || 1); if (!w) log.push(`WARNING: ${what} on "${e.say}" left out: those words are not said in this cut`); return w; };
  const rows = edits.titles.map(e => ({ e, w: at(e, 'the title') })).filter(x => x.w).sort((a, b) => a.w.start - b.w.start);
  rows.forEach(({ e, w }, i) => {
    const said = words.slice(w.i, w.i + w.n), text = e.text ? e.text.trim() : said.map(x => clean(x.word)).join(' '), toks = text.split(/[\s|]+/).filter(Boolean), look = Object.assign({}, ...effectsOf(e).map(lookOf));
    // a title that was already up here gives way; one that shows its words as they are said keeps the ones round this phrase
    const next = rows[i + 1], end = r3(Math.max(w.end, Math.min(w.start + (e.seconds || Math.max(1.4, w.end - w.start + 0.6)), next ? next.w.start - 0.04 : Infinity))), me = { start: r3(w.start), end };
    flips = flips.flatMap(f => {
      if (f.mode !== T || !hits(f, me)) return [f];
      if (caps.runningCaptions !== false || !Array.isArray(f.words)) return [];
      return [f.words.filter(x => x[0] < me.start - 0.02), f.words.filter(x => x[0] >= w.end - 0.02)].flatMap((ws, k) => (ws.length ? [{ ...f, start: k ? Math.max(ws[0][0], me.end) : f.start, end: k ? Math.max(f.end, me.end + 0.5) : me.start, words: ws, text: ws.map(x => x[2]).join(' '), key: undefined, hero: undefined }] : []));
    });
    // the next words may come while this title is still up: what follows waits for it
    const q = ' ' + norm(text + ' ' + e.say).join(' ') + ' ';
    flips = flips.filter(f => !(f.mode === 0 && f.start >= me.start - 0.05 && f.end <= me.end + 0.05 && norm(f.text).length && q.includes(' ' + norm(f.text).join(' ') + ' ')));
    const ki = PT.keyIndex(toks.map(word => ({ word }))), key = e.key || toks[ki < 0 ? toks.reduce((b, t, j) => (t.length > toks[b].length ? j : b), 0) : ki];
    flips.push({ ...me, mode: T, text, key, phrase: true, snap: false, build: 'word', ...look, ...(toks.length === said.length ? { words: said.map((x, j) => [r3(x.start), r3(x.end), toks[j]]) } : {}),
      ...Object.fromEntries(['layer', 'shadow', 'contrast', 'color'].filter(k => e[k] !== undefined).map(k => [k, e[k]])), wordEdit: true });
    log.push(`word edit: "${text}" at ${me.start}s${effectsOf(e).length ? ` (${effectsOf(e).join(', ')})` : ''}`);
  });
  for (const e of edits.graphics) {
    const w = at(e, e.graphic), g = GFX.find(x => x.id === e.graphic), sc = g ? null : SCN.get(e.graphic); if (!w) continue;
    if (!g) { // a scene you built: its own look, with the words said there
      if (!sc) { log.push(`WARNING: the scene ${e.graphic} on "${e.say}" left out: it is not in the library any more`); continue; }
      const said = words.slice(w.i, w.i + w.n).map(x => clean(x.word)).join(' ');
      flips.push({ start: r3(w.start), end: r3(w.start + (e.seconds || sc.seconds + 0.2)), ...SCN.asFlip(sc, (e.fields || {}).text || said), wordEdit: true });
      log.push(`word edit: ${sc.name} at ${r3(w.start)}s`); continue;
    }
    flips.push({ ...g.defaults, text: words.slice(w.i, w.i + w.n).map(x => clean(x.word)).join(' '), ...(e.fields || {}), start: r3(w.start), end: r3(w.start + (e.seconds || 2)), mode: g.mode, wordEdit: true });
    log.push(`word edit: ${e.graphic} at ${r3(w.start)}s`);
  }
  caps.flips = flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
  const shade = edits.shade.map(e => ({ e, w: at(e, 'the shadow') })).filter(x => x.w).map(({ e, w }) => ({ start: r3(w.start), end: r3(Math.max(w.end, w.start + (e.seconds || 3))), ...(e.shadow !== undefined ? { shadow: e.shadow } : {}), ...(e.contrast !== undefined ? { contrast: e.contrast } : {}) }));
  if (shade.length) caps.shade = shade; else delete caps.shade;
  return log;
}

// the 51 effects that sit on a word, as the effects pass takes them (kit/fx.cjs): [{ fx, start, end, ...fields }]. len: the reel's length
function fxOf(edits, words, len = Infinity) {
  return ((edits || {}).effects || []).flatMap(e => {
    const w = find(words, e.say, e.nth || 1), f = FXC.find(q => q.name === e.effect); if (!w || !f) return [];
    const start = r3(w.start), end = r3(Math.min(len, w.start + (e.seconds || Math.max(f.duration[0], Math.min(f.duration[1], w.end - w.start + 1)))));
    return end - start >= 0.4 ? [{ ...(e.fields || {}), fx: e.effect, start, end }] : [];
  }).sort((a, b) => a.start - b.start);
}

const fxFor = jobDir => { const b = path.join(jobDir, 'build'), cut = JSON.parse(fs.readFileSync(path.join(b, 'cut.json'), 'utf8')); return fxOf(read(jobDir), S.timeline(cut.segs, b), R.timeline(cut).total); };

const NEAR = 0.35; // a cut this close to the word moves to it, or takes the transition as it is
function applyCut(cut, edits, words, log = []) {
  cut.segs = CE.joined(cut.segs);
  for (const s of cut.segs) if ('wordWas' in s) { const { transition, transitionDur } = s.wordWas; delete s.wordWas; delete s.transition; delete s.transitionDur; if (transition != null) s.transition = transition; if (transitionDur != null) s.transitionDur = transitionDur; }
  for (const s of cut.inserts || []) if (s.wordWas) { const w = s.wordWas; delete s.wordWas; delete s.cutIn; delete s.cutOut; Object.assign(s, w); }
  if (cut.wordHits) { cut.hits = (cut.hits || []).filter(h => !cut.wordHits.added.some(a => a[0] === h[0])).concat(cut.wordHits.held); delete cut.wordHits; }
  const WH = { added: [], held: [] };
  for (const e of edits.cuts) {
    const w = find(words, e.say, e.nth || 1); if (!w) { log.push(`WARNING: the ${e.transition} cut on "${e.say}" left out: those words are not said in this cut`); continue; }
    const T = r3(Math.round((e.edge === 'end' ? w.end : w.start) * 24) / 24), dur = e.seconds, inserts = (cut.inserts || []).filter(x => +x.dur > 0 && !x.skip);
    // B-roll that starts or ends here moves to the word and takes the transition
    const br = e.on === 'scene' ? null : inserts.flatMap(x => [{ x, side: 'in', d: Math.abs(+x.at - T) }, { x, side: 'out', d: Math.abs(+x.at + +x.dur - T) }]).filter(q => q.d <= NEAR).sort((a, b) => a.d - b.d)[0];
    if (br) {
      const x = br.x, end = +x.at + +x.dur; if (!x.wordWas) x.wordWas = { at: x.at, dur: x.dur };
      if (br.side === 'in') { x.dur = r3(Math.max(0.3, end - T)); x.at = T; x.cutIn = { transition: e.transition, ...(dur ? { seconds: dur } : {}) }; }
      else { x.dur = r3(Math.max(0.3, T - x.at)); x.cutOut = { transition: e.transition, ...(dur ? { seconds: dur } : {}) }; }
      if (x.place && x.place !== 'full' && R.xfadeMode(e.transition)) log.push(`WARNING: the ${e.transition} on "${e.say}" is a plain cut: B-roll in a ${x.place} panel has no drawn transitions`);
      log.push(`word edit: B-roll ${br.side === 'in' ? 'comes in' : 'goes'} on "${e.say}" at ${T}s by ${e.transition}`); continue;
    }
    if (e.on === 'broll') { log.push(`WARNING: no B-roll starts or ends near "${e.say}", so its ${e.transition} is left out`); continue; }
    const TL = R.timeline(cut).segs, near = TL.slice(1).filter(x => !x.s.wordCut && Math.abs(x.start - T) <= NEAR).sort((a, b) => Math.abs(a.start - T) - Math.abs(b.start - T))[0];
    let s, when = T;
    if (near) {
      // the voice runs on across this cut: it moves to the word. Where footage was taken out it stays, with the word right after it
      s = near.s; const p = cut.segs[near.i - 1], d = T - near.start;
      if (p.file === s.file && Math.abs(s.in - p.out) < 0.001 && !s.pad && s.in + d > p.in + 0.1 && s.in + d < s.out - 0.1) { s.wordRoll = s.in; p.out = s.in = r3(s.in + d); } else when = r3(near.start);
    } else {
      const g = TL.find(x => T > x.start + (x.s.pad || 0) + 0.1 && T < x.end - 0.1); if (!g) { log.push(`WARNING: no room for a cut on "${e.say}"`); continue; }
      const cutAt = r3(g.s.in + T - g.start - (g.s.pad || 0)); s = { ...g.s, in: cutAt, wordCut: true }; for (const k of ['pad', 'fadeIn', 'transition', 'transitionDur', 'bigPunch', 'punchDelay', 'wordWas']) delete s[k];
      g.s.out = cutAt; cut.segs.splice(g.i + 1, 0, s);
    }
    if (!s.wordCut && !s.wordWas) s.wordWas = { transition: s.transition ?? null, transitionDur: s.transitionDur ?? null };
    s.transition = e.transition; if (dur) s.transitionDur = dur; else delete s.transitionDur;
    // the glitch shake on this cut goes, or comes when it is the one asked for
    WH.held.push(...(cut.hits || []).filter(h => Math.abs(h[0] - when) < 0.06)); cut.hits = (cut.hits || []).filter(h => Math.abs(h[0] - when) >= 0.06);
    if (e.transition === 'glitch') { const h = [when, 24]; cut.hits.push(h); WH.added.push(h); }
    log.push(`word edit: cut on "${e.say}" at ${when}s by ${e.transition}`);
  }
  if (WH.added.length || WH.held.length) cut.wordHits = WH;
  return log;
}

// the one call kit/reel.cjs makes, on build/captions.js and build/cut.json
function applyToBuild(build) {
  const jobDir = path.dirname(build), cutF = path.join(build, 'cut.json'), capF = path.join(build, 'captions.js');
  if (!fs.existsSync(cutF) || !fs.existsSync(capF)) return [];
  const edits = read(jobDir); if (!edits) return [];
  const cut = JSON.parse(fs.readFileSync(cutF, 'utf8')), caps = R.readCaptions(capF), words = S.timeline(cut.segs, build), log = [];
  applyCaptions(caps, edits, words, log); applyCut(cut, edits, words, log);
  if (!cut.titles && caps.flips.some(f => f.mode === R.TITLE_MODE)) cut.titles = 'ovlt/%04d.png';
  fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); fs.writeFileSync(cutF, JSON.stringify(cut, null, 1));
  return log;
}
module.exports = { EMPTY, KINDS, SHADOWS, fileOf, validate, read, write, merge, find, lookOf, fxOf, fxFor, applyCaptions, applyCut, applyToBuild };
