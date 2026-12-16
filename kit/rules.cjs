// Shared edit rules: the locked sound set, the eight title entrances, named transitions, the punch defaults and
// the humanizer copy lint. Used by assemble.cjs, reel.cjs, autocaption.mjs, check.mjs and verify.mjs, so every
// script reads the same numbers. Adapted from the Muse reel workflow (Will Gwyn and Muse, Nov 2026) to this
// repo's 1080x1920, 24 fps format.
const fs = require('fs');
const path = require('path');
const KIT = __dirname;

// Locked sound set: five mono 48 kHz WAVs in kit/sfx/. "peak" is where the sound's measured peak sits, so the peak
// lands on the time you give. "vol" is the default gain. Rule: fewer and deeper, never a sound on every cut, the
// key moment gets the loudest sound (give it [time, gain] with a higher gain, or use boom).
// F and D are the original two picks (same files as MP3), kept so older cut.json files sound the same.
const SFX = {
  whoosh: { duration: 1.752, file: 'sfx/whoosh.wav', peak: 0.69, vol: 0.45, use: 'entrances and the big cuts (the original cinematic woosh pick, Freesound 648729, CC0)' },
  swipe: { duration: 2.053, file: 'sfx/swipe.wav', peak: 0.24, vol: 0.4, use: 'cards or titles sliding in or out (quick woosh, Freesound 683101, CC0)' },
  boom: { duration: 2.4, file: 'sfx/boom.wav', peak: 0.03, vol: 0.5, use: 'the one big moment: payoff or end card (motion-pack snd.hit.deep_impact, CC0)' },
  click: { duration: 0.101, file: 'sfx/click.wav', peak: 0.0, vol: 0.4, use: 'on-screen UI clicks (motion-pack snd.ui.click, CC0)' },
  typing: { duration: 1.426, file: 'sfx/typing.wav', peak: 0.0, vol: 0.3, use: 'text typing on screen (motion-pack snd.ui.typing_burst, CC0)' },
  F: { duration: 1.776, file: 'sfx/F-cinematic-woosh-648729.mp3', peak: 0.69, vol: 0.6, use: 'legacy name for whoosh at the old level' },
  D: { duration: 2.088, file: 'sfx/D-quick-woosh-683101.mp3', peak: 0.24, vol: 0.5, use: 'legacy name for swipe at the old level' },
};
const CUT_SOUNDS = ['whoosh', 'swipe', 'boom', 'F', 'D'];
// an sfx entry is a time or [time, gain]
const sfxHits = list => (list || []).map(h => (Array.isArray(h) ? { t: +h[0], g: h[1] == null ? null : +h[1] } : { t: +h, g: null }));

// Nine title entrances, each used at most once per video. Flicker only on the hook (first title) and payoff (last).
// The names live in kit/title-effects.json, one row per entrance, effect and exit with what it needs and what is drawn
// when it cannot be (idea from mojomast/open-higgsfield-skills skills/video-director references/routing.md (MIT)).
const TITLE_TABLE = JSON.parse(fs.readFileSync(path.join(__dirname, 'title-effects.json'), 'utf8')).rows;
const titleRow = id => TITLE_TABLE.find(r => r.id === id) || null;
const tableIds = kind => TITLE_TABLE.filter(r => r.kind === kind).map(r => r.id);
const ENTRANCES = tableIds('entrance');
const TITLE_ENTER = 0.45; // seconds until a title has settled
// Title effects (1.29.0), one per title: "effect" on a mode 7 flip, Reel.md "| effect type". Drawn by kit/overlay.html
// (the phrase title renderer), documented in docs/effects.md. type: letter by letter with a caret. slot-roll: digits or
// one word swap by a vertical roll. count-up: an eased number count that can roll to a final text. stack-fade: new
// lines stack and older ones go grey, blur and fade. decode: random glyphs settle into the word. split-flap: the same
// on a flap board.
const TITLE_EFFECTS = tableIds('effect');
// how big the strongest word of a kinetic caption line gets (reel.cjs --key-words, captions.js keyWords, kit/overlay.html)
const KEY_WORDS = ['off', 'subtle', 'strong', 'dramatic'];
// A title's exit that is also the transition at the cut it ends on: "exit" on a flip, Reel.md "| exit polaroid".
const TITLE_EXITS = tableIds('exit');
// How a phrase title builds when it has no effect: word by word as said, letter by letter, or line by line.
const TITLE_BUILDS = ['word', 'letter', 'line', 'built-list', 'cluster', 'arc', 'pile', 'ring', 'card'];
const FREE_BUILDS = ['cluster', 'arc', 'pile', 'ring', 'card']; // their words find their own spots round the person
const TITLE_MODE = 7;
// a flicker title hides on these frames of its first half second, counted at 24 a second (kit/overlay.html title and titleSolo, kit/verify.mjs):
// two blinks, so a flicker title counts two flashes (kit/spoken-fx.cjs). Titus 12-11: was 2, 4, 5, 9, 11, four blinks in half a second
const TITLE_BLINKS = [9, 11];
// front (default): the whole title sits in front of the person.
// behind: the hero word goes behind the head (partner words stay in front).
// auto: at most two punch titles (hook and payoff when they are not neighbours) go behind; never consecutive.
const TITLE_LAYERS = ['front', 'behind', 'auto'];
function normalizeLayer(v, fallback) {
  if (v == null || v === '') return fallback;
  const n = String(v).toLowerCase();
  return TITLE_LAYERS.includes(n) ? n : null;
}

// Zoom punch: every cut toggles a 10% punch-in; a big punch adds 12% more over 0.3 s (cut after the hook, cut into the payoff).
const PUNCH = { zoom: 0.10, big: 0.12, bigDur: 0.3, y: 0.4 };

const TRANSITIONS = JSON.parse(fs.readFileSync(path.join(KIT, 'transitions.json'), 'utf8')), GLS = require('./gl-seams.cjs');
const XFADE_MODES = new Set(['custom', 'fade', 'wipeleft', 'wiperight', 'wipeup', 'wipedown', 'slideleft', 'slideright', 'slideup', 'slidedown', 'circlecrop', 'rectcrop', 'distance', 'fadeblack', 'fadewhite', 'radial', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown', 'circleopen', 'circleclose', 'vertopen', 'vertclose', 'horzopen', 'horzclose', 'dissolve', 'pixelize', 'diagtl', 'diagtr', 'diagbl', 'diagbr', 'hlslice', 'hrslice', 'vuslice', 'vdslice', 'hblur', 'fadegrays', 'wipetl', 'wipetr', 'wipebl', 'wipebr', 'squeezeh', 'squeezev', 'zoomin', 'fadefast', 'fadeslow', 'hlwind', 'hrwind', 'vuwind', 'vdwind', 'coverleft', 'coverright', 'coverup', 'coverdown', 'revealleft', 'revealright', 'revealup', 'revealdown']);
const transitionNames = () => [...new Set([...Object.keys(TRANSITIONS.names), ...XFADE_MODES])].filter(name => xfadeMode(name) !== undefined);
// name -> xfade mode, null for the default glitch seam / hard cut, undefined if unknown
function xfadeMode(name) {
  if (name == null || name === '') return null;
  const n = String(name).toLowerCase();
  if (n.startsWith('gl:')) return GLS.lookup(name) ? 'fade' : undefined; // a gl-transitions shader (kit/gl-seams.cjs): the fade where it may not or cannot draw; not in the catalog is unknown
  // a string is a stock xfade mode, an object a drawn one from kit/xfx.cjs, null the hard cut
  if (n in TRANSITIONS.names) return TRANSITIONS.names[n];
  if (XFADE_MODES.has(n) && n !== 'custom') return n;
  return undefined;
}

// Glitch off means no glitch anywhere you did not ask for one: not from the default seam, a copied mix, a shake or B-roll.
// The bars of these transitions read as a glitch, so a mix copied from a reference that does not glitch plays them as plain cuts.
const BARS = new Set(['glitch', 'glitch-slice', 'slice', 'blinds', 'hlslice', 'hrslice']);
// may the picture glitch at t? On a cut that has its own transition only when that is the glitch; anywhere else unless glitch is off
function glitchAt(cut, t) {
  const g = timeline(cut || {}).segs.slice(1).find(x => Math.abs(x.start - t) <= 0.12), own = g && g.s.transition;
  return own ? own === 'glitch' : (cut || {}).glitch !== false;
}

// Output clock for a cut.json: where each segment starts, the seams and the total length.
function timeline(C) {
  let t = 0; const segs = [], seams = [];
  (C.segs || []).forEach((s, i) => { const start = t, end = t + (s.out - s.in) + (s.pad || 0); if (i) seams.push(+start.toFixed(3)); segs.push({ i, start, end, s }); t = end; });
  return { segs, seams, total: +(t + (C.tail ?? 0.3)).toFixed(3) };
}

// Humanizer copy standard (scripts, captions, titles). Errors fail `npm run check`; warnings print.
const BANNED = [
  [/[\u2014\u2013]|\s--\s/, 'em dash or en dash: use a period, comma, colon or parentheses'],
  [/\bnot (just |only |merely )?[\w' ]{1,30}?[,;]? but\b/i, '"not X but Y" contrast'],
  [/\bit'?s not (about )?[\w' ]{1,30}?[.,;] it'?s\b/i, '"it\'s not X, it\'s Y" contrast'],
  [/\b(here'?s the thing|here'?s the kicker|here'?s why|let me explain|the truth is|truth be told|spoiler alert)\b/i, 'staged run-up'],
  [/(^|[.!?]\s*)(honestly|frankly|look|listen)[?,!]/i, 'staged run-up'],
  [/\b(let that sink in|read that again|and that'?s the point|period\.|full stop\.)/i, 'one-line dramatic closer'],
  [/\b(delve|delving|testament|tapestry|landscape|showcas(e|ing)|realm|navigate the|unleash|unlock(ing)? the power|elevate|game[- ]?changer|revolutioni[sz]e|supercharge|seamless(ly)?|cutting[- ]edge|next[- ]level|mind[- ]blowing|insane(ly)?|groundbreaking|ultimate|skyrocket|10x your)\b/i, 'hype or overused AI word'],
];
const TRIAD = /\b(\w+), (\w+),? and (\w+)\b/i; // a warning, not an error: a list of three is sometimes the truth
function lintCopy(text) {
  const errs = [], warns = [];
  const s = String(text || '').replace(/\|/g, ' ').replace(/[\u2018\u2019]/g, "'");
  for (const [re, why] of BANNED) { const m = s.match(re); if (m) errs.push(`${why}: "${m[0].trim()}"`); }
  const tm = s.match(TRIAD); if (tm) warns.push(`possible forced triad: "${tm[0]}"`);
  return { errs, warns };
}

// Script shape: hook, one reveal per beat, payoff; 40-55 words, 15-20 s spoken; over 25 s cut a middle sentence.
function scriptShape(words, seconds) {
  const notes = [];
  if (words && (words < 40 || words > 55)) notes.push(`script is ${words} words; aim for 40 to 55`);
  if (seconds > 25) notes.push(`${seconds.toFixed(1)} s spoken; over 25 s, cut a middle sentence (never the hook or the end line)`);
  else if (seconds && (seconds < 15 || seconds > 20)) notes.push(`${seconds.toFixed(1)} s spoken; 15 to 20 s reads best`);
  return notes;
}

const realFlip = f => !!f && typeof f === 'object' && Object.keys(f).length > 0; // an entry that says nothing (null, a hole, {}) is no entry: every step of a draft that met one stopped
function readCaptions(file) {
  const src = fs.readFileSync(file, 'utf8');
  const g = {}; new Function('window', src)(g); // captions.js is our own job file: window.CAPTIONS = {...}
  const c = g.CAPTIONS || { flips: [] }; if (Array.isArray(c.flips)) c.flips = c.flips.filter(realFlip); return c;
}

// Only plain cuts: the cut's transition lock holds nothing but hard cuts. Then nothing moves the picture at a cut, a title's exit neither (lap5d)
const plainCuts = cut => { const t = cut && cut.locks && cut.locks.transitions; return Array.isArray(t) && t.length > 0 && t.every(x => x === 'cut'); };
// Titles in order of their start, with the entrance, effect, exit, flicker and layer of each. They are decided here and nowhere else: the page and
// every preview are told (look.js, kit/look.cjs wordsOf).
// layer is always 'front' or 'behind' after this (auto is resolved). Job default: CAP.titleLayer or cut.titleLayer, else front.
function resolveTitles(CAP, cut) {
  const ts = (CAP.flips || []).filter(f => f.mode === TITLE_MODE).sort((a, b) => a.start - b.start);
  const used = new Set(ts.map(t => t.entrance).filter(Boolean));
  const free = ENTRANCES.filter(e => !used.has(e));
  // An effect ("effect", else "swap" or "count", else the job's titleEffect) is the title's entrance: it is reported as
  // the entrance, takes none from the pool and has no flicker. "exit": false on a title leaves the job's titleExit out.
  // Only the first and the last title flicker. "flicker": true on one of them wins over the defaults that leave it out (an effect, a free
  // build, a typewriter); Pheme 12-11: take 1's titles were all pile builds, and the flicker asked for drew nothing
  const plain = plainCuts(cut), moves = x => cut?.locks?.noTitleExits?.includes(x) || plain && x && (titleRow(x).needs || []).includes('cut') ? null : x; // plain cuts: an exit that moves the picture at the cut is none
  const out = ts.map((t, i) => { const effect = TITLE_EFFECTS.includes(t.effect) ? t.effect : t.swap ? 'slot-roll' : t.count ? 'count-up' : t.effect == null && TITLE_EFFECTS.includes(CAP.titleEffect) ? CAP.titleEffect : null, exit = moves(TITLE_EXITS.includes(t.exit) ? t.exit : t.exit == null && TITLE_EXITS.includes(CAP.titleExit) ? CAP.titleExit : null);
    const entrance = t.entrance || effect || (ENTRANCES.includes(CAP.titleEntrance) || CAP.titleEntrance === 'none' ? CAP.titleEntrance : null) || (CAP.authoredPlan ? 'none' : free.shift() || ENTRANCES[i % ENTRANCES.length]); return { ...t, entrance, effect, exit, flicker: (i === 0 || i === ts.length - 1) && (t.flicker === true || (!effect && !FREE_BUILDS.includes(t.build) && entrance !== 'typewriter' && (t.flicker ?? CAP.titleFlicker ?? !CAP.authoredPlan) !== false)), role: i === 0 ? 'hook' : i === ts.length - 1 ? 'payoff' : 'beat' }; });
  const job = normalizeLayer((CAP && CAP.titleLayer) != null ? CAP.titleLayer : (cut && cut.titleLayer), 'front') || 'front';
  // no person mask: nothing sits behind you. A card is always in front. A ring is half behind you, and a title placed at your face is behind your head, whatever its layer says
  const raw = out.map(t => (CAP.personMask === false || t.build === 'card' ? 'front' : t.place === 'face' || t.build === 'ring' ? 'behind' : normalizeLayer(t.layer, job) || job));
  const behind = new Set();
  raw.forEach((v, i) => { if (v === 'behind') behind.add(i); });
  const autos = raw.map((v, i) => v === 'auto' ? i : -1).filter(i => i >= 0);
  if (autos.length) {
    const scored = autos.map(i => {
      const t = out[i];
      let s = 0;
      if (t.role === 'hook' || t.role === 'payoff') s += 3;
      if (t.entrance === 'slam') s += 2;
      if (t.flicker) s += 1;
      return { i, s };
    }).sort((a, b) => b.s - a.s || a.i - b.i);
    const target = Math.ceil(out.length * Math.max(0.3, CAP.behindShare ?? 0.4));
    for (const { i } of scored) {
      if (behind.size >= target) break;
      behind.add(i);
    }
  }
  return out.map((t, i) => ({ ...t, layer: behind.has(i) ? 'behind' : 'front' }));
}

// overlays (kit/scenes.cjs) that sit under the person
const scenesBehind = CAP => ((CAP || {}).flips || []).filter(f => f.mode === 39 && f.layer === 'behind');
// a curved title runs along the outline of the person (kit/outline.py); a word that sits on a shoulder needs it too
const needsOutline = f => f.build === 'arc' || (f.each || []).some(e => /shoulder/.test(String(e.place)));

// fonts per title role: { hero: the key word, small: the other words, accent: the word laid over or set in script, sub: the line under that word }, ids in kit/fonts/faces.json
const FONT_ROLES = ['hero', 'small', 'accent', 'sub'];
// the ones we ship, and the ones fetched on this computer (kit/font-fetch.mjs)
const fontFaces = () => {
  const L = ['faces.json', 'local/faces.json'].map(f => path.join(KIT, 'fonts', f)).filter(f => fs.existsSync(f)).map(f => JSON.parse(fs.readFileSync(f, 'utf8'))), F = Object.assign({}, ...L.map(x => x.faces));
  for (const [was, id] of Object.entries(L[0].was)) Object.defineProperty(F, was, { value: F[id] }); return F; // a name something was saved with is still known, and no list shows it
};
// how tall the parts of a title are against its big word, and how they sit on it (kit/brush-title.cjs)
const titleSizes = () => JSON.parse(fs.readFileSync(path.join(KIT, 'fonts', 'faces.json'), 'utf8')).sizes;
const fontRoleErrs = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).flatMap(([k, f]) => [...(FONT_ROLES.includes(k) ? [] : [`no role ${k} (${FONT_ROLES.join(', ')})`]), ...(fontFaces()[f] ? [] : [`no font ${f} (see kit/fonts/faces.json)`])]) : ['font roles: { hero, small, accent, sub }']);
// Two fonts and one accent in a video, and a script is for one to three words, so it is only ever the accent (skills/aigent-studio/topics/font-pairing.md).
// Returns the roles that hold to it, with a line for each font that gives way
const SCRIPT = /brush|script/;
function fontRules(roles) {
  const F = fontFaces(), r = { ...roles }, log = [], fam = k => F[r[k]] && F[r[k]].family;
  for (const k of ['hero', 'sub', 'small']) if (F[r[k]] && SCRIPT.test(F[r[k]].kind)) { log.push(`${fam(k)} is a ${F[r[k]].kind}, for one to three words, so it can only be the accent`); delete r[k]; }
  if (r.sub && !r.small && fam('sub') !== fam('hero')) r.small = r.sub;
  if (new Set(['hero', 'sub', 'small'].map(fam).filter(Boolean)).size > 2) { log.push(`${fam('hero')}, ${fam('sub')} and ${fam('small')} are three fonts, and a video has two and one accent: the line under the big word is in ${fam('small')} too`); r.sub = r.small; }
  return { roles: r, log };
}
// --title-roles: { fills: { "#color": ["#top", "#foot"] }, caps: [roles in capitals], pair: { key, over, sub }, the colors of a brush word over a bold one }. The swatches give fills, the font matcher gives the rest: each part can stand alone (kit/studio/font-match.mjs titleRoles)
const titleRoleErrs = v => { const hex = c => /^#[0-9a-f]{6}$/i.test(c); if (!v || typeof v !== 'object' || Array.isArray(v)) return ['JSON, or none'];
  return [...(Object.entries(v.fills || {}).some(([k, f]) => !Array.isArray(f) || f.length < 2 || ![k, ...f].every(hex)) ? ['fills are { "#rrggbb": ["#rrggbb", "#rrggbb"] }'] : []), ...(v.caps && !Array.isArray(v.caps) ? ['caps is a list of roles'] : []),
    ...Object.values(v.pair || {}).filter(c => !hex(c)).map(c => `${c} is not #rrggbb`)]; };

// A title behind the person sits above the head, where the crown tucks into the big word. Across the chest the body hides
// it, and the cover check (kit/cover.py) would put it back in front. Returns the titles moved.
function placeBehind(CAP, cut) {
  const out = [];
  for (const t of resolveTitles(CAP, cut)) {
    if (t.layer !== 'behind' || t.place !== 'chest') continue;
    const f = CAP.flips.find(x => x.mode === TITLE_MODE && x.start === t.start && x.text === t.text);
    if (f && !require('./authored-layout.cjs').fixed(f)) { f.place = 'above'; out.push(f); }
  }
  return out;
}

// "Comment SKOOL", "DM me GUIDE", "type the word SUCCESS": the word people are asked to write is the big one.
// words: what is said, in order. Returns its place, or -1 ("comment below" asks for no word)
// Not a comment somebody made ("my comment got likes"), and the looser verbs only with "the word", "with" or "in the comments"
const ASKS = new Set(['comment', 'dm']), ASKS_WITH = new Set(['type', 'reply', 'message', 'text', 'write', 'send', 'say', 'drop']), ON_WAY = new Set(['me', 'us', 'the', 'word', 'keyword', 'with', 'just']);
const TOLD = new Set('a the this that my your his her their our every one first top no each any i he she we they people who never'.split(' '));
const NO_WORD = new Set('below down under here there if and or on what your you how this that these it when to in at for my a an or any anything something section comment comments now let why which where who so because then out up back via'.split(' '));
function ctaWord(words) {
  const w = words.map(x => String(x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  for (let i = w.length - 2; i >= 0; i--) { // the last one is the closing ask
    if ((!ASKS.has(w[i]) && !ASKS_WITH.has(w[i])) || TOLD.has(w[i - 1])) continue;
    let j = i + 1; while (ON_WAY.has(w[j])) j++;
    if (w[j] && !NO_WORD.has(w[j]) && (ASKS.has(w[i]) || w.slice(i + 1, j).some(x => ['word', 'keyword', 'with'].includes(x)) || w[j + 1] === 'below' || w.slice(j + 1, j + 4).some(x => /^(comments?|chat)$/.test(x)))) return j;
  }
  return -1;
}
const flat = t => String(t).split(/[\s|]+/).filter(Boolean);
// the hero word alone on its line, so it is the big one
const heroLine = (toks, i, n = 1) => [toks.slice(0, i), toks.slice(i, i + n), toks.slice(i + n)].filter(x => x.length).map(x => x.join(' ')).join('|');
// the text with its k-th word (the big one's last) without the full stop or comma of the sentence: SUCCESS., never SUCCESS (fx26 run 2b item 9). A question mark stays
const heroBare = (text, k) => { let i = -1; return String(text).replace(/[^\s|]+/g, w => (++i === k ? w.replace(/[.,;:!…]+$/u, '') || w : w)); };
// The title that says that word: the word is its hero (big, accent color), it is in front of the person, and "ask" is when the
// word is said, which holdCta counts from. No title says it, and the reel has titles: one is made. Returns the title, or null
function heroCta(CAP, words) {
  const j = ctaWord(words.map(w => w.word)), x = words[j], ts = (CAP.flips || []).filter(f => f.mode === TITLE_MODE); if (!x || !ts.length) return null;
  const bare = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), at = f => { const tk = flat(f.text), k = Array.isArray(f.words) && f.words.length === tk.length ? f.words.findIndex(w => Math.abs(w[0] - x.start) < 0.15) : -1; return k >= 0 ? k : tk.findIndex(t => bare(t) === bare(x.word)); };
  let f = ts.filter(f => f.start < x.end + 0.6 && f.end > x.start - 0.1 && at(f) >= 0).sort((a, b) => Math.abs(a.start - x.start) - Math.abs(b.start - x.start))[0];
  if (!f) {
    let i = j - 1; while (i > 0 && !ASKS.has(bare(words[i].word)) && !ASKS_WITH.has(bare(words[i].word))) i--;
    const ws = words.slice(i, j + 1); f = { start: ws[0].start, end: +(x.end + 0.6).toFixed(3), mode: TITLE_MODE, phrase: true, snap: false, build: 'word', text: ws.map(w => String(w.word).replace(/[.,;:!?]+$/, '')).join(' '), words: ws.map(w => [w.start, w.end, w.word]), made: 'cta' };
    const says = flat(f.text).map(bare); // the caption that says just these words goes, the title says them
    CAP.flips = CAP.flips.filter(q => !(q.mode === 0 && q.start >= f.start - 0.1 && q.start < f.end && flat(q.text).every(w => says.includes(bare(w)))) && !(q.mode === TITLE_MODE && q.start < f.end && q.end > f.start && q.start >= f.start - 0.05)).map(q => (q.mode === TITLE_MODE && q.start < f.start && q.end > f.start ? { ...q, end: f.start } : q)).concat(f).sort((a, b) => a.start - b.start);
  }
  const k = at(f); f.text = heroBare(f.text, k); const tk = flat(f.text), set = f.phrase || f.build;
  Object.assign(f, { cta: true, ask: x.start });
  if (f.wordEdit || f.cardEdit || f.pinned || require('./authored-layout.cjs').fixed(f)) { f.layer ??= 'front'; return f; }
  f.layer = 'front'; if (set) f.key = tk[k]; else f.hero = [k]; if (!f.wordEdit) delete f.color; if (f.each) f.each.forEach(e => { if (k >= e.i && k < e.i + (e.n || 1)) delete e.layer; });
  if (set && !FREE_BUILDS.includes(f.build) && !f.stack) f.text = heroLine(tk, k);
  return f;
}

// The closing title (the call to action) stays up CTA_HOLD seconds after its last word is on screen. Speech usually ends
// right on it, so the last frame and the music run on for what is missing (cut.json "tail"); the voice is never cut.
// A title marked "cta" earlier on holds as long. Both stop at the next title, graphic or caption (an end card takes over).
// "held" on a title is [its own end, the held end], so a rebuild measures from its own end again. Returns the titles changed.
// A title that asks for a word ("ask", heroCta) is stricter: the word stands there, fully in and with nothing over it, for CTA_HOLD
// seconds. What would come up over it waits, or is left out when nothing of it would be left.
const CTA_HOLD = 2;
function holdAsk(CAP, cut, f, spoken) {
  // an end card after the ask takes over: the ask word is on the card, once (lap3d: SUCCESS on the held title and on the card)
  const card = (CAP.flips || []).find(q => q.mode === 39 && (q.scene === 'end-card' || q.endCard === true) && q.start > f.start); if (card) { const e0 = f.end; f.end = +card.start.toFixed(3); return { changed: e0 !== f.end, wait: [] }; }
  const want = +(Math.max(f.start, f.ask) + TITLE_ENTER + CTA_HOLD).toFixed(3), was = JSON.stringify([f.end, cut.tail, CAP.flips.length]), wait = [];
  if (want > spoken + (cut.tail ?? 0.3)) cut.tail = +(want - spoken).toFixed(3);
  if (f.end < want) f.end = want >= spoken ? 99 : want;
  const to = Math.min(want, f.end);
  CAP.flips = CAP.flips.filter(q => { if (q === f || ![TITLE_MODE, 6, 8, 36].includes(q.mode) || q.start >= to || q.end <= f.start + 0.01) return true; wait.push(q); if (q.start < f.start) { q.end = f.start; return true; } if (Math.min(q.end, spoken) - to < 0.6) return false; q.start = to; return true; });
  // a B-roll card with its own words hides titles while it is up
  for (const s of cut.inserts || []) if ((s.card || s.repo) && !s.skip && +s.at < to && +s.at + +s.dur > f.ask) { wait.push(s); const end = +s.at + +s.dur; if (+s.at < f.ask) s.dur = +(f.ask - s.at).toFixed(3); else { s.at = to; s.dur = +(end - to).toFixed(3); } if (s.dur < 0.5) s.skip = true; }
  return { changed: wait.length > 0 || was !== JSON.stringify([f.end, cut.tail, CAP.flips.length]), wait: wait.map(q => (q.text ? `"${flat(q.text).join(' ')}"` : q.file ? 'a B-roll card' : 'a card')) };
}
// the closing title with "hold", and how long after the voice the picture has to last for it: it counts from the start of its last word
function holdWanted(CAP, spoken) { const f = (CAP.flips || []).filter(f => +f.holdLast > 0).pop(); return f ? { f, want: +(Math.max(f.start, ...(f.words || []).map(w => +w[0] || 0)) + +f.holdLast - spoken).toFixed(3) } : null; }
function holdCta(CAP, cut) {
  const spoken = (cut.segs || []).reduce((a, s) => a + (s.out - s.in) + (s.pad || 0), 0), out = [];
  for (const f of (CAP.flips || []).filter(f => f.ask != null)) { const r = holdAsk(CAP, cut, f, spoken); if (r.changed) out.push(f); if (r.wait.length) out.waited = r.wait; }
  const all = (CAP.flips || []).filter(f => f.mode !== 0 || CAP.runningCaptions !== false), ts = all.filter(f => f.mode === TITLE_MODE || f.mode === 6).sort((a, b) => a.start - b.start);
  const hold = (f, i) => {
    if (f.ask != null) return; if (f.held && f.held[1] === f.end) f.end = f.held[0];
    const own = f.end; if (!f.cta && (ts[i + 1] || spoken - own >= 1.5)) return;
    const said = Math.max(f.start, ...(f.words || []).map(w => +w[0] || 0)), want = +(said + CTA_HOLD).toFixed(3);
    // a graphic after its last word, or a caption as it leaves (0.15 s: beat-sync may have moved its end over that start)
    const next = Math.min(...all.filter(x => x !== f && x.start >= (x.mode ? said + 0.05 : Math.max(said + 0.05, Math.min(own, spoken) - 0.15))).map(x => x.start));
    if (next === Infinity && want > spoken + (cut.tail ?? 0.3)) cut.tail = +(want - spoken).toFixed(3);
    if (own < Math.min(want, next)) { f.end = next === Infinity && want >= spoken ? 99 : Math.min(want, next); f.held = [own, f.end]; }
  };
  ts.forEach((f, i) => { const end = f.end, tail = cut.tail; hold(f, i); if (f.end !== end || cut.tail !== tail) out.push(f); });
  // a closing title that asks the last frame to hold ("hold", kit/word-edits.cjs): the take may end right after it, and the picture stands under it that long
  const h = holdWanted(CAP, spoken); if (h) { if (h.want > (cut.tail ?? 0.3)) cut.tail = h.want; cut.holdLast = true; } else delete cut.holdLast;
  return out;
}

// A title's exit is the transition at the cut it ends on. For each seam (the index of the segment that starts there) with
// a title whose exit ends within 0.2 s of it: the picture's move. m is the xfade mode (a drawn one from kit/xfx.cjs, a
// stock one, or null for a hard cut under the blow-up flash), d its length and lead how much of it plays before the
// cut, while the title is still up (kit/overlay.html TEX is the same lead, so text and picture move together).
// kit/assemble.cjs uses it in place of the segment's own transition.
// The moves are the exit rows of kit/title-effects.json (xfade, dur, lead, sound), so an exit owns its seam: the picture's
// move, its length and its sound come from one row (preset shape from mojomast/open-higgsfield-skills skills/shot-transitions
// references/seam-presets.py.txt (MIT; Seam)).
const TITLE_EXIT_MOVES = Object.fromEntries(TITLE_TABLE.filter(r => r.kind === 'exit').map(r => [r.id, { m: r.xfade, d: r.dur, lead: r.lead, sound: r.sound || null }]));
function titleExitSeams(CAP, cut) {
  const out = {}, segs = timeline(cut || {}).segs; if (plainCuts(cut)) return out; // plain cuts asked for: every cut stays a hard cut (lap5d)
  for (const t of resolveTitles(CAP || {}, cut)) {
    if (!t.exit || !(t.end < 90)) continue;
    let best = null;
    for (const g of segs) { const gap = Math.abs(g.start - t.end); if (g.i && gap <= 0.2 && (!best || gap < best.gap)) best = { i: g.i, gap }; }
    const mv = TITLE_EXIT_MOVES[t.exit];
    if (best && (segs[best.i].s.wordCut || segs[best.i].s.wordWas)) continue; // the named transition on this word owns the seam
    if (best && segs[best.i - 1].end - segs[best.i - 1].start > mv.lead) out[best.i] = { exit: t.exit, text: String(t.text || '').replace(/\|/g, ' '), ...mv };
  }
  return out;
}

// Where the captions sit relative to the person: captionLayer front | behind | auto. auto (the default for captions at
// the top, where they meet the head) = behind. Behind captions draw on the title layer, under the person mask.
function captionLayer(caps) {
  const pos = caps && caps.captionPosition;
  const l = ['front', 'behind', 'auto'].includes(caps && caps.captionLayer) ? caps.captionLayer : (pos === 'top' ? 'auto' : 'front');
  return l === 'behind' || (l === 'auto' && pos === 'top') ? 'behind' : 'front';
}

// Screen cards and b-roll panels (mode 11): behind the presenter's head (his head goes over the panel where it reaches
// into it, his body stays under the panel) or in front of everything. Per panel "layer", else the job's panelLayer,
// default auto, which is behind (no difference from front where the head never reaches the panel).
// Graphics 12 to 38 (kit/graphics.json) take the same layer and the same panel layer under the crown mask; their auto
// is behind only when the graphic sits high in the frame (y below autoBehindY), where the top of the head can reach it.
const PANEL_LAYERS = ['front', 'behind', 'auto'];
const GFXJ = JSON.parse(fs.readFileSync(path.join(KIT, 'graphics.json'), 'utf8'));
const PANEL_MODES = GFXJ.graphics.filter(g => g.mode >= 11).map(g => g.mode);
const GFX_DEFAULTS = Object.fromEntries(GFXJ.graphics.map(g => [g.mode, g.defaults || {}]));
function panelLayer(f, caps) {
  const l = PANEL_LAYERS.includes(f && f.layer) ? f.layer : PANEL_LAYERS.includes(caps && caps.panelLayer) ? caps.panelLayer : 'auto';
  if (l !== 'auto') return l;
  if (!f || f.mode == null || f.mode === 11) return 'behind';
  const y = f.y != null && !isNaN(+f.y) ? +f.y : (GFX_DEFAULTS[f.mode] || {}).y;
  return y != null && y < (GFXJ.autoBehindY ?? 0.45) ? 'behind' : 'front';
}
const panelsBehind = caps => ((caps && caps.flips) || []).filter(f => PANEL_MODES.includes(f.mode) && panelLayer(f, caps) === 'behind');

// Person-mask path and backend. cut.json may use "mask": "mask.mkv" or
// "mask": {"file":"mask.mkv","model":"birefnet","person":"person.mkv"}, plus optional top-level "maskModel" / "person".
// With nothing named, kit/mask.py picks: fast on a plain CPU (birefnet-lite on every 7th frame, optical flow between), best
// when the job runs on the cloud GPU (STUDIO_CLOUD=modal and set up). best is birefnet-portrait on every frame (the finest hair, the slowest on a CPU).
// A name here, in cut.json "maskModel", --mask or MASK_MODEL always wins over that default. birefnet = birefnet-portrait (BiRefNet's second tier, Swin-L at 1024,
// keyframed every 3rd frame); birefnet-lite is the faster third tier; mediapipe is the preview. video (cloud GPU only) tracks the
// person through each title window with SAM 2.1 and makes the soft edge with ViTMatte (kit/cloud/modal_video_matte.py).
const MASK_MODELS = { fast: 'fast', best: 'best', video: 'video', birefnet: 'birefnet-portrait', 'birefnet-portrait': 'birefnet-portrait', 'birefnet-general': 'birefnet-general', 'birefnet-lite': 'birefnet-lite', 'birefnet-general-lite': 'birefnet-lite', mediapipe: 'mediapipe' };
function maskSpec(cut, opts = {}) {
  const m = cut && cut.mask;
  if (!m && !opts.model && !cut?.maskModel) return { file: null, model: null, person: null };
  const file = !m ? null : (typeof m === 'string' ? m : (m.file || m.path || 'mask.mkv'));
  const raw = opts.model || cut.maskModel || (m && typeof m === 'object' && m.model) || process.env.MASK_MODEL || '';
  const key = String(raw || '').toLowerCase();
  const model = key ? (MASK_MODELS[key] || null) : null; // null = let mask.py pick (best on the cloud GPU, fast on a CPU, else the mediapipe preview with a warning)
  if (key && !MASK_MODELS[key]) throw new Error('unknown mask model ' + raw + ' (use fast, best, video, birefnet-portrait, birefnet-general, birefnet-lite or mediapipe)');
  const person = opts.person || cut.person || (m && typeof m === 'object' && m.person) || null;
  return { file, model, person };
}


// Music beds: our own tracks in kit/music/, listed in beds.json (npm run music). Each is loudness-matched to -13 LUFS
// on the way in (npm run music:add), so the reel default bedVol 0.16 fits every one. A bed is a library name
// ("vinyl-sunrise") or a path to your own file.
const BEDS = JSON.parse(fs.readFileSync(path.join(KIT, 'music/beds.json'), 'utf8'));
// own keys only ("constructor" is not a bed), and only entries that name their file
const isBed = b => typeof b === 'string' && Object.hasOwn(BEDS, b) && typeof (BEDS[b] || {}).file === 'string';
const bedFile = b => (isBed(b) ? path.join(KIT, 'music', BEDS[b].file) : b);
// Music matched to energy: every library bed is tagged low, mid or high (beds.json "energy", measured tempo and
// onset density). A calm explainer gets a low bed, a fast list gets a high one. scriptEnergy reads the pace of what
// you say (words per second over the speech): 3.2 or more is high, 2.3 or less is low, mid between.
const ENERGIES = ['low', 'mid', 'high'];
const bedsByEnergy = e => Object.keys(BEDS).filter(k => isBed(k) && BEDS[k].energy === e).sort();
function scriptEnergy(words) {
  const ws = (words || []).filter(w => w && w.length >= 2);
  if (ws.length < 4) return 'mid';
  const span = ws[ws.length - 1][1] - ws[0][0], wps = span > 0 ? ws.length / span : 0;
  return wps >= 3.2 ? 'high' : wps <= 2.3 ? 'low' : 'mid';
}
// one bed for an energy, stable per job name (so a rebuild keeps the same track)
function pickBed(energy, seed = '') {
  const l = bedsByEnergy(ENERGIES.includes(energy) ? energy : 'mid');
  if (!l.length) return null;
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return l[h % l.length];
}

// One or the other (Will, 2026-11-18): caption words that repeat an effect's on-screen copy while both show.
// Approximate, warning only. A caption word counts from when it shows to when it goes, by caption style: kinetic
// (default) from the word to the end of its flip, one-word from the word to the next word, other styles the whole
// flip; a flip with no word timings counts its text for the whole flip. Only caption cues count (mode 0, and the
// mode 1 spray word on the caption track): titles (mode 7), stickers, cards and CTAs are skipped, since the overlay
// draws only part of their text (a one-word title shows its hero alone). Effect copy (COPY_FIELDS) counts for the
// whole effect window: per-message reveal times are not modelled. Windows that hide the caption track (merged
// when they overlap or touch) do not count.
const COPY_FIELDS = ['text', 'sub', 'title', 'reply', 'lines', 'label', 'hl', 'pill', 'total'];
const mergeSpans = spans => spans.map(([a, b]) => [+a, +b]).sort((x, y) => x[0] - y[0])
  .reduce((m, s) => { const l = m[m.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else m.push(s); return m; }, []);
const dupWords = (plan, caps, hidden = []) => {
  const norm = w => String(w).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), out = [], hide = mergeSpans(hidden);
  const flips = ((caps && caps.flips) || []).filter(f => !f.mode || f.mode === 1), base = String((caps && caps.captionStyle) || 'kinetic').toLowerCase();
  const shown = f => {   // [word, from, to] for each caption word while it is on screen
    const st = String(f.style || base).toLowerCase(), ws = f.words && f.words.length ? f.words : null;
    if (!ws) return String(f.text || '').split(/\s+/).filter(Boolean).map(w => [w, +f.start, +f.end]);
    if (f.mode === 1) return String(f.text || ws.map(w => w[2]).join(' ')).split(/\s+/).filter(Boolean).map(w => [w, +f.start, +f.end]);   // a spray shows its displayed text, whole, from the cue start
    if (/one-?word/.test(st)) return ws.map((w, i) => [w[2], +w[0], i + 1 < ws.length ? +ws[i + 1][0] : +(f.end ?? w[1])]);
    if (st === 'kinetic') return ws.map(w => [w[2], +w[0], +(f.end ?? w[1])]);
    return ws.map(w => [w[2], +f.start, +f.end]);
  };
  for (const d of plan) {
    const copy = COPY_FIELDS.map(k => d[k]).filter(v => typeof v === 'string' && v).join(' ');
    const fxw = new Set(copy.split(/::|[\s|]+/).map(norm).filter(Boolean));
    if (!fxw.size) continue;
    for (const f of flips) for (const [w, from, to] of shown(f)) {
      let a = Math.max(from, +d.start); const b = Math.min(to, +d.end);
      if (a >= b || !fxw.has(norm(w))) continue;
      for (const [h0, h1] of hide) if (h0 <= a && h1 > a) a = h1;   // first instant no hide covers (hides are merged and sorted)
      if (a >= b) continue;
      out.push(`"${w}" is in the ${d.fx} copy and in the caption at ${a.toFixed(2)} s (approximate check): drop it from the caption flip or hide captions for the window (one or the other)`);
    }
  }
  return out;
};
module.exports = { glShader: GLS.shader, glLookup: GLS.lookup, TITLE_BLINKS, plainCuts, scenesBehind, needsOutline, ctaWord, heroLine, heroBare, heroCta, BARS, glitchAt, FREE_BUILDS, FONT_ROLES, SCRIPT, fontFaces, titleSizes, fontRoleErrs, fontRules, titleRoleErrs, CTA_HOLD, holdCta, holdWanted, BEDS, isBed, bedFile, ENERGIES, bedsByEnergy, scriptEnergy, pickBed, SFX, CUT_SOUNDS, sfxHits, ENTRANCES, TITLE_ENTER, TITLE_EFFECTS, KEY_WORDS, TITLE_EXITS, TITLE_BUILDS, TITLE_EXIT_MOVES, TITLE_TABLE, titleRow, titleExitSeams, TITLE_MODE, TITLE_LAYERS, normalizeLayer, PUNCH, TRANSITIONS, transitionNames, xfadeMode, timeline, lintCopy, scriptShape, readCaptions, realFlip, resolveTitles, placeBehind, maskSpec, MASK_MODELS, captionLayer, PANEL_LAYERS, PANEL_MODES, panelLayer, panelsBehind, dupWords };
