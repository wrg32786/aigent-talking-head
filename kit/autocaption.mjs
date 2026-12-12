// Draft captions.js from Whisper word timings, so you start from timed captions instead of a blank file.
// Run from build/ after cut.json exists and word times are available:
//   words.json from kit/tx.py (keyed by file name), and/or clips.json from kit/clip.py next to the clip files.
//   node <kit>/autocaption.mjs                 -> writes captions.draft.js (never overwrites captions.js)
//   node <kit>/autocaption.mjs --out captions.js [--force] [--words 4] [--chars 22] [--shift 0.3] [--hero] [--logo logo.svg]
//                              [--goal "the point of this video"]
// Every phrase is a plain caption (mode 0). --hero makes the last phrase before each seam a spray hero word (mode 1).
// --cards adds type cards (mode 8, flat-colour cutaways; the oneword look). --titles makes it a kinetic title instead (mode 7, one per beat, up to 7, each with its own entrance; in front by default, or behind the person when layer is behind and a mask is made). --style kinetic (default: every word animates in, one emphasis word per phrase)|oneword (one word at a time, the full look)|classic|pill|hormozi|karaoke|one-word (one big word, simple) sets
// captionStyle; pill groups 3 to 5 words. --fonts <pairing>[,<pairing>...] writes "fonts" (kit/fonts/pairings.json; several cycle).
// Every caption carries its word times ("words"), so captions can follow the voice and leave out what a title says.
// Seams get glitchAt entries. --shift adds seconds to every word (Whisper often runs 0.3-0.6 s early on cinematic takes).
// Hand-tweak the result: change modes, merge or split flips, add a card/countUp/cta block, then render.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import GW from './goalwords.cjs';
import PG from './phrase-group.cjs';
import BR from './caption-breaks.cjs';
import S from './spoken.cjs';
import WO from './word-onset/index.cjs';
import SS from './script-sense/index.cjs';
import LT from './land-together.cjs';
import KW from './key-words-only.cjs';
import LK from './look.cjs';
import RT from './retime.cjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const STYLE = String(opt('style', 'kinetic'));
if (!['kinetic', 'oneword', 'classic', 'pill', 'hormozi', 'karaoke', 'one-word'].includes(STYLE)) { console.error('--style must be kinetic, oneword, classic, pill, hormozi, karaoke or one-word'); process.exit(1); }
const OUT = opt('out', 'captions.draft.js'), LONG = !['kinetic', 'oneword', 'one-word'].includes(STYLE), MAXW = +opt('words', LONG ? BR.MAX.words : 4), MAXC = +opt('chars', LONG ? BR.MAX.chars : 22), SHIFT = +opt('shift', 0), GAP = +opt('gap', 0.35);
if (existsSync(OUT) && OUT !== 'captions.draft.js' && !opt('force', false)) { console.error(`${OUT} exists; pass --force to overwrite`); process.exit(1); }
if (!existsSync('cut.json')) { console.error('No cut.json here. Run from your build/ folder.'); process.exit(1); }
const { cut: C } = LK.open('.', true); // for its times alone: the style comes as arguments
// word times as they are heard (kit/spoken.cjs wordsReader); --no-snap keeps Whisper's own
const wordsFor = S.wordsReader(process.cwd(), { snap: !opt('no-snap', false) });

// A Whisper double is one spoken word written twice: the copies overlap, or one is stretched over a second or more of
// other sound ("backdrop" 8.24-10.30 s then "backdrop," 10.30-10.56 s on the 11-10 demo). It shows once, at the shorter
// copy's time. A real repeat ("that that", a stutter) is two normal-length words and stays. --no-dedupe keeps every copy.
// Close together too: two copies more than 0.8 s apart are two spoken words ("No." ... "No."), however long either one runs.
const DEDUPE = !opt('no-dedupe', false), isDouble = (p, q) => q.s - p.e < 0.8 && (q.s < p.e - 0.02 || p.e - p.s > 1 || q.e - q.s > 1);
if (isDouble({ s: 1, e: 1.2 }, { s: 1.2, e: 1.4 }) || isDouble({ s: 0, e: 1.2 }, { s: 4, e: 4.3 }) || !isDouble({ s: 8.24, e: 10.3 }, { s: 10.3, e: 10.56 })) throw new Error('autocaption: dedupe self-check failed');
// segment words on the output clock (same maths as timeline.mjs)
let t = 0, run = 0; const seams = [], words = [];
// a picture-only cut: the voice runs on over it (kit/assemble.cjs), and so do the captions
const runsOn = (a, b) => !!a && !!b && a.file === b.file && !b.pad && Math.abs(b.in - a.out) < 0.0005;
C.segs.forEach((s, i) => {
  const start = t, speech = t + (s.pad || 0), end = speech + (s.out - s.in);
  if (i) seams.push(+start.toFixed(3));
  if (!runsOn(C.segs[i - 1], s)) run = i;
  const ws = wordsFor(resolve(s.file));
  if (!ws.length) console.warn(`no word times for ${s.file} (run kit/tx.py on it, or use clip.py clips)`);
  // a word belongs to the piece its middle is in, so none shows twice or not at all
  for (const [a, b, w] of ws) { const m = (a + b) / 2; if (!(m >= s.in && m < s.out && w)) continue;
    const prev = words[words.length - 1], nw = x => String(x).toLowerCase().replace(/[^a-z0-9']/g, '');
    const cur = { s: Math.max(start, WO.show(speech + a - s.in + SHIFT)), e: Math.min(end, speech + b - s.in + SHIFT), w, seg: i, run }; // on the reel's frame grid (kit/word-onset)
    if (DEDUPE && prev && prev.run === run && nw(prev.w) === nw(w) && isDouble(prev, cur)) { if (cur.e - cur.s < prev.e - prev.s) Object.assign(prev, cur); continue; }
    words.push(cur); }
  t = end;
});
const total = +(t + (C.tail ?? 0.3)).toFixed(2);

// short phrases that end where the voice does (kit/caption-breaks.cjs). A seam where the voice stops ends one too, and --words and --chars are the most they hold
const ends = new Set(words.flatMap((w, i) => (words[i + 1] && words[i + 1].run !== w.run ? [i] : []))), one = [];
// --reads <json>: the reference's own captions in order; where you say the same words they break where its captions do
const READS = typeof opt('reads', null) === 'string' ? JSON.parse(readFileSync(opt('reads'), 'utf8')) : [];
for (const p of READS.length ? PG.follow(words.map(w => w.w), READS) : []) if (p.n) { ends.add(p.i - 1).add(p.i + p.n - 1); one.push([p.i, p.i + p.n - 1]); }
const phrases = BR.group(words.map(w => ({ start: w.s, end: w.e, word: w.w, w })), { maxWords: MAXW, maxChars: MAXC, pause: GAP, apart: ends, together: one }).map(p => p.map(x => x.w));
// --goal "<one line>": the point of the video. A word of the goal (kit/goalwords.cjs, by its stem) is the big word of
// its phrase, ahead of a longer word; a number still wins.
const GOAL = typeof opt('goal', null) === 'string' ? GW.contentWords(opt('goal', '')) : [];
const isGoal = x => GOAL.length && GW.isGoalWord(GOAL, x), heroIdx = ws => { const h = SS.captionHero(ws, { goal: isGoal }); return h ? h.i : BR.big(ws, isGoal); }; // the bold word (kit/script-sense caption-hero)
const clean = s => s.replace(/\s+/g, ' ').replace(/^[,;:\s]+|[,;:]+$/g, '').trim();
const segOf = p => p[p.length - 1].seg; // a phrase over a cut belongs to the shot it ends in
let flips = phrases.map((p, i) => {
  const next = phrases[i + 1];
  const end = next ? Math.min(next[0].s, Math.max(p[p.length - 1].e + 0.25, p[0].s + 0.5)) : Math.min(total, p[p.length - 1].e + 0.6);
  const last = !next || segOf(next) !== segOf(p);
  const hero = opt('hero', false) && !opt('titles', false) && last;
  const text = clean(p.map(x => x.w).join(' '));
  const ws = p.map(x => [+x.s.toFixed(2), +x.e.toFixed(2), x.w.replace(/[,;:]+$/, '')]);
  // kinetic: the phrase is set as a font lockup; "hero" = the word(s) in the display face (the longest non-filler
  // word, or a number), the rest in the pairing's partner face (script or secondary). Edit "hero" to change it.
  return { start: +p[0].s.toFixed(2), end: +end.toFixed(2), text: hero ? text.replace(/[.?!]+$/, '').toUpperCase() : text, mode: hero ? 1 : 0, ...(last ? { _beatEnd: segOf(p) } : {}), words: ws };
});
// the bold word of each kinetic line, and a line of only small words joined to the one before (kit/script-sense caption-hero)
if (STYLE === 'kinetic' || STYLE === 'oneword') flips = SS.captionHeroes(flips, { goal: isGoal });
// a short lockup (a price, an ask, a quoted phrase) lands at once on its hero and holds (kit/land-together.cjs)
if (STYLE === 'kinetic' || STYLE === 'oneword') { const L = LT.land(flips); flips = L.flips; for (const x of L.log) console.log('land: ' + x); }
// key words only: on a kinetic reel with fast speech (over 3.3 words a second), unless the look says otherwise (captionWords key or all; kit/key-words-only.cjs)
let omitted = [];
{ const CW = opt('caption-words', null) || LK.open('.', true).look.words.captionWords, rate = KW.fast(words.map(w => [w.s, w.e])); if (CW === 'key' || (CW !== 'all' && STYLE === 'kinetic' && rate > KW.FAST)) { const K = KW.keyWords(flips); flips = K.flips; omitted = K.omitted; console.log(`key words only: ${rate.toFixed(1)} words a second`); for (const x of K.log) console.log(x); } }
// --titles: one kinetic title per beat (segment), from the beat's last phrase, held to the cut. Up to 7 (the first
// six beats plus the payoff), so no entrance repeats. That phrase leaves the caption track (the title says it).
if (opt('titles', false)) {
  // --title-words one|phrase (lock title-words): one word per title, or the phrase. Default: one for oneword, else phrase
  const ONE = opt('title-words', null) === 'one' || (opt('title-words', null) !== 'phrase' && STYLE === 'oneword');
  const beats = flips.filter(f => f._beatEnd !== undefined);
  // oneword: only the opening beat and the last one, as a single word title while the words run on
  const pick = STYLE === 'oneword' ? [...new Set([beats[0], beats[beats.length - 1]])].filter(Boolean) : beats.length > 7 ? [...beats.slice(0, 6), beats[beats.length - 1]] : beats;
  const segEnd = i => { let t = 0; for (let k = 0; k <= i; k++) t += (C.segs[k].out - C.segs[k].in) + (C.segs[k].pad || 0); return t; };
  for (const f of pick) {
    // a title is a font lockup too: the hero word big in the display face, the rest of the phrase in the partner face
    const words = f.text.replace(/[.?!,]+$/, '').split(/\s+/);
    const tEnd = +Math.min(total, f._beatEnd === C.segs.length - 1 ? 99 : segEnd(f._beatEnd)).toFixed(2);
    if (ONE) { flips.push({ start: f.start, end: tEnd, text: words[heroIdx(words)].replace(/[^\w'$%-]+$/, ''), mode: 7, lockup: false }); continue; }
    flips.push({ start: f.start, end: tEnd, text: words.join(' '), hero: [heroIdx(words)], mode: 7 });
    f._title = true; // the title says this phrase big, so the caption track skips it
  }
  for (let k = flips.length - 1; k >= 0; k--) if (flips[k]._title) flips.splice(k, 1);
  flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
}
// --cards: type cards (mode 8), the oneword look's text-only cutaways. The second phrase and every third after it cut
// to flat colour for up to 1.6 s of the phrase (phrases under 0.9 s and phrases with a title are skipped), cycling the palette; "Step 2", "tip three" and the like
// get the number behind the words.
if (opt('cards', false)) {
  const BG = ['navy', 'paper', 'blue', 'cream'], NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const caps0 = flips.filter(f => f.mode === 0);
  caps0.forEach((f, i) => {
    if (i % 3 !== 1 || f.end - f.start < 0.9 || flips.some(x => x.mode === 7 && x.start < f.end && f.start < x.end)) return; // never over a title
    const m = f.text.match(/\b(?:step|tip|rule|part|number|no\.?)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
    flips.push({ start: f.start, end: +Math.min(f.end, f.start + 1.6).toFixed(2), mode: 8, bg: BG[Math.floor(i / 3) % BG.length], ...(m ? { number: String(NUM[m[1].toLowerCase()] || m[1]) } : {}) }); // a cutaway, 0.9 to 1.6 s
  });
  flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
}
flips.forEach(f => delete f._beatEnd);
const caps = { note: `Auto-drafted by kit/autocaption.mjs from Whisper word times. Hand-tweak before shipping: modes 0 caption, 1 spray hero word, 2 sticker, 3 count-up, 4 takeover card, 5 logo plate, 6 CTA sticker, 7 kinetic title (entrance: stagger-rise|slam|blur-rise|slide-left|elastic|flip|pop-zoom, each once; flicker only on the first and last title; layer: front|behind|auto, default front). end 99 = hold to the end. captionStyle: kinetic|classic|pill|hormozi|karaoke|one-word; hero = word indices set big in the display face (titles and kinetic captions are two-font lockups; \"lockup\": false for one font).`, captionStyle: STYLE, ...(omitted.length ? { omitted } : {}), ...(opt('fonts', null) && opt('fonts') !== true ? { fonts: opt('fonts') } : {}), flips, glitchAt: opt('no-glitch', false) ? [] : [0.02, ...seams], bursts: [], captionY: 1300 };
const logo = opt('logo', null); if (logo && logo !== true) caps.logo = logo;
{ const sm = RT.speedMap(C); if (sm.length) caps.speedMap = sm; }   // the speeds these captions were drafted with (kit/retime.cjs drift); none set, nothing written, so a plain reel's captions.js stays as it was
writeFileSync(OUT, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
console.log(`${flips.length} captions from ${words.length} words -> ${OUT}  (seams ${JSON.stringify(seams)}, total ${total}s)`);
