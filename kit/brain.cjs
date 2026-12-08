// The B-roll brain: reads the words of an edit and a few choices and returns one plan. For every line it says what
// the picture does (face, punch-in, a graphic over you, a panel, a split, a cutaway or a full-screen takeover), which
// B-roll type it is, how long it runs and what should fill it. Pure: no file reads beyond its own data, no network,
// no clock, no random. The same words and choices give the same plan.
//   iconFor(words), emojiFor(words)   the bundled icon or emoji a word names (kit/icons, kit/emoji), or null
//   beatsOf(lines, words, bounds)  one thought per beat, 1.2 to 6 s, edges on word edges
//   classify(beat)                 hook, claim, number, list, story, howto, contrast, emotion, question or cta
//   guessType(words, point)        the content type, from cue words
//   plan(input)                    { type, energy, pace, beats, overs, slots, punches, stats, guards }
//   paceOf(type, energy, look)     the pacing numbers: how often the picture changes, how much B-roll, how loud the music
//   punchCut(segs, wordsOf, punches, quiet)   the plan's punch-ins as picture-only cuts, the zoom set on every segment
//   check(plan, cut, flips, ctx)   the hard rules as rows: [{ id, ok, detail }]
// Numbers and weights live in kit/brain.json so they can be tuned without code. It uses what the kit draws with nothing
// connected: the overlay graphics, the cards of kit/studio/broll-make.mjs (counter, chart, quote, key words, list,
// icon, diagram, versus, mockup, emoji, headline), colour cards (mode 8) and punch-ins.
// Audio is never touched: the brain adds picture-only cuts, graphics and slots over the running voice.
'use strict';
const CFG = require('./brain.json');
const NOUNS = new Set(require('./brain-nouns.json'));
const BS = require('./broll-slots.cjs');
const { propose } = require('./plan.cjs');
const RM = require('./reelmd.cjs'), CARDS = require('./cards.cjs');
const { numberTokens } = require('./spoken.cjs');
const SPL = require('./shotplan.cjs');

const TYPES = Object.keys(CFG.types), ENERGIES = ['calm', 'standard', 'punchy'];
const CLASSES = ['hook', 'claim', 'number', 'list', 'story', 'howto', 'contrast', 'emotion', 'question', 'cta'];
const TIE = ['number', 'list', 'howto', 'contrast', 'question', 'story', 'emotion', 'claim'];
const ANCHORS = new Set(['number', 'list', 'howto', 'contrast']);
const LAYOUT = { o: 'over', p: 'panel', s: 'split', i: 'pip', c: 'cutaway', t: 'takeover' };
const COVER = new Set(['cutaway', 'takeover']); // layouts that hide the face
const TEXT_ONLY = new Set(['kinetic', 'quote', 'headline', 'list']);
const MIN_QUIET = 0.14; // the shortest word gap a picture-only cut may use (kit/shotplan.cjs)
const r3 = x => +(+x).toFixed(3), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bare = w => String(w).toLowerCase().replace(/[^a-z0-9']/g, '').replace(/'s$/, '');
const stem = w => { const b = bare(w); return b.length > 4 ? b.replace(/(ing|ed|es|s)$/, '') : b; };
// a stable 0..1 number from a string, for jitter and ties
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const STOP = new Set('the a an and or but so of to in on at for with by from is are was were be been it its this that these those i you we they he she my your our their me us them just really very like about into than then there here what when where which who how all any some more most much can will would could should do does did have has had get got going gonna not no yes one because if as up out over also only even still now im ive dont its thats youre make made makes want wants know think need needs said says tell told thing things people time look looks feel right good great actually literally every never always something someone everything nothing means mean getting doing done maybe pretty little lot stuff okay yeah well whole real same other first last next used sure kind sort work works'.split(' '));
const content = w => { const b = bare(w); return b.length > 3 && !STOP.has(b); };
const filler = w => { const b = bare(w); return STOP.has(b) || STOP.has(b.replace(/s$/, '')); }; // "like", "times": no icon or emoji for these
// "kinetic(o) .45, none .15" -> [{ type, layout, w }]
const cellOf = str => String(str).split(',').map(x => { const m = x.trim().match(/^(\w+)(?:\((\w)\))?\s+([\d.]+)$/); return { type: m[1], layout: m[2] ? LAYOUT[m[2]] : 'face', w: +m[3] }; });
const WEIGHTS = Object.fromEntries(Object.entries(CFG.weights).map(([t, rows]) => [t, Object.fromEntries(Object.entries(rows).map(([c, s]) => [c, cellOf(s)]))]));
// "id": "word word" -> word: id
const byWord = m => Object.assign(Object.create(null), Object.fromEntries(Object.entries(m).flatMap(([id, ws]) => ws.split(' ').map(w => [w, id])))); // no prototype: "constructor" is a word, not an id
const GLYPH = byWord(CFG.glyphs);
// the first word that names a bundled drawing gives its id
const finder = M => words => { for (const w of words || []) { const b = bare(w), id = M[b] || M[b.replace(/s$/, '')]; if (id) return id; } return null; };
const iconFor = finder(byWord(require('./icons/map.json'))), emojiFor = finder(byWord(require('./emoji/map.json')));
const STICKERS = new Set(['heart', 'star', 'fire', 'spark', 'check', 'bolt']); // the glyphs the sticker-pop graphic draws

// ---------- content type ----------
// cue hits per 100 words over the transcript, the point counting triple. Ties and weak scores are educational.
function guessType(words, point = '') {
  const text = (words || []).map(w => String(w.word).trim()).join(' '), n = Math.max(50, (words || []).length);
  const hits = (t, res) => res.reduce((a, re) => a + (String(t).match(new RegExp(re, 'gi')) || []).length, 0);
  const scores = {};
  for (const [type, res] of Object.entries(CFG.cues)) scores[type] = +((hits(text, res) + 3 * hits(point, res)) * 100 / n).toFixed(2);
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const type = top[0][1] < 1 || top[0][1] === top[1][1] ? 'educational' : top[0][0];
  return { type, scores };
}

// ---------- beats ----------
const CLAUSE = new Set(['and', 'but', 'so', 'because', 'then', 'which']);
const punchLine = text => String(text).trim().split(/\s+/).length <= 4 || /[!?]["')]*$/.test(String(text).trim());
// lines: [{ start, end, text, section? }] (kit/broll-slots.cjs linesOf); words: [{ start, end, word }] on the reel
// clock; bounds: { hookEnd, ctaStart } (kit/sections.cjs). A beat never starts or ends inside a word: its edges are
// the start of its first word and the end of its last.
function beatsOf(lines, words, bounds = {}) {
  const W = words || [], len = W.length ? W[W.length - 1].end : 0;
  const hookEnd = bounds.hookEnd != null ? +bounds.hookEnd : Math.min(3, len), ctaStart = bounds.ctaStart != null ? +bounds.ctaStart : null;
  const secOf = t => (t < hookEnd - 0.05 ? 'hook' : ctaStart != null && t >= ctaStart - 0.05 ? 'cta' : 'body');
  const dur = b => W[b.i1].end - W[b.i0].start, textOf = b => W.slice(b.i0, b.i1 + 1).map(w => String(w.word).trim()).join(' ');
  let list = [], k = 0;
  for (const l of lines || []) {
    const i0 = k; while (k < W.length && (W[k].start + W[k].end) / 2 <= +l.end + 0.01) k++;
    if (k > i0) list.push({ i0, i1: k - 1, section: l.section || secOf(W[i0].start) });
  }
  if (k < W.length && list.length) list[list.length - 1].i1 = W.length - 1;
  // a line under 1.2 s joins the next line of its section; a punch line stays alone
  for (let i = 0; i < list.length; i++) {
    const b = list[i], nx = list[i + 1], pv = list[i - 1];
    if (dur(b) >= 1.2 || punchLine(textOf(b))) continue;
    if (nx && nx.section === b.section) { nx.i0 = b.i0; list.splice(i--, 1); }
    else if (pv && pv.section === b.section) { pv.i1 = b.i1; list.splice(i--, 1); }
  }
  // a line over 6 s splits at the clause break nearest its middle, each part 1.5 s or longer
  const out = [];
  const split = b => {
    if (dur(b) <= 6) return out.push(b);
    const mid = (W[b.i0].start + W[b.i1].end) / 2; let best = -1;
    for (let i = b.i0; i < b.i1; i++) {
      const brk = !CLAUSE.has(bare(W[i].word)) && (/[,;:]$/.test(String(W[i].word).trim()) || CLAUSE.has(bare(W[i + 1].word)) || W[i + 1].start - W[i].end >= 0.25); // never leave "and" hanging
      if (!brk || W[i].end - W[b.i0].start < 1.5 || W[b.i1].end - W[i + 1].start < 1.5) continue;
      if (best < 0 || Math.abs(W[i].end - mid) < Math.abs(W[best].end - mid)) best = i;
    }
    if (best < 0) return out.push(b);
    split({ ...b, i1: best }); split({ ...b, i0: best + 1 });
  };
  list.forEach(split);
  return out.map((b, i) => ({ n: i + 1, start: W[b.i0].start, end: W[b.i1].end, text: textOf(b), words: [b.i0, b.i1], section: b.section }));
}

// ---------- classes ----------
const NUMWORD = new Set('two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million'.split(' '));
const LISTNOUN = /^(things|ways|steps|reasons|tips|mistakes|rules|lessons|habits|tools)$/;
const GROW = { doubled: 2, tripled: 3, quadrupled: 4 };
const NOTQTY = /^(step|number|version|day|part|chapter|at|january|february|march|april|may|june|july|august|september|october|november|december)$/;
const STEPN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const fmt = n => (n >= 1000 ? n.toLocaleString('en-US') : String(n));
// numbers said in a text: [{ k, k2 (token span), value, prefix, suffix, label, shown, weak }]
function numbersIn(toks) {
  const L = toks.map(bare), out = [];
  for (let k = 0; k < toks.length; k++) {
    let value = null, prefix = '', suffix = '', k2 = k, weak = false;
    const label0 = NOTQTY.test(L[k - 1] || ''); // "step two", "version 12", "November 30", "at 6": a name or a time, not an amount
    const raw = toks[k].replace(/^[^\w$]+|[^\w%+]+$/g, '').replace(/,/g, ''), m = raw.match(/^(\$)?(\d+(?:\.\d+)?)(k|m)?(%|x|\+)?$/i);
    if (m) {
      value = +m[2] * (/k/i.test(m[3] || '') ? 1e3 : /m/i.test(m[3] || '') ? 1e6 : 1); prefix = m[1] || ''; suffix = m[4] === '%' ? '%' : /x/i.test(m[4] || '') ? 'x' : '';
      weak = !prefix && !suffix && !m[3] && value >= 1900 && value <= 2099; // a bare year
    } else if (NUMWORD.has(L[k])) {
      while (k2 + 1 < toks.length && NUMWORD.has(L[k2 + 1])) k2++;
      value = +numberTokens(L.slice(k, k2 + 1))[0];
      if (LISTNOUN.test(L[k2 + 1] || '')) { k = k2; continue; } // "three things" opens a list
    } else if (GROW[L[k]]) { value = GROW[L[k]]; suffix = 'x'; }
    else if (L[k] === 'one') { out.push({ k, k2: k, value: 1, weak: true }); continue; }
    if (!Number.isFinite(value)) continue;
    if (label0 && !prefix && !suffix) { k = k2; continue; }
    let nx = k2 + 1;
    if (/^(percent)$/.test(L[nx] || '')) { suffix = '%'; nx++; } else if (/^(dollars?|bucks)$/.test(L[nx] || '')) { prefix = '$'; nx++; } else if (/^(times|x)$/.test(L[nx] || '')) { suffix = 'x'; nx++; }
    const label = L[nx] && /^[a-z]+$/.test(L[nx]) && !STOP.has(L[nx]) && !/[,.;:!?]$/.test(toks[nx - 1]) ? L[nx] : '';
    out.push({ k, k2: label ? nx : nx - 1, value, prefix, suffix, label, shown: `${prefix}${fmt(value)}${suffix}`, weak });
    k = k2;
  }
  return out;
}
const RE = {
  listOpen: /\b(two|three|four|five|six|seven|eight|nine|ten|\d+) (things|ways|steps|reasons|tips|mistakes|rules|lessons|habits|tools)\b/i,
  ordinal: /^(first|second|third|fourth|fifth|number (one|two|three|four|five)|next|finally|lastly)\b/i,
  imper: /^(open|click|go|type|add|set|turn|use|pick|install|run|write|make|start|stop|try)\b/i,
  howto: /\b(how to|here'?s how|here is how|step)\b/i,
  tool: /\b(npm|npx|pip|git|brew|terminal|command|app|tool|dashboard|browser|settings|button|menu)\b/i,
  contrast: /\b(but|instead|versus|vs|rather than)\b|not .{1,30}, (it's|but)|before .{1,40} after|used to .{1,40} now/i,
  qStart: /^(why|what if|how do|have you|did you|do you|ever wonder)\b/i,
  story: /\b(when i|i was|years ago|my first|story|remember|back then|one day)\b/i,
  past: /\b(i|we) (was|were|had|went|got|did|made|took|said|thought|felt|saw|came|lost|quit|left|met|\w+ed)\b|\bmy \w+ (was|were|had|\w+ed)\b/i,
  place: /\b(?:in|at|to|from) ([A-Z][a-z]{2,})/,
  quote: /\b([A-Z][a-z]+) (?:said|says|told me)\b/,
  emotion: /\b(love|hate|scared|terrified|excited|furious|heartbroken|obsessed|crazy|insane|wild|shocked|honestly|literally)\b/i,
  claim: /\b(most|every|never|always|nobody|the (best|worst|only|real))\b/i,
  cta: /^(follow|subscribe|comment|share|save|download|sign up|check out|join|dm me)\b|\b(follow me|subscribe|link in bio)\b/i,
};
const PIECE_CLS = { story: 'story', tip: 'howto', proof: 'number', list: 'list' };
// what a text holds, from the same pass the classes use
function featsOf(text) {
  const t = String(text || '').trim(), toks = t.split(/\s+/).filter(Boolean);
  const numbers = numbersIn(toks), parts = t.replace(/[.!?]+$/, '').split(/,\s*|\s+and\s+/i).map(p => p.trim()).filter(Boolean);
  const q = t.match(RE.quote), named = toks.slice(1).filter((w, i) => /^[A-Z][a-z]{2,}/.test(w) && !/[.!?]$/.test(toks[i])).map(w => w.replace(/[^\w]/g, ''));
  const vs = toks.findIndex(w => /^(vs\.?|versus)$/i.test(w));
  return { numbers: numbers.filter(n => !n.weak), weak: numbers.filter(n => n.weak).length, units: numbers.map(n => n.label).filter(Boolean),
    items: parts.length >= 3 && parts.slice(1).every(p => p.split(/\s+/).length <= 4) ? parts.slice(1) : [], opens: RE.listOpen.test(t), ordinal: RE.ordinal.test(t),
    named, place: (t.match(RE.place) || [])[1] || null, quoteOf: q && !/^(I|He|She|They|We|You|It)$/.test(q[1]) ? q[1] : null, verbs: [],
    step: (m => (m ? STEPN[m[1].toLowerCase()] || +m[1] : null))(t.match(/\bstep (one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/i)),
    contrast: vs > 0 && vs < toks.length - 1 ? [toks[vs - 1], toks[vs + 1]] : null, emotion: (t.match(RE.emotion) || [])[1] || null, tool: (t.match(RE.tool) || [])[1] || null };
}
// beat: { text, section, cat? }. Position classes win first, then the highest score, then the TIE order.
function classify(beat) {
  const t = String(beat.text || '').trim(), f = featsOf(t), s = Object.fromEntries(TIE.map(c => [c, 0]));
  s.claim = 1 + (RE.claim.test(t) ? 1 : 0);
  s.number = (f.numbers.length ? 3 : 0) + (f.weak ? 0.5 : 0);
  s.list = (f.opens ? 3 : 0) + (f.ordinal ? 2.5 : 0) + (f.items.length ? 2 : 0);
  s.howto = (RE.imper.test(t) ? 2.5 : 0) + (RE.howto.test(t) ? 2 : 0) + (f.tool ? 1 : 0);
  s.contrast = RE.contrast.test(t) ? 2.5 : 0;
  s.question = (/\?["')]*$/.test(t) ? 3 : 0) + (RE.qStart.test(t) ? 2 : 0);
  s.story = (RE.story.test(t) ? 2 : 0) + (RE.past.test(t) ? 1.5 : 0) + (f.named.length || f.place ? 1 : 0);
  s.emotion = (f.emotion ? 2 : 0) + (/!["')]*$/.test(t) ? 1 : 0) + (t.split(/\s+/).length <= 4 ? 1 : 0);
  if (PIECE_CLS[beat.cat]) s[PIECE_CLS[beat.cat]] += 1;
  const rank = TIE.slice().sort((a, b) => s[b] - s[a] || TIE.indexOf(a) - TIE.indexOf(b));
  const conf = +clamp((s[rank[0]] - s[rank[1]]) / Math.max(s[rank[0]], 1), 0, 1).toFixed(2);
  const pos = beat.section === 'hook' ? 'hook' : beat.section === 'cta' || RE.cta.test(t) ? 'cta' : null;
  return { cls: pos || rank[0], cls2: pos ? rank[0] : rank[1], conf, scores: s, feats: f };
}

// ---------- the plan ----------
// the pacing numbers for a type and an energy. The type's own rows hold at its default energy; another energy
// stretches or tightens them, inside the outer bounds of the energy table.
// look: a Copy the look reference with measured pacing ({ mode: 'copy', perMin, share, slots: [{ dur }], takeovers30,
// punchEvery }). Its numbers replace ours: how far apart the B-roll sits, how long a shot runs, how much of the
// runtime it covers, takeovers and punch-ins. The hard rules (face at the start, 60 percent at most) stay ours.
function paceOf(type, energy, look = null) {
  const T = CFG.types[type], E = CFG.energy[energy], steps = ENERGIES.indexOf(energy) - ENERGIES.indexOf(T.energy);
  const ki = steps < 0 ? 1.5 ** -steps : 0.65 ** steps, ks = steps < 0 ? 0.6 ** -steps : 1.35 ** steps;
  const hasTake = T.takeovers30[1] > 0;
  const pace = { energy, faceOpen: E.faceOpen, ceiling: +clamp(T.ceiling * ki, 2, 8).toFixed(2), share: T.share.map(x => +Math.min(0.6, x * ks).toFixed(3)), takeovers30: steps && hasTake ? E.takeovers30 : T.takeovers30,
    takeLen: E.takeLen, punchEvery: E.punchEvery, punchScale: E.punchScale, dur: E.dur, cap: E.cap, faceAway: E.faceAway, takeIn: E.takeIn,
    // layout changes and sound effects per 30 s, and the music under the voice: in dB, and as the bed volume the mix takes
    interrupts30: E.interrupts30, sfx30: E.sfx30, sfxCap: { minGap: 0.25, per10: Math.ceil(E.sfx30[1] / 3) }, musicDb: E.musicDb, bedVol: +(10 ** (-E.musicDb / 20)).toFixed(3) };
  if (look && look.mode === 'copy') {
    const durs = (look.slots || []).map(x => +x.dur).filter(d => d > 0);
    if (+look.perMin > 0) pace.gap = +(60 / look.perMin).toFixed(2);
    if (durs.length) pace.shotLen = +Math.min(E.cap, durs.reduce((a, d) => a + d, 0) / durs.length).toFixed(2);
    if (look.share != null) pace.share = [+Math.max(0, look.share - 0.1).toFixed(3), +Math.min(0.6, +look.share + 0.1).toFixed(3)];
    if (look.takeovers30 != null) pace.takeovers30 = [0, +look.takeovers30];
    if (+look.punchEvery > 0) pace.punchEvery = [+look.punchEvery, +(look.punchEvery * 1.5).toFixed(2)];
  }
  return pace;
}
// the word gaps a picture-only cut may use, at their middle, and the ones a punch-in can take inside a still stretch:
// room seconds from both ends, off the first and last second, and not under B-roll that hides the face
const gapsOf = W => { const g = []; for (let i = 0; i + 1 < W.length; i++) if (W[i + 1].start - W[i].end >= MIN_QUIET) g.push(r3((W[i].end + W[i + 1].start) / 2)); return g; };
const ROOM = 1.5; // a punch-in holds 1.5 s or more, so it sits that far from the changes round it
const openGaps = (gaps, shots, a, e, room, len) => gaps.filter(t => t > a + room && t < e - room && t > 1 && t < len - 1 && !shots.some(s => COVER.has(s.layout) && t > s.start - 0.3 && t < s.end + 0.3));
const CARRIES = new Set(['counter', 'chart', 'list', 'versus', 'mockup', 'diagram']); // cards that carry the line's meaning: never traded down for the count
// a layout change: a panel, a split, a small picture, a cutaway or a takeover. A graphic over you is not one.
const interrupt = s => s.layout !== 'over';
const fxFor = (layout, type, pace) => BS.fxOf(layout === 'takeover' ? { in: pace.takeIn, out: 'cut' } : layout === 'pip' ? { in: 'pop', out: 'fade' } : layout === 'cutaway' ? (type === 'photo' ? { in: 'fade', out: 'cut', motion: 'push' } : { in: 'cut', out: 'cut' }) : { in: 'slide-up', out: 'slide-down' });
const KIND_OF = { panel: 'panel', split: 'split', pip: 'pip', cutaway: 'full', takeover: 'full' };
const RouteMap = require('./route-map.cjs');
const WHY = {
  map: 'The line names both ends of the journey. The map shows their direction.',
  kinetic: 'The key words of this line, on screen as you say them.', counter: n => `You say "${n}". A number on screen lands harder.`,
  chart: 'You compare numbers here. A chart shows the gap.', list: 'You count through a list. Each item shows as you say it.', icon: 'A small badge marks this point.',
  mockup: 'You talk through a command. It shows as you say it.', screen: 'What you do on screen, drawn as you say it.', diagram: 'The parts of this line, joined up.', emoji: 'A reaction pops on the feeling.', versus: 'You set two things side by side.', quote: who => `You quote ${who}. Their words go on screen with the name.`,
  label: 'You say who you are. A name tag shows it.', headline: 'The news of this line, as a headline.', ctaCard: 'Your call to action, on screen while you say it.',
  clip: 'A clip from your Vault fits what you say here.', photo: 'A picture from your Vault fits what you say here.',
};

function plan(input = {}) {
  const W = (input.words || []).filter(w => w && w.end > w.start), len = +input.len || (W.length ? W[W.length - 1].end : 0), job = String(input.job || '');
  const repo = !!(input.repo && input.repo.on), can = input.can || {}, chrome = can.chrome !== false;
  // the open choice (kit/brain.json decisions): drawn built-ins come first on number, list, how-to and contrast lines.
  // Off, those lines walk the sources like any other: a Vault match goes first.
  const drawnFirst = input.drawnFirst != null ? !!input.drawnFirst : CFG.decisions.drawnFirst !== false;
  const g = guessType(W, input.point);
  const type = repo ? 'repo' : TYPES.includes(input.type) && input.type !== 'repo' ? input.type : g.type;
  // a reference Look (section 5.5 of the design): Copy the look brings its measured numbers; Recreate and Borrow a few
  // parts change nothing here yet. An energy you chose by hand wins over the Look's numbers.
  const look = input.look && input.look.mode === 'copy' ? input.look : null, byLook = !!(look && !ENERGIES.includes(input.energy));
  const energy = ENERGIES.includes(input.energy) ? input.energy : CFG.types[type].energy, pace = paceOf(type, energy, byLook ? look : null);
  const bounds = { hookEnd: input.bounds && input.bounds.hookEnd != null ? +input.bounds.hookEnd : Math.min(3, len), ctaStart: input.bounds && input.bounds.ctaStart != null ? +input.bounds.ctaStart : null };
  const guards = [], guard = (id, beat) => guards.push({ id, beat });
  // an edge never sits inside a word: fwd moves a time that does to that word's end, back to its start
  const inside = t => W.find(w => t > w.start + 0.001 && t < w.end - 0.001);
  // words come on LEAD before they are heard (kit/word-onset), so a word can start before the one in front of it ends: the edge
  // between two such words is the middle of their overlap, clear of both
  const after = w => { const n = W[W.indexOf(w) + 1]; return n && n.start < w.end ? r3((w.end + n.start) / 2) : w.end; };
  const before = w => { const p = W[W.indexOf(w) - 1]; return p && p.end > w.start ? r3((p.end + w.start) / 2) : w.start; };
  const fwd = t => { const w = inside(t); return w ? after(w) : t; }, back = t => { const w = inside(t); return w ? before(w) : t; };
  // a touch before the word, inside the gap in front of it. The word before is the one that starts before t: since words come on
  // LEAD before they are heard (kit/word-onset), a word can start before the one in front of it ends, and then there is no gap to use
  const lead = t => { const p = W.filter(w => w.start < t - 0.001).pop(); return Math.max(0, t - Math.min(0.08, Math.max(0, t - (p ? p.end : 0)) / 2)); };
  const pstems = new Set(String(input.point || '').split(/\s+/).filter(content).map(stem));

  // 1. beats and classes
  const beats = beatsOf(input.lines || BS.linesOf(W), W, bounds).map(b => {
    const piece = (input.pieces || []).find(p => (b.start + b.end) / 2 >= p.start && (b.start + b.end) / 2 < p.end), c = classify({ ...b, cat: piece && piece.cat });
    const toks = b.text.split(' '), wAt = k => W[b.words[0] + k], nouns = toks.map(bare).filter(w => NOUNS.has(w) || NOUNS.has(w.replace(/s$/, '')));
    const concrete = +Math.min(1, (nouns.length ? 0.5 : 0) + (c.feats.place ? 0.3 : 0) + ((b.section === 'hook' ? c.cls2 : c.cls) === 'story' ? 0.2 : 0)).toFixed(2);
    // key words: the number with its unit, else a short run of the strongest words. Never over 60 percent of the line.
    const max = Math.min(4, Math.floor(toks.length * 0.6)), num = c.feats.numbers[0]; let k0 = -1, k1 = -1;
    if (num && max >= 1) { k0 = num.k; k1 = Math.min(num.k2, num.k + max - 1); }
    else if (max >= 1) {
      const wt = k => (content(toks[k]) ? 1 + bare(toks[k]).length / 20 + (pstems.has(stem(toks[k])) ? 1 : 0) : 0);
      toks.forEach((_, k) => { if (wt(k) > (k0 < 0 ? 0 : wt(k0))) k0 = k; }); k1 = k0;
      while (k0 >= 0 && k1 - k0 + 1 < Math.min(max, 3) && k1 + 1 < toks.length && content(toks[k1 + 1]) && !/[,.;:!?]$/.test(toks[k1])) k1++;
    }
    const key = k0 < 0 ? [] : toks.slice(k0, k1 + 1).map((w, i) => ({ word: w.replace(/^[^\w$]+|[^\w%+]+$/g, ''), start: wAt(k0 + i).start, end: wAt(k0 + i).end }));
    return { ...b, ...c, key, concrete, nouns, serves: pstems.size > 0 && toks.some(w => pstems.has(stem(w))), punch: punchLine(b.text),
      num: num ? { ...num, start: wAt(num.k).start, end: wAt(Math.min(num.k2, toks.length - 1)).end } : null };
  });
  // a list run: the line that opens it and the items that follow are one group, shown by one shot on its first beat
  beats.forEach((b, i) => {
    if (b.member || b.section === 'cta' || !(b.feats.opens || b.feats.ordinal)) return;
    // the shot starts on the first item (the line after an opener like "three things") and holds to the last
    const first = b.feats.ordinal || !(beats[i + 1] && beats[i + 1].feats.ordinal) ? b : beats[i + 1];
    let j = i; while (beats[j + 1] && beats[j + 1].section !== 'cta' && beats[j + 1].feats.ordinal && beats[j + 1].end - first.start <= 10) { j++; beats[j].member = b.n; }
    b.span = [b.words[0], beats[j].words[1]]; b.itemsStart = first.start; b.groupEnd = beats[j].end;
  });

  const shots = [], spare = [];
  // the ceiling, by meaning first: a still stretch takes the best graphic that lost to staying on the face on a line inside it
  const fill = (a, e, room) => { for (;;) {
    const k = spare.map((x, i) => ({ ...x, i })).filter(({ c, b }) => c.score > 0.2 && !shots.some(s => s.beat === b.n)).map(x => ({ ...x, at: windowOf(x.c, x.b)[0] })).filter(x => x.at > a + room && x.at < e - room).sort((p, q) => q.c.score - p.c.score || p.b.n - q.b.n)[0];
    if (!k) return false;
    spare.splice(k.i, 1); // one try each, so the pass always ends
    if ([shots.filter(s => s.start <= k.at).pop(), shots.find(s => s.start > k.at)].some(s => s && s.type === k.c.type)) continue;
    if (!place(k.c, k.b)) continue;
    const s = shots.find(x => x.beat === k.b.n); if (s.start > a + 0.5 && s.start < e - 0.5) return guard('ceiling', k.b.n), true;
    shots.splice(shots.indexOf(s), 1); // the hard rules moved it out of the stretch
  } };
  const out = () => finish({ type, typeBy: repo ? 'repo' : input.type && type === input.type ? 'user' : 'guess', g, energy, energyBy: input.energy === energy ? 'user' : byLook ? 'look' : 'type', pace, beats, shots, guards, guard, W, len, bounds, segs: input.segs || [], repo, fill: repo ? null : fill, chrome });
  if (repo || !beats.length) return out(); // repo mode keeps its own B-roll (kit/repo-broll.mjs): pacing and punch-ins only

  // what the kit can draw for a shot type on this beat: { over: { graphic, spec }, card, full8, clip }
  const gfxMemo = new Map();
  const gfx = b => { if (!gfxMemo.has(b.n)) { const [i0, i1] = b.span || b.words; gfxMemo.set(b.n, propose({ words: W.slice(i0, i1 + 1), len }, { max: 9 })); } return gfxMemo.get(b.n); };
  const from = (b, ids) => { const x = gfx(b).find(q => ids.includes(q.type)); if (!x) return null; const { type: graphic, start, end, why, ...spec } = x; return { graphic, spec }; };
  const usedVault = new Set();
  const vaultFor = (b, kind) => { const want = new Set(b.nouns.map(stem));
    const hit = (input.vault || []).filter(v => v && v.rights !== 'reference' && !usedVault.has(v.id) && (kind === 'photo') === (v.kind === 'image'))
      .map(v => ({ v, n: [v.name, ...(v.tags || [])].join(' ').split(/[^A-Za-z0-9]+/).map(stem).filter(x => want.has(x)).length })).filter(x => x.n > 0).sort((p, q) => q.n - p.n || String(p.v.id).localeCompare(String(q.v.id)))[0];
    return hit ? hit.v.id : null; };
  function formsOf(t, b) {
    const made = CFG.made[t]; if (!made) return null; // a type the kit cannot draw yet
    const phrase = b.key.map(k => k.word).join(' '), f = {};
    if (t === 'kinetic' || t === 'headline') {
      if (!phrase) return null;
      const gs = made.over, pick = t === 'headline' ? gs[0] : gs[b.n % gs.length], graphic = pick === 'split-flap' && phrase.length > 14 ? 'keyword-caption' : pick;
      f.over = { graphic, spec: graphic === 'keyword-caption' ? { text: phrase, keyword: b.key.map(k => k.word).sort((p, q) => q.length - p.length)[0] } : { text: phrase } }; f.full8 = true;
      const kick = (b.text.match(/\b(this week|today|yesterday|breaking|just (?:announced|released|launched|dropped))\b/i) || [])[1];
      f.card = t === 'kinetic' ? { kind: 'kinetic', words: b.key.map(k => k.word), style: ['slam', 'stack', 'type'][b.n % 3] } : { kind: 'headline', text: phrase, ...(kick ? { kicker: kick } : {}) };
    } else if (t === 'counter') {
      if (!b.num) return null;
      f.over = from(b, made.over);
      if (Number.isInteger(b.num.value) && b.num.value >= 2 && b.num.value < 1e9) f.card = { kind: 'counter', to: b.num.value, prefix: b.num.prefix, suffix: b.num.suffix, label: b.num.label };
    } else if (t === 'chart') {
      const ns = b.feats.numbers.filter(n => n.label); if (ns.length >= 2 && new Set(ns.map(n => n.label)).size >= 2 && new Set(ns.map(n => n.prefix + n.suffix)).size === 1 && (ns[0].prefix || ns[0].suffix)) f.card = { kind: 'chart', bars: ns.slice(0, 5).map(n => ({ label: n.label, value: n.value })) };
    } else if (t === 'icon') {
      const gl = b.text.split(' ').map(w => GLYPH[bare(w)]).find(Boolean); if (gl && phrase) f.over = { graphic: 'icon-badge', spec: { glyph: gl, text: phrase } };
      const named = [...b.key.map(k => k.word), ...b.text.split(' ')].find(w => !filler(w) && iconFor([w])); // the label is the word the icon draws
      if (named) f.card = { kind: 'icon', icon: iconFor([named]), label: named.replace(/^[^\w$]+|[^\w%+]+$/g, '') };
    } else if (t === 'emoji') {
      const em = emojiFor([b.feats.emotion, ...b.text.split(' ').filter(w => !filler(w))].filter(Boolean)), gl = b.text.split(' ').map(w => GLYPH[bare(w)]).find(x => STICKERS.has(x));
      if (em) f.card = { kind: 'emoji', emoji: em, count: 'burst' };
      if (em && gl) f.over = { graphic: 'sticker-pop', spec: { glyph: gl } };
    } else if (t === 'map') {
      f.card = RouteMap.fromLine(b.text);
    } else if (t === 'diagram') {
      const it = b.feats.items.map(x => x.replace(/^(and|then|or)\s+/i, '')); if (it.length >= 2 && it.length <= 4) f.card = { kind: 'diagram', nodes: it, shape: 'chain' };
    } else if (t === 'quote') {
      const q = b.feats.quoteOf ? from(b, made.over) : null; if (q && q.spec.sub) { f.over = q; f.card = { kind: 'quote', text: q.spec.text, author: q.spec.sub }; }
    } else if (t === 'clip' || t === 'photo') {
      if (b.concrete >= 0.5) { const id = vaultFor(b, t); if (id) f.clip = id; }
    } else if (t === 'list' && b.feats.step) f.over = { graphic: 'step-counter', spec: { step: b.feats.step, of: Math.max(...beats.map(x => x.feats.step || 0)) } };
    else {
      f.over = from(b, made.over); // list, mockup, versus, label, ctaCard: the specs kit/plan.cjs already writes
      if (t === 'label' && !f.over && b.feats.place) f.over = { graphic: 'lower-third', spec: { text: b.feats.place } }; // a place you name, as a location label
      const sp = f.over ? f.over.spec : {};
      // shortcut: list rows spread evenly over the card, like the checklist graphic with no times; pass "at" from the item words when rows must land on the word
      if (t === 'list' && Array.isArray(sp.items) && sp.items.length >= 2) f.card = { kind: 'list', items: sp.items.slice(0, 6), numbered: !!(b.feats.opens || b.feats.ordinal) };
      if (t === 'versus' && sp.left && sp.right) f.card = { kind: 'versus', left: { label: sp.left }, right: { label: sp.right }, win: null };
      // a screen to draw: the steps of the line in a window. Terminal talk keeps the terminal graphic.
      const tool = b.feats.tool, find = /\b(search|google|look up)\b/i.test(b.text);
      if (t === 'mockup' && !f.over && (find || (tool && /^(app|tool|dashboard|browser|settings|button|menu)$/i.test(tool)))) {
        const lines = b.text.replace(/[.!?]+$/, '').split(/[,;:]\s*|\s+(?:and then|then|and)\s+/i).map(x => x.trim().split(/\s+/).slice(0, 6).join(' ')).filter(Boolean).slice(0, 4);
        if (lines.length >= 2) f.card = { kind: 'mockup', frame: find ? 'search' : /^app$/i.test(tool) ? 'phone' : 'browser', ...(tool ? { title: tool } : {}), lines, typed: true };
      }
    }
    return f.over || f.card || f.clip || f.full8 ? f : null;
  }
  // the form a candidate takes: its own layout when the kit can fill it, else the nearest one it can
  function resolve(c, b) {
    const f = formsOf(c.type, b); if (!f) return null;
    const card = chrome && f.card;
    if (c.layout === 'takeover') return f.clip ? { ...c, clip: f.clip } : card ? { ...c, card } : f.full8 ? { ...c, graphic: 'card', spec: {} } : null;
    // "up" and "down": the other form the shot can take, for the pattern interrupt pass
    if (c.layout !== 'over' && (f.clip || card)) return f.clip ? { ...c, clip: f.clip } : { ...c, card, ...(f.over ? { down: f.over } : {}) };
    if (f.over) return { ...c, layout: 'over', ...f.over, ...(card && c.type !== 'emoji' ? { up: card } : {}) };
    return card && c.type !== 'emoji' ? { ...c, layout: 'panel', card } : null; // an emoji is a pop over you or a full-screen burst, never a panel
  }
  function windowOf(c, b) {
    const [lo0, hi0] = CFG.durations[c.type] || [1.5, 4], j = 1 + (hash(job + ':' + b.n) - 0.5) * 0.24;
    const lo = lo0 * pace.dur, hi = Math.min(hi0 * pace.dur, pace.cap), kf = b.key[0], kl = b.key[b.key.length - 1];
    let a, e;
    // a colour card under the key words is a short beat (1.2 to 2.5 s); a filled takeover runs the energy's length
    if (c.layout === 'takeover') { const [tl, th] = pace.takeLen; a = kf ? kf.start : b.start; e = a + (c.type === 'emoji' ? clamp(1.2 * j, 0.8, 1.5) : c.graphic === 'card' || c.type === 'kinetic' ? clamp((tl + th) / 2 * j, 1.2, 2.5) : Math.min((tl + th) / 2 * j, 4)); }
    else if (c.type === 'counter') { a = b.num.start - 0.2; e = Math.min(Math.max(b.num.end + 0.6, a + lo * j), a + hi); }
    else if (c.type === 'list') { a = b.itemsStart != null ? b.itemsStart : b.start; e = Math.min(Math.max((b.groupEnd || b.end) + 0.6, a + 3), a + 8); } // 8 s: the longest card clip (kit/studio/lane.mjs cuts the insert to the clip)
    else if (c.type === 'ctaCard') { a = b.start; e = len - a <= 8 ? len - 0.15 : a + hi; }
    else if (kf && ['kinetic', 'icon', 'headline'].includes(c.type)) { a = kf.start; e = Math.min(Math.max(kl.end + 0.3, a + lo), a + hi); }
    else { a = b.start; e = a + clamp(b.end - b.start, lo, hi) * j; }
    if (pace.shotLen && c.layout !== 'over' && c.layout !== 'takeover' && c.type !== 'list') e = a + pace.shotLen * j; // Copy the look: its mean shot length
    const from = lead(back(Math.max(0, a))), to = Math.min(len, fwd(e));
    return [from, c.type === 'list' && to - from > 8 ? back(from + 8) : to]; // the word edges may not stretch a list past its 8 s card
  }
  // the hard rules on one shot. Returns [start, end] or null with the guard that stopped it.
  function fit(c, b, a, e) {
    const cover = COVER.has(c.layout);
    // a feeling line keeps the face, but for the short emoji burst its own row asks for (entertainment)
    if (cover && (b.cls === 'emotion' || b.punch) && !(c.type === 'emoji' && c.layout === 'takeover')) return guard('face-emotion', b.n), null;
    if (cover && a < pace.faceOpen) a = fwd(pace.faceOpen);
    if (cover && a < bounds.hookEnd) e = Math.min(e, back(bounds.hookEnd - 0.8));
    if (cover && e - a > pace.faceAway) e = back(a + pace.faceAway);
    if (c.type === 'emoji' && c.layout === 'takeover' && e - a > 1.5) e = back(a + 1.5); // hard: the burst on a feeling line is 1.5 s at most, word edges included
    if (bounds.ctaStart != null && c.layout !== 'over') { if (a >= bounds.ctaStart - 0.05) return guard('face-cta', b.n), null; e = Math.min(e, back(bounds.ctaStart)); }
    for (const s of shots) { if (a < s.end + 0.15 && e > s.start - 0.15) { if (a >= s.start - 0.15) a = fwd(s.end + 0.15); else e = back(s.start - 0.15); } }
    if (shots.some(s => a < s.end + 0.149 && e > s.start - 0.149) || e - a < (c.layout === 'over' ? 0.6 : 0.8)) return guard('gap', b.n), null;
    // Copy the look: B-roll sits as far apart as the look's own (60 percent of its mean gap is close enough)
    if (pace.gap && c.layout !== 'over' && shots.some(s => s.layout !== 'over' && Math.abs(s.start - a) < pace.gap * 0.6)) return guard('look-gap', b.n), null;
    return [r3(a), r3(e)];
  }
  const whyOf = (c, b) => { const w = c.type === 'mockup' && c.card ? WHY.screen : c.type === 'label' && c.spec && c.spec.text === b.feats.place ? 'You name a place. A label marks it.' : WHY[c.type]; return typeof w === 'function' ? w(c.type === 'counter' ? b.num.shown : b.feats.quoteOf) : w || ''; };
  const place = (c, b, extra = {}) => { const win = windowOf(c, b), ok = fit(c, b, win[0], win[1]); if (!ok) return false;
    if (c.clip) usedVault.add(c.clip);
    shots.push({ beat: b.n, start: ok[0], end: ok[1], type: c.type, layout: c.layout, score: +(+c.score || c.w).toFixed(3), anchor: ANCHORS.has(b.cls), why: whyOf(c, b), ...(c.graphic ? { graphic: c.graphic, spec: c.spec } : {}), ...(c.card ? { card: c.card } : {}), ...(c.clip ? { clip: c.clip } : {}), ...(c.up ? { up: c.up } : {}), ...(c.down ? { down: c.down } : {}), ...extra });
    shots.sort((p, q) => p.start - q.start); return true; };
  // the cell for a beat. A close runner-up class, or the content class of a hook, is blended in 70/30.
  function cell(b) {
    const row = WEIGHTS[type][b.cls] || [], sc = b.scores, close = b.cls === 'hook' ? b.cls2 !== 'claim' : b.cls !== 'cta' && sc[b.cls2] >= sc[b.cls] * 0.8;
    if (!close || !WEIGHTS[type][b.cls2]) return row.map(x => ({ ...x }));
    const m = new Map(); for (const [r, k] of [[row, 0.7], [WEIGHTS[type][b.cls2], 0.3]]) for (const x of r) { const id = x.type + '/' + x.layout, p = m.get(id); if (p) p.w += x.w * k; else m.set(id, { ...x, w: x.w * k }); }
    return [...m.values()];
  }

  // 3. takeovers first, so every other shot is placed round them: the hook's own, the biggest number, then the first
  // line after the hook. Never two back to back: a beat and 4 s of face between them.
  const maxTake = pace.takeovers30[1] > 0 ? Math.max(len >= 20 ? 1 : 0, Math.round(pace.takeovers30[1] * len / 30)) : 0;
  const takeCell = b => cell(b).filter(x => x.layout === 'takeover').sort((p, q) => q.w - p.w);
  const bigNum = beats.filter(b => b.num && b.section === 'body').sort((p, q) => q.num.value - p.num.value)[0], firstBody = beats.find(b => b.section === 'body' && !b.member && !ANCHORS.has(b.cls) && b.cls !== 'emotion' && !b.punch && b.key.length);
  const feel = beats.find(b => b.cls === 'emotion' && takeCell(b).some(c => resolve(c, b))); // the first feeling line whose row asks for an emoji burst (entertainment)
  const takeCands = [...beats.filter(b => b.section === 'hook').map(b => [b, takeCell(b)]), ...(feel ? [[feel, takeCell(feel)]] : []), ...(bigNum ? [[bigNum, takeCell(bigNum)]] : []), ...(firstBody ? [[firstBody, [{ type: 'kinetic', layout: 'takeover', w: 0.3 }]]] : [])];
  for (const [b, cs] of takeCands) {
    const taken = shots.filter(s => s.layout === 'takeover');
    if (taken.length >= maxTake) break;
    if (shots.some(s => s.beat === b.n)) continue;
    for (const c0 of cs) { const c = resolve(c0, b); if (!c) continue;
      const [a, e] = windowOf(c, b);
      if (taken.some(s => Math.abs(s.beat - b.n) < 2 || (a < s.end + 4 && e > s.start - 4))) { guard('takeover-adjacent', b.n); break; }
      if (place(c, b, { takeover: true, why: b === bigNum && c.type === 'counter' ? `You say "${b.num.shown}". The biggest number in the video gets the full screen.` : b.section === 'hook' ? 'The hook gets the full screen for a moment.' : 'A full-screen moment marks the start of a new part.' })) break; }
  }
  // 2 and 4. every other beat in time order: a number, list, how-to or contrast line always gets its best shot;
  // any other line gets one only when it beats staying on the face
  for (const b of beats) {
    if (b.member || shots.some(s => s.beat === b.n)) continue;
    const row = cell(b), none = (row.find(x => x.type === 'none') || { w: 0 }).w, anchor = ANCHORS.has(b.cls);
    const before = shots.filter(s => s.start <= b.start), prev = before[before.length - 1], next = shots.find(s => s.start > b.start), last3 = before.slice(-3).map(s => s.type);
    const beside = []; // picks that sit next to their own kind today: the floor may still use one once the shots round it are known
    const cands = row.filter(x => x.type !== 'none' && x.layout !== 'takeover').map((x, i) => {
      const c = resolve(x, b); if (!c) return null;
      const same = (prev && prev.type === c.type) || (next && next.type === c.type), variety = same ? (anchor ? 0.5 : 0) : last3.includes(c.type) ? 0.75 : 1;
      return variety ? { ...c, i, score: x.w * variety + (b.serves ? 0.15 : 0) } : (beside.push({ ...c, score: x.w * 0.5 }), null);
    }).filter(Boolean).sort((p, q) => (anchor && !drawnFirst ? !!q.clip - !!p.clip : 0) || q.score - p.score || p.i - q.i || hash(job + b.n + p.type) - hash(job + b.n + q.type));
    const k = cands.findIndex(c => (anchor || c.score > none) && place(c, b));
    if (k < 0) spare.push(...[...cands, ...beside].filter(c => c.layout === 'over').slice(0, 1).map(c => ({ c, b })));
    // for the floor only, whatever the row says: a place you name gets a label, a thing the kit has an icon for shows it,
    // and a line with nothing else can show its key words
    if (k < 0 && b.section === 'body' && b.cls !== 'emotion' && !b.punch) for (const [t, w] of [['label', 0.12], ['icon', 0.1], ['kinetic', 0.08]]) {
      if (cands.some(c => c.type === t) || (t === 'label' && !b.feats.place)) continue;
      const x = resolve({ type: t, layout: 'over', w }, b); if (x) spare.push({ c: { ...x, score: w }, b });
    }
    if (k >= 0) shots.find(s => s.beat === b.n).alt = cands.filter((_, i) => i !== k).slice(0, 3).map(({ type: t, layout, graphic, spec, card, clip, score }) => ({ type: t, layout, ...(graphic ? { graphic, spec } : {}), ...(card ? { card } : {}), ...(clip ? { clip } : {}), score: +score.toFixed(3) }));
  }
  // the floor: a video of 20 s or more leaves with 3 shots of 3 kinds when the words allow it. The best graphics
  // that lost to staying on the face are placed, strongest first.
  // twice over: a shot placed late in the first pass can make room for one that sat beside its own kind
  const need = Math.max(3, Math.ceil((CFG.types[type].shots30 || 0) * len / 30)); // the type's own floor of shots per 30 s
  if (len >= 20) for (const { c, b } of [0, 1].flatMap(() => spare.sort((p, q) => q.c.score - p.c.score || p.b.n - q.b.n))) {
    if (shots.some(s => s.beat === b.n)) continue;
    const kinds = new Set(shots.map(s => s.type));
    if (shots.length >= need && kinds.size >= 3) break;
    const at = windowOf(c, b)[0], near = [shots.filter(s => s.start <= at).pop(), shots.find(s => s.start > at)];
    if ((shots.length >= need && kinds.has(c.type)) || near.some(s => s && s.type === c.type)) continue;
    if (place(c, b)) guard('floor', b.n);
  }
  // variety: with 5 or more shots no type is over 40 percent. The weakest repeat swaps to its best other pick, or goes.
  for (let guardN = 0; guardN < 20 && shots.length >= 5; guardN++) {
    const by = {}; shots.forEach(s => { by[s.type] = (by[s.type] || 0) + 1; });
    const top = Object.keys(by).sort((p, q) => by[q] - by[p])[0]; if (by[top] <= shots.length * 0.4) break;
    const weak = shots.filter(s => s.type === top && !s.anchor && !s.takeover).sort((p, q) => p.score - q.score)[0]; if (!weak) break;
    const alt = (weak.alt || []).find(x => x.type !== top && x.layout === 'over' && weak.layout === 'over');
    guard('variety', weak.beat);
    if (alt) Object.assign(weak, { type: alt.type, graphic: alt.graphic, spec: alt.spec, up: undefined, score: alt.score, why: whyOf(alt, beats[weak.beat - 1]), alt: weak.alt.filter(x => x !== alt) });
    else shots.splice(shots.indexOf(weak), 1);
  }
  // 5. the share of the runtime with the face covered stays under the type's band and the hard 60 percent cap
  const covered = () => shots.filter(s => COVER.has(s.layout)).reduce((a, s) => a + s.end - s.start, 0);
  while (covered() > Math.min(0.6, pace.share[1]) * len) {
    const weak = shots.filter(s => COVER.has(s.layout) && !s.anchor).sort((p, q) => p.score - q.score)[0] || shots.filter(s => COVER.has(s.layout))[0];
    guard('share', weak.beat); shots.splice(shots.indexOf(weak), 1);
  }
  return out();
}

// 6 and 7: punch-ins, the output lists and the stats
function finish({ type, typeBy, g, energy, energyBy, pace, beats, shots, guards, guard, W, len, bounds, segs, repo, fill, chrome }) {
  const seams = segs.slice(1).map(s => r3(s.start)), stuck = new Set(), gaps = gapsOf(W), room = ROOM;
  // pattern interrupts: each 30 s wants a few layout changes. Too few: the strongest graphic over you becomes a panel.
  // Too many: the weakest panel that no number, list, step or contrast needs becomes a graphic over you.
  if (!repo) for (let w0 = 0; w0 < len; w0 += 30) {
    const wlen = Math.min(30, len - w0), lo = Math.floor(pace.interrupts30[0] * wlen / 30), hi = Math.ceil(pace.interrupts30[1] * wlen / 30);
    const win = () => shots.filter(s => s.start >= w0 && s.start < w0 + 30), count = () => win().filter(interrupt).length;
    for (let k = 0; k < 20 && count() < lo; k++) {
      const s = chrome && win().filter(x => x.layout === 'over' && x.up && x.end - x.start >= 0.8 && (bounds.ctaStart == null || x.end <= bounds.ctaStart)).sort((p, q) => q.score - p.score)[0]; if (!s) break;
      Object.assign(s, { layout: 'panel', card: s.up, down: { graphic: s.graphic, spec: s.spec }, graphic: undefined, spec: undefined, up: undefined }); guard('interrupts', s.beat);
    }
    for (let k = 0; k < 20 && count() > hi; k++) {
      const s = win().filter(x => x.layout !== 'over' && x.down && !x.anchor && !CARRIES.has(x.type) && !x.takeover).sort((p, q) => p.score - q.score)[0]; if (!s) break;
      Object.assign(s, { layout: 'over', ...s.down, up: s.card, card: undefined, down: undefined }); guard('interrupts', s.beat);
    }
  }
  const punches = [], changes = () => [0, ...seams, ...shots.flatMap(s => (s.layout === 'over' ? [s.start] : [s.start, s.end])), ...punches.map(p => p.at), len].sort((a, b) => a - b);
  const free = (t, rm) => openGaps([t], shots, -Infinity, Infinity, 0, len).length > 0 && changes().slice(1, -1).every(c => Math.abs(c - t) >= rm);
  // by meaning: a claim, an emotion or a question that got no shot, spaced by the punch-in row
  for (const b of beats) {
    if (!['claim', 'emotion', 'question'].includes(b.cls) || shots.some(s => s.beat === b.n)) continue;
    const at = gaps.find(x => Math.abs(x - b.start) < 0.3), last = punches[punches.length - 1];
    if (at != null && (!last || at - last.at >= pace.punchEvery[0]) && free(at, 1.5)) punches.push({ at, scale: pace.punchScale, beat: b.n, why: b.cls });
  }
  // the ceiling: a stretch with no visual change longer than the ceiling first takes a graphic that fits a line
  // inside it, else a punch-in at the word gap nearest its middle. No word gap there: it is left alone, a word is
  // never cut.
  for (let n = 0; n < 200; n++) {
    const ch = changes(); let i = ch.findIndex((c, k) => k && c - ch[k - 1] > pace.ceiling && !stuck.has(ch[k - 1]));
    if (i < 0) break;
    const a = ch[i - 1], e = ch[i], mid = (a + e) / 2;
    if (fill && fill(a, e, room)) continue;
    const at = openGaps(gaps, shots, a, e, room, len).filter(x => free(x, room)).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))[0];
    if (at == null) { stuck.add(a); continue; }
    const b = beats.find(x => at >= x.start - 0.3 && at < x.end) || beats[beats.length - 1];
    punches.push({ at, scale: pace.punchScale, beat: b ? b.n : null, why: 'ceiling' });
  }
  punches.sort((a, b) => a.at - b.at);

  const overs = [], slots = [];
  for (const s of shots) {
    const b = beats[s.beat - 1], common = { beat: s.beat, cls: b.cls, type: s.type, layout: s.layout, ...(s.takeover ? { takeover: true } : {}), why: s.why, score: s.score };
    if (s.layout === 'over' || s.graphic === 'card') overs.push({ ...common, start: s.start, end: s.end, graphic: s.graphic, spec: s.graphic === 'card' ? { bg: overs.filter(o => o.graphic === 'card').length % 2 ? 'ivory' : 'olive' } : s.spec, alt: s.alt || [] });
    else slots.push({ start: s.start, end: s.end, kind: KIND_OF[s.layout], fx: fxFor(s.layout, s.type, pace), shows: s.card ? (s.type === 'counter' ? `${b.num.shown} ${b.num.label}`.trim() : b.key.map(k => k.word).join(' ')) : b.nouns.slice(0, 2).join(' ') || null, shot: s.clip ? s.type : `${s.card.kind} card`,
      extra: { ...common, fill: { card: s.card ? { ...s.card, seconds: +clamp(s.end - s.start, 1, 8).toFixed(2) } : null, clip: s.clip || null, query: s.clip ? b.nouns.slice(0, 2).join(' ') : null, kind: s.clip ? s.type : null, offline: null }, alt: s.alt || [] } });
  }
  const ch = changes(), cov = shots.filter(s => COVER.has(s.layout)).reduce((a, s) => a + s.end - s.start, 0);
  const show = b => { const lead = beats.find(x => x.n === (b.member || b.n)), s = shots.find(x => x.beat === lead.n), p = punches.some(x => x.beat === b.n);
    return { layout: s ? s.layout : p ? 'punch' : 'face', type: s ? s.type : 'none', slot: s && s.layout !== 'over' && s.graphic !== 'card' ? slots.findIndex(x => x.extra.beat === s.beat) + 1 : null, flip: s && (s.layout === 'over' || s.graphic === 'card') ? overs.findIndex(x => x.beat === s.beat) : null }; };
  return {
    version: 1, type, typeBy, typeScores: g.scores, energy, energyBy, pace, bounds, len: r3(len), repo,
    beats: beats.map(b => ({ n: b.n, start: b.start, end: b.end, text: b.text, words: b.words, section: b.section, cls: b.cls, cls2: b.cls2, conf: b.conf, key: b.key, concrete: b.concrete, serves: b.serves, ...(b.feats.quoteOf ? { quoteOf: b.feats.quoteOf } : {}), show: show(b) })),
    overs, slots, punches,
    // sfx: one sound per picture change, up to what the energy allows for this length
    stats: { shots: shots.length, kinds: new Set(shots.map(s => s.type)).size, takeovers: shots.filter(s => s.takeover).length, interrupts: shots.filter(interrupt).length, share: len ? +(cov / len).toFixed(3) : 0, longestStill: r3(Math.max(0, ...ch.slice(1).map((c, i) => c - ch[i]))), punches: punches.length,
      sfx: Math.min(shots.length + punches.length, Math.round(pace.sfx30[1] * len / 30)), faceShare: len ? +(1 - cov / len).toFixed(3) : 1 },
    guards,
  };
}

// the plan's overs as captions.js flips: the overlay graphics through the path recipe graphics take, a full-screen
// colour card as a mode 8 flip
function flips(p) {
  const gs = (p.overs || []).filter(o => o.graphic !== 'card').map(o => ({ start: o.start, end: o.end, type: o.graphic, ...o.spec, ...(Array.isArray(o.spec.items) ? { items: o.spec.items.join('; ') } : {}) }));
  return [...RM.graphicFlips({ file: 'Reel.md', graphics: gs }), ...(p.overs || []).filter(o => o.graphic === 'card').map(o => CARDS.cardFlip({ start: o.start, end: o.end, bg: o.spec.bg }))].sort((a, b) => a.start - b.start);
}

// The plan's punch-ins on the cut: a picture-only cut in the quiet nearest each one (kit/shotplan.cjs recut: same
// file, out = in, the voice runs on), then the zoom set on every segment, in and back out, because the odd and even
// toggle of kit/assemble.cjs shifts when cuts are added. A punch-in with no quiet near it is left out.
// segs: cut.json segments; wordsOf(i): segment i's clip words [[start, end, text]]; quiet: as recut takes it.
function punchCut(segs, wordsOf, punches, quiet = null) {
  const T = segs.reduce((a, s) => a + s.out - s.in, 0), ps = (punches || []).filter(p => p.at > 0 && p.at < T);
  if (!ps.length) return { segs, punches: [] };
  const edges = [0, ...ps.map(p => p.at), T], rc = SPL.recut(segs, wordsOf, edges.slice(1).map((e, i) => ({ dur: e - edges[i] })), quiet);
  rc.segs.forEach((s, i) => { s.zoom = i % 2 ? ps[0].scale : 1; if (i % 2) s.brainPunch = true; else delete s.brainPunch; }); // brainPunch: planned by the brain (kit/plan-fidelity camera)
  const kept = ps.map(p => { const c = rc.cuts.find(x => Math.abs(x.t - p.at) <= 0.7); return c ? { ...p, at: c.t } : null; }).filter(Boolean);
  return { segs: rc.segs, punches: kept };
}

// ---------- the hard rules, as rows ----------
// plan: what plan() returned (or plan.json "brain" with its "broll" as slots). cut: the final cut.json, or null.
// ctx: { words, audioBefore (seconds of audio before the brain cut the picture) }. The same rows run in the tests
// and in the plan check (kit/plan-check.mjs).
function check(p, cut = null, _flips = null, ctx = {}) {
  const W = ctx.words || [], rows = [], row = (id, ok, detail = '') => rows.push({ id, ok: !!ok, detail: ok ? '' : detail });
  const slots = (p.slots || []).map(s => ({ ...(s.extra || s), start: s.start, end: s.end })), shots = [...(p.overs || []), ...slots].sort((a, b) => a.start - b.start);
  const cover = s => COVER.has(s.layout), pace = p.pace, len = p.len;
  { // words: audio untouched, picture-only cuts, no edge inside a word
    const bad = [], inside = t => W.some(w => t > w.start + 0.04 && t < w.end - 0.04);
    for (const s of shots) for (const t of [s.start, s.end]) if (inside(t)) bad.push(`a shot edge at ${t} s is inside a word`);
    for (const x of p.punches || []) if (inside(x.at)) bad.push(`a punch-in at ${x.at} s is inside a word`);
    if (cut) {
      const segs = cut.segs || [], span = segs.reduce((a, s) => a + (s.out - s.in), 0);
      if (ctx.audioBefore != null && Math.abs(span - ctx.audioBefore) > 0.002) bad.push(`the audio is ${span.toFixed(3)} s, it was ${(+ctx.audioBefore).toFixed(3)} s`);
      segs.forEach((s, i) => { if (s.recut && (!i || segs[i - 1].file !== s.file || Math.abs(segs[i - 1].out - s.in) > 0.0005)) bad.push(`the picture cut into segment ${i + 1} does not run on from the one before`); });
    }
    row('brain-words', !bad.length, bad.slice(0, 3).join('; '));
  }
  row('brain-count', p.repo || len < 20 || (shots.length >= 3 && new Set(shots.map(s => s.type)).size >= 2), `${shots.length} shots of ${new Set(shots.map(s => s.type)).size} kinds; a video this long wants 3 or more shots of 2 or more kinds`);
  { // ceiling: no stretch over the ceiling plus 1 s without a change, wherever a word gap could have taken a punch-in
    let t = 0; const seams = cut ? (cut.segs || []).map(s => { const at = t; t += s.out - s.in; return r3(at); }).slice(1) : (p.punches || []).map(x => x.at);
    const ch = [0, ...seams, ...shots.flatMap(s => (s.layout === 'over' ? [s.start] : [s.start, s.end])), len].sort((a, b) => a - b), gaps = gapsOf(W);
    // B-roll that is on screen moves by itself, so the time under one shot is not a still stretch
    const bad = ch.slice(1).map((e, i) => [ch[i], e]).filter(([a, e]) => e - a > pace.ceiling + 1 && !shots.some(s => s.layout !== 'over' && s.start <= a + 0.001 && s.end >= e - 0.001) && openGaps(gaps, shots, a, e, ROOM, len).length);
    row('brain-ceiling', p.repo || !bad.length, bad.slice(0, 3).map(([a, e]) => `nothing changes on screen from ${a} to ${e} s (${(e - a).toFixed(1)} s, the most for this pace is ${pace.ceiling} s)`).join('; ')); }
  { // share: the runtime with the face fully covered. Under the band is not a fault: with nothing to show, more B-roll cannot be planned.
    const cov = shots.filter(cover).reduce((a, s) => a + s.end - s.start, 0) / (len || 1), max = Math.min(0.6, pace.share[1] + 0.1);
    row('brain-share', cov <= max + 0.001, `B-roll covers your face for ${Math.round(cov * 100)} percent of the video, the most for this kind of video is ${Math.round(max * 100)}`); }
  { // license: an asset found in a free library needs a license we may use, as its own API gave it
    const lic = x => String((x.src.license && x.src.license.id) || '').toLowerCase().replace(/[-_ ]\d+(\.\d+)*$/, '');
    const bad = ((cut && cut.inserts) || []).filter(x => x && x.src && ['research', 'search'].includes(x.src.stage) && !CFG.licenses.includes(lic(x)));
    row('brain-license', !bad.length, bad.slice(0, 3).map(x => `the asset at ${x.at} s has ${lic(x) ? `the license ${x.src.license.id}, which we do not use` : 'no license on record'}`).join('; ')); }
  { const tk = shots.filter(s => s.takeover), max = pace.takeovers30[1] > 0 ? Math.max(1, Math.ceil(pace.takeovers30[1] * len / 30)) : 0;
    const close = tk.find((s, i) => i && s.start - tk[i - 1].end < 4);
    row('brain-takeovers', !close && tk.length <= max, close ? `two takeovers under 4 s apart at ${close.start} s` : `${tk.length} takeovers, at most ${max} fit this length`); }
  { const bad = [], b = p.bounds || {};
    for (const s of shots) {
      if (cover(s) && s.start < pace.faceOpen - 0.001) bad.push(`the face is covered at ${s.start} s, inside the first ${pace.faceOpen} s`);
      if (cover(s) && b.hookEnd != null && s.start < b.hookEnd && s.end > b.hookEnd - 0.8 + 0.001) bad.push(`the face is covered in the last 0.8 s of the hook (${s.start} to ${s.end} s)`);
      if (b.ctaStart != null && s.layout !== 'over' && s.end > b.ctaStart + 0.001) bad.push(`B-roll at ${s.start} s runs into the call to action`);
    }
    row('brain-face', !bad.length, bad.slice(0, 3).join('; ')); }
  { const bad = [];
    for (const s of shots) { const bt = (p.beats || []).find(x => x.n === s.beat); if (!bt) continue;
      const shown = s.spec && s.spec.text ? s.spec.text.split(/\s+/) : (s.fill && s.fill.card && s.fill.card.words) || [];
      if (s.type === 'kinetic' && shown.length > Math.max(1, bt.text.split(/\s+/).length * 0.6)) bad.push(`the key words at ${s.start} s repeat most of the line`);
      if (s.type === 'quote' && !bt.quoteOf) bad.push(`a quote at ${s.start} s has no one quoted`); }
    row('brain-echo', !bad.length, bad.slice(0, 3).join('; ')); }
  if (p.repo) { const bad = [...slots.map(s => `a B-roll slot at ${s.start} s`), ...(p.overs || []).filter(o => o.graphic === 'card' || o.takeover || TEXT_ONLY.has(o.type)).map(o => `${o.graphic === 'card' ? 'a full-screen card' : 'a plain text graphic'} at ${o.start} s`)];
    row('repo-rule', !bad.length, bad.slice(0, 3).join('; ')); }
  return rows;
}

module.exports = { TYPES, ENERGIES, CLASSES, TEXT_ONLY, MIN_QUIET, iconFor, emojiFor, guessType, beatsOf, classify, featsOf, paceOf, plan, flips, punchCut, check };
