// Effects, graphics and cuts pinned to a word you say: jobs/<job>/word-edits.json, applied on every draft and render
// (kit/reel.cjs). Kept by word, not by time, so a new cut never moves them off their words.
//   { titles: [{ say, nth, effect, text, hero, words, follow, rings, spin, layer, shadow, contrast, color, seconds, hold, over, flicker }],   a title (hold: the
//                                                                                    seconds the last frame holds under it when the take ends right after it; over:
//                                                                                    how tall a brush word over the key word is, as a share of it, 0.3 to 0.9)
//       flicker: true or false, the title flickers as it comes on; only the first and the last title of the video can (kit/rules.cjs resolveTitles)
//       asked: the id of their chat message that asks for this title, when the plan they said yes to has none there (kit/planned-titles.cjs)
//       hero: the big word (key is the older name). words: each word's own look and place, [{ word, place, size, angle, curve, font,
//       color, layer, delay, stay, at }]; a word with a place makes the title a pile round the person (kit/overlay.html pile)
//       lock: { at: [x, y], width }, shares of the frame: the middle of the title and how wide it is. at on a word: the same for that word.
//       What is locked no later step moves, shrinks or hides. Where that makes it unreadable the text check says so (kit/text-check.cjs)
//     graphics: [{ say, nth, graphic, fields, layer, seconds }],                             a graphic (kit/graphics.json)
//     effects: [{ say, nth, effect, fields, seconds }],                                      one of the 51 effects (effects/catalog.json), drawn by the render
//     cuts: [{ say, nth, edge, transition, seconds, on, zoom, punchX, punchY }],             a cut at the start or end of the word; a frame puts the shot after it there (kit/cut-frames.cjs)
//     shade: [{ say, nth, shadow, contrast, seconds }],                                      every title and caption from that word on
//     density: dense | normal,                                                               dense: talk never runs long with no text (fillGaps)
//     together: [phrases] }                                                                  each stays in one caption (kit/caption-breaks.cjs)
// A title takes the words along that would be left dangling next to it ("with only a" before Wavelink Mini), small.
// A graphic can also be a scene you built (a ref-... id, kit/scenes.cjs) or one of its BUILT overlays. "learned" names the saved effect an edit came from
// (kit/studio/memory.mjs), "plan" marks what the plan put there (kit/studio/beat-plan.mjs), so a new plan replaces only its own.
// Applying twice gives the same files: what an earlier pass did is taken back first.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), CF = require('./cut-frames.cjs'), S = require('./spoken.cjs'), CE = require('./card-edits.cjs'), PT = require('./phrase-titles.cjs');
const SCN = require('./scenes.cjs'), CB = require('./caption-breaks.cjs'), BT = require('./brush-title.cjs'), PLAN = require('./planned-titles.cjs'), TS = require('./title-stack.cjs');
const GFX = JSON.parse(fs.readFileSync(path.join(__dirname, 'graphics.json'), 'utf8')).graphics;
const VOL = require('./sound-volume.cjs'), EC = require('./end-card.cjs'), { stickyOf } = require('./line-graphics/index.cjs');
const FXC = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'effects', 'catalog.json'), 'utf8')).effects;

const KINDS = ['titles', 'graphics', 'effects', 'cuts', 'shade', 'sounds'], SHADOWS = ['none', 'soft', 'strong'], LAYERS = ['front', 'behind'], STACKS = ['italic-over', 'slash'];
const KEYS = { sounds: ['id', 'at', 'volume', 'all'], titles: ['effect', 'text', 'key', 'hero', 'words', 'follow', 'rings', 'spin', 'layer', 'shadow', 'contrast', 'color', 'seconds', 'lock', 'asked', 'hold', 'over', 'flicker'], graphics: ['graphic', 'fields', 'layer', 'seconds', 'hold'], effects: ['effect', 'fields', 'seconds'], cuts: ['edge', 'transition', 'sfx', 'seconds', 'on', 'zoom', 'punchX', 'punchY'], shade: ['shadow', 'contrast', 'seconds'] };
const EMPTY = () => ({ titles: [], graphics: [], effects: [], cuts: [], shade: [], sounds: [] });
const fileOf = jobDir => path.join(jobDir, 'word-edits.json');
const DENSITY = ['dense', 'normal'];
// where one word sits against the head and shoulders, and how big it is (kit/overlay.html spotOf, WSIZE)
const PLACES = ['above', 'above-left', 'above-right', 'left', 'right', 'left-shoulder', 'right-shoulder', 'chest', 'low', 'head'], SIZES = ['small', 'medium', 'big', 'huge'], WORD = ['word', 'place', 'size', 'angle', 'curve', 'font', 'color', 'layer', 'delay', 'stay', 'at'];
const spot = v => Array.isArray(v) && v.length === 2 && v.every(q => typeof q === 'number' && q >= 0 && q <= 1);
const r3 = x => +(+x).toFixed(3), clean = w => String(w).replace(/^[^\p{L}\p{N}$#@]+|[.,;:!?"”)]+$/gu, '');
const norm = s => String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}$%]+/u).filter(Boolean);

// a catalog id -> what it sets on a title, or null
function lookOf(effect) {
  const [kind, id] = String(effect).split(':');
  if (kind === 'titleStyle' && STACKS.includes(id)) return { stack: id };
  if (kind === 'titleStyle' && id === 'hero-word') return { heroLine: true };
  if (kind === 'titleBuild' && R.TITLE_BUILDS.includes(id)) return { build: id };
  if (kind === 'titleEffect' && R.TITLE_EFFECTS.includes(id)) return { effect: id };
  if (kind === 'titleExit' && R.TITLE_EXITS.includes(id)) return { exit: id };
  if (kind === 'entrance' && R.ENTRANCES.includes(id)) return { entrance: id };
  if (kind === 'titleLayer' && LAYERS.includes(id)) return { layer: id };
  return null;
}
const effectsOf = t => (Array.isArray(t.effect) ? t.effect : t.effect ? [t.effect] : []);
// where words sit in a title's words: [first, how many], or null; from: look from this word on. A number is the word at that place
// (1 is the first), so a title saved for later videos fits other words too
const inText = (toks, words, from = 0) => { if (typeof words === 'number') return toks[words - 1] !== undefined ? [words - 1, 1] : null; const t = toks.map(x => norm(x).join('')), want = norm(words).join(''); for (let i = from; want && i < t.length; i++) for (let n = 1, got = t[i]; i + n <= t.length && got.length <= want.length; got += t[i + n++] ?? '') if (got === want) return [i, n]; return null; };
const known = (toks, w) => (typeof w === 'number' ? Number.isInteger(w) && w >= 1 && w <= 40 : !!inText(toks, w));
function wordErrs(w, toks) {
  const errs = [], num = (k, a, b) => { if (w[k] !== undefined && !(typeof w[k] === 'number' && w[k] >= a && w[k] <= b)) errs.push(`${k} is a number from ${a} to ${b}`); };
  if (!w || typeof w !== 'object' || !norm(w.word).length) return ['word: which word of the title'];
  for (const k of Object.keys(w)) if (!WORD.includes(k)) errs.push(`unknown key "${k}" (use ${WORD.join(', ')})`);
  if (!known(toks, w.word)) errs.push(`"${w.word}" is not in the title`);
  if (w.place !== undefined && !PLACES.includes(w.place) && !(Array.isArray(w.place) && w.place.length === 2 && w.place.every(v => typeof v === 'number' && Math.abs(v) <= 4))) errs.push(`place is ${PLACES.join(', ')}, or [x, y] in head widths from the middle of the face`);
  if (w.size !== undefined && !SIZES.includes(w.size) && !(typeof w.size === 'number' && w.size >= 30 && w.size <= 520)) errs.push(`size is ${SIZES.join(', ')}, or 30 to 520 pixels`);
  if (w.font !== undefined && !R.fontFaces()[w.font]) errs.push(`no font ${w.font} (fontFace ids in studio_effect_catalog)`);
  if (w.color !== undefined && !/^#[0-9a-f]{6}$/i.test(w.color)) errs.push('color is #rrggbb'); if (w.layer !== undefined && !LAYERS.includes(w.layer)) errs.push(`layer is ${LAYERS.join(' or ')}`);
  if (w.at !== undefined && !spot(w.at)) errs.push('at is [x, y], the middle of the word as shares of the frame (0 to 1)');
  num('angle', -180, 180); num('curve', -300, 300); num('delay', 0, 10); num('stay', 0.3, 30); return errs;
}

KEYS.titles.push('asWritten', 'size', 'place', 'y'); // a title they asked to keep exactly as written (kit/names.cjs)
// an id as the catalogs give it ("transition:zoom-blur", "sfx:05-whoosh-fast") is the same thing as its bare name
const CATALOG = { cuts: ['transition', 'transition:'], effects: ['effect', 'effect:'], graphics: ['graphic', 'graphic:'], sounds: ['id', 'sfx:'] };
const bareId = (kind, e) => { const [k, p] = CATALOG[kind] || []; return k && e && typeof e[k] === 'string' && e[k].startsWith(p) ? { ...e, [k]: e[k].slice(p.length) } : e; };
function validate(x) {
  const errs = [], out = EMPTY();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { errs: [`word edits must be an object: { ${KINDS.join(', ')} }`], edits: out };
  for (const k of Object.keys(x)) if (!KINDS.includes(k) && !['density', 'together'].includes(k)) errs.push(`unknown key "${k}" (use ${KINDS.join(', ')}, density, together)`);
  if (x.together !== undefined) { if (Array.isArray(x.together) && x.together.every(t => norm(t).length > 1)) out.together = x.together.map(t => String(t).trim()); else errs.push('together is a list of phrases of two words or more, each one to keep in one caption'); }
  if (x.density !== undefined) { if (DENSITY.includes(x.density)) out.density = x.density; else errs.push(`density is ${DENSITY.join(' or ')}`); }
  for (const kind of KINDS) {
    const list = x[kind] === undefined ? [] : Array.isArray(x[kind]) ? x[kind].map(e => bareId(kind, e)) : null; if (!list) { errs.push(`${kind} must be a list`); continue; }
    list.forEach((e, i) => {
      const no = m => errs.push(`${kind}[${i}]: ${m}`), num = (k, a, b) => { if (e[k] !== undefined && !(typeof e[k] === 'number' && e[k] >= a && e[k] <= b)) no(`${k} is a number from ${a} to ${b}`); };
      if (!e || typeof e !== 'object' || (!norm(e.say).length && !(kind === 'sounds' && (e.at != null || e.all != null)))) return no('say: the word or phrase as it is said');
      for (const k of Object.keys(e)) if (!['say', 'nth', 'learned', 'plan', ...KEYS[kind]].includes(k)) no(`unknown key "${k}"`);
      num('nth', 1, 99); num('contrast', 0, 1); num('asked', 1, 1e9); if (kind !== 'graphics') num('hold', 0.5, 6); else if (!(e.hold === undefined || typeof e.hold === 'boolean' || (typeof e.hold === 'number' && e.hold >= 0.5 && e.hold <= 6))) no('hold is true or false'); /* a scene holds its last frame or not; a number from 0.5 to 6 is how it was written before, and still loads */ num('over', 0.3, 0.9); num('seconds', kind === 'cuts' ? 0.04 : 0.3, kind === 'cuts' ? 1 : 30);
      if (e.shadow !== undefined && !SHADOWS.includes(e.shadow)) no(`shadow is ${SHADOWS.join(', ')}`);
      if (e.layer !== undefined && !LAYERS.includes(e.layer)) no(`layer is ${LAYERS.join(' or ')}`);
      if (e.color !== undefined && !/^#[0-9a-f]{6}$/i.test(e.color)) no('color is #rrggbb');
      if (kind === 'sounds' && e.at !== undefined && !(Number.isFinite(e.at) && e.at >= 0)) no('at is the sound peak in timeline seconds');
      // volume: a share of the sound's own level. all: every sound of that kind (whoosh, swipe, pop, boom...) or with that id, wherever it comes from
      if (kind === 'sounds' && e.volume !== undefined && !(Number.isFinite(e.volume) && e.volume >= 0 && e.volume <= 2)) no('volume is a share of the sound\'s own level, from 0 to 2: 0.5 is half as loud, 1 is as it is');
      if (kind === 'sounds' && e.all !== undefined) { if (!VOL.known(e.all)) no(`all is a kind of sound (${VOL.kinds().join(', ')}) or the id of one`); if (e.volume === undefined) no('all needs a volume'); if (['say', 'at', 'id'].some(k => e[k] !== undefined)) no('all sets the volume of every sound of that kind, so it takes no say, at or id'); }
      else if (kind === 'sounds' && !require('./sfx-plan.cjs').lookup(e.id)) no('unknown sound '+e.id);
      if (kind === 'titles') {
        if (e.flicker !== undefined && typeof e.flicker !== 'boolean') no('flicker is true or false');
        for (const f of effectsOf(e)) if (!lookOf(f)) no(`${f} cannot go on a title (use titleStyle, titleBuild, titleEffect, titleExit, entrance or titleLayer ids from studio_effect_catalog)`);
        if (e.text !== undefined && !(typeof e.text === 'string' && e.text.trim() && e.text.length <= 80)) no('text is up to 80 characters');
        if (effectsOf(e).includes('titleStyle:italic-over') && norm(e.text || e.say).length < 2) no('italic-over needs two words or more: one bold, one to lay over it');
        // the big word is any part of the title as it is written: a word, a name, or its stars (lap5c: "the big word must be a real word" made it 5.0)
        const toks = flat(e.text || e.say); if (e.hero !== undefined && !known(toks, e.hero) && !(typeof e.hero === 'string' && e.hero.trim() && String(e.text || e.say).includes(e.hero.trim()))) no(`hero: "${e.hero}" is not in the title`);
        num('size', 30, 520); num('y', 0, 1920);
        if (e.place !== undefined && !['left', 'right', 'above', 'chest', 'face', 'center'].includes(e.place)) no('place is left, right, above, chest, face or center');
        if (e.asWritten !== undefined && typeof e.asWritten !== 'boolean') no('asWritten is true or false');
        if (e.words !== undefined) { if (Array.isArray(e.words) && e.words.length) e.words.forEach((w, k) => wordErrs(w, toks).forEach(m => no(`words[${k}]: ${m}`))); else no('words: a list, one entry for each word you set'); }
        if (e.lock !== undefined && !(e.lock && typeof e.lock === 'object' && Object.keys(e.lock).length && Object.keys(e.lock).every(k => ['at', 'width'].includes(k)) && (e.lock.at === undefined || spot(e.lock.at)) && (e.lock.width === undefined || (e.lock.width >= 0.05 && e.lock.width <= 1)))) no('lock is { at: [x, y], width }, shares of the frame: the middle of the title and how wide it is (0.05 to 1)');
        if (e.follow !== undefined && typeof e.follow !== 'boolean') no('follow is true or false'); num('rings', 1, 3); if (e.spin !== undefined && !(typeof e.spin === 'number' && Math.abs(e.spin) >= 1 && Math.abs(e.spin) <= 60)) no('spin is the seconds of one turn, 1 to 60 (minus turns the other way)');
      }
      if (kind === 'effects') { const f = FXC.find(q => q.name === e.effect), has = k => (e.fields || {})[k] !== undefined && (e.fields || {})[k] !== '', need = f && [...f.required, ...(f.fromProfile || []), ...Object.entries(f.requiredIf || {}).flatMap(([k, m]) => m[(e.fields || {})[k]] || [])].filter(k => !has(k));
        if (!f) no(`no effect ${e.effect}`); else if (need.length) no(`${e.effect} needs fields.${need.join(', fields.')} (${need.map(k => f.options[k] || 'your words').join('; ')})`); }
      if (kind === 'graphics' && (SCN.get(e.graphic) || /^ref-/.test(e.graphic || ''))) { if (!SCN.get(e.graphic)) no(`no scene ${e.graphic}`); }
      else if (kind === 'graphics') { const g = GFX.find(q => q.id === e.graphic); if (!g) no(`no graphic ${e.graphic}`); else for (const k of (g.required || []).filter(k => k !== 'text')) if (!(e.fields || {})[k]) no(`${e.graphic} needs fields.${k}`); }
      if (kind === 'cuts') {
        const fr = ['zoom', 'punchX', 'punchY'].some(k => e[k] !== undefined); num('zoom', 1, 3); num('punchX', 0, 1); num('punchY', 0, 1);
        if ((!fr || e.transition !== undefined) && (!e.transition || R.xfadeMode(e.transition) === undefined)) no(`no transition ${e.transition} (studio_effect_catalog kind transition)`);
        if (e.sfx != null && (!e.transition || !require('./sfx-plan.cjs').lookup(e.sfx))) no('sfx needs a transition and a pack sound id');
        if (e.edge !== undefined && !['start', 'end'].includes(e.edge)) no('edge is start or end');
        if (e.on !== undefined && !['scene', 'broll'].includes(e.on)) no('on is scene or broll');
      }
      out[kind].push(e);
    });
  }
  const ends = out.graphics.filter(isEnd); if (ends.length > 1) errs.push(`graphics: a reel has one end card, and ${ends.map(e => `${e.graphic} on "${e.say}"`).join(', ')} are all end cards: keep one`);
  return { errs, edits: out };
}
function read(jobDir) {
  if (!fs.existsSync(fileOf(jobDir))) return null;
  const v = validate(JSON.parse(fs.readFileSync(fileOf(jobDir), 'utf8')));
  if (v.errs.length) throw new Error('word-edits.json problems:\n- ' + v.errs.join('\n- '));
  return v.edits;
}
const idOf = e => e.all != null ? 'all:' + e.all : e.at != null ? e.id + '@' + e.at : norm(e.say).join(' ') + '#' + (e.nth || 1) + (e.edge || '') + (e.id || '');
// a new edit takes the place of a saved one of the same kind on the same words
const merge = (old, add) => { const d = (add || {}).density || (old || {}).density, one = [...new Set([...((old || {}).together || []), ...((add || {}).together || [])])]; return { ...Object.fromEntries(KINDS.map(k => [k, [...((old || {})[k] || []).filter(o => !((add || {})[k] || []).some(n => idOf(n) === idOf(o))), ...((add || {})[k] || [])]])), ...(d ? { density: d } : {}), ...(one.length ? { together: one } : {}) }; };
const flat = t => String(t || '').split(/[\s|]+/).filter(Boolean);
function write(jobDir, x) {
  const v = validate(x); if (v.errs.length) throw new Error(v.errs.join('; '));
  fs.writeFileSync(fileOf(jobDir), JSON.stringify(v.edits, null, 1) + '\n'); return v.edits;
}

// where a phrase is said: { i, n, start, end } on the reel's clock, or null. words: [{ start, end, word }]
// one end card a reel (kit/end-card.cjs): a card you made (studio_make_scene end: true) wins over the drawn one, then the first one said;
// the others are left out. Two cards over each other drew both, and only the first held the last frame and took over from the ask
const isEnd = e => { const sc = !GFX.find(x => x.id === e.graphic) && SCN.get(e.graphic); return !!(sc && sc.endCard); };
function endCardEdit(edits, words) { const ends = (edits.graphics || []).filter(e => isEnd(e) && find(words, e.say, e.nth || 1)); return ends.find(e => !SCN.get(e.graphic).draw) || ends[0] || null; }
// where the reel ends with these edits, in output seconds: the voice, then the tail the last build left in cut.json or the end card's run when that is longer (applyCut)
// shortcut: a card taken out since the last build still lengthens it until the next build, so an at on that card is let through; read cut.tailWas if that matters
function reelEnd(cut, edits, words) { const spoken = cut.segs.reduce((a, s) => a + (+s.out - +s.in) + (+s.pad || 0), 0), e = endCardEdit(edits, words), w = e && find(words, e.say, e.nth || 1); return r3(spoken + EC.tail(spoken, w ? w.end + EC.LAND + (e.seconds || SCN.get(e.graphic).seconds) : 0, cut.tail)); }
function find(words, say, nth = 1) {
  const want = norm(say), toks = words.flatMap((w, i) => norm(w.word).map(t => [t, i])); let seen = 0; if (!want.length) return null; // no words (a sound placed by its at alone) are said nowhere
  for (let a = 0; a + want.length <= toks.length; a++) if (want.every((t, k) => toks[a + k][0] === t) && ++seen === nth) {
    const i = toks[a][1], j = toks[a + want.length - 1][1]; return { i, n: j - i + 1, start: words[i].start, end: words[j].end };
  }
  return null;
}

// a title whose words are some of the words said, in their order ("content|courses|reels" on "They write our content, build our courses ..."): each keeps the time
// it is said, so it comes up on its word. {} when one of them is not said there
function inOrder(toks, said) {
  const out = []; let j = 0;
  for (const t of toks) { const k = said.findIndex((x, i) => i >= j && norm(x.word).join(' ') === norm(t).join(' ')); if (k < 0) return {}; out.push([r3(said[k].start), r3(said[k].end), t]); j = k + 1; }
  return out.length ? { words: out } : {};
}
// a word the title shows as it is said is not in the running captions at that moment too: the caption keeps the words before it and after it
// spans: when the words a title sits on are said, for a title with words of its own, which has no word times
function saidOnce(flips, spans) {
  const titles = flips.filter(f => f.mode === R.TITLE_MODE && f.wordEdit);
  const twice = ([at, , word]) => titles.some(t => { const s = spans.get(t) || [0, 0]; return t.words ? at < t.end && t.words.some(x => Math.abs(x[0] - at) < 0.05 && S.sameWord(x[2], word)) : at > s[0] - 0.05 && at < s[1] && String(t.text).split(/[\s|]+/).some(x => S.sameWord(x, word)); });
  return flips.flatMap(f => {
    if (f.mode !== 0 || f.pinned || f.cardEdit || !Array.isArray(f.words) || !f.words.some(twice)) return [f];
    const runs = []; f.words.forEach((w, i) => { if (twice(w)) return; const l = runs[runs.length - 1]; if (l && l.to === i - 1) l.to = i; else runs.push({ from: i, to: i }); });
    return runs.map(({ from, to }) => { const { hero, key, full, ...x } = f, ws = f.words.slice(from, to + 1), next = f.words[to + 1]; return { ...x, start: from ? ws[0][0] : f.start, end: next ? Math.max(ws[ws.length - 1][0] + 0.1, next[0]) : f.end, words: ws, text: ws.map(w => w[2]).join(' ') }; });
  });
}
function applyCaptions(caps, edits, words, log = [], authored = false) {
  const T = R.TITLE_MODE, hits = (a, b) => a.start < b.end - 0.02 && b.start < a.end - 0.02;
  let flips = (caps.flips || []).filter(f => !f.wordEdit); const spans = new Map();
  const at = (e, what) => { const w = find(words, e.say, e.nth || 1); if (!w) log.push(`WARNING: ${what} on "${e.say}" left out: those words are not said in this cut`); return w; };
  const rows = edits.titles.map(e => ({ e, w: at(e, 'the title') })).filter(x => x.w).sort((a, b) => a.w.start - b.w.start);
  // the words that would dangle next to a title go along with it, small. Not when its text or its places were made by hand
  const taken = k => rows.some(x => k >= x.w.i && k < x.w.i + x.w.n), grow = ({ e, w }) => {
    const l = Object.assign({}, ...effectsOf(e).map(lookOf)), say = (i, n) => words.slice(i, i + n).map(x => clean(x.word)).join(' '), text = say(w.i, w.n), toks = flat(text); if (e.text || e.learned || l.stack === 'slash' || (e.words || []).some(x => x.place || x.at) || ['ring', 'card', 'cluster', 'pile', 'built-list'].includes(l.build)) return { e, w };
    const g = CB.along(words, w.i, w.n, k => !taken(k)), hero = e.hero || e.key || (l.stack ? toks[Math.max(0, PT.keyIndex(toks.map(word => ({ word }))))] : text);
    // a brush word stays on the word it lies over
    if (l.stack === 'italic-over') { const over = t => { const [i, n] = inText(t, hero) || [0, 1], r = t.length > n ? BT.rows(t, i, i + n - 1) : { rows: [], over: 0 }; return String(r.rows[r.over]); }; if (g.lead && over(flat(say(w.i - g.lead, g.lead + w.n))) !== over(toks)) g.lead = 0; }
    return g.lead || g.tail ? { e: { ...e, text: say(w.i - g.lead, g.lead + w.n + g.tail), hero }, w: { i: w.i - g.lead, n: w.n + g.lead + g.tail, start: words[w.i - g.lead].start, end: words[w.i + w.n + g.tail - 1].end } } : { e, w };
  };
  (authored ? rows : rows.map(grow)).forEach(({ e, w }, i, rows) => {
    const said = words.slice(w.i, w.i + w.n), { heroLine, ...look } = Object.assign({}, ...effectsOf(e).map(lookOf));
    const list = ['built-list', 'line'].includes(look.build) && stickyOf(said.map(x => x.word).join(' '));
    if (!authored && list && look.build === 'line' && !e.words?.some(w => w.at || w.place) && list.text.toLowerCase() === e.text?.trim().toLowerCase()) look.build = 'built-list'; // previously saved spoken lists
    const text = e.text?.trim() || (look.build === 'built-list' && list?.text) || said.map(x => clean(x.word)).join(' '), toks = flat(text);
    // each word's own look: one with a place makes the title a pile round the person
    let from = 0; const each = (e.words || []).map(({ word, ...x }) => { const p = inText(toks, word, from) || inText(toks, word); if (!p) return null; from = p[0] + p[1]; const f = x.font && R.fontFaces()[x.font]; if (!authored && f && p[1] > 3 && R.SCRIPT.test(f.kind)) { log.push(`WARNING: "${word}" is not in ${f.family}: a ${f.kind} is for one to three words, people read it slowly`); delete x.font; } return { i: p[0], n: p[1], ...x }; }).filter(Boolean).sort((a, b) => a.i - b.i);
    if (each.length && (look.build === 'cluster' || (each.some(x => x.place || x.at) && !['arc', 'ring', 'built-list'].includes(look.build)))) look.build = 'pile';
    const layer = e.layer || look.layer || (authored ? caps.titleLayer || 'behind' : null);
    if (authored && layer) look.layer = layer;
    if (authored && layer === 'behind' && (e.y != null || e.size != null)) look.authoredBox = true;
    if (authored && layer === 'behind' && !e.place && !e.lock && !each.some(x => x.at || x.place) && e.y == null) Object.assign(look, { place: 'above', ownPlace: true }); // over the head, the big word tucked behind the crown: at the height of the face the head hides its middle
    if (layer !== 'behind' && each.some(x => x.layer === 'behind')) { look.layer = 'behind'; each.forEach(x => { x.layer = x.layer || 'front'; }); toks.forEach((_, k) => { if (!each.some(x => k >= x.i && k < x.i + x.n)) each.push({ i: k, n: 1, layer: 'front' }); }); }
    // a title that was already up here gives way; one that shows its words as they are said keeps the ones round this phrase
    const free = R.FREE_BUILDS.includes(look.build), next = rows[i + 1], until = next && next.w.start - w.start > 0.3 ? next.w.start - 0.04 : Infinity; // spoken words overlap: the last one may end after the next title began, and that cost this title its place
    const end = r3(Math.min(until, Math.max(w.end, w.start + (e.seconds || Math.max(look.build === 'ring' ? 3 : 1.4, w.end - w.start + (free ? 1 : 0.6)))))), me = { start: r3(w.start), end };
    if (flips.some(f => f.mode === T && (f.pinned || f.cardEdit) && hits(f,me))) return;
    const donor = flips.find(f => f.mode === T && hits(f, me) && !f.wordEdit);
    const inherited = !authored && donor ? require('./authored-layout.cjs').replacement({...me,text}, [donor]) : {};
    // The occurrence and its timing belong to the new edit.
    delete inherited.words;
    if (e.hero || e.key) { delete inherited.hero; delete inherited.key; }
    if (effectsOf(e).some(id => /^title(?:Build|Style):/.test(id))) { delete inherited.build; delete inherited.stack; }
    flips = flips.flatMap(f => {
      if (f.mode !== T || f.pinned || f.cardEdit || !hits(f, me)) return [f];
      if (caps.runningCaptions !== false || !Array.isArray(f.words)) return [];
      return [f.words.filter(x => x[0] < me.start - 0.02), f.words.filter(x => x[0] >= w.end - 0.02)].flatMap((ws, k) => (ws.length ? [{ ...f, start: k ? Math.max(ws[0][0], me.end) : f.start, end: k ? Math.max(f.end, me.end + 0.5) : me.start, words: ws, text: ws.map(x => x[2]).join(' '), key: undefined, hero: undefined }] : []));
    });
    // the next words may come while this title is still up: what follows waits for it
    const q = ' ' + norm(text + ' ' + e.say).join(' ') + ' ';
    flips = flips.filter(f => !(f.mode === 0 && f.start >= me.start - 0.05 && f.end <= me.end + 0.05 && norm(f.text).length && q.includes(' ' + norm(f.text).join(' ') + ' ')));
    const ki = PT.keyIndex(toks.map(word => ({ word }))), hero = (e.hero && inText(toks, e.hero)) || (e.key && inText(toks, e.key)) || [ki < 0 ? toks.reduce((b, t, j) => (t.length > toks[b].length ? j : b), 0) : ki, 1];
    const tx = R.heroBare(text, hero[0] + hero[1] - 1), tk = flat(tx), key = e.hero || !e.key ? tk.slice(hero[0], hero[0] + hero[1]).join(' ') : e.key; // the big word without the full stop of its sentence
    // a word marked as the hero stands on a line of its own, so it is the big one
    const made = { ...me, mode: T, text: (e.hero || heroLine) && !free && !look.stack && look.build !== 'built-list' && !tx.includes('|') ? R.heroLine(tk, ...hero) : tx, key, authoredBuild: !e.plan && effectsOf(e).some(id => /^title(Build|Style):/.test(id)), phrase: true, snap: false, build: 'word', ...inherited, ...look, ...(toks.length === said.length ? { words: said.map((x, j) => [r3(x.start), r3(x.end), toks[j]]) } : inOrder(toks, said)),
      ...Object.fromEntries(['layer', 'shadow', 'contrast', 'color', 'follow', 'rings', 'spin', 'lock', 'size', 'place', 'y', 'asked', 'asWritten', 'flicker'].filter(k => e[k] !== undefined && !(k === 'layer' && look.layer === 'behind')).map(k => [k, e[k]])), ...(each.length ? { each } : {}), ...(e.seconds ? { hold: true } : {}), ...(e.hold ? { holdLast: e.hold } : {}), ...(e.over ? { overShare: e.over } : {}), ...(!look.stack && !free && TS.stacked(text, e) ? { lines: 'stack' } : {}), wordEdit: true }; flips.push(made); spans.set(made, [said[0].start, said[said.length - 1].end]);
    log.push(`word edit: "${text}" at ${me.start}s${effectsOf(e).length ? ` (${effectsOf(e).join(', ')})` : ''}`);
  });
  const endKeep = endCardEdit(edits, words);
  for (const e of edits.graphics) {
    const w = at(e, e.graphic), g = GFX.find(x => x.id === e.graphic), sc = g ? null : SCN.get(e.graphic); if (!w) continue;
    if (sc && sc.endCard && e !== endKeep) { log.push(`WARNING: the end card ${sc.name} on "${e.say}" left out: a reel has one end card, ${SCN.get(endKeep.graphic).name} on "${endKeep.say}"`); continue; }
    if (!g) { // a scene you built: its own look, with the words said there
      if (!sc) { log.push(`WARNING: the scene ${e.graphic} on "${e.say}" left out: it is not in the library any more`); continue; }
      const said = words.slice(w.i, w.i + w.n).map(x => clean(x.word)).join(' ');
      if (sc.endCard) { const F = e.fields || {}, A = EC.split(said), on = r3(words[w.i + w.n - 1].end + EC.LAND), text = String(F.text || A.text); flips.push({ start: on, end: r3(on + (e.seconds || sc.seconds)), ...SCN.asFlip(sc, text), ...(sc.draw ? {} : { endCard: true }), text, button: String(F.button || A.button), at: r3(on + EC.PRESS_AT), ...(F.brand ? { brand: F.brand } : {}), hold: true, wordEdit: true }); log.push(`word edit: the end card after "${said}": "${text}" over the ${F.button || A.button} button`); continue; } // the ask once, as the last card, after its last word (kit/end-card.cjs)
      const typed = sc.typed ? words.slice(w.i, w.i + w.n).map(x => r3(x.start)) : null; // a typed line types word by word as they are said, and ends on the last (kit/line-graphics/typed-chat.cjs)
      flips.push({ start: r3(Math.max(0, w.start - (sc.lead || 0))), end: r3(typed ? typed[typed.length - 1] + 0.9 : w.start + (e.seconds || (SCN.isSoft(sc) ? Math.max(4, sc.seconds) : sc.seconds + 0.2))), ...SCN.asFlip(sc, (e.fields || {}).text || said, { layer: e.layer || (e.fields || {}).layer, color: (e.fields || {}).color, start: Math.max(0, w.start - (sc.lead || 0)) }), ...(e.hold != null ? { hold: !!e.hold } : {}), ...(sc.lead ? { at: r3(w.start) } : {}), ...(typed ? { typed } : {}), wordEdit: true });
      log.push(`word edit: ${sc.name} at ${r3(w.start)}s`); continue;
    }
    flips.push({ ...g.defaults, ...(Object.keys(e.fields || {}).some(k => ['x','y','w','h','size','place'].includes(k)) ? {authoredBox:true} : {}), text: words.slice(w.i, w.i + w.n).map(x => clean(x.word)).join(' '), ...(e.fields || {}), ...(e.layer ? { layer: e.layer } : {}), start: r3(w.start), end: r3(w.start + (e.seconds || 2)), mode: g.mode, wordEdit: true });
    log.push(`word edit: ${e.graphic} at ${r3(w.start)}s`);
  }
  if (authored) flips = saidOnce(flips, spans);
  caps.flips = flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
  const shade = edits.shade.map(e => ({ e, w: at(e, 'the shadow') })).filter(x => x.w).map(({ e, w }) => ({ start: r3(w.start), end: r3(Math.max(w.end, w.start + (e.seconds || 3))), ...(e.shadow !== undefined ? { shadow: e.shadow } : {}), ...(e.contrast !== undefined ? { contrast: e.contrast } : {}) }));
  if (shade.length) caps.shade = shade; else delete caps.shade;
  return log;
}

// Density: no stretch of talk longer than GAP stays with no text. What is said there piles up round the person, up to a sentence or
// PILE words at a time, each pile on screen until the next. merge: short word clusters, one phrase at a time, become piles too.
const GAP = 1.2, PILE = 11, made = f => f.fill && f.mode === R.TITLE_MODE; // a caption with "fill" is kit/word-cover.cjs's
function fillGaps(caps, words, log = [], { merge = false, max = Infinity } = {}) {
  const T = R.TITLE_MODE, base = (caps.flips || []).filter(f => !made(f));
  const mergeable = f => merge && f.mode === T && f.build === 'cluster' && !f.wordEdit && !f.cta && !f.pinned && !f.cardEdit;
  const flips = base.filter(f => !mergeable(f)), add = [];
  // a title that only lingers after its last word makes room for the next words ("hold": it was given its length)
  const until = f => (f.mode === T && !f.hold && f.ask == null && Array.isArray(f.words) && f.words.length ? Math.min(+f.end, +f.words[f.words.length - 1][1] + 0.1) : +f.end);
  const up = flips.filter(f => f.text && (f.mode !== 0 || caps.runningCaptions !== false)).map(f => [+f.start, until(f), f]).sort((a, b) => a[0] - b[0]), last = words.length ? words[words.length - 1].end : 0; let t = 0;
  for (const [a, b] of [...up, [last + 0.6, last + 0.6]]) {
    const ws = a - t > GAP ? words.filter(w => w.start >= t - 0.12 && w.start < a - 0.3 && norm(w.word).length) : [], piles = [];
    for (const w of ws) { const p = piles[piles.length - 1], z = p && p[p.length - 1]; if (!p || p.length >= PILE || (p.length > 4 && /[.?!]["”)]?$/.test(String(z.word))) || w.start - z.end > 1) piles.push([w]); else p.push(w); }
    if (piles.length > 1 && piles[piles.length - 1].length < 3) piles[piles.length - 2].push(...piles.pop());
    piles.forEach((p, i) => { const toks = p.map(x => clean(x.word)), k = PT.keyIndex(p), end = Math.min(p[p.length - 1].end + 3, i + 1 < piles.length ? piles[i + 1][0].start - 0.04 : a - 0.04);
      if (end - p[0].start > 0.4) add.push({ start: r3(p[0].start), end: r3(end), mode: T, phrase: true, snap: false, build: 'pile', text: toks.join(' '), key: toks[k < 0 ? toks.reduce((m, x, j) => (x.length > toks[m].length ? j : m), 0) : k], words: p.map((x, j) => [r3(x.start), r3(x.end), toks[j]]), fill: true }); });
    t = Math.max(t, b);
  }
  // A cluster is replaced only when a new pile covers it. With a title limit,
  // keep existing clusters and spend only the remaining slots on empty stretches.
  if (Number.isFinite(max)) add.splice(Math.max(0, max - flips.filter(f => f.mode === T).length));
  flips.push(...base.filter(f => mergeable(f) && !add.some(p => p.start < f.end && f.start < p.end)));
  for (const [, , f] of up) { const n = add.find(x => x.start > f.start && x.start < f.end); if (n && f.mode === T) f.end = r3(n.start - 0.04); }
  if (add.length || flips.length !== (caps.flips || []).length) caps.flips = flips.concat(add).sort((a, b) => a.start - b.start || a.mode - b.mode);
  if (add.length) log.push(`dense text: ${add.length} word pile${add.length > 1 ? 's' : ''} where nothing was on screen (${add.map(f => `${f.start}-${f.end} s`).slice(0, 6).join(', ')}${add.length > 6 ? ', ...' : ''})`);
  return add;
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
  for (const s of cut.segs) if ('frameWas' in s) { for (const [k, v] of Object.entries(s.frameWas)) if (v == null) delete s[k]; else s[k] = v; delete s.frameWas; } // a frame a word edit put on a shot goes
  if (cut.wordHits) { cut.hits = (cut.hits || []).filter(h => !cut.wordHits.added.some(a => a[0] === h[0])).concat(cut.wordHits.held); delete cut.wordHits; }
  // an end card runs past the voice: the cut's tail is as long as it needs, and goes back to what it was when the card goes (kit/end-card.cjs)
  if ('tailWas' in cut) { cut.tail = cut.tailWas; delete cut.tailWas; }
  const endKeep = endCardEdit(edits, words);
  for (const e of edits.graphics) { const sc = SCN.get(e.graphic); if (!sc || !sc.endCard || e !== endKeep) continue; const w = find(words, e.say, e.nth || 1); if (!w) continue; const spoken = cut.segs.reduce((a, s) => a + (+s.out - +s.in) + (+s.pad || 0), 0); cut.tailWas = cut.tail ?? null; cut.tail = EC.tail(spoken, w.end + EC.LAND + (e.seconds || sc.seconds), cut.tail); log.push(`the end card: the reel runs ${cut.tail} s after the voice`); }
  const WH = { added: [], held: [] }, seamSounds = [];
  for (const e of edits.cuts) {
    const w = find(words, e.say, e.nth || 1); if (!w) { log.push(`WARNING: the ${e.transition || 'framed'} cut on "${e.say}" left out: those words are not said in this cut`); continue; }
    const T = r3(Math.round((e.edge === 'end' ? w.end : w.start) * 24) / 24), dur = e.seconds, inserts = (cut.inserts || []).filter(x => +x.dur > 0 && !x.skip), frame = CF.frameOf(e);
    // B-roll that starts or ends here moves to the word and takes the transition
    const br = e.on === 'scene' || !e.transition ? null : inserts.filter(x => !x.frame && (!x.place || x.place === 'full')).flatMap(x => [{ x, side: 'in', d: Math.abs(+x.at - T) }, { x, side: 'out', d: Math.abs(+x.at + +x.dur - T) }]).filter(q => q.d <= NEAR).sort((a, b) => a.d - b.d)[0];
    if (br) {
      const x = br.x, end = +x.at + +x.dur; if (!x.wordWas) x.wordWas = { at: x.at, dur: x.dur };
      if (br.side === 'in') { x.dur = r3(Math.max(0.3, end - T)); x.at = T; x.cutIn = { transition: e.transition, ...(dur ? { seconds: dur } : {}) }; }
      else { x.dur = r3(Math.max(0.3, T - x.at)); x.cutOut = { transition: e.transition, ...(dur ? { seconds: dur } : {}) }; }
      if (x.place && x.place !== 'full' && R.xfadeMode(e.transition)) log.push(`WARNING: the ${e.transition} on "${e.say}" is a plain cut: B-roll in a ${x.place} panel has no drawn transitions`);
      if (e.sfx) seamSounds.push({id:e.sfx,at:br.side === 'in' ? x.at : x.at+x.dur});
      log.push(`word edit: B-roll ${br.side === 'in' ? 'comes in' : 'goes'} on "${e.say}" at ${T}s by ${e.transition}`);
      if (!frame) continue; // a framed cut still splits the shot with its frame below (the quick render, made before the B-roll, shows it so)
    }
    else if (e.on === 'broll') { log.push(`WARNING: no B-roll starts or ends near "${e.say}", so its ${e.transition} is left out`); continue; }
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
    if (frame) { if (!('frameWas' in s)) s.frameWas = { zoom: s.zoom ?? null, punchX: s.punchX ?? null, punchY: s.punchY ?? null }; Object.assign(s, frame); log.push(`word edit: the shot from "${e.say}" at ${when}s is framed ${JSON.stringify(frame)}`); }
    if (!e.transition || br) continue; // a frame alone: the cut stays as it was; with B-roll at the word, the transition is on its edge
    if (!s.wordCut && !s.wordWas) s.wordWas = { transition: s.transition ?? null, transitionDur: s.transitionDur ?? null };
    s.transition = e.transition; if (dur) s.transitionDur = dur; else delete s.transitionDur;
    if (e.sfx) seamSounds.push({id:e.sfx,at:when});
    // the glitch shake on this cut goes, or comes when it is the one asked for
    WH.held.push(...(cut.hits || []).filter(h => Math.abs(h[0] - when) < 0.06)); cut.hits = (cut.hits || []).filter(h => Math.abs(h[0] - when) >= 0.06);
    if (e.transition === 'glitch') { const h = [when, 24]; cut.hits.push(h); WH.added.push(h); }
    log.push(`word edit: cut on "${e.say}" at ${when}s by ${e.transition}`);
  }
  if (WH.added.length || WH.held.length) cut.wordHits = WH;
  if (edits.cuts.length) require('./transition-sounds.cjs').retime(cut);
  for (const l of VOL.into(cut, edits.sounds)) log.push(l);
  const sounds = [...(edits.sounds || []).filter(e => e.all == null),...seamSounds];
  if (sounds.length || cut.sfxHits?.some(h => h.wordEdit)) {
    const before = JSON.stringify(cut.sfxHits);
    cut.sfxHits = (cut.sfxHits || []).filter(h => !h.wordEdit);
    for (const e of sounds) {
      const t = e.at ?? find(words,e.say,e.nth || 1)?.start;
      if (t != null) {
        if (!cut.sfxHits.some(h => h.id === e.id && h.t === t)) cut.sfxHits.push({id:e.id,t,named:true,wordEdit:true,...(e.volume !== undefined ? {volume:e.volume} : {})});
      } else log.push('WARNING: sound '+e.id+' has no spoken anchor '+e.say);
    }
    if (JSON.stringify(cut.sfxHits) !== before) log.push('Updated the authored sound hits in cut.json.');
  }
  return log;
}

// the one call kit/reel.cjs makes, on build/captions.js and build/cut.json
// a title that ends a moment after a cut ends on it: the picture changes on a whole frame, and the title stayed for one or two frames of the next shot
const CUT_NEAR = 3 / 24;
function offTheCut(caps, cut) {
  const seams = R.timeline(cut).segs.slice(1).map(s => Math.round(s.start * 24) / 24);
  for (const f of caps.flips || []) if (f.mode === R.TITLE_MODE && f.wordEdit) { const c = seams.find(c => f.end > c && f.end - c < CUT_NEAR + 1e-6 && c - f.start > 0.3); if (c != null) f.end = Math.floor(c * 1000) / 1000; }
}
function applyToBuild(build) {
  const jobDir = path.dirname(build), cutF = path.join(build, 'cut.json'), capF = path.join(build, 'captions.js');
  if (!fs.existsSync(cutF) || !fs.existsSync(capF)) return [];
  let edits = read(jobDir);
  const cut = JSON.parse(fs.readFileSync(cutF, 'utf8')), caps = R.readCaptions(capF), words = S.timeline(cut.segs, build), log = [], was = JSON.stringify(caps);
  const plan = PLAN.signed(jobDir), authored = plan?.authored;
  // Older authored jobs stored timed placements in the plan alone. Reuse the
  // same compiler on rebuild, respecting the person's locked card.
  if (authored && !plan.soundsIn) {
    const timed = plan.beats.flatMap(require('./sfx-plan.cjs').timedPlacements)
      .filter(e => !require('./card-pins.cjs').lockedIn(jobDir,e.at,e.at+1/24).length);
    if (timed.length) edits = {...EMPTY(),...edits,sounds:merge({sounds:timed},{sounds:edits?.sounds}).sounds};
  }
  if (authored) caps.authoredPlan = true; else delete caps.authoredPlan;
  if (edits) { applyCaptions(caps, edits, words, log, authored); applyCut(cut, edits, words, log); if (authored) offTheCut(caps, cut); }
  PLAN.only(caps, { jobDir, build, words, find, density: (edits || {}).density }, log); // with a plan they said yes to, the draft makes no title of its own
  for (const e of (edits || {}).titles || []) { const w = find(words, e.say, e.nth || 1); if (w && !caps.flips.some(f => f.mode === R.TITLE_MODE && f.start < w.start + 0.05 && f.end > w.start + 0.05)) log.push(`WARNING: the title "${e.text || e.say}" is not in this draft: nothing is up when its first word is said, at ${r3(w.start)}s`); }
  // "Comment X": X is the big word. Then, where the text is dense, no talk without words on screen
  const max = (cut.locks || {}).maxTitles, ask = authored || max === 0 ? null : R.heroCta(caps, words); if (ask) log.push(`call to action: "${ask.key || ask.text}" is the big word`);
  const dense = (edits || {}).density || caps.density, want = dense === 'dense' || dense === 'filled';
  if (want && max !== 0) { fillGaps(caps, words, log, { merge: dense === 'dense' && max == null, max: max ?? Infinity }); caps.full = true; } else { caps.flips = (caps.flips || []).filter(f => !made(f)); delete caps.full; } // full: text is never off screen for long (kit/word-cover.cjs stay)
  if (!edits && JSON.stringify(caps) === was) return [];
  if (!cut.titles && caps.flips.some(f => f.mode === R.TITLE_MODE)) cut.titles = 'ovlt/%04d.png';
  fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); fs.writeFileSync(cutF, JSON.stringify(cut, null, 1));
  return log;
}
module.exports = { PLACES, SIZES, WORD, DENSITY, fillGaps, EMPTY, KINDS, SHADOWS, fileOf, validate, read, write, merge, find, reelEnd, lookOf, fxOf, fxFor, applyCaptions, applyCut, offTheCut, applyToBuild };
